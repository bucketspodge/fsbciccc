// Tests for the v0.2.4 fixes. Run with: npm test (Node 22+).
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import worker from "../src/worker.mjs";
import {
  initial,
  apply,
  order,
  legal,
  squad,
  fixtures,
  canComplete,
  roles,
} from "../src/engine.mjs";
import { due, parseScorecard } from "../src/provider.mjs";

const admin = { role: "admin", team: null };
const manager = (team) => ({ role: "manager", team });
const act = (s, a, actor = admin, now) => apply(s, actor, a, now);

function drafted() {
  let s = initial();
  s.players = Array.from({ length: 28 }, (_, i) => ({
    id: "p" + i,
    name: "Player " + i,
    country: i < 14 ? "AUS" : "NZ",
    role: i % 2 ? "Bowler" : "Batter",
  }));
  act(s, { type: "startDraft" });
  for (let t of order(s)) {
    let free = s.players.filter(
      (p) => !s.draft.picks.some((x) => x.player === p.id),
    );
    let want = squad(s, t).length % 2 ? "Bowler" : "Batter";
    act(
      s,
      { type: "pick", team: t, player: free.find((p) => p.role === want).id },
      manager(t),
    );
  }
  return s;
}
const four = (s, t, from = 0) =>
  squad(s, t)
    .slice(from, from + 4)
    .map((p) => p.id);
function playRound(s, match, value = 1) {
  for (let t = 1; t <= 4; t++)
    if (!s.matches[match - 1].lineups[t])
      act(s, { type: "lineup", team: t, match, ids: four(s, t) }, manager(t));
  act(s, { type: "openMatch", match });
  for (let t = 1; t <= 4; t++)
    for (let id of s.matches[match - 1].lineups[t])
      act(s, {
        type: "stats",
        match,
        player: id,
        values: Array(14).fill(value * t),
      });
  act(s, { type: "finalise", match });
}

// The v0.2.3 brute-force check, kept here to prove the new one gives identical answers.
function oldCanComplete(s, team, chosen) {
  let pool = s.players
    .filter(
      (p) => !s.draft.picks.some((x) => x.player === p.id) && p.id !== chosen,
    )
    .map((p) => p.id);
  let ids = [...squad(s, team).map((p) => p.id), chosen];
  let slots = s.squadSize - ids.length;
  if (slots < 0) return false;
  let all = [...ids, ...pool];
  for (let a = 0; a < all.length; a++)
    for (let b = a + 1; b < all.length; b++)
      for (let c = b + 1; c < all.length; c++)
        for (let d = c + 1; d < all.length; d++) {
          let x = [all[a], all[b], all[c], all[d]];
          if (
            x.filter((id) => !ids.includes(id)).length <= slots &&
            legal(s, x)
          )
            return true;
        }
  return false;
}

test("draft check: new constant-time check agrees with the old brute force", () => {
  let roleNames = Object.keys(roles),
    checks = 0;
  for (let run = 0; run < 300; run++) {
    let s = initial();
    s.squadSize = run % 2 ? 6 : 7;
    let n = 4 * s.squadSize + (run % 9);
    s.players = Array.from({ length: n }, (_, i) => ({
      id: "p" + i,
      name: "P" + i,
      country: "AUS",
      // skewed role mixes create scarce bowlers/batters
      role: roleNames[
        Math.floor(Math.random() ** (1 + (run % 3)) * roleNames.length)
      ],
    }));
    s.draft.status = "live";
    let seq = order(s);
    while (s.draft.picks.length < seq.length) {
      let t = seq[s.draft.picks.length];
      let free = s.players.filter(
        (p) => !s.draft.picks.some((x) => x.player === p.id),
      );
      for (let p of free) {
        assert.equal(canComplete(s, t, p.id), oldCanComplete(s, t, p.id));
        checks++;
      }
      let ok = free.filter((p) => canComplete(s, t, p.id));
      let p = (ok.length ? ok : free)[
        Math.floor(Math.random() * (ok.length || free.length))
      ];
      s.draft.picks.push({ team: t, player: p.id });
    }
  }
  assert.ok(checks > 10000);
});

