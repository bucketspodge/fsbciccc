import { spectatorView } from "./spectator.mjs";
import {
  initial,
  apply,
  visible,
  validateBackup,
  UserError,
  grants, permitted, backupAllowed, recordActivity, autoOpenTest,
} from "./engine.mjs";
import {
  ProviderError,
  fetchReview,
  due,
  searchSeries,
  loadSeriesSetup,
} from "./provider.mjs";
export const VERSION = "0.2.32";
const json = (x, status = 200, extra = {}) =>
  new Response(JSON.stringify(x), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...extra,
    },
  });
class ConflictError extends UserError {}
// Parse a JSON request body; malformed input is the caller's error, not a server fault.
async function body(r) {
  try {
    let x = await r.json();
    if (!x || typeof x !== "object") throw 0;
    return x;
  } catch {
    throw new UserError("Invalid request");
  }
}
const MANAGER_TOKEN_HOURS = 14 * 24,
  ADMIN_TOKEN_HOURS = 12;
const enc = new TextEncoder();
const b64 = (a) =>
  btoa(String.fromCharCode(...new Uint8Array(a)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
const un64 = (s) =>
  Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) =>
    c.charCodeAt(0),
  );
async function hmac(secret, txt) {
  let k = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return b64(await crypto.subtle.sign("HMAC", k, enc.encode(txt)));
}
async function equal(a, b) {
  if (!a || !b) return false;
  let [x, y] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(a)),
    crypto.subtle.digest("SHA-256", enc.encode(b)),
  ]);
  let d = 0;
  new Uint8Array(x).forEach((v, i) => (d |= v ^ new Uint8Array(y)[i]));
  return d === 0;
}
// Report configuration faults without exposing secret values or their actual lengths.
function configurationIssues(e) {
  const issues = [];
  for (const [name, min, max] of [
    ["ADMIN_PASSWORD", 16, 256],
    ["SESSION_SECRET", 32, Infinity],
  ]) {
    const value = e[name];
    if (value === undefined || value === null || value === "")
      issues.push(`${name} is missing from the Worker runtime`);
    else if (typeof value !== "string")
      issues.push(`${name} is not a text secret`);
    else if (value.length < min)
      issues.push(`${name} must contain at least ${min} characters`);
    else if (value.length > max)
      issues.push(`${name} must contain no more than ${max} characters`);
  }
  const pepper = e.PASSWORD_PEPPER;
  if (pepper !== undefined && pepper !== null && pepper !== "") {
    if (typeof pepper !== "string")
      issues.push("PASSWORD_PEPPER is not a text secret");
    else if (pepper.length < 32)
      issues.push("PASSWORD_PEPPER must contain at least 32 characters");
  }
  return issues;
}
function configured(e) {
  return configurationIssues(e).length === 0;
}
const managers = [1, 2, 3, 4];
const random = () => b64(crypto.getRandomValues(new Uint8Array(32)));
const accountRow = (e, team) =>
  e.DB.prepare("SELECT * FROM manager_accounts WHERE team=?")
    .bind(team)
    .first();
const validPassword = (p) =>
  typeof p === "string" && p.length >= 16 && p.length <= 256;
// Stored passwords and invitations are keyed with PASSWORD_PEPPER when it is set,
// so SESSION_SECRET can be rotated (signing everyone out) without breaking passwords.
// Without PASSWORD_PEPPER, SESSION_SECRET is used, as in v0.2.3 and earlier.
const pepperKeys = (e) =>
  e.PASSWORD_PEPPER && e.PASSWORD_PEPPER !== e.SESSION_SECRET
    ? [e.PASSWORD_PEPPER, e.SESSION_SECRET]
    : [e.SESSION_SECRET];
