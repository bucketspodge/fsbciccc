import test from "node:test";
import assert from "node:assert/strict";
import {
  initial,
  apply,
  order,
  legal,
  squad,
  score,
  teamScore,
  ladder,
  fixtures,
  visible,
  parsePlayerImport,
  validatePlayerImport,
} from "../src/engine.mjs";
import { due, parseScorecard } from "../src/provider.mjs";
const admin = { role: "admin" };
const manager = (team) => ({ role: "manager", team });
const state = () => {
  let s = initial();
  s.players = Array.from({ length: 28 }, (_, i) => ({
    id: "p" + i,
    name: "Player " + i,
    country: i < 14 ? "AUS" : "NZ",
    role: i % 2 ? "Bowler" : "Batter",
  }));
  return s;
};
const act = (s, a, actor = admin) => apply(s, actor, a);
const drafted = () => {
  let s = state();
  act(s, { type: "startDraft" });
  for (let t of order(s)) {
    let i = s.draft.picks.length;
    let free = s.players.filter(
      (p) => !s.draft.picks.some((x) => x.player === p.id),
    );
    let want = squad(s, t).length % 2 ? "Bowler" : "Batter";
    let p = free.find((p) => p.role === want);
    act(s, { type: "pick", team: t, player: p.id }, manager(t));
  }
  return s;
};
test("score uses historical weights across both innings", () =>
  assert.equal(
    score([106, 0, 0, 1, 0, 0, 0, 8, 0, 0, 0, 0, 0, 0], initial().weights),
    119,
  ));
test("snake order, auth, duplicate pick and pause", () => {
  let s = state();
  assert.deepEqual(order(s).slice(0, 8), [1, 2, 3, 4, 4, 3, 2, 1]);
  act(s, { type: "startDraft" });
  assert.throws(() =>
    act(s, { type: "pick", team: 1, player: "p0" }, manager(2)),
  );
  act(s, { type: "pick", team: 1, player: "p0" }, manager(1));
  assert.throws(() =>
    act(s, { type: "pick", team: 2, player: "p0" }, manager(2)),
  );
  act(s, { type: "pauseDraft" });
  assert.throws(() =>
    act(s, { type: "pick", team: 2, player: "p1" }, manager(2)),
  );
});
test("lineup authorization, no duplicates, role minimums and deadline", () => {
  let s = drafted();
  let ids = squad(s, 1)
    .slice(0, 4)
    .map((p) => p.id);
  assert(legal(s, ids));
  assert(!legal(s, [ids[0], ids[0], ids[1], ids[2]]));
  assert.throws(() =>
    act(s, { type: "lineup", team: 1, match: 1, ids }, manager(2)),
  );
  act(s, { type: "lineup", team: 1, match: 1, ids }, manager(1));
  assert.equal(
    Object.keys(visible(s, manager(2)).matches[0].lineups).length,
    0,
  );
  s.matches[0].deadline = "2000-01-01T00:00:00Z";
  assert.throws(() =>
    act(s, { type: "lineup", team: 1, match: 1, ids }, manager(1)),
  );
});
test("four-round workflow including 0–0 draw, finals, manual protection", () => {
  let s = drafted();
  for (let match = 1; match <= 3; match++) {
    for (let t = 1; t <= 4; t++) {
      let ids = squad(s, t)
        .slice(0, 4)
        .map((p) => p.id);
      act(s, { type: "lineup", team: t, match, ids }, manager(t));
    }
    act(s, { type: "openMatch", match });
    assert.throws(() => act(s, { type: "finalise", match }));
    for (let t = 1; t <= 4; t++)
      for (let id of s.matches[match - 1].lineups[t])
        act(s, {
          type: "stats",
          match,
          player: id,
          values: Array(14).fill(match === 1 ? 0 : t),
        });
    let m = s.matches[match - 1],
      id = m.lineups[1][0];
    // v0.2.21: an API import, then a manual correction, then another import:
    // the corrected fields stay as entered
    m.review = { stats: { [id]: Array(14).fill(99) }, warnings: [] };
    act(s, { type: "publishReview", match });
    act(s, {
      type: "stats",
      match,
      player: id,
      values: Array(14).fill(match === 1 ? 0 : 1),
    });
    m.review = { stats: { [id]: Array(14).fill(99) }, warnings: [] };
    act(s, { type: "publishReview", match });
    assert.equal(m.stats[id][0], match === 1 ? 0 : 1);
    act(s, { type: "finalise", match });
    assert.throws(() =>
      act(s, { type: "stats", match, player: id, values: Array(14).fill(0) }),
    );
  }
  assert(ladder(s).every((t) => t.d === 1));
  assert.equal(fixtures(s, 4).length, 2);
});
test("two default update slots, third optional, only during test dates, at most one per slot", () => {
  let s = initial(),
    m = s.matches[0];
  Object.assign(m, { auto: true, start: "2026-12-09", end: "2026-12-13" });
  assert.equal(due(s, new Date("2026-12-09T02:00:00Z")).length, 1);
  assert.equal(due(s, new Date("2026-12-09T07:30:00Z")).length, 1);
  m.attempts["2026-12-09 13:00"] = "staged";
  assert.equal(due(s, new Date("2026-12-09T02:00:00Z")).length, 0);
  assert.equal(due(s, new Date("2026-12-14T02:00:00Z")).length, 0);
  act(s, { type: "slots", slots: ["10:00", "13:00", "18:30"] });
  assert.equal(s.slots.length, 3);
});
test("provider recognises assisted wickets and flags run-outs", () => {
  let p = [
    { id: "a", name: "A" },
    { id: "b", name: "B" },
  ];
  let x = parseScorecard(
    {
      data: {
        scorecard: [
          {
            inning: "Australia Inning 1",
            batting: [
              {
                batsman: { name: "A" },
                r: 50,
                dismissal: "catch",
                bowler: { name: "B" },
              },
            ],
            bowling: [{ bowler: { name: "B" }, w: 1 }],
            catching: [{ catcher: { name: "B" }, catch: 1, runout: 1 }],
          },
        ],
      },
    },
    p,
  );
  assert.equal(x.stats.a[0], 50);
  assert.equal(x.stats.b[2], 1);
  assert.equal(x.stats.b[3], 1);
  assert.equal(x.warnings.length, 1);
});