test("draft: administrator can force a pick only with the override flag", () => {
  let s = initial();
  s.players = Array.from({ length: 24 }, (_, i) => ({
    id: "p" + i,
    name: "P" + i,
    country: "AUS",
    role: i < 20 ? "Batter" : "Bowler",
  }));
  act(s, { type: "startDraft" });
  // team 1 takes batters only; by its last pick it must take a bowler
  let picks = 0;
  const pick = (t, id, actor = manager(t), extra = {}) =>
    act(s, { type: "pick", team: t, player: id, ...extra }, actor);
  for (let t of order(s).slice(0, 23)) {
    let free = s.players.filter(
      (p) => !s.draft.picks.some((x) => x.player === p.id),
    );
    let p =
      free.find((p) => p.role === "Batter" && canComplete(s, t, p.id)) ||
      free.find((p) => canComplete(s, t, p.id));
    pick(t, p.id);
    picks++;
  }
  let t = order(s)[23],
    free = s.players.filter(
      (p) => !s.draft.picks.some((x) => x.player === p.id),
    );
  assert.equal(free.length, 1);
  if (!canComplete(s, t, free[0].id)) {
    assert.throws(() => pick(t, free[0].id), /legal lineup/);
    assert.throws(() => pick(t, free[0].id, admin), /Override/);
    pick(t, free[0].id, admin, { force: true });
    assert.match(s.activity[0].message, /administrator override/);
  }
  assert.equal(picks, 23);
});

test("late lineups: managers locked out, administrator can enter until the Test opens", () => {
  let s = drafted();
  let deadline = "2026-12-09T02:20:00.000Z",
    after = Date.parse(deadline) + 60000;
  act(s, {
    type: "matchSettings",
    match: 1,
    name: "Test 1",
    start: "2026-12-09",
    end: "2026-12-13",
    deadline,
  });
  for (let t = 1; t <= 3; t++)
    act(s, { type: "lineup", team: t, match: 1, ids: four(s, t) }, manager(t), Date.parse(deadline) - 60000);
  assert.throws(
    () =>
      act(
        s,
        { type: "lineup", team: 4, match: 1, ids: four(s, 4) },
        manager(4),
        after,
      ),
    /deadline passed/,
  );
  // Test 1 has no earlier lineup to reuse, so it cannot open yet
  assert.throws(
    () => act(s, { type: "openMatch", match: 1 }, admin, after),
    /No lineup for Mitch/,
  );
  act(s, { type: "lineup", team: 4, match: 1, ids: four(s, 4) }, admin, after);
  assert.match(s.activity[0].message, /entered by administrator after/);
  act(s, { type: "openMatch", match: 1 }, admin, after);
  assert.throws(
    () =>
      act(
        s,
        { type: "lineup", team: 4, match: 1, ids: four(s, 4) },
        admin,
        after,
      ),
    /Test has started/,
  );
});

test("late lineups: a team without a lineup keeps its previous one", () => {
  let s = drafted();
  playRound(s, 1);
  for (let t = 1; t <= 3; t++)
    act(
      s,
      { type: "lineup", team: t, match: 2, ids: four(s, t, 1) },
      manager(t),
    );
  act(s, { type: "openMatch", match: 2 });
  assert.deepEqual(s.matches[1].lineups[4], s.matches[0].lineups[4]);
  assert.match(
    s.activity[0].message,
    /carried forward for Mitch/,
  );
});

test("reopen: finalised Test can be corrected; finals pairings are frozen", () => {
  let s = drafted();
  playRound(s, 1);
  let id = s.matches[0].lineups[1][0];
  assert.throws(() =>
    act(s, { type: "stats", match: 1, player: id, values: Array(14).fill(0) }),
  );
  act(s, { type: "reopenMatch", match: 1 });
  assert.equal(s.matches[0].status, "live");
  act(s, { type: "stats", match: 1, player: id, values: Array(14).fill(0) });
  act(s, { type: "finalise", match: 1 });
  playRound(s, 2);
  playRound(s, 3);
  let pairs = fixtures(s, 4);
  for (let t = 1; t <= 4; t++)
    act(s, { type: "lineup", team: t, match: 4, ids: four(s, t) }, manager(t));
  act(s, { type: "openMatch", match: 4 });
  assert.deepEqual(s.matches[3].pairs, pairs);
  assert.throws(
    () => act(s, { type: "reopenMatch", match: 2 }),
    /finals have started/,
  );
  assert.throws(
    () => act(s, { type: "reopenMatch", match: 4 }),
    /Only finalised/,
  );
  assert.throws(
    () => apply(s, manager(1), { type: "reopenMatch", match: 1 }),
    /Administrator only/,
  );
});