// Returns 0 for the current key, 1 for the legacy key, -1 for no match.
async function verifyPassword(e, password, row) {
  let keys = pepperKeys(e);
  for (let i = 0; i < keys.length; i++)
    if (
      await equal(
        await passwordHash(e, password, row.salt, keys[i]),
        row.password_hash,
      )
    )
      return i;
  return -1;
}
async function passwordHash(e, password, salt, secret = pepperKeys(e)[0]) {
  let pepper = await hmac(secret, "password:" + password);
  let key = await crypto.subtle.importKey(
    "raw",
    enc.encode(pepper),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  return b64(
    await crypto.subtle.deriveBits(
      { name: "PBKDF2", salt: un64(salt), iterations: 100000, hash: "SHA-256" },
      key,
      256,
    ),
  );
}
// Only failed attempts count. Limits apply per network address and account, so one
// person cannot lock another out; a much higher account-wide cap stops wide guessing.
const PER_ADDRESS = 10,
  PER_ACCOUNT = 100,
  windowNow = () => Math.floor(Date.now() / 600000);
const limitKeys = (r, account) => {
  let ip = r.headers.get("CF-Connecting-IP") || "local";
  return [
    [`ip:${ip}|${account}`, PER_ADDRESS],
    [`all:${account}`, PER_ACCOUNT],
  ];
};
async function limited(e, r, account) {
  for (let [key, max] of limitKeys(r, account)) {
    let row = await e.DB.prepare(
      "SELECT window,attempts FROM login_limits WHERE account=?",
    )
      .bind(key)
      .first();
    if (row && row.window === windowNow() && row.attempts >= max) return true;
  }
  return false;
}
async function failed(e, r, account) {
  for (let [key] of limitKeys(r, account))
    await e.DB.prepare(
      "INSERT INTO login_limits(account,window,attempts) VALUES(?,?,1) ON CONFLICT(account) DO UPDATE SET attempts=CASE WHEN window=excluded.window THEN attempts+1 ELSE 1 END,window=excluded.window",
    )
      .bind(key, windowNow())
      .run();
}
const tooMany = () =>
  json({ error: "Too many failed attempts. Try again in 10 minutes." }, 429);
async function issue(e, role, team, generation) {
  let p = b64(
    enc.encode(
      JSON.stringify({
        role,
        team,
        exp:
          Date.now() +
          (role === "admin" ? ADMIN_TOKEN_HOURS : MANAGER_TOKEN_HOURS) *
            3600000,
        pw: generation,
      }),
    ),
  );
  return json({
    token: p + "." + (await hmac(e.SESSION_SECRET, p)),
    actor: { role, team },
  });
}
async function auth(r, e) {
  if (!configured(e)) return null;
  let t = r.headers.get("Authorization")?.replace(/^Bearer /, "");
  if (!t || t.length > 2048) return null;
  try {
    let [p, s, ...rest] = t.split(".");
    if (rest.length || !(await equal(s, await hmac(e.SESSION_SECRET, p))))
      return null;
    let a = JSON.parse(new TextDecoder().decode(un64(p)));
    if (!Number.isFinite(a.exp) || a.exp < Date.now()) return null;
    if (a.role === "admin") {
      if (
        a.team !== null ||
        !(await equal(a.pw, await hmac(e.SESSION_SECRET, e.ADMIN_PASSWORD)))
      )
        return null;
    } else if (a.role === "manager" && managers.includes(a.team)) {
      let row = await accountRow(e, a.team);
      if (!row?.password_hash || !(await equal(a.pw, row.generation)))
        return null;
    } else return null;
    return a;
  } catch {
    return null;
  }
}
async function login(r, e) {
  let { account, password } = await body(r);
  let team = Number(account);
  if (account !== "admin" && !managers.includes(team))
    return json({ error: "Invalid credentials" }, 401);
  if (typeof password !== "string" || password.length > 256)
    return json({ error: "Invalid credentials" }, 401);
  let key = account === "admin" ? "admin" : String(team);
  if (await limited(e, r, key)) return tooMany();
  if (account === "admin") {
    if (!(await equal(password, e.ADMIN_PASSWORD))) {
      await failed(e, r, key);
      return json({ error: "Invalid credentials" }, 401);
    }
    return issue(
      e,
      "admin",
      null,
      await hmac(e.SESSION_SECRET, e.ADMIN_PASSWORD),
    );
  }
  let row = await accountRow(e, team);
  let match = row?.password_hash ? await verifyPassword(e, password, row) : -1;
  if (match < 0) {
    await failed(e, r, key);
    return json(
      { error: "Invalid credentials or account not yet activated" },
      401,
    );
  }
  if (match > 0) {
    // Upgrade a legacy hash to PASSWORD_PEPPER; sessions stay valid.
    let salt = random();
    await e.DB.prepare(
      "UPDATE manager_accounts SET salt=?,password_hash=? WHERE team=? AND generation=?",
    )
      .bind(salt, await passwordHash(e, password, salt), team, row.generation)
      .run();
  }
  return issue(e, "manager", team, row.generation);
}
async function register(r, e) {
  let { team, invite, password } = await body(r);
  team = Number(team);
  if (
    !managers.includes(team) ||
    typeof invite !== "string" ||
    !/^[A-Za-z0-9_-]{43}$/.test(invite) ||
    !validPassword(password)
  )
    return json(
      { error: "Invalid invitation or password. Use at least 16 characters." },
      400,
    );
  if (await limited(e, r, "invite:" + team)) return tooMany();
  let row = await accountRow(e, team),
    ih = null;
  if (row?.invite_hash && row.invite_expires > Date.now())
    for (let k of pepperKeys(e)) {
      let h = await hmac(k, "invite:" + invite);
      if (await equal(h, row.invite_hash)) ih = h;
    }
  if (!ih) {
    await failed(e, r, "invite:" + team);
    return json({ error: "Invitation invalid or expired" }, 400);
  }
  let salt = random(),
    hash = await passwordHash(e, password, salt),
    generation = random();
  let result = await e.DB.prepare(
    "UPDATE manager_accounts SET salt=?,password_hash=?,generation=?,invite_hash=NULL,invite_expires=NULL WHERE team=? AND invite_hash=? AND invite_expires>?",
  )
    .bind(salt, hash, generation, team, ih, Date.now())
    .run();
  if (result.meta.changes !== 1)
    return json({ error: "Invitation invalid or already used" }, 400);
  return issue(e, "manager", team, generation);
}
async function inviteAccount(r, e, actor) {
  if (actor.role !== "admin") return json({ error: "Administrator only" }, 403);
  let { team } = await body(r);
  team = Number(team);
  if (!managers.includes(team)) return json({ error: "Invalid manager" }, 400);
  let invite = random(),
    hash = await hmac(pepperKeys(e)[0], "invite:" + invite),
    expires = Date.now() + 48 * 3600000;
  await e.DB.prepare(
    "INSERT INTO manager_accounts(team,invite_hash,invite_expires,generation) VALUES(?,?,?,?) ON CONFLICT(team) DO UPDATE SET invite_hash=excluded.invite_hash,invite_expires=excluded.invite_expires",
  )
    .bind(team, hash, expires, random())
    .run();
  return json({ invite, team, expires });
}
async function accountStatus(e, actor) {
  if (actor.role !== "admin") return json({ error: "Administrator only" }, 403);
  let rows = await Promise.all(managers.map((t) => accountRow(e, t)));
  return json({
    accounts: managers.map((team, i) => ({
      team,
      active: !!rows[i]?.password_hash,
      invited: !!rows[i]?.invite_hash && rows[i].invite_expires > Date.now(),
    })),
  });
}
async function changePassword(r, e, actor) {
  if (actor.role !== "manager")
    return json(
      { error: "Administrator password is managed in Cloudflare" },
      403,
    );
  let { current, password } = await body(r);
  if (
    !validPassword(password) ||
    typeof current !== "string" ||
    current.length > 256
  )
    return json({ error: "Use a new password of at least 16 characters" }, 400);
  if (await limited(e, r, "change:" + actor.team)) return tooMany();
  let row = await accountRow(e, actor.team);
  if (!row?.password_hash || (await verifyPassword(e, current, row)) < 0) {
    await failed(e, r, "change:" + actor.team);
    return json({ error: "Current password is incorrect" }, 401);
  }
  let salt = random(),
    hash = await passwordHash(e, password, salt),
    generation = random();
  let result = await e.DB.prepare(
    "UPDATE manager_accounts SET salt=?,password_hash=?,generation=?,invite_hash=NULL,invite_expires=NULL WHERE team=? AND generation=?",
  )
    .bind(salt, hash, generation, actor.team, row.generation)
    .run();
  if (result.meta.changes !== 1)
    return json({ error: "Account changed; sign in again" }, 409);
  return issue(e, "manager", actor.team, generation);
}
// Read the competition; only the very first request ever creates it.
async function read(e) {
  const select = () =>
    e.DB.prepare("SELECT version,data FROM competition WHERE id=1").first();
  let r = await select();
  if (!r) {
    await e.DB.prepare(
      "INSERT OR IGNORE INTO competition(id,version,data) VALUES(1,0,?)",
    )
      .bind(JSON.stringify(initial()))
      .run();
    r = await select();
  }
  return { version: r.version, s: JSON.parse(r.data) };
}
async function write(e, version, s) {
  let r = await e.DB.prepare(
    "UPDATE competition SET data=?,version=version+1 WHERE id=1 AND version=?",
  )
    .bind(JSON.stringify(s), version)
    .run();
  return r.meta.changes === 1;
}
async function mutate(e, fn) {
  for (let i = 0; i < 5; i++) {
    let { version, s } = await read(e);
    let result = await fn(s);
    if (result === false) return false;
    if (await write(e, version, s)) return true;
  }
  throw new ConflictError("Another update is in progress; please retry");
}
async function pull(e, id, key = null, actor = null, scheduledTime = null) {
  let apiId, players, retry = false;
  const attemptId = crypto.randomUUID();
  const source = key ? "scheduled" : "manual";
  let claimed = await mutate(e, (s) => {
    if (actor && !permitted(s, actor, "scoring")) throw new UserError("Administrator only or authorised commissioner");
    let m = s.matches.find((m) => m.id === id);
    if (!m || m.status === "final" || !m.apiId) {
      if (key) return false;
      throw new UserError("Test not available for API fetch");
    }
    // Re-evaluate the schedule against the current state; an administrator may
    // have disabled it or changed its slots since the cron read.
    if (key && !due(s, new Date(scheduledTime)).some(x => x.match === id && x.key === key)) return false;
    m.attempts ??= {};
    retry = key && m.attempts[key] === "failed";
    const recent = m.lastFetch || m.lastUpdate;
    if (recent?.status === "fetching" && Date.now() - Date.parse(recent.at) < 120000)
      return false;
    if (key) m.attempts[key] = "started";
    m.lastUpdate = { at: new Date().toISOString(), status: "fetching" };
    m.lastFetch = {...m.lastUpdate, source, slot:key, attemptId};
    if (actor) recordActivity(s, actor, `Requested Test ${id} scorecard fetch`);
    apiId = m.apiId;
    players = s.players;
  });
  if (!claimed || !apiId) return;
  let result, error;
  try {
    result = await fetchReview({ apiId }, players, e.CRICAPI_KEY);
  } catch (err) {
    error = err instanceof UserError ? err.message : "Unexpected provider response; published scores kept.";
  }
  await mutate(e, (s) => {
    let m = s.matches.find((m) => m.id === id);
    if (!m || m.status === "final" || m.apiId !== apiId || m.lastFetch?.attemptId !== attemptId) return false;
    const at = new Date().toISOString();
    if (JSON.stringify(s.players) !== JSON.stringify(players)) {
      m.lastUpdate = {at, status:"identity changed", message:"Player details changed during fetch. Fetch again; published scores kept."};
      m.lastFetch = {...m.lastUpdate, source, slot:key};
      if (key) m.attempts[key] = "staged";
      return;
    }
    m.lastUpdate = {
      at,
      status: error ? "failed" : "awaiting review",
      message: error || `${Object.keys(result.stats).length} players staged`,
    };
    m.lastFetch = {...m.lastUpdate, source, slot:key};
    if (!error) {
      m.review = result;
      m.lastSuccessfulFetch = at;
      if (m.status === "pending") {
        m.liveTransition = autoOpenTest(s,m,result.provider);
      }
    }
    if (key)
      m.attempts[key] = error
        ? retry
          ? "failed after retry"
          : "failed"
        : "staged";
  });
}
async function exportState(e, actor) {
  let { version, s } = await read(e);
  if (!backupAllowed(s, actor)) return json({ error: "Backup restricted: administrator access required, or private selections or trade records prevent this export" }, 403);
  // Private draft planning is not part of the shared competition backup.
  delete s.shortlists;
  delete s.commissioners;
  let stamp = new Date().toISOString();
  return json(
    {
      format: "fsbciccc-backup-v1",
      app: VERSION,
      exportedAt: stamp,
      version,
      state: s,
    },
    200,
    {
      "Content-Disposition": `attachment; filename="${stamp.slice(0, 10)}_FSBCICCC_backup.json"`,
    },
  );
}
async function restoreState(r, e, actor) {
  if (actor.role !== "admin") return json({ error: "Administrator only" }, 403);
  let { backup } = await body(r);
  let x = validateBackup(backup);
  await mutate(e, (s) => {
    const shortlists = s.shortlists || {}, commissioners = s.commissioners || {}, activity = s.activity || [];
    for (let k of Object.keys(s)) delete s[k];
    Object.assign(s, structuredClone(x));
    // Permissions are account access settings, not restorable competition data.
    s.commissioners = commissioners;
    s.activity = activity;
    // Preserve current private lists only for player IDs present after restore.
    s.shortlists = Object.fromEntries(Object.entries(shortlists).map(([k,list]) => [k,list.filter(id => s.players.some(p => p.id === id))]));
    s.activity.unshift({
      at: new Date().toISOString(),
      actor: "Administrator",
      message: `Restored backup from ${String(backup.exportedAt || "unknown time").slice(0, 40)}`,
    });
    s.activity = s.activity.slice(0, 100);
  });
  return null;
}
const stateReply = async (e, actor) => {
  let { version, s } = await read(e);
  return json({
    version,
    state: visible(s, actor),
    serverTime: Date.now(),
    actor: { role: actor.role, team: actor.team, permissions: grants(s, actor) },
  });
};
export default {
  async fetch(r, e) {
    let u = new URL(r.url);
    if (!u.pathname.startsWith("/api/")) return e.ASSETS.fetch(r);
    try {
      if (u.pathname === "/api/spectator") {
        if (r.method !== "GET") return json({error:"Read-only endpoint"},405,{Allow:"GET"});
        const row = await e.DB.prepare("SELECT version,data FROM competition WHERE id=1").first();
        return json(spectatorView(row ? JSON.parse(row.data) : initial()));
      }
      const issues = configurationIssues(e);
      if (issues.length) {
        console.warn(
          `FSBCICCC v${VERSION} runtime configuration:`,
          issues.join("; "),
        );
        return json(
          {
            error: "Server setup incomplete: " + issues.join("; ") + ".",
            code: "RUNTIME_CONFIGURATION",
            version: VERSION,
          },
          503,
        );
      }
      if (u.pathname === "/api/login" && r.method === "POST")
        return await login(r, e);
      if (u.pathname === "/api/register" && r.method === "POST")
        return await register(r, e);
      let actor = await auth(r, e);
      if (!actor) return json({ error: "Sign in required" }, 401);
      if (u.pathname === "/api/setup-search" && r.method === "POST") {
        if (actor.role !== "admin")
          return json({ error: "Administrator only" }, 403);
        let { query } = await body(r);
        return json({ series: await searchSeries(query, e.CRICAPI_KEY) });
      }
      if (u.pathname === "/api/setup-series" && r.method === "POST") {
        if (actor.role !== "admin")
          return json({ error: "Administrator only" }, 403);
        let { id } = await body(r);
        return json(await loadSeriesSetup(id, e.CRICAPI_KEY));
      }
      if (u.pathname === "/api/accounts" && r.method === "GET")
        return await accountStatus(e, actor);
      if (u.pathname === "/api/invite" && r.method === "POST")
        return await inviteAccount(r, e, actor);
      if (u.pathname === "/api/password" && r.method === "POST")
        return await changePassword(r, e, actor);
      if (u.pathname === "/api/export" && r.method === "GET")
        return await exportState(e, actor);
      if (u.pathname === "/api/restore" && r.method === "POST")
        return (
          (await restoreState(r, e, actor)) || (await stateReply(e, actor))
        );
      if (u.pathname === "/api/state" && r.method === "GET")
        return await stateReply(e, actor);
      if (u.pathname === "/api/action" && r.method === "POST") {
        let a = await body(r);
        if (a.type === "fetch") {
          if (!permitted((await read(e)).s, actor, "scoring"))
            return json({ error: "Administrator only or authorised commissioner" }, 403);
          await pull(e, a.match, null, actor);
        } else await mutate(e, (s) => apply(s, actor, a));
        return await stateReply(e, actor);
      }
      return json({ error: "Not found" }, 404);
    } catch (err) {
      if (err instanceof ProviderError)
        return json({ error: err.message.slice(0, 250) }, 502);
      if (err instanceof ConflictError)
        return json({ error: err.message.slice(0, 250) }, 409);
      if (err instanceof UserError)
        return json({ error: err.message.slice(0, 250) }, 400);
      console.error("FSBCICCC unexpected error", u.pathname, err?.stack || err);
      return json(
        {
          error:
            "Unexpected server error. Please try again; if it persists, tell the administrator.",
        },
        500,
      );
    }
  },
  // Each due Test is pulled independently, so one failure cannot stop the others.
  async scheduled(event, e, ctx) {
    if (configurationIssues(e).length) return;
    let items;
    try {
      await mutate(e, s => {
        const at = new Date(event.scheduledTime).toISOString();
        items = due(s,new Date(event.scheduledTime)).filter(item => s.matches.find(m=>m.id===item.match)?.apiId);
        if (s.scheduler?.at && s.scheduler.at > at) { items = []; return false; }
        s.scheduler = {at, checkedAt:new Date().toISOString(), due:items.length};
      });
    } catch (err) {
      console.error("FSBCICCC scheduled read/check failed", err?.stack || err);
      return;
    }
    for (let item of items) {
      try {
        await pull(e, item.match, item.key, null, event.scheduledTime);
      } catch (err) {
        console.error(
          `FSBCICCC scheduled pull failed for Test ${item.match}`,
          err?.stack || err,
        );
      }
    }
  },
};
