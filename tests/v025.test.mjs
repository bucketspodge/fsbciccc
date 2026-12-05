// Tests for the v0.2.5 follow-up fixes. Run with: npm test (Node 22+).
import test from "node:test";
import assert from "node:assert/strict";
import {
  initial,
  apply,
  order,
  squad,
  visible,
  validateBackup,
} from "../src/engine.mjs";
import { due, parseScorecard } from "../src/provider.mjs";

const admin = { role: "admin", team: null };
const manager = (team) => ({ role: "manager", team });
const act = (s, a, actor = admin) => apply(s, actor, a);

function drafted() {
  let s = initial();
  s.players = Array.from({ length: 28 }, (_, i) => ({
    id: "p" + i,
    name: "Player " + i,
    country: i < 14 ? "AUS" : "NZ",
    role: i % 2 ? "Bowler" : "Batter",
    apiId: "",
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
  for (let t = 1; t <= 4; t++)
    act(
      s,
      {
        type: "lineup",
        team: t,
        match: 1,
        ids: squad(s, t)
          .slice(0, 4)
          .map((p) => p.id),
      },
      manager(t),
    );
  act(s, { type: "openMatch", match: 1 });
  return s;
}
const day = (runs, runout) => ({
  data: {
    scorecard: [
      {
        inning: "Australia Inning 1",
        batting: [
          {
            batsman: { name: "Player 0" },
            r: runs,
            dismissal: "bowled",
            bowler: { name: "Player 15" },
          },
        ],
        bowling: [{ bowler: { name: "Player 15" }, w: 1 }],
        catching: runout ? [{ catcher: { name: "Player 0" }, runout: 1 }] : [],
      },
    ],
  },
});

test("flagged player with stale figures blocks finalising until reviewed (reviewer's scenario)", () => {
  let s = drafted(),
    m = s.matches[0];
  assert.ok(m.lineups[1].includes("p0"));
  // Day 1: clean import
  m.review = parseScorecard(day(20, false), s.players);
  act(s, { type: "publishReview", match: 1 });
  assert.equal(m.stats.p0[0], 20);
  // Day 2: Player 0 now involved in a run-out, so the record is flagged and skipped
  m.review = parseScorecard(day(85, true), s.players);
  act(s, { type: "publishReview", match: 1, accept: true });
  assert.equal(m.stats.p0[0], 20); // still Day 1 figures
  assert.ok(m.unresolved.p0);
  for (let t = 1; t <= 4; t++)
    for (let id of m.lineups[t])
      if (!m.stats[id]) m.stats[id] = Array(14).fill(0);
  assert.throws(
    () => act(s, { type: "finalise", match: 1 }),
    /Review flagged players before finalising: Player 0/,
  );
  // managers do not see internal review flags
  assert.equal(visible(s, manager(1)).matches[0].unresolved, undefined);
  // option A: correct manually
  act(s, {
    type: "stats",
    match: 1,
    player: "p0",
    values: [85, ...Array(13).fill(0)],
  });
  assert.equal(m.unresolved.p0, undefined);
  act(s, { type: "finalise", match: 1 });
});

test("flagged player can be confirmed as-is; a later clean import also clears the flag", () => {
  let s = drafted(),
    m = s.matches[0];
  m.review = parseScorecard(day(20, false), s.players);
  act(s, { type: "publishReview", match: 1 });
  m.review = parseScorecard(day(30, true), s.players);
  act(s, { type: "publishReview", match: 1, accept: true });
  assert.throws(
    () => apply(s, manager(1), { type: "confirmFlag", match: 1, player: "p0" }),
    /Administrator only/,
  );
  act(s, { type: "confirmFlag", match: 1, player: "p0" });
  assert.match(s.activity[0].message, /confirmed for Player 0 after review/);
  m.review = parseScorecard(day(40, true), s.players);
  act(s, { type: "publishReview", match: 1, accept: true });
  assert.ok(m.unresolved.p0);
  m.review = parseScorecard(day(45, false), s.players);
  act(s, { type: "publishReview", match: 1 });
  assert.equal(m.unresolved.p0, undefined);
  assert.equal(m.stats.p0[0], 45);
});

test("restore validation rejects damaged competition data (reviewer's scenario)", () => {
  let s = drafted();
  const wrap = (state) => ({ format: "fsbciccc-backup-v1", state });
  assert.ok(validateBackup(wrap(structuredClone(s))));
  const broken = [
    ["negative weight", (x) => (x.weights[1] = -5)],
    ["weight not a number", (x) => (x.weights[0] = "1")],
    ["team record", (x) => (x.teams[2] = { id: 9, name: "", color: "red" })],
    ["duplicate team names", (x) => (x.teams[1].name = x.teams[0].name)],
    ["unknown role", (x) => (x.players[0].role = "Captain")],
    ["duplicate player id", (x) => x.players.push({ ...x.players[0] })],
    ["pick for wrong team", (x) => (x.draft.picks[0].team = 2)],
    ["pick of unknown player", (x) => (x.draft.picks[1].player = "ghost")],
    [
      "same player picked twice",
      (x) => (x.draft.picks[2].player = x.draft.picks[0].player),
    ],
    ["status vs picks", (x) => x.draft.picks.pop()],
    [
      "lineup with unowned player (open Test)",
      (x) => (x.matches[1].lineups[1] = [...x.matches[0].lineups[2]]),
    ],
    [
      "illegal lineup",
      (x) => (x.matches[0].lineups[1] = x.matches[0].lineups[1].slice(0, 3)),
    ],
    [
      "stats for unknown player",
      (x) => (x.matches[0].stats.ghost = Array(14).fill(0)),
    ],
    [
      "negative stat",
      (x) => (x.matches[0].stats.p0 = [-1, ...Array(13).fill(0)]),
    ],
    ["bad Test status", (x) => (x.matches[1].status = "done")],
    ["bad update time", (x) => (x.slots = ["25:00", "13:00"])],
    ["finals open early", (x) => (x.matches[3].status = "live")],
    ["squad size", (x) => (x.squadSize = 9)],
  ];
  for (let [name, damage] of broken) {
    let x = structuredClone(s);
    damage(x);
    assert.throws(() => validateBackup(wrap(x)), /Backup rejected/, name);
  }
});

test("scheduler: a missed run is caught by the next one, and a failure is retried once", () => {
  let s = initial(),
    m = s.matches[0];
  Object.assign(m, {
    auto: true,
    start: "2026-12-09",
    end: "2026-12-13",
    apiId: "x",
  });
  // 13:00 slot, run at 13:15 (the 13:00 run was missed)
  assert.equal(due(s, new Date("2026-12-09T02:15:00Z")).length, 1);
  m.attempts["2026-12-09 13:00"] = "failed";
  assert.equal(due(s, new Date("2026-12-09T02:15:00Z")).length, 1);
  m.attempts["2026-12-09 13:00"] = "failed after retry";
  assert.equal(due(s, new Date("2026-12-09T02:15:00Z")).length, 0);
  m.attempts["2026-12-09 13:00"] = "staged";
  assert.equal(due(s, new Date("2026-12-09T02:15:00Z")).length, 0);
  // outside the 30-minute window nothing runs
  delete m.attempts["2026-12-09 13:00"];
  assert.equal(due(s, new Date("2026-12-09T02:30:00Z")).length, 0);
});
