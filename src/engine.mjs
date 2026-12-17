export const labels = [
  "Runs",
  "Unassisted wickets",
  "Assisted wickets",
  "Catches",
  "Stumpings",
  "Unassisted run-outs",
  "Assisted run-outs",
];
export const roles = {
  Batter: ["B"],
  Bowler: ["W"],
  "All-rounder": ["B", "W"],
  "All-rounder / Batter": ["B"],
  "All-rounder / Bowler": ["W"],
  "Wicket-keeper / Batter": ["B"],
};
export const empty = () => Array(14).fill(0);
export const score = (stats, weights) =>
  (stats || empty()).reduce((a, n, i) => a + n * weights[i % 7], 0);
// Participation is independent of the fantasy score. A batting/bowling record
// is provisional evidence; only a human-confirmed status is official.
export const appearanceLabels = { unknown:"Unconfirmed", inferred:"Played (inferred)", played:"Played (confirmed)", substitute:"Substitute fielder", "not-played":"Did not play" };
export const appearanceStatus = (m,id) => m.appearanceOverrides?.[id] ?? m.appearances?.[id] ?? "unknown";
export const availabilityLabels = { available: "Available", doubtful: "Doubtful", injured: "Injured", withdrawn: "Withdrawn", unavailable: "Unavailable", announced: "Selection announced", confirmed: "Confirmed in XI" };
// Earlier published Test only; never count an upcoming Test or its pending review.
export function previousTest(s, matchId) {
  return s.matches.filter(m => m.id < matchId && m.status === "final").sort((a,b) => b.id-a.id)[0] ?? null;
}
export function previousTestPoints(s, matchId, id) {
  const m = previousTest(s, matchId);
  return m && Object.hasOwn(m.stats,id) ? score(m.stats[id],s.weights) : null;
}
export function previousLineup(s, matchId, teamId) {
  const m = previousTest(s, matchId);
  if (!m) return { match: null, ids: [], valid: false };
  const ids = [...(m.lineups[teamId] || [])], owned = new Set(squad(s,teamId).map(p=>p.id));
  const eligible = ids.filter(id => owned.has(id) && (!activeLoan(s,id) || activeLoan(s,id).loanMatch === matchId));
  return {match:m, ids:eligible, valid:legal(s,eligible)};
}
export const nowISO = () => new Date().toISOString();
// Errors caused by the request (bad input, rule breach) rather than a server fault.
export class UserError extends Error {}
const assert = (condition, message) => {
  if (!condition) throw new UserError(message);
};
const text = (x, max = 100) => {
  assert(
    typeof x === "string" && x.trim() && x.trim().length <= max,
    "Invalid text",
  );
  return x.trim();
};
// Permissions are read from the current competition, never from a manager token.
export const commissionerPermissions = {
  draft: "Open, pause and undo draft picks; manage soft timer",
  tests: "Open and finalise Tests; reopen results",
  scoring: "Fetch, review and correct player statistics",
  players: "Add and edit players; import latest Test XIs and career statistics",
  deadlines: "Adjust future selection deadlines",
  backup: "Download backup when no private selections or trades exist",
};
export function grants(s, actor) {
  if (actor.role !== "manager") return [];
  const list = s.commissioners?.[actor.team];
  return Array.isArray(list) ? list.filter(p => Object.hasOwn(commissionerPermissions, p)) : [];
}
export const permitted = (s, actor, permission) => actor.role === "admin" || grants(s, actor).includes(permission);
export const actorLabel = actor => actor.role === "admin" ? "Administrator" : (["Ben", "Rodney", "Matt", "Mitch"][actor.team - 1] || "Manager");
export function recordActivity(s, actor, message, now = Date.now()) {
  s.activity.unshift({ at: new Date(now).toISOString(), message, actor: actorLabel(actor) });
  s.activity = s.activity.slice(0, 100);
}
// A complete backup cannot expose another manager's confidential data.
export function backupAllowed(s, actor, now = Date.now()) {
  return actor.role === "admin" || (permitted(s, actor, "backup") &&
    !s.matches.some(m => !locked(m, now) && Object.keys(m.lineups).some(id => Number(id) !== actor.team)) &&
    !(s.trades || []).some(tr => !["accepted", "returned", "reversed"].includes(tr.status) && tr.from !== actor.team && tr.to !== actor.team));
}
export function initial() {
  return {
    title: "Australia v New Zealand · 2026–27",
    teams: [
      "Ben",
      "Rodney",
      "Matt",
      "Mitch",
    ].map((name, i) => ({
      id: i + 1,
      name,
      color: ["#4177cf", "#dc812c", "#d6a927", "#d54c49"][i],
    })),
    weights: [1, 20, 15, 5, 5, 10, 5],
    squadSize: 6,
    players: [],
    draft: { status: "setup", order: [1, 2, 3, 4], mode: "snake", picks: [], timer: { seconds: 120, deadline: null, remaining: null } },
    matches: Array.from({ length: 4 }, (_, i) => ({
      id: i + 1,
      name: `Test ${i + 1}`,
      start: "",
      end: "",
      deadline: "",
      apiId: "",
      auto: false,
      status: "pending",
      lineups: {},
      stats: {},
      overrides: {},
      appearances: {},
      appearanceOverrides: {},
      review: null,
      lastUpdate: null,
      attempts: {},
    })),
    slots: ["13:00", "18:30"],
    activity: [],
  };
}
export function order(s) {
  return Array.from({ length: s.squadSize }, (_, i) =>
    s.draft.mode === "snake" && i % 2
      ? [...s.draft.order].reverse()
      : s.draft.order,
  ).flat();
}
// Current squad. During the draft it comes from the picks; once the draft is complete,
// s.owner (player id -> team) records ownership so swaps and trades can change it.
const pickIndex = (s, id) => {
  let i = s.draft.picks.findIndex((p) => p.player === id);
  return i < 0 ? Infinity : i;
};
export const squad = (s, t) =>
  s.owner
    ? s.players
        .filter((p) => s.owner[p.id] === t)
        .sort(
          (a, b) =>
            pickIndex(s, a.id) - pickIndex(s, b.id) ||
            a.name.localeCompare(b.name),
        )
    : s.draft.picks
        .filter((p) => p.team === t)
        .map((p) => s.players.find((x) => x.id === p.player))
        .filter(Boolean);
export const ownersFromPicks = (s) =>
  Object.fromEntries(s.draft.picks.map((p) => [p.player, p.team]));
// Current fantasy ownership is distinct from the saved lineup for a specific Test.
// Older Tests do not store complete historical bench ownership, so do not infer it
// from current squads. Never reveal selection status before the Test opens.
export function currentFantasyTeam(s, id) {
  const owner = s.owner ? s.owner[id] : s.draft.picks.find(p => p.player === id)?.team;
  return s.teams.some(t => t.id === owner) ? owner : null;
}
export function fantasySelection(s, m, id, now = Date.now()) {
  if (!m || !["live", "final"].includes(m.status) || !locked(m, now)) return {status:"unreleased", team:null};
  const selected = s.teams.find(t => (m.lineups[t.id] || []).includes(id));
  return selected ? {status:"selected", team:selected.id} : {status:"not-selected", team:null};
}
// Undrafted players nobody currently owns.
export const freeAgents = (s) =>
  s.owner ? s.players.filter((p) => !s.owner[p.id]) : [];
// Active one-Test trade involving this player, if any.
export const activeLoan = (s, id) =>
  (s.trades || []).find(
    (tr) =>
      tr.loan &&
      tr.status === "accepted" &&
      (tr.give.includes(id) || tr.get.includes(id)),
  );
// The Test that a one-Test trade covers: the next Test not yet finalised.
export const nextTest = (s) => s.matches.find((m) => m.status !== "final");
// Swaps and trades are closed from a Test's selection deadline until it is finalised.
export function tradingStatus(s, now = Date.now()) {
  if (s.draft.status !== "complete")
    return { open: false, reason: "Available once the draft is complete" };
  let m = s.matches.find(
    (m) => m.status === "live" || (m.status === "pending" && locked(m, now)),
  );
  if (m)
    return {
      open: false,
      reason: `Closed: ${m.name} selections are locked until it is finalised`,
    };
  if (!nextTest(s)) return { open: false, reason: "The series is complete" };
  return { open: true, reason: "Open until the next selection deadline" };
}
// Can this set of players field at least one legal four?
export function canField(s, ids) {
  for (let a = 0; a < ids.length; a++)
    for (let b = a + 1; b < ids.length; b++)
      for (let c = b + 1; c < ids.length; c++)
        for (let d = c + 1; d < ids.length; d++)
          if (legal(s, [ids[a], ids[b], ids[c], ids[d]])) return true;
  return false;
}
export function legal(s, ids) {
  if (!Array.isArray(ids) || ids.length !== 4 || new Set(ids).size !== 4)
    return false;
  let p = ids.map((id) => s.players.find((x) => x.id === id));
  if (p.some((x) => !x)) return false;
  for (let mask = 0; mask < 16; mask++) {
    let b = 0,
      w = 0,
      ok = true;
    for (let i = 0; i < 4; i++) {
      let r = mask & (1 << i) ? "B" : "W";
      if (!roles[p[i].role]?.includes(r)) {
        ok = false;
        break;
      }
      r === "B" ? b++ : w++;
    }
    if (ok && b >= 2 && w >= 1) return true;
  }
  return false;
}
// Role class of a player: "B" batting only, "W" bowling only, "X" either.
const roleClass = (p) => {
  let r = roles[p?.role] || [];
  return r.length === 2 ? "X" : r[0] || null;
};
const countClasses = (list) => {
  let c = { B: 0, W: 0, X: 0 };
  for (let p of list) {
    let k = roleClass(p);
    if (k) c[k]++;
  }
  return c;
};
// Can this team still end up with a legal four from its squad plus remaining picks?
// Exact and constant-time: try every mix of batting-only, bowling-only and flexible players.
export function canComplete(s, team, chosen) {
  let taken = new Set(s.draft.picks.map((x) => x.player));
  let mine = [...squad(s, team), s.players.find((p) => p.id === chosen)];
  if (mine.some((p) => !p)) return false;
  let slots = s.squadSize - mine.length;
  if (slots < 0) return false;
  let have = countClasses(mine),
    pool = countClasses(
      s.players.filter((p) => !taken.has(p.id) && p.id !== chosen),
    );
  for (let b = 0; b <= 4; b++)
    for (let w = 0; w <= 4 - b; w++) {
      let x = 4 - b - w;
      // a legal four needs 2+ batters and 1+ bowler once flexible players are placed
      if (Math.max(0, 2 - b) + Math.max(0, 1 - w) > x) continue;
      let need = { B: b, W: w, X: x },
        extra = 0,
        ok = true;
      for (let k of ["B", "W", "X"]) {
        let short = Math.max(0, need[k] - have[k]);
        if (short > pool[k]) ok = false;
        extra += short;
      }
      if (ok && extra <= slots) return true;
    }
  return false;
}
export const locked = (m, now = Date.now()) =>
  m.status !== "pending" || (m.deadline && Date.parse(m.deadline) <= now);