test("bulk CSV and spreadsheet paste normalise roles and countries", () => {
  let csv =
    '\uFEFFName,Country,Role,Provider ID\r\n"Example, A",Australia,All-rounder / Batter,one\r\nExample B,NZ,WK/Bat,two';
  let rows = parsePlayerImport(csv);
  assert.deepEqual(rows, [
    {
      name: "Example, A",
      country: "AUS",
      role: "All-rounder / Batter",
      apiId: "one",
    },
    {
      name: "Example B",
      country: "NZ",
      role: "Wicket-keeper / Batter",
      apiId: "two",
    },
  ]);
  assert.equal(
    parsePlayerImport("Example C\tNew Zealand\tBowler")[0].country,
    "NZ",
  );
  let s = initial();
  act(s, { type: "importPlayers", players: rows });
  assert.equal(s.players.length, 2);
  assert.equal(new Set(s.players.map((x) => x.id)).size, 2);
});
test("bulk import rejects duplicates, bad rows, unauthorized or locked writes atomically", () => {
  let s = initial(),
    rows = parsePlayerImport(
      "Example A,AUS,Batter,id1\nExample B,NZ,Bowler,id2",
    );
  assert.throws(
    () => act(s, { type: "importPlayers", players: rows }, manager(1)),
    /Administrator/,
  );
  assert.throws(
    () =>
      act(s, {
        type: "importPlayers",
        players: [rows[0], { ...rows[1], role: "nonsense" }],
      }),
    /role/,
  );
  assert.throws(
    () => act(s, { type: "importPlayers", players: [rows[0], { ...rows[0] }] }),
    /duplicate/,
  );
  assert.equal(s.players.length, 0);
  act(s, { type: "importPlayers", players: rows });
  assert.throws(
    () => validatePlayerImport(s, [{ ...rows[0], name: " example  a " }]),
    /duplicate/,
  );
  assert.throws(
    () => validatePlayerImport(s, [{ ...rows[0], name: "Other" }]),
    /duplicate provider/,
  );
  assert.throws(() => parsePlayerImport("A,UnknownCountry,Batter"), /country/);
  assert.throws(() => parsePlayerImport('A,NZ,"Bowler'), /quotation/);
  // v0.2.8: after the draft starts, imports are allowed and join as undrafted players
  s.draft.status = "live";
  act(s, {
    type: "importPlayers",
    players: [{ name: "Other", country: "NZ", role: "Bowler" }],
  });
  assert.equal(s.players.length, 3);
  assert.match(s.activity[0].message, /undrafted/);
});

test("administrator can save seven scoring weights; invalid or manager writes are rejected", () => {
  let s = initial(),
    old = [...s.weights],
    next = [2, 25, 18, 6, 7, 12, 0];
  for (let weights of [
    [1, 2],
    [-1, 20, 15, 5, 5, 10, 5],
    [1, 20, 15, 5, 5, 10, 1.5],
    [1, 20, 15, 5, 5, 10, 1001],
    [1, 20, 15, 5, 5, 10, "5"],
  ])
    assert.throws(
      () => act(s, { type: "weights", weights }),
      /seven whole-number/,
    );
  assert.throws(
    () => act(s, { type: "weights", weights: next }, manager(1)),
    /Administrator/,
  );
  assert.deepEqual(s.weights, old);
  act(s, { type: "weights", weights: next });
  assert.deepEqual(s.weights, next);
  next[0] = 99;
  assert.equal(s.weights[0], 2);
  assert.equal(
    score([10, 1, 1, 1, 1, 1, 1, 20, 1, 0, 0, 0, 0, 0], s.weights),
    153,
  );
});
test("new weights flow into team totals and ladder, lock at first open Test", () => {
  let s = drafted();
  let m = s.matches[0];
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
  let p = m.lineups[1][0],
    q = m.lineups[2][0];
  let runs = Array(14).fill(0),
    wk = Array(14).fill(0);
  runs[0] = 30;
  wk[1] = 1;
  act(s, { type: "stats", match: 1, player: p, values: runs });
  act(s, { type: "stats", match: 1, player: q, values: wk });
  assert.equal(teamScore(s, m, 1), 30);
  assert.equal(teamScore(s, m, 2), 20);
  act(s, { type: "weights", weights: [1, 40, 15, 5, 5, 10, 5] });
  assert.equal(teamScore(s, m, 2), 40);
  act(s, { type: "openMatch", match: 1 });
  assert.throws(
    () => act(s, { type: "weights", weights: [1, 20, 15, 5, 5, 10, 5] }),
    /locked/,
  );
  for (let id of Object.values(m.lineups).flat())
    if (!Object.hasOwn(m.stats, id))
      act(s, {
        type: "stats",
        match: 1,
        player: id,
        values: Array(14).fill(0),
      });
  act(s, { type: "finalise", match: 1 });
  assert.equal(ladder(s).find((t) => t.id === 2).w, 1);
  assert.equal(ladder(s).find((t) => t.id === 1).l, 1);
  assert.equal(ladder(s).find((t) => t.id === 2).for, 40);
  assert.throws(
    () => act(s, { type: "weights", weights: [1, 20, 15, 5, 5, 10, 5] }),
    /locked/,
  );
});