const card = (extra = {}) => ({
  data: {
    scorecard: [
      {
        inning: "Australia Inning 1",
        batting: [
          {
            batsman: { name: "Bat A" },
            r: 40,
            dismissal: "hit wicket",
            bowler: { name: "Bowl B" },
          },
          {
            batsman: { name: "Bat C" },
            r: 12,
            dismissal: "catch",
            bowler: { name: "Bowl B" },
          },
          { batsman: { name: "Bat D" }, r: 3, dismissal: "run out" },
        ],
        bowling: [{ bowler: { name: "Bowl B" }, w: 2 }],
        catching: [
          { catcher: { name: "sub (Reserve Fielder)" }, catch: 1 },
          { catcher: { name: "Keeper K" }, runout: 1 },
        ],
        ...extra,
      },
    ],
  },
});
const pool = ["Bat A", "Bowl B", "Bat C", "Bat D", "Keeper K"].map(
  (name, i) => ({
    id: "q" + i,
    name,
  }),
);

test("scorecard: hit wicket counts, unmatched substitutes warned, run-out fielder flagged", () => {
  let r = parseScorecard(card(), pool);
  assert.equal(r.stats.q1[1], 1); // hit wicket = unassisted wicket
  assert.equal(r.stats.q1[2], 1); // caught = assisted wicket
  assert.deepEqual(r.blocking, []);
  assert.deepEqual(Object.keys(r.flagged), ["q4"]);
  assert.ok(r.warnings.some((w) => /Reserve Fielder/.test(w)));
  let broken = parseScorecard(card({ inning: "Mystery" }), pool);
  assert.equal(broken.blocking.length, 1);
});

test("publish: clean records applied with confirmation, flagged players untouched, manual fields kept", () => {
  let s = drafted();
  let m = s.matches[0];
  s.players.push(
    ...pool.map((p) => ({ ...p, country: "AUS", role: "Batter" })),
  );
  m.status = "live";
  // administrator corrected one field (first-innings runs) for Bat A before the API pull
  m.stats.q0 = Array(14).fill(0);
  act(s, {
    type: "stats",
    match: 1,
    player: "q0",
    values: [45, ...Array(13).fill(0)],
  });
  assert.deepEqual(m.overrides.q0, [0]);
  m.stats.q4 = [7, ...Array(13).fill(0)];
  m.review = parseScorecard(card(), s.players);
  assert.throws(
    () => act(s, { type: "publishReview", match: 1 }),
    /Publish clean records/,
  );
  act(s, { type: "publishReview", match: 1, accept: true });
  assert.equal(m.stats.q0[0], 45); // manual field kept
  assert.equal(m.stats.q1[1], 1); // API fields applied
  // v0.2.21: the run-out fielder is no longer withheld, but this card shows fewer
  // runs than already published (7 -> 0), so his record is held for review
  assert.equal(m.stats.q4[0], 7);
  assert.match(m.unresolved.q4[0], /lower than published/);
  assert.match(m.lastUpdate.message, /1 with lower figures held/);
  // structural problems still block
  m.review = parseScorecard(card({ inning: "Mystery" }), s.players);
  assert.throws(
    () => act(s, { type: "publishReview", match: 1, accept: true }),
    /structure/,
  );
});