// Automatic opening is a one-way transition, with no lineup carry-forward or
// score publication. Only the Worker calls this after a verified provider pull.
export function autoOpenTest(s, m, evidence, now = Date.now()) {
  if (m.status !== "pending") return null;
  const hold = message => ({at:new Date(now).toISOString(), outcome:"held", message});
  if (evidence?.matchId !== m.apiId || evidence?.started !== true || !m.apiId)
    return hold("Provider has not explicitly confirmed the configured Test started.");
  const day = melbourneClock(new Date(now)).day;
  if (!m.start || !m.end || day < m.start || day > m.end)
    return hold("Outside the configured Melbourne Test dates.");
  if (!m.deadline || !locked(m, now))
    return hold("Selection deadline not reached or not configured.");
  if (s.draft.status !== "complete") return hold("Draft incomplete.");
  if (s.matches.some(x => x.id < m.id && x.status !== "final") ||
      s.matches.some(x => x.id !== m.id && x.status === "live"))
    return hold("Finalise the earlier Test before automatic opening.");
  const missing = s.teams.filter(t => !legal(s,m.lineups[t.id]) ||
    m.lineups[t.id].some(id => !squad(s,t.id).some(p => p.id === id) ||
      (activeLoan(s,id) && activeLoan(s,id).loanMatch !== m.id)));
  if (missing.length) return hold("Saved eligible lineups needed: " + missing.map(t => t.name).join(", ") + ". Use manual controls if a previous lineup needs carrying forward.");
  if (m.id === 4) m.pairs = fixtures(s,4);
  m.status = "live";
  s.activity.unshift({at:new Date(now).toISOString(),actor:"Automatic update",message:`Test ${m.id} opened after provider confirmed play; saved lineups locked`});
  s.activity = s.activity.slice(0,100);
  return {at:new Date(now).toISOString(),outcome:"opened",message:"Provider confirmed play; all four saved lineups locked. Existing scores now visible; new API scores still need review."};
}
export function melbourneClock(date) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone:"Australia/Melbourne",year:"numeric",month:"2-digit",day:"2-digit",
    hour:"2-digit",minute:"2-digit",hourCycle:"h23"
  }).formatToParts(date).map(p => [p.type,p.value]));
  return {day:`${parts.year}-${parts.month}-${parts.day}`,minute:Number(parts.hour)*60+Number(parts.minute)};
}
// Display-only schedule information; no provider calls or changes to the match.
export function scheduleDiagnostics(s,m,now=Date.now()) {
  const {day,minute}=melbourneClock(new Date(now));
  const today=m.start && m.end && day>=m.start && day<=m.end;
  const reason=m.status==="final"?"Test finalised":!m.auto?"Scheduled fetching disabled":!m.apiId?"No provider match ID":!m.start||!m.end?"Test dates not configured":day<m.start?"Test dates have not started":day>m.end?"Test dates have ended":"Scheduled fetching active";
  const enabled=m.auto && m.status!=="final" && !!m.apiId && !!today;
  const slots=(m.slots || s.slots).map(slot=>{
    const [h,min]=slot.split(":").map(Number), delta=minute-h*60-min;
    const entry=m.attempts?.[`${day} ${slot}`];
    let status=entry;
    if(entry==="started") status="Started — check last fetch";
    else if(entry==="failed") status=enabled&&delta>=0&&delta<30?"Failed — retry eligible":"Failed — retry window closed";
    else if(entry==="failed after retry") status="Failed after retry";
    else if(entry==="staged") status="Retrieved / staged";
    else if(!entry) status=!enabled?"Not scheduled today":delta<0?"Upcoming":delta<30?"Due — waiting for cron":"Missed / no attempt recorded";
    return {slot,status};
  });
  return {day,reason,slots};
}
// Individual series points, independent of fantasy lineup selection or ownership.
// Only committed scores from opened/finalised Tests count; null means no record.
export function playerSeriesPoints(s, id) {
  let total = null;
  for (const m of s.matches) {
    if (!["live", "final"].includes(m.status) || !Object.hasOwn(m.stats, id)) continue;
    total = (total ?? 0) + score(m.stats[id], s.weights);
  }
  return total;
}
export const teamScore = (s, m, t) =>
  (m.lineups[t] || []).reduce(
    (sum, id) => sum + score(m.stats[id], s.weights),
    0,
  );
// Official by default; provisional results are opt-in and never seed finals.
export function ladder(s, includeLive = false) {
  let rows = s.teams.map((t) => ({
    ...t,
    w: 0,
    l: 0,
    d: 0,
    for: 0,
    against: 0,
    points: 0,
    pct: 0,
  }));
  for (let m of s.matches.slice(0, 3)) {
    if (m.status !== "final" && !(includeLive && m.status === "live")) continue;
    for (let [a, b] of fixtures(s, m.id)) {
      // An opened fixture without any recorded selected-player score has not
      // started scoring yet. Do not award a provisional 0–0 draw prematurely.
      if (m.status === "live" && ![a,b].some(id => (m.lineups[id] || []).some(p => Object.hasOwn(m.stats, p)))) continue;
      let x = rows.find((t) => t.id === a),
        y = rows.find((t) => t.id === b),
        u = teamScore(s, m, a),
        v = teamScore(s, m, b);
      x.for += u;
      x.against += v;
      y.for += v;
      y.against += u;
      if (u > v) {
        x.w++;
        y.l++;
      } else if (v > u) {
        y.w++;
        x.l++;
      } else {
        x.d++;
        y.d++;
      }
    }
  }
  for (let r of rows) {
    r.points = 2 * r.w + r.d;
    r.pct = r.against ? (100 * r.for) / r.against : r.for ? Infinity : 0;
  }
  return rows.sort(
    (a, b) =>
      b.points - a.points ||
      (b.pct === a.pct ? 0 : b.pct > a.pct ? 1 : -1) ||
      a.id - b.id,
  );
}
// Stable comparison against the official ladder, not an earlier browser refresh.
export function ladderSnapshot(s) {
  const official = ladder(s), live = ladder(s, true);
  const rounds = s.matches.slice(0, 3);
  const liveRounds = rounds.filter(m => m.status === "live");
  const hasOfficial = rounds.some(m => m.status === "final");
  const ranks = new Map(official.map((t,i) => [t.id,i+1]));
  const timestamps = rounds.filter(m => m.status === "live" || m.status === "final")
    .map(m => m.lastScorePublishedAt || (m.lastUpdate?.status === "published" && !/^0 players published/.test(m.lastUpdate.message || "") ? m.lastUpdate.at : null))
    .filter(t => typeof t === "string" && Number.isFinite(Date.parse(t)))
    .sort((a,b) => Date.parse(b)-Date.parse(a));
  const project = (rows, provisional) => rows.map(({id,w,l,d,for:pf,against,points,pct},i) => ({
    id,rank:i+1,played:w+l+d,w,l,d,for:pf,against,points,
    percentage:Number.isFinite(pct)?pct:null,infinitePercentage:pct===Infinity,
    movement:provisional && hasOfficial ? ranks.get(id)-(i+1) : null,
  }));
  return {official:project(official,false),live:project(live,true),
    liveRounds:liveRounds.map(m => ({id:m.id,name:m.name})),hasOfficial,
    lastScorePublishedAt:timestamps[0] || null};
}
export function fixtures(s, id) {
  if (id === 1)
    return [
      [1, 2],
      [3, 4],
    ];
  if (id === 2)
    return [
      [1, 3],
      [2, 4],
    ];
  if (id === 3)
    return [
      [1, 4],
      [2, 3],
    ];
  let finals = s.matches.find((m) => m.id === 4);
  if (finals?.pairs) return finals.pairs;
  if (!s.matches.slice(0, 3).every((m) => m.status === "final")) return [];
  let r = ladder(s);
  return [
    [r[0].id, r[1].id],
    [r[2].id, r[3].id],
  ];
}
export const validSlots = (a) =>
  Array.isArray(a) &&
  [2, 3].includes(a.length) &&
  new Set(a).size === a.length &&
  a.every((x) => typeof x === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(x));
// Manual override: true (legacy, whole record) or a list of protected field indexes.
export const overrideFields = (o) =>
  o === true
    ? Array.from({ length: 14 }, (_, i) => i)
    : Array.isArray(o)
      ? o
      : [];
const validStats = (a) =>
  Array.isArray(a) &&
  a.length === 14 &&
  a.every((n) => Number.isSafeInteger(n) && n >= 0 && n <= 2000);
// Spreadsheet import accepts headerless or ordered header CSV/TSV. Each record is one line.
const importKey = (p) =>
  `${p.country}:${p.name.trim().replace(/\s+/g, " ").toLowerCase()}`;
export const countries = {
  AUS: "Australia",
  NZ: "New Zealand",
  ENG: "England",
  IND: "India",
  PAK: "Pakistan",
  SA: "South Africa",
  SL: "Sri Lanka",
  WI: "West Indies",
  BAN: "Bangladesh",
  ZIM: "Zimbabwe",
  AFG: "Afghanistan",
  IRE: "Ireland",
};
const countryAliases = Object.fromEntries([
  ...Object.entries(countries).flatMap(([k, v]) => [
    [k.toLowerCase(), k],
    [v.toLowerCase(), k],
  ]),
  ["nzl", "NZ"],
  ["rsa", "SA"],
  ["zim", "ZIM"],
  ["bd", "BAN"],
]);
export const countryCode = (v) =>
  Object.hasOwn(
    countryAliases,
    String(v ?? "")
      .trim()
      .toLowerCase(),
  )
    ? countryAliases[
        String(v ?? "")
          .trim()
          .toLowerCase()
      ]
    : null;
