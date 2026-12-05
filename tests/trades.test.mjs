// Swaps with undrafted players, trades between teams and one-Test trades (v0.2.6).
import test from "node:test";
import assert from "node:assert/strict";
import {
  initial,
  apply,
  order,
  squad,
  visible,
  validateBackup,
  tradingStatus,
  freeAgents,
  teamScore,
  ladder,
} from "../src/engine.mjs";

const admin = { role: "admin", team: null };
const manager = (team) => ({ role: "manager", team });
const act = (s, a, actor = admin, now) => apply(s, actor, a, now);
const ids = (s, t) => squad(s, t).map((p) => p.id);

// 32 players, 24 drafted (alternating batter/bowler), 8 left undrafted.
function drafted() {
  let s = initial();
  s.players = Array.from({ length: 32 }, (_, i) => ({
    id: "p" + i,
    name: "Player " + i,
    country: i < 16 ? "AUS" : "NZ",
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
  return s;
}
const lineupFor = (s, t) => {
  let sq = squad(s, t);
  let bat = sq.filter((p) => p.role === "Batter").map((p) => p.id),
    bowl = sq.filter((p) => p.role === "Bowler").map((p) => p.id);
  return [bat[0], bat[1], bowl[0], bowl[1] || bat[2]];
};
function play(s, match) {
  for (let t = 1; t <= 4; t++)
    if (!s.matches[match - 1].lineups[t])
      act(
        s,
        { type: "lineup", team: t, match, ids: lineupFor(s, t) },
        manager(t),
      );
  act(s, { type: "openMatch", match });
  for (let t = 1; t <= 4; t++)
    for (let id of s.matches[match - 1].lineups[t])
      act(s, { type: "stats", match, player: id, values: Array(14).fill(t) });
  act(s, { type: "finalise", match });
}

test("ownership is fixed when the draft completes; 8 undrafted players are free agents", () => {
  let s = drafted();
  assert.equal(s.draft.status, "complete");
  assert.equal(Object.keys(s.owner).length, 24);
  assert.equal(freeAgents(s).length, 8);
  assert.ok(tradingStatus(s).open);
});

test("swap: own player out, undrafted player in; lineup for an open Test is cleared", () => {
  let s = drafted();
  let lu = lineupFor(s, 1);
  act(s, { type: "lineup", team: 1, match: 1, ids: lu }, manager(1));
  let free = freeAgents(s).find((p) => p.role === "Batter");
  act(s, { type: "swap", team: 1, drop: lu[0], add: free.id }, manager(1));
  assert.equal(s.owner[free.id], 1);
  assert.equal(s.owner[lu[0]], undefined);
  assert.ok(freeAgents(s).some((p) => p.id === lu[0]));
  assert.equal(s.matches[0].lineups[1], undefined);
  assert.match(
    s.activity[0].message,
    /released .* and signed .*lineup cleared/,
  );
  assert.equal(s.moves[0].type, "swap");
  // cannot swap for another team, or sign someone already owned
  assert.throws(
    () =>
      act(
        s,
        { type: "swap", team: 2, drop: ids(s, 2)[0], add: freeAgents(s)[0].id },
        manager(1),
      ),
    /Not your team/,
  );
  assert.throws(
    () =>
      act(
        s,
        { type: "swap", team: 1, drop: ids(s, 1)[0], add: ids(s, 2)[0] },
        manager(1),
      ),
    /undrafted/,
  );
});

test("swap must leave a legal four", () => {
  let s = drafted();
  // team 1 has 3 batters and 3 bowlers; releasing bowlers for batters eventually fails
  let freeBat = () => freeAgents(s).find((p) => p.role === "Batter").id;
  let bowlers = squad(s, 1)
    .filter((p) => p.role === "Bowler")
    .map((p) => p.id);
  act(
    s,
    { type: "swap", team: 1, drop: bowlers[0], add: freeBat() },
    manager(1),
  );
  act(
    s,
    { type: "swap", team: 1, drop: bowlers[1], add: freeBat() },
    manager(1),
  );
  assert.throws(
    () =>
      act(
        s,
        { type: "swap", team: 1, drop: bowlers[2], add: freeBat() },
        manager(1),
      ),
    /legal lineup/,
  );
});

test("window: closed from the deadline until the Test is finalised", () => {
  let s = drafted();
  let deadline = Date.parse("2026-12-09T02:20:00Z");
  act(s, {
    type: "matchSettings",
    match: 1,
    name: "Test 1",
    start: "2026-12-09",
    end: "2026-12-13",
    deadline: new Date(deadline).toISOString(),
  });
  let after = deadline + 1000,
    swap = {
      type: "swap",
      team: 1,
      drop: ids(s, 1)[0],
      add: freeAgents(s).find((p) => p.role === "Batter").id,
    };
  assert.ok(tradingStatus(s, deadline - 1000).open);
  assert.equal(tradingStatus(s, after).open, false);
  assert.throws(() => act(s, swap, manager(1), after), /Closed: Test 1/);
  for (let t = 1; t <= 4; t++)
    act(
      s,
      { type: "lineup", team: t, match: 1, ids: lineupFor(s, t) },
      manager(t),
      deadline - 1000,
    );
  act(s, { type: "openMatch", match: 1 }, admin, after);
  assert.throws(() => act(s, swap, manager(1), after), /Closed/);
  for (let t = 1; t <= 4; t++)
    for (let id of s.matches[0].lineups[t])
      act(
        s,
        { type: "stats", match: 1, player: id, values: Array(14).fill(1) },
        admin,
        after,
      );
  act(s, { type: "finalise", match: 1 }, admin, after);
  assert.ok(tradingStatus(s, after).open);
  act(s, swap, manager(1), after);
});

test("trade: propose, accept, uneven 2-for-1; offers hidden from other managers", () => {
  let s = drafted();
  let give = squad(s, 1)
      .filter((p) => p.role === "Batter")
      .slice(0, 2)
      .map((p) => p.id),
    get = [squad(s, 2).find((p) => p.role === "Batter").id];
  act(s, { type: "proposeTrade", to: 2, give, get }, manager(1));
  let tr = s.trades[0];
  assert.equal(tr.status, "proposed");
  assert.equal(visible(s, manager(3)).trades.length, 0);
  assert.equal(visible(s, manager(2)).trades.length, 1);
  assert.throws(
    () =>
      act(s, { type: "respondTrade", trade: tr.id, accept: true }, manager(1)),
    /receiving manager/,
  );
  assert.throws(
    () =>
      act(s, { type: "respondTrade", trade: tr.id, accept: true }, manager(3)),
    /receiving manager/,
  );
  act(s, { type: "respondTrade", trade: tr.id, accept: true }, manager(2));
  assert.equal(squad(s, 1).length, 5);
  assert.equal(squad(s, 2).length, 7);
  assert.ok(give.every((id) => s.owner[id] === 2));
  assert.equal(visible(s, manager(3)).trades.length, 1); // completed trades are public
  assert.throws(
    () =>
      act(s, { type: "respondTrade", trade: tr.id, accept: true }, manager(2)),
    /no longer open/,
  );
});

test("trade: decline, withdraw, and offers cancelled when players move", () => {
  let s = drafted();
  const offer = (from, to, a, b) =>
    act(
      s,
      {
        type: "proposeTrade",
        to,
        give: [ids(s, from)[a]],
        get: [ids(s, to)[b]],
      },
      manager(from),
    );
  offer(1, 2, 0, 0);
  act(
    s,
    { type: "respondTrade", trade: s.trades[0].id, accept: false },
    manager(2),
  );
  assert.equal(s.trades[0].status, "rejected");
  offer(1, 2, 0, 0);
  assert.throws(
    () => act(s, { type: "cancelTrade", trade: s.trades[1].id }, manager(2)),
    /made the offer/,
  );
  act(s, { type: "cancelTrade", trade: s.trades[1].id }, manager(1));
  assert.equal(s.trades[1].status, "cancelled");
  // offer involving a player who is then swapped out gets cancelled automatically
  let p = ids(s, 1)[0];
  offer(1, 3, 0, 0);
  act(
    s,
    {
      type: "swap",
      team: 1,
      drop: p,
      add: freeAgents(s).find((x) => x.role === "Batter").id,
    },
    manager(1),
  );
  assert.equal(s.trades[2].status, "cancelled");
  assert.equal(s.trades[2].note, "Players no longer available");
});

test("trade: rejected if a team could not field a legal four", () => {
  let s = drafted();
  let bowlers1 = squad(s, 1)
      .filter((p) => p.role === "Bowler")
      .map((p) => p.id),
    bat2 = squad(s, 2)
      .filter((p) => p.role === "Batter")
      .map((p) => p.id);
  assert.throws(
    () =>
      act(
        s,
        { type: "proposeTrade", to: 2, give: bowlers1, get: [bat2[0]] },
        manager(1),
      ),
    /could not field a legal lineup/,
  );
});

test("one-Test trade: borrowed player usable only that Test, returns automatically at finalise", () => {
  let s = drafted();
  let lent = squad(s, 2).find((p) => p.role === "Bowler").id,
    sent = squad(s, 1).find((p) => p.role === "Bowler").id;
  act(
    s,
    { type: "proposeTrade", to: 2, give: [sent], get: [lent], loan: true },
    manager(1),
  );
  act(
    s,
    { type: "respondTrade", trade: s.trades[0].id, accept: true },
    manager(2),
  );
  assert.equal(s.trades[0].loanMatch, 1);
  assert.equal(s.owner[lent], 1);
  // the loaned player cannot be released or traded on, or picked for Test 2
  assert.throws(
    () =>
      act(
        s,
        { type: "swap", team: 1, drop: lent, add: freeAgents(s)[0].id },
        manager(1),
      ),
    /one-Test trade/,
  );
  let bat1 = squad(s, 1)
    .filter((p) => p.role === "Batter")
    .map((p) => p.id);
  assert.throws(
    () =>
      act(
        s,
        {
          type: "lineup",
          team: 1,
          match: 2,
          ids: [bat1[0], bat1[1], lent, bat1[2]],
        },
        manager(1),
      ),
    /only on loan for Test 1/,
  );
  act(
    s,
    {
      type: "lineup",
      team: 1,
      match: 1,
      ids: [bat1[0], bat1[1], lent, bat1[2]],
    },
    manager(1),
  );
  play(s, 1);
  // points from Test 1 stay with team 1, ownership goes back
  assert.ok(s.matches[0].lineups[1].includes(lent));
  assert.equal(s.owner[lent], 2);
  assert.equal(s.owner[sent], 1);
  assert.equal(s.trades[0].status, "returned");
  assert.match(s.activity[0].message, /1 one-Test trade returned/);
  assert.equal(
    teamScore(s, s.matches[0], 1),
    ((4 * 14 * [1, 20, 15, 5, 5, 10, 5].reduce((a, b) => a + b)) / 7) * 1,
  );
  assert.ok(ladder(s).length === 4);
});

test("administrator can record, reverse and end trades; draft undo blocked after moves", () => {
  let s = drafted();
  let a1 = ids(s, 1)[0],
    a3 = ids(s, 3)[0];
  act(s, {
    type: "proposeTrade",
    from: 1,
    to: 3,
    give: [a1],
    get: [a3],
    record: true,
  });
  assert.equal(s.trades[0].status, "accepted");
  assert.match(s.activity[0].message, /Administrator recorded trade/);
  assert.throws(
    () => act(s, { type: "reverseTrade", trade: s.trades[0].id }, manager(1)),
    /Administrator only/,
  );
  act(s, { type: "reverseTrade", trade: s.trades[0].id });
  assert.equal(s.owner[a1], 1);
  assert.equal(s.trades[0].status, "reversed");
  act(s, {
    type: "proposeTrade",
    from: 1,
    to: 3,
    give: [a1],
    get: [a3],
    loan: true,
    record: true,
  });
  act(s, { type: "returnLoan", trade: s.trades[1].id });
  assert.equal(s.owner[a1], 1);
  assert.throws(() => act(s, { type: "undoPick" }), /after swaps or trades/);
});

test("backups with trades restore; damaged ownership is rejected", () => {
  let s = drafted();
  act(s, {
    type: "proposeTrade",
    from: 1,
    to: 2,
    give: [ids(s, 1)[0]],
    get: [ids(s, 2)[0]],
    record: true,
  });
  play(s, 1);
  const wrap = (x) => ({ format: "fsbciccc-backup-v1", state: x });
  assert.ok(validateBackup(wrap(structuredClone(s))));
  let bad = structuredClone(s);
  bad.owner.ghost = 1;
  assert.throws(() => validateBackup(wrap(bad)), /ownership/);
  bad = structuredClone(s);
  bad.trades[0].status = "maybe";
  assert.throws(() => validateBackup(wrap(bad)), /trade record/);
});

test("offer expiry: 24 h, 48 h or the next deadline; never later than the deadline", () => {
  let s = drafted();
  let now = Date.parse("2026-12-06T00:00:00Z"),
    deadline = Date.parse("2026-12-09T02:20:00Z");
  act(
    s,
    {
      type: "matchSettings",
      match: 1,
      name: "Test 1",
      start: "2026-12-09",
      end: "2026-12-13",
      deadline: new Date(deadline).toISOString(),
    },
    admin,
    now,
  );
  const offer = (expiry, at = now) =>
    act(
      s,
      {
        type: "proposeTrade",
        to: 2,
        give: [ids(s, 1)[0]],
        get: [ids(s, 2)[0]],
        expiry,
      },
      manager(1),
      at,
    );
  offer("24h");
  offer("48h");
  offer("deadline");
  let [a, b, c] = s.trades;
  assert.equal(Date.parse(a.expiresAt), now + 24 * 3600000);
  assert.equal(Date.parse(b.expiresAt), now + 48 * 3600000);
  assert.equal(Date.parse(c.expiresAt), deadline);
  assert.throws(() => offer("forever"), /expires/);
  // after 24 hours the first offer can no longer be accepted, and shows as expired
  let later = now + 24 * 3600000 + 1;
  assert.equal(visible(s, manager(2), later).trades[0].status, "expired");
  assert.throws(
    () =>
      act(
        s,
        { type: "respondTrade", trade: a.id, accept: true },
        manager(2),
        later,
      ),
    /no longer open/,
  );
  assert.equal(a.status, "expired");
  act(
    s,
    { type: "respondTrade", trade: b.id, accept: true },
    manager(2),
    later,
  );
  assert.equal(b.status, "accepted");
  // 48 hours offered close to the deadline is cut back to the deadline
  act(
    s,
    {
      type: "proposeTrade",
      to: 4,
      give: [ids(s, 3)[0]],
      get: [ids(s, 4)[0]],
      expiry: "48h",
    },
    manager(3),
    deadline - 3600000,
  );
  assert.equal(Date.parse(s.trades.at(-1).expiresAt), deadline);
});

test("offer expiry: 'next deadline' needs a deadline to be set", () => {
  let s = drafted();
  assert.throws(
    () =>
      act(
        s,
        {
          type: "proposeTrade",
          to: 2,
          give: [ids(s, 1)[0]],
          get: [ids(s, 2)[0]],
          expiry: "deadline",
        },
        manager(1),
      ),
    /no selection deadline set/,
  );
});

test("late squad additions: players can be added after the draft and signed in a swap", () => {
  let s = drafted();
  act(s, {
    type: "addPlayer",
    name: "Late Call-up",
    country: "NZ",
    role: "Bowler",
  });
  assert.match(s.activity[0].message, /as an undrafted player/);
  let late = s.players.find((p) => p.name === "Late Call-up");
  assert.ok(freeAgents(s).some((p) => p.id === late.id));
  act(s, {
    type: "importPlayers",
    players: [{ name: "Another Late", country: "AUS", role: "Batter" }],
  });
  assert.match(s.activity[0].message, /as undrafted players/);
  let drop = squad(s, 1).find((p) => p.role === "Bowler").id;
  act(s, { type: "swap", team: 1, drop, add: late.id }, manager(1));
  assert.equal(s.owner[late.id], 1);
  assert.throws(
    () =>
      act(
        s,
        { type: "addPlayer", name: "X", country: "NZ", role: "Bowler" },
        manager(1),
      ),
    /Administrator only/,
  );
  assert.throws(
    () => act(s, { type: "removePlayer", player: late.id }),
    /locked/,
  );
});