test("per-Test update times override the default schedule", () => {
  let s = initial();
  act(s, {
    type: "matchSettings",
    match: 1,
    name: "Test 1 – Perth",
    start: "2026-12-09",
    end: "2026-12-13",
    deadline: "2026-12-09T02:20:00.000Z",
    apiId: "x",
    auto: true,
    slots: ["21:30", "17:00"],
  });
  assert.deepEqual(s.matches[0].slots, ["17:00", "21:30"]);
  assert.equal(due(s, new Date("2026-12-09T02:00:00Z")).length, 0); // 13:00 default skipped
  assert.equal(due(s, new Date("2026-12-09T10:30:00Z")).length, 1); // 21:30 Melbourne
  assert.throws(() =>
    act(s, {
      type: "matchSettings",
      match: 1,
      name: "T",
      slots: ["25:00", "1"],
    }),
  );
  act(s, { type: "matchSettings", match: 1, name: "T", slots: [] });
  assert.equal(s.matches[0].slots, undefined);
});

// ---- Worker-level tests ----
function setup(extraEnv = {}) {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(new URL("../schema.sql", import.meta.url), "utf8"));
  let log = [];
  const DB = {
    prepare(sql) {
      log.push(sql);
      return {
        bind(...args) {
          return {
            async run() {
              return {
                meta: { changes: Number(db.prepare(sql).run(...args).changes) },
              };
            },
            async first() {
              return db.prepare(sql).get(...args);
            },
          };
        },
        async first() {
          return db.prepare(sql).get();
        },
      };
    },
  };
  const env = {
    DB,
    SESSION_SECRET: "test-secret-long-enough-not-for-production",
    ADMIN_PASSWORD: "test-administrator-password",
    ...extraEnv,
  };
  async function call(path, data, token, ip = "198.51.100.1", raw) {
    let r = await worker.fetch(
      new Request("https://example.test/api/" + path, {
        method: data || raw ? "POST" : "GET",
        headers: {
          "Content-Type": "application/json",
          "CF-Connecting-IP": ip,
          ...(token ? { Authorization: "Bearer " + token } : {}),
        },
        ...(raw ? { body: raw } : data ? { body: JSON.stringify(data) } : {}),
      }),
      env,
    );
    return { status: r.status, ...(await r.json()) };
  }
  const adminToken = async () =>
    (await call("login", { account: "admin", password: env.ADMIN_PASSWORD }))
      .token;
  return { db, env, log, call, adminToken };
}

test("rate limit: only failures count, and only per address", async () => {
  let { call, adminToken } = setup();
  for (let i = 0; i < 15; i++) assert.ok(await adminToken()); // successes never lock
  for (let i = 0; i < 10; i++)
    assert.equal(
      (
        await call(
          "login",
          { account: "admin", password: "wrong" },
          null,
          "203.0.113.9",
        )
      ).status,
      401,
    );
  assert.equal(
    (
      await call(
        "login",
        { account: "admin", password: "wrong" },
        null,
        "203.0.113.9",
      )
    ).status,
    429,
  );
  // the real administrator on another network is unaffected
  assert.equal(
    (
      await call(
        "login",
        { account: "admin", password: "test-administrator-password" },
        null,
        "198.51.100.7",
      )
    ).status,
    200,
  );
});

test("password pepper: adding PASSWORD_PEPPER keeps old passwords, then SESSION_SECRET can rotate", async () => {
  let t = setup();
  let a = await t.adminToken();
  let inv = await t.call("invite", { team: 1 }, a);
  let pending = await t.call("invite", { team: 2 }, a);
  assert.equal(
    (
      await t.call("register", {
        team: 1,
        invite: inv.invite,
        password: "a-long-test-password",
      })
    ).status,
    200,
  );
  t.env.PASSWORD_PEPPER = "a-separate-password-pepper-of-32-plus-chars";
  // invitation issued before the pepper existed still works
  assert.equal(
    (
      await t.call("register", {
        team: 2,
        invite: pending.invite,
        password: "second-long-password",
      })
    ).status,
    200,
  );
  // first login after adding the pepper upgrades the stored hash
  assert.equal(
    (await t.call("login", { account: 1, password: "a-long-test-password" }))
      .status,
    200,
  );
  t.env.SESSION_SECRET = "a-completely-new-session-secret-value-1234";
  assert.equal(
    (await t.call("login", { account: 1, password: "a-long-test-password" }))
      .status,
    200,
  );
  assert.equal(
    (await t.call("login", { account: 2, password: "second-long-password" }))
      .status,
    200,
  );
  assert.equal(
    (await t.call("login", { account: 1, password: "wrong-password-123456" }))
      .status,
    401,
  );
  t.env.PASSWORD_PEPPER = "short";
  assert.equal(
    (await t.call("login", { account: 1, password: "a-long-test-password" }))
      .status,
    503,
  );
});