const roleAliases = {
  bat: "Batter",
  batter: "Batter",
  batsman: "Batter",
  bowler: "Bowler",
  bowl: "Bowler",
  allrounder: "All-rounder",
  "allrounder/batter": "All-rounder / Batter",
  "allrounder/bat": "All-rounder / Batter",
  "allrounder/bowler": "All-rounder / Bowler",
  "allrounder/bowl": "All-rounder / Bowler",
  "wicketkeeper/batter": "Wicket-keeper / Batter",
  "wicketkeeper/bat": "Wicket-keeper / Batter",
  wicketkeeper: "Wicket-keeper / Batter",
  "wk/bat": "Wicket-keeper / Batter",
  "wk/batter": "Wicket-keeper / Batter",
  wk: "Wicket-keeper / Batter",
  wkbatsman: "Wicket-keeper / Batter",
  wicketkeeperbatsman: "Wicket-keeper / Batter",
  wkbatter: "Wicket-keeper / Batter",
};
function importRecord(p, line) {
  const fail = (m) => {
    throw new UserError(`Row ${line}: ${m}`);
  };
  if (
    !p ||
    typeof p.name !== "string" ||
    !p.name.trim() ||
    p.name.trim().length > 100
  )
    fail("invalid player name");
  let name = p.name.trim().replace(/\s+/g, " "),
    country =
      countryAliases[
        String(p.country ?? "")
          .trim()
          .toLowerCase()
      ],
    role =
      roleAliases[
        String(p.role ?? "")
          .toLowerCase()
          .replace(/[\s\-–—]/g, "")
      ],
    apiId = String(p.apiId ?? "").trim();
  if (
    !Object.hasOwn(
      countryAliases,
      String(p.country ?? "")
        .trim()
        .toLowerCase(),
    )
  )
    fail("country must be a recognised Test cricket nation");
  if (!Object.hasOwn(roles, role)) fail("unrecognised player role");
  if (apiId.length > 100) fail("provider ID too long");
  return { name, country, role, apiId };
}
function splitImportLine(line, delimiter) {
  let out = [],
    v = "",
    quoted = false,
    closed = false;
  for (let i = 0; i < line.length; i++) {
    let c = line[i];
    if (quoted) {
      if (c === '"') {
        if (line[i + 1] === '"') {
          v += '"';
          i++;
        } else {
          quoted = false;
          closed = true;
        }
      } else v += c;
      continue;
    }
    if (c === delimiter) {
      out.push(v.trim());
      v = "";
      closed = false;
      continue;
    }
    if (closed) {
      if (!/\s/.test(c))
        throw new UserError("unexpected text after quoted field");
      continue;
    }
    if (c === '"') {
      if (v.trim()) throw new UserError("unexpected quotation mark");
      v = "";
      quoted = true;
    } else v += c;
  }
  if (quoted) throw new UserError("unclosed quotation mark");
  out.push(v.trim());
  return out;
}
export function parsePlayerImport(raw) {
  assert(
    typeof raw === "string" && raw.length <= 100000,
    "Import must be text under 100,000 characters",
  );
  let lines = raw
    .replace(/^\uFEFF/, "")
    .split(/\r\n|\n|\r/)
    .map((v, i) => ({ v, i: i + 1 }))
    .filter((x) => x.v.trim());
  assert(lines.length, "Paste or upload at least one player");
  let delimiter = lines[0].v.includes("\t") ? "\t" : ",",
    out = [];
  for (let { v, i } of lines) {
    let cells;
    try {
      cells = splitImportLine(v, delimiter);
    } catch (e) {
      throw new UserError(`Row ${i}: ${e.message}`);
    }
    if (
      out.length === 0 &&
      i === lines[0].i &&
      ["name", "player", "player name"].includes(cells[0].toLowerCase()) &&
      cells[1]?.toLowerCase() === "country" &&
      ["role", "skill", "speciality", "specialty"].includes(
        cells[2]?.toLowerCase(),
      )
    )
      continue;
    assert(
      cells.length === 3 || cells.length === 4,
      `Row ${i}: expected Name, Country, Role and optional Provider ID`,
    );
    out.push(
      importRecord(
        { name: cells[0], country: cells[1], role: cells[2], apiId: cells[3] },
        i,
      ),
    );
  }
  assert(
    out.length > 0 && out.length <= 200,
    "Import between 1 and 200 players",
  );
  return out;
}
export function validatePlayerImport(s, rows) {
  assert(
    Array.isArray(rows) && rows.length > 0 && rows.length <= 200,
    "Import between 1 and 200 players",
  );
  let names = new Set(s.players.map(importKey)),
    ids = new Set(s.players.map((p) => p.apiId).filter(Boolean)),
    pending = [];
  for (let [i, row] of rows.entries()) {
    let p = importRecord(row, i + 1),
      key = importKey(p);
    assert(!names.has(key), `Row ${i + 1}: duplicate player ${p.name}`);
    assert(
      !p.apiId || !ids.has(p.apiId),
      `Row ${i + 1}: duplicate provider ID`,
    );
    names.add(key);
    if (p.apiId) ids.add(p.apiId);
    pending.push(p);
  }
  return pending;
}
// Portable series setup: validate everything before altering the stored competition.
export function validateSeriesImport(s, b) {
  assert(
    s.draft.status === "setup" &&
      s.matches.every((m) => m.status === "pending"),
    "Series import is locked once the draft or a Test starts",
  );
  assert(b && b.format === "fsbciccc-series-v1", "Unsupported series file");
  const title = text(b.title);
  assert(Array.isArray(b.players), "Missing player list");
  // Players already in the pool (same name and country) are kept as they are, so the
  // series file can still set up the Tests after a separate player import. Any
  // classification you have changed is kept and listed for review.
  const pool = new Map(s.players.map((p) => [importKey(p), p]));
  const fresh = [],
    existing = [],
    differences = [];
  b.players.forEach((row, i) => {
    let p = importRecord(row, i + 1),
      have = pool.get(importKey(p));
    if (!have) return fresh.push(row);
    existing.push(have.name);
    if (have.role !== p.role)
      differences.push(
        `${have.name}: keeping ${have.role} (file says ${p.role})`,
      );
  });
  const players = fresh.length ? validatePlayerImport(s, fresh) : [];
  assert(
    Array.isArray(b.matches) && b.matches.length === 4,
    "Exactly four Tests required in this release",
  );
  const realDate = (d) =>
    typeof d === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(d) &&
    Number.isFinite(Date.parse(d)) &&
    new Date(d).toISOString().slice(0, 10) === d;
  let ids = new Set(),
    prev = "";
  const matches = b.matches.map((m, i) => {
    assert(
      m &&
        realDate(m.start) &&
        realDate(m.end) &&
        m.start <= m.end &&
        (!prev || m.start > prev),
      `Test ${i + 1}: invalid or overlapping dates`,
    );
    prev = m.end;
    let deadline = String(m.deadline || "");
    assert(
      deadline &&
        Number.isFinite(Date.parse(deadline)) &&
        /(Z|[+-]\d{2}:\d{2})$/.test(deadline),
      `Test ${i + 1}: provide a deadline with timezone`,
    );
    const day = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Australia/Melbourne",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(deadline));
    assert(day <= m.start, `Test ${i + 1}: deadline after start date`);
    let apiId = String(m.apiId || "").trim();
    assert(
      apiId.length <= 100 && (!apiId || !ids.has(apiId)),
      `Test ${i + 1}: invalid or duplicate provider ID`,
    );
    if (apiId) ids.add(apiId);
    return {
      name: text(m.name),
      start: m.start,
      end: m.end,
      deadline: new Date(deadline).toISOString(),
      apiId,
      auto: false,
    };
  });
  return {
    format: "fsbciccc-series-v1",
    title,
    players,
    matches,
    existing,
    differences,
  };
}
// Checks a downloaded backup before it may replace the live competition.
export function validateBackup(b) {
  assert(
    b &&
      b.format === "fsbciccc-backup-v1" &&
      b.state &&
      typeof b.state === "object",
    "Not an FSBCICCC backup file",
  );
  let x = b.state;
  const bad = (cond, what) => assert(cond, `Backup rejected: ${what}`);
  const isObj = (o) => o && typeof o === "object" && !Array.isArray(o);
  const isText = (v, max = 100) =>
    typeof v === "string" && v.trim() && v.length <= max;
  const isTime = (v) => typeof v === "string" && Number.isFinite(Date.parse(v));
  const isDay = (v) =>
    v === "" || (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v));
  bad(isText(x.title), "series title");
  bad(Array.isArray(x.teams) && x.teams.length === 4, "teams");
  x.teams.forEach((t, i) =>
    bad(
      isObj(t) &&
        t.id === i + 1 &&
        isText(t.name) &&
        /^#[0-9a-f]{6}$/i.test(t.color),
      `team ${i + 1}`,
    ),
  );
  bad(
    new Set(x.teams.map((t) => t.name)).size === 4,
    "team names must be unique",
  );
  bad(
    Array.isArray(x.weights) &&
      x.weights.length === 7 &&
      x.weights.every((n) => Number.isSafeInteger(n) && n >= 0 && n <= 1000),
    "scoring weights",
  );
  bad([6, 7].includes(x.squadSize), "squad size");
  bad(validSlots(x.slots), "update times");
  bad(Array.isArray(x.activity) && x.activity.length <= 100, "activity log");
  bad(Array.isArray(x.players) && x.players.length <= 400, "player list");
  let ids = new Set();
  for (let p of x.players) {
    bad(
      isObj(p) &&
        isText(p.id) &&
        !ids.has(p.id) &&
        isText(p.name) &&
        Object.hasOwn(countries, p.country) &&
        Object.hasOwn(roles, p.role) &&
        (p.apiId === undefined ||
          (typeof p.apiId === "string" && p.apiId.length <= 100)),
      `player ${p?.name || p?.id || "?"}`,
    );
    if (p.aliases !== undefined) validateAliases(p.aliases);
    if (p.career !== undefined) validateCareerRecord(p.career);
    ids.add(p.id);
  }
  if (x.lastTestXI !== undefined) {
    bad(isObj(x.lastTestXI), "last Test XI records");
    const rows = Object.values(x.lastTestXI);
    if (rows.length) validateLastTestXI(rows);
    bad(
      Object.entries(x.lastTestXI).every(([k, r]) => k === r.country),
      "last Test XI country keys",
    );
  }
  if (x.shortlists !== undefined) {
    bad(isObj(x.shortlists), "shortlists");
    for (const [k, list] of Object.entries(x.shortlists))
      bad(
        ["1", "2", "3", "4"].includes(k) &&
          Array.isArray(list) &&
          list.length <= ids.size &&
          new Set(list).size === list.length &&
          list.every((id) => ids.has(id)),
        "shortlist entries",
      );
  }
  let d = x.draft;
  bad(
    isObj(d) &&
      ["setup", "live", "paused", "complete"].includes(d.status) &&
      ["snake", "standard"].includes(d.mode) &&
      Array.isArray(d.order) &&
      d.order.length === 4 &&
      [1, 2, 3, 4].every((t) => d.order.includes(t)) &&
      Array.isArray(d.picks),
    "draft settings",
  );
  if (d.timer !== undefined) {
    const t = d.timer;
    bad(isObj(t) && draftTimerOptions.includes(t.seconds) &&
      (t.deadline === null || (Number.isSafeInteger(t.deadline) && t.deadline >= 0)) &&
      (t.remaining === null || (Number.isSafeInteger(t.remaining) && t.remaining >= 0 && t.remaining <= 3600000)) &&
      (d.status === "live" && t.seconds ? t.deadline !== null : t.deadline === null) &&
      (d.status === "paused" && t.seconds ? t.remaining !== null : t.remaining === null), "draft timer");
  }
  let seq = order(x),
    taken = new Set();
  bad(d.picks.length <= seq.length, "too many draft picks");
  d.picks.forEach((p, i) => {
    bad(
      isObj(p) &&
        p.team === seq[i] &&
        ids.has(p.player) &&
        !taken.has(p.player),
      `draft pick ${i + 1}`,
    );
    taken.add(p.player);
  });
  bad(
    (d.status === "complete") === (d.picks.length === seq.length) &&
      (d.status !== "setup" || d.picks.length === 0),
    "draft status does not match its picks",
  );
  bad(Array.isArray(x.matches) && x.matches.length === 4, "Tests");
  x.matches.forEach((m, i) => {
    let where = `Test ${i + 1}`;
    bad(
      isObj(m) &&
        m.id === i + 1 &&
        isText(m.name) &&
        ["pending", "live", "final"].includes(m.status) &&
        isDay(m.start) &&
        isDay(m.end) &&
        (m.deadline === "" || isTime(m.deadline)) &&
        typeof m.apiId === "string" &&
        typeof m.auto === "boolean" &&
        (m.slots === undefined || validSlots(m.slots)) &&
        isObj(m.lineups) &&
        isObj(m.stats) &&
        isObj(m.overrides) &&
        isObj(m.attempts) &&
        (m.unresolved === undefined || isObj(m.unresolved)),
      where,
    );
    if (m.lineupSubmittedAt !== undefined) {
      bad(isObj(m.lineupSubmittedAt), `${where} lineup submission times`);
      for (const [t,at] of Object.entries(m.lineupSubmittedAt))
        bad(Object.hasOwn(m.lineups,t) && isTime(at), `${where} lineup submission time`);
    }
    if (m.availability !== undefined) {
      bad(isObj(m.availability), `${where} availability`);
      for (const [id,r] of Object.entries(m.availability))
        bad(ids.has(id) && isObj(r) && Object.hasOwn(availabilityLabels,r.status) && typeof r.note === "string" && r.note.length <= 240 && isTime(r.at), `${where} player availability`);
    }
    // Saved lineups for Tests still open must use currently owned players;
    // locked lineups are a historical record and only need to be legal.
    for (let [t, lineup] of Object.entries(m.lineups))
      bad(
        [1, 2, 3, 4].includes(Number(t)) &&
          legal(x, lineup) &&
          (m.status !== "pending" ||
            lineup.every(
              (id) =>
                squad(x, Number(t)).some((p) => p.id === id) ||
                activeLoan(x, id),
            )),
        `${where} lineup for team ${t}`,
      );
    if (m.status !== "pending")
      bad(
        d.status === "complete" &&
          [1, 2, 3, 4].every((t) => legal(x, m.lineups[t])),
        `${where} is open but lineups are incomplete`,
      );
    for (let [id, v] of Object.entries(m.stats))
      bad(ids.has(id) && validStats(v), `${where} statistics`);
    for (let [id, o] of Object.entries(m.overrides))
      bad(
        ids.has(id) &&
          (o === true ||
            (Array.isArray(o) &&
              o.every((n) => Number.isInteger(n) && n >= 0 && n < 14))),
        `${where} manual overrides`,
      );
    for (const key of ["appearances", "appearanceOverrides"]) {
      if (m[key] !== undefined) {
        bad(isObj(m[key]), `${where} ${key}`);
        for (const [id,status] of Object.entries(m[key]))
          bad(ids.has(id) && (key === "appearances" ? ["inferred","substitute"] : ["unknown","played","substitute","not-played"]).includes(status), `${where} ${key}`);
      }
    }
    if (m.pairs !== undefined)
      bad(
        Array.isArray(m.pairs) &&
          m.pairs.length === 2 &&
          new Set(m.pairs.flat()).size === 4 &&
          m.pairs.flat().every((t) => [1, 2, 3, 4].includes(t)),
        `${where} finals pairings`,
      );
    if (m.review !== null && m.review !== undefined)
      bad(
        isObj(m.review) &&
          isObj(m.review.stats) &&
          Array.isArray(m.review.warnings),
        `${where} pending review`,
      );
  });
  if (x.owner !== undefined) {
    bad(isObj(x.owner) && d.status === "complete", "squad ownership");
    for (let [id, t] of Object.entries(x.owner))
      bad(ids.has(id) && [1, 2, 3, 4].includes(t), "squad ownership");
  }
  bad(x.trades === undefined || Array.isArray(x.trades), "trades");
  for (let tr of x.trades || [])
    bad(
      isObj(tr) &&
        isText(tr.id) &&
        [1, 2, 3, 4].includes(tr.from) &&
        [1, 2, 3, 4].includes(tr.to) &&
        tr.from !== tr.to &&
        Array.isArray(tr.give) &&
        Array.isArray(tr.get) &&
        [...tr.give, ...tr.get].every((id) => ids.has(id)) &&
        [
          "proposed",
          "accepted",
          "rejected",
          "cancelled",
          "expired",
          "returned",
          "reversed",
        ].includes(tr.status) &&
        (tr.expiresAt === undefined || isTime(tr.expiresAt)),
      "trade record",
    );
  bad(
    x.moves === undefined || (Array.isArray(x.moves) && x.moves.length <= 500),
    "swap and trade history",
  );
  bad(
    x.matches[3].status === "pending" ||
      x.matches.slice(0, 3).every((m) => m.status === "final"),
    "finals Test open before the regular season finished",
  );
  return x;
}
const teamName = (s, t) => s.teams.find((x) => x.id === t)?.name || `Team ${t}`;
const playerNames = (s, ids) =>
  ids.map((id) => s.players.find((p) => p.id === id)?.name || id).join(", ");
