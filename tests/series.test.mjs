import test from "node:test";
import assert from "node:assert/strict";
import {
  initial,
  apply,
  validateSeriesImport,
  parsePlayerImport,
} from "../src/engine.mjs";
import { searchSeries, loadSeriesSetup } from "../src/provider.mjs";
const uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const dates = ["2026-12-09", "2026-12-17", "2026-12-26", "2027-01-04"];
const mock = async (u) => {
  assert.equal(u.hostname, "api.cricapi.com");
  let data;
  if (u.pathname.endsWith("/series"))
    data = [{ id: uid(9), name: "England v India", test: 4 }];
  else if (u.pathname.endsWith("/series_info"))
    data = {
      info: { name: "England v India" },
      matchList: dates.map((d, i) => ({
        id: uid(i + 1),
        matchType: "test",
        teams: ["England", "India"],
        dateTimeGMT: d + "T02:20:00",
        venue: "Venue " + i,
      })),
    };
  else if (u.pathname.endsWith("/match_squad"))
    data = [
      {
        teamName: "England",
        players: [{ id: uid(20), name: "A Player", role: "WK-Batsman" }],
      },
      {
        teamName: "India",
        players: [{ id: uid(21), name: "B Player", role: "Bowler" }],
      },
    ];
  else throw Error("unexpected endpoint");
  return Response.json({ status: "success", data });
};
test("provider search and setup preview via mocked API, including dates and IDs", async () => {
  let q = await searchSeries("England India", "test", mock);
  assert.equal(q[0].id, uid(9));
  let r = await loadSeriesSetup(q[0].id, "test", mock),
    s = initial(),
    b = validateSeriesImport(s, r.bundle);
  assert.equal(b.players.length, 2);
  assert.equal(b.players[0].role, "Wicket-keeper / Batter");
  assert.equal(b.players[0].country, "ENG");
  assert.equal(b.matches[0].start, dates[0]);
  assert.equal(b.matches[0].end, "2026-12-13");
  assert.equal(b.matches[0].apiId, uid(1));
  assert.equal(b.matches[0].auto, false);
  assert.equal(s.players.length, 0);
  assert.throws(
    () =>
      apply(
        s,
        { role: "manager", team: 1 },
        { type: "importSeries", bundle: b },
      ),
    /Administrator/,
  );
  apply(s, { role: "admin" }, { type: "importSeries", bundle: b });
  assert.equal(s.players.length, 2);
  assert.equal(s.title, "England v India");
  assert.equal(s.matches[0].name, "Test 1 – Venue 0");
  assert.equal(s.teams[0].name, initial().teams[0].name);
  // v0.2.12: re-importing the same file adds no duplicates; existing players are kept
  apply(s, { role: "admin" }, { type: "importSeries", bundle: b });
  assert.equal(s.players.length, 2);
  assert.match(
    s.activity[0].message,
    /0 new players \(2 already in the pool kept unchanged\)/,
  );
  // a changed classification in the file does not overwrite the administrator's
  let changed = structuredClone(b);
  changed.players[0].role =
    changed.players[0].role === "Bowler" ? "Batter" : "Bowler";
  let preview = validateSeriesImport(s, changed);
  assert.equal(preview.players.length, 0);
  assert.equal(preview.differences.length, 1);
  apply(s, { role: "admin" }, { type: "importSeries", bundle: changed });
  assert.notEqual(s.players[0].role, changed.players[0].role);
  // duplicates within the file itself are still rejected
  let dup = structuredClone(b);
  dup.players.push(
    { ...dup.players[0], name: "Brand New" },
    { ...dup.players[0], name: "Brand New" },
  );
  assert.throws(() => validateSeriesImport(s, dup), /duplicate/);
});
test("invalid dates, overlapping dates, duplicate match IDs and locked imports are rejected", async () => {
  let { bundle } = await loadSeriesSetup(uid(9), "test", mock);
  let s = initial();
  for (let patch of [
    { start: "2026-02-30" },
    { end: "2027-01-01" },
    { deadline: "2027-01-01T00:00:00Z" },
  ]) {
    let b = structuredClone(bundle);
    Object.assign(b.matches[0], patch);
    assert.throws(() => validateSeriesImport(s, b));
  }
  let b = structuredClone(bundle);
  b.matches[1].apiId = b.matches[0].apiId;
  assert.throws(() => validateSeriesImport(s, b), /duplicate/);
  assert.equal(s.players.length, 0);
  s.draft.status = "live";
  assert.throws(() => validateSeriesImport(s, bundle), /locked/);
});
test("provider squad failure preserves schedule preview, missing key fails without a request", async () => {
  let calls = 0;
  let fetcher = async (u) => {
    calls++;
    if (u.pathname.endsWith("/match_squad"))
      return Response.json({ status: "failure" });
    return mock(u);
  };
  await assert.rejects(
    () => loadSeriesSetup(uid(9), "", fetcher),
    /CRICAPI_KEY/,
  );
  assert.equal(calls, 0);
  let r = await loadSeriesSetup(uid(9), "test", fetcher);
  assert.equal(calls, 2);
  assert.equal(r.bundle.players.length, 0);
  assert.equal(r.bundle.matches.length, 4);
  assert.match(r.warnings.join(" "), /Squad feed unavailable/);
});