test("backup: administrator export and restore round trip; managers refused; bad files rejected", async () => {
  let t = setup();
  let a = await t.adminToken();
  await t.call(
    "action",
    {
      type: "settings",
      title: "Before backup",
      squadSize: 6,
      order: [1, 2, 3, 4],
      mode: "snake",
      names: ["A", "B", "C", "D"],
    },
    a,
  );
  let backup = await t.call("export", null, a);
  assert.equal(backup.format, "fsbciccc-backup-v1");
  await t.call(
    "action",
    {
      type: "settings",
      title: "Changed later",
      squadSize: 7,
      order: [4, 3, 2, 1],
      mode: "snake",
      names: ["A", "B", "C", "D"],
    },
    a,
  );
  delete backup.status;
  let restored = await t.call("restore", { backup }, a);
  assert.equal(restored.status, 200);
  assert.equal(restored.state.title, "Before backup");
  assert.equal(restored.state.squadSize, 6);
  assert.match(restored.state.activity[0].message, /Restored backup/);
  let inv = await t.call("invite", { team: 1 }, a);
  let m = await t.call("register", {
    team: 1,
    invite: inv.invite,
    password: "a-long-test-password",
  });
  assert.equal((await t.call("export", null, m.token)).status, 403);
  assert.equal((await t.call("restore", { backup }, m.token)).status, 403);
  assert.equal(
    (
      await t.call(
        "restore",
        { backup: { format: "fsbciccc-backup-v1", state: { title: "x" } } },
        a,
      )
    ).status,
    400,
  );
});

test("errors: bad input is 400, unexpected faults are 500 without internals; reads do not write", async () => {
  let t = setup();
  let a = await t.adminToken();
  assert.equal(
    (await t.call("action", null, a, undefined, "{not json")).status,
    400,
  );
  assert.equal((await t.call("action", { type: "nonsense" }, a)).status, 400);
  t.log.length = 0;
  await t.call("state", null, a);
  await t.call("state", null, a);
  assert.ok(!t.log.some((q) => /^\s*(INSERT|UPDATE)/i.test(q)));
  t.db.exec("DROP TABLE competition");
  let r = await t.call("state", null, a);
  assert.equal(r.status, 500);
  assert.ok(!/competition|SQL/i.test(r.error));
});

test("scheduler: one failing Test does not stop the next", async () => {
  let t = setup({ CRICAPI_KEY: "test-key" });
  let s = initial();
  s.players = [
    { id: "x", name: "Bat A", country: "AUS", role: "Batter", apiId: "" },
  ];
  for (let [i, m] of s.matches.slice(0, 2).entries())
    Object.assign(m, {
      auto: true,
      start: "2026-12-09",
      end: "2026-12-13",
      apiId: "match-" + i,
    });
  t.db
    .prepare("INSERT INTO competition(id,version,data) VALUES(1,0,?)")
    .run(JSON.stringify(s));
  let realFetch = globalThis.fetch;
  globalThis.fetch = async (u) => {
    if (String(u).includes("match-0")) throw Error("network down");
    return new Response(
      JSON.stringify({
        status: "success",
        data: { scorecard: card().data.scorecard },
      }),
    );
  };
  try {
    await worker.scheduled(
      { scheduledTime: Date.parse("2026-12-09T02:05:00Z") },
      t.env,
      {},
    );
  } finally {
    globalThis.fetch = realFetch;
  }
  let saved = JSON.parse(
    t.db.prepare("SELECT data FROM competition").get().data,
  );
  assert.equal(saved.matches[0].lastUpdate.status, "failed");
  assert.equal(saved.matches[1].lastUpdate.status, "awaiting review");
});