function recordMove(s, now, type, text) {
  s.moves ??= [];
  s.moves.unshift({ at: new Date(now).toISOString(), type, text });
  s.moves = s.moves.slice(0, 500);
}
// After ownership changes: drop saved lineups for open Tests that now contain players
// the team no longer owns, and cancel trade offers that can no longer happen.
function afterOwnership(s, teams, now) {
  let notes = [];
  for (let m of s.matches) {
    if (m.status !== "pending" || locked(m, now)) continue;
    for (let t of teams) {
      let ids = m.lineups[t];
      if (ids && !ids.every((id) => s.owner[id] === t)) {
        delete m.lineups[t];
        if (m.lineupSubmittedAt) delete m.lineupSubmittedAt[t];
        notes.push(`${teamName(s, t)}'s ${m.name} lineup cleared`);
      }
    }
  }
  for (let tr of s.trades || [])
    if (tr.status === "proposed" && tradeProblem(s, tr)) {
      tr.status = "cancelled";
      tr.note = "Players no longer available";
      tr.decidedAt = new Date(now).toISOString();
    }
  return notes;
}
// Offers lapse at the time the proposer chose (24 or 48 hours), and never later than
// the next selection deadline, when swaps and trades close.
export function expireOffers(s, now = Date.now()) {
  let n = 0;
  for (let tr of s.trades || [])
    if (
      tr.status === "proposed" &&
      tr.expiresAt &&
      Date.parse(tr.expiresAt) <= now
    ) {
      tr.status = "expired";
      tr.decidedAt = tr.expiresAt;
      n++;
    }
  return n;
}
function offerExpiry(s, choice, now) {
  let m = nextTest(s),
    deadline = m?.deadline ? Date.parse(m.deadline) : NaN;
  assert(
    ["24h", "48h", "deadline"].includes(choice),
    "Choose when the offer expires",
  );
  if (choice === "deadline") {
    assert(
      Number.isFinite(deadline) && deadline > now,
      "The next Test has no selection deadline set; choose 24 or 48 hours",
    );
    return new Date(deadline).toISOString();
  }
  let at = now + (choice === "24h" ? 24 : 48) * 3600000;
  if (Number.isFinite(deadline) && deadline > now) at = Math.min(at, deadline);
  return new Date(at).toISOString();
}
function tradeProblem(s, tr) {
  if (!tr.give.every((id) => s.owner[id] === tr.from))
    return `${teamName(s, tr.from)} no longer owns all the players offered`;
  if (!tr.get.every((id) => s.owner[id] === tr.to))
    return `${teamName(s, tr.to)} no longer owns all the players requested`;
  if ([...tr.give, ...tr.get].some((id) => activeLoan(s, id)))
    return "A player in this trade is currently on loan";
  let after = { ...s.owner };
  for (let id of tr.give) after[id] = tr.to;
  for (let id of tr.get) after[id] = tr.from;
  for (let t of [tr.from, tr.to]) {
    let ids = Object.keys(after).filter((id) => after[id] === t);
    if (!canField({ ...s, owner: after }, ids))
      return `${teamName(s, t)} could not field a legal lineup after this trade`;
  }
  if (tr.loan && !nextTest(s)) return "No Test left for a one-Test trade";
  return "";
}
function executeTrade(s, tr, now) {
  for (let id of tr.give) s.owner[id] = tr.to;
  for (let id of tr.get) s.owner[id] = tr.from;
  tr.status = "accepted";
  tr.decidedAt = new Date(now).toISOString();
  if (tr.loan) tr.loanMatch = nextTest(s).id;
  let text = `${teamName(s, tr.from)} traded ${playerNames(s, tr.give)} to ${teamName(s, tr.to)} for ${playerNames(s, tr.get)}${tr.loan ? ` (one Test only: Test ${tr.loanMatch})` : ""}`;
  recordMove(s, now, tr.loan ? "loan" : "trade", text);
  let notes = afterOwnership(s, [tr.from, tr.to], now);
  return text + (notes.length ? `. ${notes.join("; ")}` : "");
}
// Return one-Test trades matching `which`; returns how many were returned.
function returnLoans(s, which, now) {
  let n = 0;
  for (let tr of s.trades || []) {
    if (!tr.loan || tr.status !== "accepted" || !which(tr)) continue;
    for (let id of tr.give) s.owner[id] = tr.from;
    for (let id of tr.get) s.owner[id] = tr.to;
    tr.status = "returned";
    tr.returnedAt = new Date(now).toISOString();
    let notes = afterOwnership(s, [tr.from, tr.to], now);
    for (let t of [tr.from, tr.to])
      if (
        !canField(
          s,
          squad(s, t).map((p) => p.id),
        )
      )
        notes.push(`${teamName(s, t)} cannot currently field a legal lineup`);
    recordMove(
      s,
      now,
      "loan-return",
      `One-Test trade ended: ${playerNames(s, tr.give)} back to ${teamName(s, tr.from)}, ${playerNames(s, tr.get)} back to ${teamName(s, tr.to)}${notes.length ? `. ${notes.join("; ")}` : ""}`,
    );
    n++;
  }
  return n;
}
// A country's latest completed Test XI, not the player's own last appearance.
export const playerNameKey = (name) => {
  const key = String(name || "").normalize("NFKD").replace(/\p{M}/gu, "")
    .toLowerCase().replace(/[^a-z0-9]/g, "");
  const aliases = { stevensmith: "stevesmith", stevenpeterdevereuxsmith: "stevesmith",
    williamorourke: "willorourke", mattrenshaw: "matthewrenshaw", mitchswepson: "mitchellswepson", mattkuhnemann: "matthewkuhnemann" };
  return Object.hasOwn(aliases, key) ? aliases[key] : key;
};
export const identityKeys = p => new Set([p.name, ...(Array.isArray(p.aliases) ? p.aliases : [])].map(playerNameKey));
// Fill a review from an official XI, without creating players or overwriting
// evidence of substitutes or possible official replacements outside the XI.
export function appearanceXIChoices(s, m, country, names) {
  assert(Object.hasOwn(countries, country), "Invalid country");
  assert(Array.isArray(names) && names.length === 11 && names.every(n => typeof n === "string" && playerNameKey(n)), "Enter exactly 11 full player names, one per line");
  assert(new Set(names.map(playerNameKey)).size === 11, "Duplicate name in playing XI");
  const pool = s.players.filter(p => p.country === country);
  const ids = names.map(n => {
    const matches = pool.filter(p => identityKeys(p).has(playerNameKey(n)));
    assert(matches.length === 1, `Cannot uniquely match ${n}. Check the name or add the missing player first.`);
    return matches[0].id;
  });
  assert(new Set(ids).size === 11, "Duplicate player in playing XI");
  return pool.map(p => {
    const status = appearanceStatus(m,p.id);
    const hasFielding = [3,4,5,6,10,11,12,13].some(i => (m.stats?.[p.id]?.[i] || 0) > 0);
    return {id:p.id, status:ids.includes(p.id) ? "played" : (["played","inferred","substitute"].includes(status) || (status === "unknown" && hasFielding)) ? (m.appearanceOverrides?.[p.id] ?? "auto") : "not-played"};
  });
}
function validateAliases(aliases) {
  assert(Array.isArray(aliases) && aliases.length <= 20, "Enter at most 20 alternative names");
  return aliases.map(n => {
    const alias = text(n);
    assert(playerNameKey(alias), "Invalid alternative name");
    return alias;
  });
}
// Use the latest finalised series Test, not a stale pre-series XI. A newer
// verified imported XI can supersede it; same-date XI fills unknown/inferred
// evidence only. Never infer non-participation from an absent score.
export function lastTestEvidence(s, p, matchId = Infinity) {
  const m = previousTest(s,matchId), target = s.matches.find(x=>x.id===matchId);
  const imported = s.lastTestXI?.[p.country];
  const x = imported && (!target?.start || imported.date < target.start) ? imported : null;
  const fromXI = () => ({status:x.xi.some(n=>identityKeys(p).has(playerNameKey(n))) ? "played" : "not-played", date:x.date, match:x.match, source:"imported XI"});
  if (x && (!m || (m.start && x.date > m.start))) return fromXI();
  if (m) {
    const status=appearanceStatus(m,p.id);
    if (x && x.date===m.start && !Object.hasOwn(m.appearanceOverrides||{},p.id) && !(status === "unknown" && Object.hasOwn(m.appearances||{},p.id)) && ["unknown","inferred"].includes(status)) return fromXI();
    return {status,date:m.start,match:m.name,source:"series appearance"};
  }
  return x ? fromXI() : {status:"unknown",date:"",match:"",source:""};
}
export function lastTestStatus(s, p) {
  const status=lastTestEvidence(s,p).status;
  return status==="played" ? "played" : ["not-played","substitute"].includes(status) ? "not-played" : "unknown";
}
export function validateLastTestXI(rows, now = Date.now()) {
  assert(
    Array.isArray(rows) &&
      rows.length > 0 &&
      rows.length <= Object.keys(countries).length,
    "Supply one or more country XI records",
  );
  const seen = new Set();
  return rows.map((r) => {
    assert(
      r && Object.hasOwn(countries, r.country) && !seen.has(r.country),
      "Invalid or duplicate country",
    );
    seen.add(r.country);
    assert(
      typeof r.date === "string" &&
        /^\d{4}-\d{2}-\d{2}$/.test(r.date) &&
        Number.isFinite(Date.parse(r.date)) &&
        new Date(r.date).toISOString().slice(0, 10) === r.date &&
        Date.parse(r.date) <= now,
      "Invalid completed Test date",
    );
    assert(
      Array.isArray(r.xi) && r.xi.length === 11,
      "Enter exactly eleven players from the actual playing XI",
    );
    const xi = r.xi.map((n) => text(n));
    assert(
      xi.every((n) => playerNameKey(n)) && new Set(xi.map(playerNameKey)).size === 11,
      "Duplicate or invalid XI player",
    );
    const source = text(r.source, 500);
    let url;
    try {
      url = new URL(source);
    } catch {}
    assert(url?.protocol === "https:", "Provide a HTTPS scorecard source");
    return {
      country: r.country,
      date: r.date,
      match: text(r.match, 150),
      source,
      xi,
    };
  });
}
// Career Test statistics are reference data, not competition scoring.
export function validateCareerRecord(r, now = Date.now()) {
  assert(r && typeof r === "object" && !Array.isArray(r), "Invalid career statistics record");
  const count = (v, label, max) => {
    assert(v === null || (Number.isSafeInteger(v) && v >= 0 && v <= max), `Invalid ${label}`);
    return v;
  };
  const average = (v, label) => {
    assert(v === null || (typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 100000), `Invalid ${label}`);
    return v;
  };
  const tests = count(r.tests, "Tests played", 1000), batAvg = average(r.batAvg, "batting average"), bowlAvg = average(r.bowlAvg, "bowling average");
  const runs = count(r.runs ?? null, "career runs", 100000), wickets = count(r.wickets ?? null, "career wickets", 10000);
  assert(tests !== 0 || (batAvg === null && bowlAvg === null && !runs && !wickets), "Uncapped players cannot have Test averages or totals");
  assert(wickets !== 0 || bowlAvg === null, "No bowling average without wickets");
  assert(typeof r.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(r.date) && Number.isFinite(Date.parse(r.date)) && new Date(r.date).toISOString().slice(0,10) === r.date && Date.parse(r.date) <= now, "Invalid statistics retrieval date");
  const source = text(r.source, 500);
  let url; try { url = new URL(source); } catch {}
  assert(url?.protocol === "https:" && !url.username && !url.password, "Provide a HTTPS statistics source");
  return {tests, batAvg, bowlAvg, runs, wickets, date:r.date, source};
}
export function validateCareerImport(s, bundle, now = Date.now()) {
  assert(bundle?.format === "fsbciccc-career-v1" && Array.isArray(bundle.players) && bundle.players.length > 0 && bundle.players.length <= 200, "Supply a career statistics JSON file (1–200 players)");
  const seen = new Set();
  return bundle.players.map(r => {
    assert(r && Object.hasOwn(countries, r.country), "Invalid player country");
    const name = text(r.name), matches = s.players.filter(p => p.country === r.country && identityKeys(p).has(playerNameKey(name)));
    assert(matches.length === 1, `Unknown or ambiguous player: ${name} (${r.country})`);
    const p = matches[0];
    assert(!seen.has(p.id), `Duplicate statistics: ${name}`); seen.add(p.id);
    const career = validateCareerRecord(r, now);
    assert(!p.career || career.date >= p.career.date, `Cannot replace newer statistics for ${p.name}`);
    return {id:p.id, name:p.name, country:p.country, career};
  });
}
// The countdown is advisory only. No pick or lineup validation depends on it.
export const draftTimerOptions = [0, 120, 300];
export function draftTimer(d) {
  return d.timer ?? { seconds: d.status === "setup" ? 120 : 0, deadline: null, remaining: null };
}
export function draftTimerRemaining(d, now = Date.now()) {
  const t = draftTimer(d);
  if (!t.seconds) return null;
  if (d.status === "live" && t.deadline !== null) return Math.max(0, t.deadline - now);
  if (d.status === "paused") return t.remaining ?? t.seconds * 1000;
  if (d.status === "setup") return t.seconds * 1000;
  return null;
}
function resetDraftTimer(d, now, seconds = draftTimer(d).seconds) {
  d.timer = { seconds, deadline: d.status === "live" && seconds ? now + seconds * 1000 : null,
    remaining: d.status === "paused" && seconds ? seconds * 1000 : null };
}
// Statistic positions: 7 per innings. Run-out fields are never written by API imports,
// because the provider cannot say whether a run-out was direct or assisted.
export const RUNOUT_FIELDS = [5, 6, 12, 13];
const statNames = [
  "runs",
  "unassisted wickets",
  "assisted wickets",
  "catches",
  "stumpings",
  "direct run-outs",
  "assisted run-outs",
];
export const statName = (i) =>
  `${statNames[i % 7]} (${i < 7 ? "1st" : "2nd"} innings)`;
const isRunoutReason = (why) => /^Run-out needs manual entry/.test(String(why));
// What publishing a staged review would do for each player, without changing anything.
// Used by publishReview and by the review screen so both always agree.
export function reviewPlan(s, m, r = m.review, releases = new Map()) {
  const flagged = r?.flagged || {},
    plan = {};
  for (const [id, values] of Object.entries(r?.stats || {})) {
    const reasons = flagged[id] || [],
      runoutOnly = reasons.length > 0 && reasons.every(isRunoutReason);
    if (reasons.length && !runoutOnly) {
      plan[id] = { action: "withheld", reasons };
      continue;
    }
    const keep = overrideFields(m.overrides?.[id]).filter(i => !releases.get(id)?.has(i)),
      old = m.stats[id],
      next = values.map((v, i) =>
        RUNOUT_FIELDS.includes(i)
          ? old
            ? old[i]
            : 0
          : keep.includes(i) && old
            ? old[i]
            : v,
      ),
      lower = old ? next.flatMap((v, i) => (v < old[i] ? [i] : [])) : [];
    // Run-outs need a person to classify them once per new run-out.
    const runouts = r.runouts ? r.runouts[id] || 0 : runoutOnly ? 1 : 0,
      classify = runoutOnly && runouts > (m.runoutReviewed?.[id] || 0);
    plan[id] = { action: lower.length ? "lower" : "apply", next, lower, runouts, classify, reasons };
  }
  for (const [id, reasons] of Object.entries(flagged))
    if (!plan[id]) plan[id] = { action: "withheld", reasons };
  return plan;
}
export function apply(s, actor, a, now = Date.now()) {
  expireOffers(s, now);
  const admin = actor.role === "admin",
    needAdmin = () => assert(admin, "Administrator only"),
    needPermission = permission => assert(permitted(s, actor, permission), "Administrator only or authorised commissioner");
  const match = () => {
    let m = s.matches.find((m) => m.id === a.match);
    assert(m, "Unknown Test");
    return m;
  };
  const player = () => {
    let p = s.players.find((p) => p.id === a.player);
    assert(p, "Unknown player");
    return p;
  };
  const team = () => {
    assert(
      s.teams.some((t) => t.id === a.team),
      "Unknown team",
    );
    assert(admin || actor.team === a.team, "Not your team");
    return a.team;
  };
  let msg = "";
  switch (a.type) {
    case "commissionerPermissions": {
      needAdmin();
      assert(s.teams.some(t => t.id === a.team), "Unknown manager");
      assert(Array.isArray(a.permissions) && new Set(a.permissions).size === a.permissions.length && a.permissions.every(p => Object.hasOwn(commissionerPermissions, p)), "Invalid permissions");
      s.commissioners ??= {};
      if (a.permissions.length) s.commissioners[a.team] = [...a.permissions];
      else delete s.commissioners[a.team];
      msg = `Commissioner permissions for ${actorLabel({role: "manager", team: a.team})}: ${a.permissions.join(", ") || "revoked"}`;
      break;
    }
    case "selectionDeadline": {
      needPermission("deadlines");
      const m = match(), deadline = String(a.deadline || "");
      assert(m.status === "pending", "Only pending Tests can be configured");
      assert(admin || !locked(m, now), "Only the administrator can change a passed deadline");
      assert(Number.isFinite(Date.parse(deadline)) && Date.parse(deadline) > now, "Choose a future deadline");
      assert(!m.start || new Intl.DateTimeFormat("sv-SE", {timeZone: "Australia/Melbourne", year: "numeric", month: "2-digit", day: "2-digit"}).format(new Date(deadline)) <= m.start, "Deadline must not be after the Test start date (Melbourne)");
      m.deadline = deadline;
      msg = `Test ${m.id} selection deadline changed to ${deadline}`;
      break;
    }
    case "shortlist": {
      assert(
        actor.role === "manager" && s.teams.some((t) => t.id === actor.team),
        "Manager account required",
      );
      assert(s.draft.status !== "complete", "Draft is complete");
      const p = player();
      s.shortlists ??= {};
      const list = (s.shortlists[actor.team] ?? []).filter((id) =>
        s.players.some((p) => p.id === id),
      );
      const i = list.indexOf(p.id);
      if (a.move === -1 || a.move === 1) {
        assert(i >= 0, "Player is not shortlisted");
        const j = i + a.move;
        if (j >= 0 && j < list.length) [list[i], list[j]] = [list[j], list[i]];
      } else {
        assert(typeof a.selected === "boolean", "Choose whether to shortlist");
        if (a.selected && i < 0) list.push(p.id);
        if (!a.selected && i >= 0) list.splice(i, 1);
      }
      s.shortlists[actor.team] = list;
      // Never record private choices in the public activity feed.
      return s;
    }
    case "careerStats": {
      needPermission("players");
      const rows = validateCareerImport(s, a.bundle, now);
      for (const r of rows) s.players.find(p => p.id === r.id).career = r.career;
      msg = `Updated career Test statistics for ${rows.length} players`;
      break;
    }
    case "lastTestXI": {
      needPermission("players");
      const rows = validateLastTestXI(a.records, now);
      s.lastTestXI ??= {};
      for (const r of rows) {
        assert(
          !s.lastTestXI[r.country] || r.date >= s.lastTestXI[r.country].date,
          "Cannot replace a newer Test XI with older data",
        );
      }
      for (const r of rows) s.lastTestXI[r.country] = r;
      msg = "Updated latest completed Test XIs";
      break;
    }
    case "weights": {
      needAdmin();
      assert(
        s.matches.every((m) => m.status === "pending"),
        "Scoring weights are locked once a Test opens",
      );
      assert(
        Array.isArray(a.weights) &&
          a.weights.length === labels.length &&
          a.weights.every(
            (n) => Number.isSafeInteger(n) && n >= 0 && n <= 1000,
          ),
        "Enter seven whole-number scoring weights from 0 to 1000",
      );
      s.weights = [...a.weights];
      msg = "Scoring weights updated";
      break;
    }
    case "teamNames": {
      needAdmin();
      assert(Array.isArray(a.names) && a.names.length === 4, "Four team names required");
      const names = a.names.map(n => text(n));
      assert(new Set(names.map(n => n.toLowerCase())).size === 4, "Team names must be unique");
      const changes = s.teams.flatMap((t, i) => t.name === names[i] ? [] : [`${t.name} → ${names[i]}`]);
      if (!changes.length) return s;
      s.teams.forEach((t, i) => t.name = names[i]);
      msg = `Team names updated: ${changes.join("; ")}`;
      break;
    }
    case "renameTeam": {
      assert(admin || actor.role === "manager", "Manager account required");
      const t = s.teams.find(t => t.id === team());
      assert(admin || s.draft.status === "complete", "Team naming opens after the draft");
      const name = text(a.name);
      assert(!s.teams.some(other => other.id !== t.id && other.name.toLowerCase() === name.toLowerCase()), "Team names must be unique");
      if (t.name === name) return s;
      msg = `Renamed ${t.name} to ${name}`;
      t.name = name;
      break;
    }
    case "settings": {
      needAdmin();
      assert(s.draft.status === "setup", "Settings locked after draft starts");
      s.title = text(a.title);
      assert([6, 7].includes(a.squadSize), "Choose 6 or 7");
      s.squadSize = a.squadSize;
      assert(
        Array.isArray(a.order) &&
          a.order.length === 4 &&
          new Set(a.order).size === 4 &&
          a.order.every((id) => s.teams.some((t) => t.id === id)),
        "Invalid draft order",
      );
      s.draft.order = a.order;
      assert(["snake", "standard"].includes(a.mode), "Invalid draft mode");
      s.draft.mode = a.mode;
      // Accept legacy clients sending names, but the new settings form leaves names alone.
      if (a.names !== undefined) {
        assert(Array.isArray(a.names) && a.names.length === 4, "Four team names required");
        const names = a.names.map(x => text(x));
        assert(new Set(names.map(n => n.toLowerCase())).size === 4, "Team names must be unique");
        s.teams.forEach((t, i) => t.name = names[i]);
      }
      msg = "Competition settings updated";
      break;
    }
    case "mapProviderName":
    case "editPlayer": {
      needPermission("players");
      const p = player();
      let mappedMatch = null;
      if (a.type === "mapProviderName") {
        needPermission("scoring");
        mappedMatch = match();
        const alias = text(a.alias);
        assert(mappedMatch.status !== "final" && mappedMatch.review?.warnings?.includes(`Not in player pool (ignored): ${alias}`), "Provider warning is no longer current; fetch again");
        a = { ...a, name: p.name, country: p.country, role: p.role, apiId: p.apiId ?? "", aliases: [...(p.aliases || []), alias] };
      }
      const name = text(a.name);
      const country = a.country ?? p.country, role = a.role ?? p.role;
      assert(playerNameKey(name), "Invalid player name");
      assert(Object.hasOwn(countries, country) && Object.hasOwn(roles, role), "Invalid country or role");
      assert(s.draft.status === "setup" || (country === p.country && role === p.role),
        "Country and speciality are locked after the draft opens");
      const apiId = a.apiId ?? p.apiId ?? "";
      assert(typeof apiId === "string" && apiId.trim().length <= 100, "Invalid provider ID");
      const aliases = validateAliases(a.aliases ?? p.aliases ?? []);
      if (playerNameKey(name) !== playerNameKey(p.name) && !aliases.some(n => playerNameKey(n) === playerNameKey(p.name))) aliases.push(p.name);
      // Deduplicate equivalent spellings without losing a useful old display name.
      const unique = [...new Map(aliases.filter(n => playerNameKey(n) !== playerNameKey(name)).map(n => [playerNameKey(n),n])).values()];
      validateAliases(unique);
      const keys = identityKeys({name, aliases: unique});
      assert(!s.players.some(other => other.id !== p.id && [...identityKeys(other)].some(k => keys.has(k))),
        "Name or alternative name already belongs to another player");
      assert(!apiId.trim() || !s.players.some(other => other.id !== p.id && String(other.apiId || "").trim() === apiId.trim()),
        "Provider ID already belongs to another player");
      const old = p.name;
      Object.assign(p, { name, country, role, apiId: apiId.trim(), aliases: unique });
      // A staged scorecard is already resolved to player IDs, so it cannot be remapped in place.
      for (const m of s.matches) {
        if (m.review) {
          m.review = null;
          m.lastUpdate = {at:new Date(now).toISOString(), status:"identity changed", message:"Pending review discarded; fetch again. Published scores kept."};
        }
      }
      msg = `Edited player identity: ${old} → ${name}; refetch scorecard to use updated mapping`;
      break;
    }
    case "addPlayer": {
      needPermission("players");
      // Players can be added at any time (for example late squad call-ups).
      // After the draft starts they join as undrafted players, available for swaps.
      let name = text(a.name);
      assert(
        Object.hasOwn(countries, a.country) && Object.hasOwn(roles, a.role),
        "Invalid country or role",
      );
      assert(
        !s.players.some(
          (p) =>
            p.name.toLowerCase() === name.toLowerCase() &&
            p.country === a.country,
        ),
        "Player already exists",
      );
      s.players.push({
        id: crypto.randomUUID(),
        name,
        country: a.country,
        role: a.role,
        apiId: String(a.apiId || "")
          .trim()
          .slice(0, 100),
      });
      msg = `Added ${name}${s.draft.status !== "setup" ? " as an undrafted player" : ""}`;
      break;
    }
    case "importSeries": {
      needAdmin();
      let b = validateSeriesImport(s, a.bundle);
      s.title = b.title;
      s.players.push(
        ...b.players.map((p) => ({ id: crypto.randomUUID(), ...p })),
      );
      s.matches.forEach((m, i) => Object.assign(m, b.matches[i]));
      msg = `Imported four Tests and ${b.players.length} new players${b.existing.length ? ` (${b.existing.length} already in the pool kept unchanged)` : ""}`;
      break;
    }
    case "importPlayers": {
      needPermission("players");
      let rows = validatePlayerImport(s, a.players);
      s.players.push(...rows.map((p) => ({ id: crypto.randomUUID(), ...p })));
      msg = `Imported ${rows.length} players${s.draft.status !== "setup" ? " as undrafted players" : ""}`;
      break;
    }
    case "removePlayer": {
      needAdmin();
      assert(s.draft.status === "setup", "Player pool locked");
      let p = player();
      s.players = s.players.filter((x) => x.id !== p.id);
      for (const m of s.matches) if (m.availability) delete m.availability[p.id];
      for (const t of Object.keys(s.shortlists || {}))
        s.shortlists[t] = s.shortlists[t].filter((id) => id !== p.id);
      msg = `Removed ${p.name}`;
      break;
    }
    case "startDraft": {
      needPermission("draft");
      assert(s.draft.status === "setup", "Draft already started");
      assert(s.players.length >= 4 * s.squadSize, "Not enough players");
      assert(
        s.players.filter((p) => roles[p.role].includes("B")).length >= 8 &&
          s.players.filter((p) => roles[p.role].includes("W")).length >= 4,
        "Not enough eligible players",
      );
      const seconds = draftTimer(s.draft).seconds;
      s.draft.status = "live";
      resetDraftTimer(s.draft, now, seconds);
      msg = "Draft opened";
      break;
    }
    case "pauseDraft": {
      needPermission("draft");
      assert(["live", "paused"].includes(s.draft.status), "Draft is not open");
      const d = s.draft, t = draftTimer(d), remaining = draftTimerRemaining(d, now);
      d.status = d.status === "live" ? "paused" : "live";
      d.timer = { seconds: t.seconds, deadline: d.status === "live" && t.seconds ? now + (remaining ?? t.seconds * 1000) : null,
        remaining: d.status === "paused" && t.seconds ? remaining ?? t.seconds * 1000 : null };
      msg = `Draft ${d.status}`;
      break;
    }
    case "draftTimer": {
      needPermission("draft");
      const d = s.draft, t = draftTimer(d);
      assert(d.status !== "complete", "Draft is complete");
      assert(a.pick === d.picks.length, "Draft has moved on; refresh and try again");
      if (a.command === "set") {
        assert(draftTimerOptions.includes(a.seconds), "Choose 2 minutes, 5 minutes or unlimited");
        resetDraftTimer(d, now, a.seconds);
        msg = `Soft draft timer set to ${a.seconds ? a.seconds / 60 + " minutes" : "unlimited"}`;
      } else {
        assert(["live", "paused"].includes(d.status) && t.seconds, "No active draft timer");
        if (a.command === "reset") {
          resetDraftTimer(d, now);
          msg = "Draft timer reset";
        } else if (a.command === "extend") {
          const remaining = (draftTimerRemaining(d, now) ?? 0) + 30000;
          assert(remaining <= 3600000, "Timer cannot exceed one hour");
          d.timer = { seconds: t.seconds, deadline: d.status === "live" ? now + remaining : null,
            remaining: d.status === "paused" ? remaining : null };
          msg = "Draft timer extended by 30 seconds";
        } else throw new UserError("Unknown timer command");
      }
      break;
    }
    case "pick": {
      let t = team(),
        p = player();
      assert(s.draft.status === "live", "Draft is not open");
      assert(order(s)[s.draft.picks.length] === t, "Not this team’s turn");
      assert(
        !s.draft.picks.some((x) => x.player === p.id),
        "Player already drafted",
      );
      assert(
        (admin && a.force === true) || canComplete(s, t, p.id),
        "Pick would prevent this team from forming a legal lineup" +
          (admin ? " (tick 'Override lineup check' to force it)" : ""),
      );
      s.draft.picks.push({
        team: t,
        player: p.id,
        time: new Date(now).toISOString(),
      });
      if (s.draft.picks.length === s.squadSize * 4) {
        s.draft.status = "complete";
        s.owner = ownersFromPicks(s);
      }
      resetDraftTimer(s.draft, now);
      msg = `${s.teams.find((x) => x.id === t).name} drafted ${p.name}${admin && a.force === true ? " (administrator override)" : ""}`;
      break;
    }
    case "undoPick": {
      needPermission("draft");
      assert(
        s.draft.picks.length &&
          !s.matches.some(
            (m) => Object.keys(m.lineups).length || m.status !== "pending",
          ),
        "Cannot undo after selections",
      );
      assert(
        !(s.moves || []).length,
        "Cannot undo the draft after swaps or trades",
      );
      s.draft.picks.pop();
      s.draft.status = "paused";
      resetDraftTimer(s.draft, now);
      delete s.owner;
      msg = "Last draft pick reversed";
      break;
    }
    case "playerAvailability": {
      needPermission("players");
      const m=match(), p=player();
      assert(m.status === "pending", "Availability can only be edited for pending Tests");
      assert(a.status === "unknown" || Object.hasOwn(availabilityLabels,a.status), "Invalid availability status");
      assert(typeof (a.note ?? "") === "string" && (a.note ?? "").length <= 240, "Availability note must be at most 240 characters");
      m.availability ??= {};
      if (a.status === "unknown") delete m.availability[p.id];
      else m.availability[p.id] = {status:a.status,note:(a.note ?? "").trim(),at:new Date(now).toISOString()};
      msg = `Availability for ${p.name}, Test ${m.id}: ${availabilityLabels[a.status] || "Unconfirmed"}`;
      break;
    }
    case "lineupOverride":
    case "lineup": {
      const override = a.type === "lineupOverride";
      if (override) needAdmin();
      let t = team(),
        m = match();
      assert(s.draft.status === "complete", "Finish the draft first");
      if (override) {
        assert(m.status === "live" && nextTest(s)?.id === m.id && !s.matches.some(x => x.id > m.id && x.status !== "pending"), "Only the current live Test can have its lineup overridden");
        assert(typeof a.reason === "string" && a.reason.trim().length > 0 && a.reason.trim().length <= 240, "Enter a reason for the override (1–240 characters)");
        const before = m.lineups[t] || [];
        assert(Array.isArray(a.before) && JSON.stringify([...a.before].sort()) === JSON.stringify([...before].sort()), "Lineup changed; refresh and review again");
      } else assert(m.status === "pending", "Selections locked: Test has started");
      let late = locked(m, now);
      assert(
        !late || admin,
        "Selections locked: deadline passed. Ask the administrator to enter your lineup.",
      );
      for (let id of Array.isArray(a.ids) ? a.ids : []) {
        let loan = activeLoan(s, id);
        assert(
          !loan || loan.loanMatch === m.id,
          `${s.players.find((p) => p.id === id)?.name || "A player"} is only on loan for Test ${loan?.loanMatch}`,
        );
      }
      assert(
        legal(s, a.ids) &&
          a.ids.every((id) => squad(s, t).some((p) => p.id === id)),
        "Select four owned players: at least 2 batters and 1 bowler",
      );
      const before = m.lineups[t] || [];
      if (override) {
        assert(!s.teams.some(other => other.id !== t && (m.lineups[other.id] || []).some(id => a.ids.includes(id))), "A player is already selected by another team in this Test");
        assert(JSON.stringify([...before].sort()) !== JSON.stringify([...a.ids].sort()), "No lineup changes to save");
      }
      m.lineups[t] = [...a.ids];
      m.lineupSubmittedAt ??= {};
      m.lineupSubmittedAt[t] = new Date(now).toISOString();
      const describe = ids => ids.map(id => s.players.find(p => p.id === id)?.name || id).join(", ");
      msg = override
        ? `LOCKED LINEUP OVERRIDE — Test ${m.id}, ${teamName(s,t)}: [${describe(before)}] → [${describe(a.ids)}]. Reason: ${a.reason.trim()}`
        : late
        ? `Lineup for ${s.teams.find((x) => x.id === t).name} entered by administrator after the Test ${m.id} deadline`
        : `Lineup saved for Test ${m.id}`;
      break;
    }
    case "matchSettings": {
      needAdmin();
      let m = match();
      assert(m.status === "pending", "Only pending Tests can be configured");
      let start = String(a.start || ""),
        end = String(a.end || ""),
        deadline = String(a.deadline || "");
      assert(
        (!start && !end) ||
          (/^\d{4}-\d{2}-\d{2}$/.test(start) &&
            /^\d{4}-\d{2}-\d{2}$/.test(end) &&
            start <= end),
        "Invalid Test dates",
      );
      assert(
        !deadline || Number.isFinite(Date.parse(deadline)),
        "Invalid deadline",
      );
      m.name = text(a.name);
      m.start = start;
      m.end = end;
      m.deadline = deadline;
      m.apiId = String(a.apiId || "")
        .trim()
        .slice(0, 100);
      m.auto = Boolean(a.auto);
      if (
        a.slots === undefined ||
        a.slots === null ||
        (Array.isArray(a.slots) && !a.slots.length)
      )
        delete m.slots;
      else {
        assert(
          validSlots(a.slots),
          "Test update times: choose two or three unique times, or leave blank to use the default",
        );
        m.slots = [...a.slots].sort();
      }
      assert(
        !m.auto || (start && end && m.apiId),
        "Automatic updates require dates and match ID",
      );
      msg = `Test ${m.id} settings saved`;
      break;
    }
    case "scheduleEnabled": {
      needAdmin();
      let m = match();
      assert(m.status !== "final", "Final result locked");
      assert(typeof a.enabled === "boolean", "Choose whether to enable scheduled fetches");
      assert(!a.enabled || (m.start && m.end && m.apiId), "Automatic updates require dates and match ID");
      m.auto = a.enabled;
      msg = `Test ${m.id} scheduled fetches ${m.auto ? "enabled" : "disabled"}`;
      break;
    }
    case "slots": {
      needAdmin();
      assert(validSlots(a.slots), "Choose two or three unique times");
      s.slots = [...a.slots].sort();
      msg = "Update schedule saved";
      break;
    }
    case "openMatch": {
      needPermission("tests");
      let m = match();
      assert(m.status === "pending", "Test already started");
      assert(admin || locked(m, now), "Commissioners can open a Test only after its selection deadline");
      assert(s.draft.status === "complete", "Draft incomplete");
      assert(
        m.id !== 4 || fixtures(s, 4).length,
        "Finals require three completed rounds",
      );
      // A team with no lineup keeps its most recent previous lineup.
      let carried = [];
      for (let t of s.teams) {
        if (legal(s, m.lineups[t.id])) continue;
        let prev = s.matches
          .filter((x) => x.id < m.id)
          .sort((x, y) => y.id - x.id)
          .map((x) => x.lineups[t.id])
          .find(
            (ids) =>
              legal(s, ids) &&
              ids.every((id) => squad(s, t.id).some((p) => p.id === id)),
          );
        if (prev) {
          m.lineups[t.id] = [...prev];
          if (m.lineupSubmittedAt) delete m.lineupSubmittedAt[t.id];
          carried.push(t.name);
        }
      }
      let missing = s.teams.filter((t) => !legal(s, m.lineups[t.id]));
      assert(
        !missing.length,
        `No lineup for ${missing.map((t) => t.name).join(", ")}. Enter one for them on the My team tab (administrators can do this after the deadline).`,
      );
      if (m.id === 4) m.pairs = fixtures(s, 4);
      m.status = "live";
      msg =
        `Test ${m.id} opened; lineups locked` +
        (carried.length
          ? `. Previous lineup carried forward for ${carried.join(", ")}`
          : "");
      break;
    }
    case "stats": {
      needPermission("scoring");
      let m = match(),
        p = player();
      assert(m.status !== "final", "Final result locked");
      assert(
        validStats(a.values),
        "Enter 14 non-negative whole-number statistics",
      );
      // Only fields that differ from what is stored (or from zero, if nothing is
      // stored yet) are protected from later API imports. Run-out fields are never
      // written by imports, so they need no protection.
      let before = m.stats[p.id] || empty(),
        kept = overrideFields(m.overrides[p.id]),
        changed = a.values.flatMap((v, i) =>
          v !== before[i] && !RUNOUT_FIELDS.includes(i) ? [i] : [],
        );
      m.stats[p.id] = [...a.values];
      m.lastScorePublishedAt = new Date(now).toISOString();
      m.overrides[p.id] = [...new Set([...kept, ...changed])].sort(
        (x, y) => x - y,
      );
      if (!m.overrides[p.id].length) delete m.overrides[p.id];
      if (m.unresolved) delete m.unresolved[p.id];
      // Saving a player's figures counts as reviewing the run-outs known so far.
      (m.runoutReviewed ??= {})[p.id] = m.runoutCounts?.[p.id] || 0;
      msg = `Manual statistics saved for ${p.name}`;
      break;
    }
    case "bulkAppearance": {
      needPermission("scoring");
      const m = match();
      assert(m.status !== "final", "Final result locked");
      assert(Array.isArray(a.changes) && a.changes.length > 0 && a.changes.length <= s.players.length, "Choose appearance changes");
      const seen = new Set();
      // Validate every row before changing any status; reject stale reviews.
      for (const row of a.changes) {
        assert(row && s.players.some(p => p.id === row.id) && !seen.has(row.id), "Unknown or duplicate player");
        seen.add(row.id);
        assert(["auto","unknown","played","substitute","not-played"].includes(row.status), "Invalid appearance status");
        assert(row.before === (m.appearanceOverrides?.[row.id] ?? "auto") && row.evidence === (m.appearances?.[row.id] ?? "unknown"), "Appearance evidence changed. Refresh and review again.");
      }
      m.appearanceOverrides ??= {};
      for (const row of a.changes) {
        if (row.status === "auto") delete m.appearanceOverrides[row.id];
        else m.appearanceOverrides[row.id] = row.status;
      }
      msg = `Test ${m.id}: updated ${a.changes.length} player appearance${a.changes.length === 1 ? "" : "s"} (${a.changes.map(row => `${s.players.find(p => p.id === row.id).name}: ${appearanceLabels[appearanceStatus(m,row.id)]}`).join("; ")})`;
      break;
    }
    case "appearance": {
      needPermission("scoring");
      const m = match(), p = player();
      assert(m.status !== "final", "Final result locked");
      assert(["auto","unknown","played","substitute","not-played"].includes(a.status), "Invalid appearance status");
      m.appearanceOverrides ??= {};
      if (a.status === "auto") delete m.appearanceOverrides[p.id];
      else m.appearanceOverrides[p.id] = a.status;
      msg = `Test ${m.id} appearance for ${p.name}: ${appearanceLabels[appearanceStatus(m,p.id)]}`;
      break;
    }
    case "confirmFlag": {
      needPermission("scoring");
      let m = match(),
        p = player();
      assert(m.status !== "final", "Final result locked");
      assert(m.unresolved?.[p.id], "No flagged statistics for this player");
      assert(
        Object.hasOwn(m.stats, p.id),
        "No statistics stored for this player: enter them manually",
      );
      delete m.unresolved[p.id];
      (m.runoutReviewed ??= {})[p.id] = m.runoutCounts?.[p.id] || 0;
      msg = `Current statistics confirmed for ${p.name} after review`;
      break;
    }
    case "swap": {
      let t = team();
      if (s.draft.status === "complete" && !s.owner)
        s.owner = ownersFromPicks(s);
      let w = tradingStatus(s, now);
      assert(w.open, `Swaps unavailable. ${w.reason}`);
      let drop = s.players.find((p) => p.id === a.drop),
        add = s.players.find((p) => p.id === a.add);
      assert(
        drop && s.owner[drop.id] === t,
        "Choose a player from this squad to release",
      );
      assert(add && !s.owner[add.id], "Choose an undrafted player to bring in");
      assert(
        !activeLoan(s, drop.id),
        "Players on a one-Test trade cannot be released",
      );
      let after = { ...s.owner };
      delete after[drop.id];
      after[add.id] = t;
      assert(
        canField(
          s,
          Object.keys(after).filter((id) => after[id] === t),
        ),
        "This swap would leave the squad unable to field a legal lineup",
      );
      s.owner = after;
      let text = `${teamName(s, t)} released ${drop.name} and signed ${add.name}`;
      recordMove(s, now, "swap", text);
      let notes = afterOwnership(s, [t], now);
      msg = text + (notes.length ? `. ${notes.join("; ")}` : "");
      break;
    }
    case "proposeTrade": {
      assert(s.draft.status === "complete", "Trades open after the draft");
      if (!s.owner) s.owner = ownersFromPicks(s);
      let from = admin ? a.from : actor.team,
        to = a.to;
      assert(
        [from, to].every((t) => s.teams.some((x) => x.id === t)) && from !== to,
        "Choose two different teams",
      );
      let w = tradingStatus(s, now);
      assert(w.open, `Trades unavailable. ${w.reason}`);
      const list = (x) =>
        Array.isArray(x) &&
        x.length >= 1 &&
        x.length <= 10 &&
        new Set(x).size === x.length &&
        x.every((id) => typeof id === "string");
      assert(
        list(a.give) && list(a.get),
        "Choose at least one player from each team",
      );
      let tr = {
        id: crypto.randomUUID(),
        from,
        to,
        give: [...a.give],
        get: [...a.get],
        loan: a.loan === true,
        status: "proposed",
        proposedAt: new Date(now).toISOString(),
        expiresAt: offerExpiry(s, a.expiry ?? "48h", now),
        proposedBy: admin ? "admin" : "manager",
      };
      let problem = tradeProblem(s, tr);
      assert(!problem, problem);
      s.trades ??= [];
      s.trades.push(tr);
      if (admin && a.record === true) {
        tr.recordedByAdmin = true;
        msg = "Administrator recorded trade: " + executeTrade(s, tr, now);
      } else
        msg = `${teamName(s, from)} offered ${teamName(s, to)} a ${tr.loan ? "one-Test " : ""}trade`;
      break;
    }
    case "respondTrade": {
      let tr = (s.trades || []).find((x) => x.id === a.trade);
      assert(
        tr && tr.status === "proposed",
        "That trade offer is no longer open",
      );
      assert(
        admin || actor.team === tr.to,
        "Only the receiving manager can respond",
      );
      if (a.accept === true) {
        let w = tradingStatus(s, now);
        assert(w.open, `Trades unavailable. ${w.reason}`);
        let problem = tradeProblem(s, tr);
        assert(!problem, problem);
        msg = executeTrade(s, tr, now);
      } else {
        tr.status = "rejected";
        tr.decidedAt = new Date(now).toISOString();
        msg = `${teamName(s, tr.to)} declined a trade offer from ${teamName(s, tr.from)}`;
      }
      break;
    }
    case "cancelTrade": {
      let tr = (s.trades || []).find((x) => x.id === a.trade);
      assert(
        tr && tr.status === "proposed",
        "That trade offer is no longer open",
      );
      assert(
        admin || actor.team === tr.from,
        "Only the manager who made the offer can withdraw it",
      );
      tr.status = "cancelled";
      tr.decidedAt = new Date(now).toISOString();
      msg = `${teamName(s, tr.from)} withdrew a trade offer`;
      break;
    }
    case "reverseTrade": {
      needAdmin();
      let tr = (s.trades || []).find((x) => x.id === a.trade);
      assert(
        tr && tr.status === "accepted" && !tr.loan,
        "Only completed permanent trades can be reversed",
      );
      let w = tradingStatus(s, now);
      assert(w.open, `Reversal unavailable. ${w.reason}`);
      // players must still be where the trade put them
      assert(
        tr.give.every((id) => s.owner[id] === tr.to) &&
          tr.get.every((id) => s.owner[id] === tr.from),
        "Players have moved since this trade; reverse it with a new trade instead",
      );
      let after = { ...s.owner };
      for (let id of tr.give) after[id] = tr.from;
      for (let id of tr.get) after[id] = tr.to;
      for (let t of [tr.from, tr.to])
        assert(
          canField(
            s,
            Object.keys(after).filter((id) => after[id] === t),
          ),
          `${teamName(s, t)} could not field a legal lineup after reversing`,
        );
      s.owner = after;
      tr.status = "reversed";
      tr.reversedAt = new Date(now).toISOString();
      let text = `Administrator reversed trade: ${playerNames(s, tr.give)} back to ${teamName(s, tr.from)}, ${playerNames(s, tr.get)} back to ${teamName(s, tr.to)}`;
      recordMove(s, now, "reversal", text);
      let notes = afterOwnership(s, [tr.from, tr.to], now);
      msg = text + (notes.length ? `. ${notes.join("; ")}` : "");
      break;
    }
    case "returnLoan": {
      needAdmin();
      let tr = (s.trades || []).find((x) => x.id === a.trade);
      assert(
        tr && tr.loan && tr.status === "accepted",
        "No active one-Test trade",
      );
      let m = s.matches.find((x) => x.id === tr.loanMatch);
      assert(
        m.status !== "live",
        "Wait until the Test is finalised; players return automatically",
      );
      returnLoans(s, (x) => x.id === tr.id, now);
      msg = "Administrator ended a one-Test trade early";
      break;
    }
    case "clearOverride": {
      needPermission("scoring");
      let m = match(),
        p = player();
      assert(m.status !== "final", "Final result locked");
      delete m.overrides[p.id];
      msg = `API override removed for ${p.name}`;
      break;
    }
    case "publishReview": {
      needPermission("scoring");
      let m = match();
      assert(m.status !== "final" && m.review, "No pending import");
      let r = m.review,
        legacy = !Array.isArray(r.blocking);
      assert(
        legacy || !r.blocking.length,
        "Scorecard structure problem: " +
          (r.blocking || []).join("; ") +
          ". Discard and use manual entry.",
      );
      assert(
        !r.warnings.length || (!legacy && a.accept === true),
        "Review has data warnings. Confirm 'Publish clean records' to skip flagged players, or use manual entry.",
      );
      // Compare-and-release only the explicitly chosen fields, in the same
      // transaction as publishing. Never release an override on a held record.
      const releases = new Map();
      if (a.reviewAt !== undefined || a.useApiFields !== undefined)
        assert(a.reviewAt === r.at, "The pending review changed. Refresh and review again.");
      if (a.useApiFields !== undefined) {
        assert(Array.isArray(a.useApiFields) && a.useApiFields.length <= s.players.length * 10, "Invalid API field choices");
        const baseline = reviewPlan(s, m, r);
        for (const choice of a.useApiFields) {
          assert(choice && typeof choice === "object", "Invalid API field choice");
          const { id, field, manual, api } = choice;
          assert(s.players.some(p => p.id === id) && Number.isInteger(field) && field >= 0 && field < 14 && !RUNOUT_FIELDS.includes(field), "Invalid API field choice");
          assert(baseline[id] && baseline[id].action !== "withheld" && overrideFields(m.overrides?.[id]).includes(field) && m.stats[id] && m.stats[id][field] === manual && r.stats[id]?.[field] === api, "Manual or API figures changed, or player is withheld. Refresh and review again.");
          if (!releases.has(id)) releases.set(id, new Set());
          assert(!releases.get(id).has(field), "Duplicate API field choice");
          releases.get(id).add(field);
        }
      }
      const plan = reviewPlan(s, m, r, releases),
        inPool = (id) => s.players.some((p) => p.id === id);
      let applied = 0,
        withheld = 0,
        lowered = 0,
        toClassify = 0,
        released = 0;
      m.unresolved ??= {};
      m.runoutCounts ??= {};
      const published = new Set();
      for (const [id, step] of Object.entries(plan)) {
        if (!inPool(id)) continue;
        if (step.action === "withheld") {
          // Stored figures may be out of date: keep marked until corrected or confirmed.
          m.unresolved[id] = step.reasons;
          withheld++;
          continue;
        }
        if (step.action === "lower" && a.acceptLower !== true) {
          // Never quietly lower published figures: a partial or faulty provider card
          // must not wipe out runs or wickets already counted.
          m.unresolved[id] = [
            `Provider figures lower than published: ${step.lower.map(statName).join(", ")}. Check the official scorecard; publish with "Accept lower figures" only if it is a genuine correction.`,
          ];
          lowered++;
          continue;
        }
        m.stats[id] = step.next;
        if (releases.has(id)) {
          const fields = overrideFields(m.overrides[id]).filter(i => !releases.get(id).has(i));
          released += releases.get(id).size;
          if (fields.length) m.overrides[id] = fields;
          else delete m.overrides[id];
        }
        published.add(id);
        applied++;
        if (r.runouts) m.runoutCounts[id] = step.runouts;
        if (step.classify) {
          m.unresolved[id] = [
            `Classify ${step.runouts === 1 ? "a run-out" : step.runouts + " run-outs"} as direct or assisted (other statistics were updated)`,
          ];
          toClassify++;
        } else delete m.unresolved[id];
      }
      if (r.appearances) {
        m.appearances ??= {};
        for (const [id,status] of Object.entries(r.appearances))
          if (published.has(id) && ["inferred","substitute"].includes(status)) {
            // Never downgrade batting/bowling evidence on a later partial card.
            if (m.appearances[id] !== "inferred" || status === "inferred") m.appearances[id] = status;
          }
      }
      const notes = [
        released && `${released} manual field${released === 1 ? "" : "s"} returned to API`,
        withheld && `${withheld} withheld for manual entry`,
        lowered && `${lowered} with lower figures held for review`,
        toClassify && `${toClassify} run-out${toClassify > 1 ? "s" : ""} to classify`,
      ].filter(Boolean);
      if (applied > 0) m.lastScorePublishedAt = new Date(now).toISOString();
      m.lastUpdate = {
        at: new Date(now).toISOString(),
        status: "published",
        message: `${applied} players published${notes.length ? "; " + notes.join("; ") : ""}`,
      };
      m.review = null;
      msg = `Test ${m.id} scorecard published${notes.length ? ` (${notes.join("; ")})` : ""}`;
      break;
    }
    case "reopenMatch": {
      needPermission("tests");
      let m = match();
      assert(m.status === "final", "Only finalised Tests can be reopened");
      let finals = s.matches.find((x) => x.id === 4);
      assert(
        m.id === 4 || finals.status === "pending",
        "Regular-season Tests cannot be reopened once the finals have started, because the finals pairings would change. Correct the finals instead.",
      );
      m.status = "live";
      msg = `Test ${m.id} reopened for corrections`;
      break;
    }
    case "finalise": {
      needPermission("tests");
      let m = match();
      assert(m.status === "live", "Open the Test first");
      assert(!m.review, "Publish or discard the pending API review first");
      assert(
        s.teams.every((t) =>
          (m.lineups[t.id] || []).every((id) => Object.hasOwn(m.stats, id)),
        ),
        "Enter or confirm stats for every selected player, including zero scores",
      );
      let open = Object.keys(m.unresolved || {}).filter((id) =>
        s.teams.some((t) => (m.lineups[t.id] || []).includes(id)),
      );
      assert(
        !open.length,
        `Review flagged players before finalising: ${open.map((id) => s.players.find((p) => p.id === id)?.name || id).join(", ")}. Correct their statistics or confirm the current figures.`,
      );
      m.status = "final";
      msg = `Test ${m.id} finalised`;
      let back = returnLoans(s, (tr) => tr.loanMatch === m.id, now);
      if (back)
        msg += `; ${back} one-Test trade${back > 1 ? "s" : ""} returned`;
      break;
    }
    case "discardReview": {
      needPermission("scoring");
      let m = match();
      m.review = null;
      msg = "Import discarded";
      break;
    }
    default:
      throw new UserError("Unknown action");
  }
  recordActivity(s, actor, msg, now);
  return s;
}
export function visible(s, actor, now = Date.now()) {
  let v = structuredClone(s);
  v.myShortlist =
    actor.role === "manager"
      ? (v.shortlists?.[actor.team] || []).filter((id) =>
          v.players.some((p) => p.id === id),
        )
      : [];
  delete v.shortlists;
  if (!permitted(s, actor, "scoring")) delete v.scheduler;
  if (actor.role !== "admin") delete v.commissioners;
  expireOffers(v, now);
  if (actor.role !== "admin" && v.trades)
    v.trades = v.trades.filter(
      (tr) =>
        ["accepted", "returned", "reversed"].includes(tr.status) ||
        tr.from === actor.team ||
        tr.to === actor.team,
    );
  for (let m of v.matches) {
    if (actor.role !== "admin" && !locked(m, now)) {
      m.lineups = Object.fromEntries(
        Object.entries(m.lineups).filter(([id]) => Number(id) === actor.team),
      );
      if (m.lineupSubmittedAt) m.lineupSubmittedAt = Object.fromEntries(Object.entries(m.lineupSubmittedAt).filter(([id])=>Number(id)===actor.team));
    }
    if (!permitted(s, actor, "scoring")) {
      delete m.review;
      delete m.attempts;
      delete m.lastFetch;
      delete m.liveTransition;
      delete m.apiId;
      delete m.overrides;
      delete m.unresolved;
      delete m.runoutCounts;
      delete m.runoutReviewed;
      m.appearances = Object.fromEntries(s.players.map(p=>[p.id,appearanceStatus(m,p.id)]).filter(([id,status])=>status!=="unknown" || Object.hasOwn(m.appearanceOverrides||{},id)));
      delete m.appearanceOverrides;
    }
  }
  return v;
}
