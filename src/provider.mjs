import { empty, countryCode, UserError } from "./engine.mjs";
// Problems with the cricket data service (shown to the administrator as 502).
export class ProviderError extends UserError {}
const norm = (s) =>
  String(s || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
// Conservative adapter: stage a snapshot, do not publish uncertain fielding classifications.
// Returns stats, all warnings (for display), `blocking` problems that make the whole
// scorecard unsafe, and `flagged` players whose record must be entered manually.
const isSubstitute = (o) =>
  /^\s*sub\b|\(\s*sub\s*\)|\bsubstitute\b/i.test(String(o?.name || ""));
export function parseScorecard(payload, players) {
  const cards = payload?.data?.scorecard;
  if (!Array.isArray(cards) || !cards.length)
    throw new UserError("Provider returned no scorecard");
  let stats = {},
    warnings = new Set(),
    blocking = new Set(),
    flagged = {},
    seen = new Set();
  const byId = new Map(
    players.filter((p) => p.apiId).map((p) => [String(p.apiId), p]),
  );
  const find = (o) => {
    if (!o) return null;
    let p = byId.get(String(o.id || ""));
    if (p) return p;
    let matches = players.filter((p) => norm(p.name) === norm(o.name));
    return matches.length === 1 ? matches[0] : null;
  };
  const lookup = (o) => {
    if (!o || isSubstitute(o)) return null; // substitute fielders never score
    let p = find(o);
    if (!p && o.name) warnings.add(`Not in player pool (ignored): ${o.name}`);
    return p;
  };
  const flag = (o, message) => {
    warnings.add(message);
    let p = find(o);
    if (p) (flagged[p.id] ??= []).push(message);
  };
  const block = (message) => {
    warnings.add(message);
    blocking.add(message);
  };
  const add = (o, inn, idx, n) => {
    let p = lookup(o);
    if (!p) return;
    if (!Number.isSafeInteger(n) || n < 0) {
      flag(o, `Invalid statistic for ${p.name}`);
      return;
    }
    stats[p.id] ??= empty();
    stats[p.id][inn * 7 + idx] += n;
  };
  for (let c of cards) {
    let label = String(c.inning || "");
    let match =
      label.match(/\b([12])\s*(?:st|nd)?\s*(?:innings?|$)/i) ||
      label.match(/\b([12])\b/);
    if (!match) {
      block(`Unrecognised innings: ${label}`);
      continue;
    }
    let inn = Number(match[1]) - 1;
    if (seen.has(label)) block(`Duplicate innings: ${label}`);
    seen.add(label);
    if (!Array.isArray(c.batting) || !Array.isArray(c.catching))
      block(`Incomplete batting or fielding data: ${label}`);
    let counted = {};
    for (let b of c.batting || []) {
      add(b.batsman, inn, 0, b.r ?? 0);
      let type = String(b.dismissal || "")
        .toLowerCase()
        .trim();
      if (!b.bowler?.name && !b.bowler?.id) continue;
      let id = b.bowler.id || norm(b.bowler.name);
      if (
        [
          "bowled",
          "lbw",
          "caught and bowled",
          "cb",
          "c&b",
          "hit wicket",
          "hitwicket",
          "hw",
        ].includes(type)
      ) {
        add(b.bowler, inn, 1, 1);
        counted[id] = (counted[id] || 0) + 1;
      } else if (["catch", "caught", "stumped"].includes(type)) {
        add(b.bowler, inn, 2, 1);
        counted[id] = (counted[id] || 0) + 1;
      } else if (
        !["run out", "runout", "not out", "retired hurt", ""].includes(type)
      )
        flag(
          b.bowler,
          `Unrecognised dismissal "${type}": check ${b.bowler?.name || "bowler"}`,
        );
    }
    for (let b of c.bowling || []) {
      let id = b.bowler?.id || norm(b.bowler?.name);
      if ((b.w ?? 0) !== (counted[id] || 0))
        flag(b.bowler, `Wicket count mismatch: ${b.bowler?.name || id}`);
    }
    for (let f of c.catching || []) {
      if (isSubstitute(f.catcher)) continue;
      add(f.catcher, inn, 3, f.catch ?? 0);
      add(f.catcher, inn, 4, f.stumped ?? 0);
      if ((f.runout ?? 0) > 0)
        flag(
          f.catcher,
          `Run-out needs manual entry: ${f.catcher?.name || "unknown"}`,
        );
    }
  }
  return {
    stats,
    warnings: [...warnings],
    blocking: [...blocking],
    flagged,
    at: new Date().toISOString(),
  };
}
export async function fetchReview(m, players, key) {
  if (!key) throw new UserError("CricAPI key not configured");
  if (!m.apiId) throw new UserError("No provider match ID configured");
  let u = new URL("https://api.cricapi.com/v1/match_scorecard");
  u.searchParams.set("apikey", key);
  u.searchParams.set("id", m.apiId);
  let r;
  try {
    r = await fetch(u, { signal: AbortSignal.timeout(15000) });
  } catch {
    throw new ProviderError("Cricket provider unreachable");
  }
  if (!r.ok) throw new ProviderError(`Cricket provider HTTP ${r.status}`);
  let p;
  try {
    p = await r.json();
  } catch {
    throw new ProviderError("Invalid provider response");
  }
  if (p.status && p.status !== "success")
    throw new ProviderError(
      "Cricket provider did not return success (check access/quota)",
    );
  return parseScorecard(p, players);
}
export function localClock(date) {
  let parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Australia/Melbourne",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  );
  return {
    day: `${parts.year}-${parts.month}-${parts.day}`,
    minute: Number(parts.hour) * 60 + Number(parts.minute),
  };
}
export function due(s, date) {
  let { day, minute } = localClock(date);
  let out = [];
  for (let m of s.matches) {
    if (
      !m.auto ||
      m.status === "final" ||
      !m.start ||
      day < m.start ||
      day > m.end
    )
      continue;
    for (let slot of m.slots || s.slots) {
      let [h, min] = slot.split(":").map(Number),
        delta = minute - h * 60 - min,
        key = `${day} ${slot}`;
      // 30-minute window: a missed run is caught by the next one (every 15 minutes),
      // and a failed attempt gets exactly one retry.
      if (
        delta >= 0 &&
        delta < 30 &&
        (!m.attempts[key] || m.attempts[key] === "failed")
      )
        out.push({ match: m.id, key });
    }
  }
  return out;
}
// Explicit, admin-initiated setup lookup only; no scheduled squad requests.
async function setupRequest(endpoint, params, key, fetcher) {
  if (!key)
    throw new UserError("Set CRICAPI_KEY as a production runtime secret first");
  let u = new URL("https://api.cricapi.com/v1/" + endpoint);
  u.searchParams.set("apikey", key);
  for (let [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  let r;
  try {
    r = await fetcher(u, { signal: AbortSignal.timeout(15000) });
  } catch {
    throw new ProviderError("Cricket provider unreachable");
  }
  if (!r.ok) throw new ProviderError(`Cricket provider HTTP ${r.status}`);
  let j;
  try {
    j = await r.json();
  } catch {
    throw new ProviderError("Invalid provider response");
  }
  if (j.status !== "success" || !j.data)
    throw new ProviderError(
      "Provider lookup unavailable (check coverage, plan or quota)",
    );
  return j.data;
}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function searchSeries(query, key, fetcher = fetch) {
  if (
    typeof query !== "string" ||
    query.trim().length < 3 ||
    query.length > 100
  )
    throw new UserError("Enter a series search of 3–100 characters");
  let d = await setupRequest(
    "series",
    { search: query.trim(), offset: "0" },
    key,
    fetcher,
  );
  if (!Array.isArray(d)) throw new UserError("Unexpected series response");
  return d
    .filter((x) => uuid.test(x.id) && typeof x.name === "string")
    .slice(0, 30)
    .map((x) => ({
      id: x.id,
      name: x.name,
      startDate: x.startDate,
      endDate: x.endDate,
      test: x.test,
    }));
}
export async function loadSeriesSetup(id, key, fetcher = fetch) {
  if (typeof id !== "string" || !uuid.test(id))
    throw new UserError("Invalid CricAPI series ID");
  let d = await setupRequest("series_info", { id }, key, fetcher);
  if (!Array.isArray(d.matchList))
    throw new UserError("Provider did not return a match list");
  let list = d.matchList
    .filter((m) => String(m.matchType).toLowerCase() === "test")
    .sort((a, b) => String(a.dateTimeGMT).localeCompare(String(b.dateTimeGMT)));
  if (
    list.length !== 4 ||
    list.some(
      (m) =>
        !uuid.test(m.id) ||
        !Array.isArray(m.teams) ||
        m.teams.length !== 2 ||
        !m.teams.every((t) => countryCode(t)) ||
        new Set(m.teams.map(countryCode)).size !== 2,
    )
  )
    throw new UserError(
      "This version requires four Tests between recognised Test nations; review or use a series file",
    );
  let teams = list[0].teams.map(countryCode).sort().join(",");
  if (list.some((m) => m.teams.map(countryCode).sort().join(",") !== teams))
    throw new UserError("Tests must be between the same two nations");
  let matches = list.map((m, i) => {
    let t = String(m.dateTimeGMT || "");
    if (!/^\d{4}-\d{2}-\d{2}T/.test(t))
      throw new UserError("Provider match start time missing");
    let startTime = new Date(/(Z|[+-]\d{2}:\d{2})$/.test(t) ? t : t + "Z");
    if (!Number.isFinite(+startTime))
      throw new UserError("Invalid provider match date");
    let start = localClock(startTime).day;
    let end = new Date(start + "T00:00:00Z");
    end.setUTCDate(end.getUTCDate() + 4);
    return {
      name: `Test ${i + 1} – ${m.venue || "Venue to confirm"}`.slice(0, 100),
      start,
      end: end.toISOString().slice(0, 10),
      deadline: startTime.toISOString(),
      apiId: m.id,
    };
  });
  let players = [],
    warnings = [
      "End dates estimated as five scheduled days; confirm all dates, deadlines and player roles. First-Test squad may not include all series players.",
    ];
  try {
    let groups = await setupRequest(
      "match_squad",
      { id: list[0].id },
      key,
      fetcher,
    );
    if (
      !Array.isArray(groups) ||
      groups.length !== 2 ||
      new Set(groups.map((g) => countryCode(g.teamName))).size !== 2
    )
      throw new UserError("Incomplete squad");
    for (let g of groups) {
      if (
        !list[0].teams.map(countryCode).includes(countryCode(g.teamName)) ||
        !Array.isArray(g.players)
      )
        throw new UserError("Unexpected squad data");
      for (let p of g.players) {
        if (!p.name || !p.role) {
          warnings.push("Player with missing name or role omitted");
          continue;
        }
        players.push({
          name: p.name,
          country: g.teamName,
          role: p.role,
          apiId: p.id || "",
        });
      }
    }
  } catch {
    players = [];
    warnings.push(
      "Squad feed unavailable. Import published squads separately or edit this file before saving.",
    );
  }
  return {
    bundle: {
      format: "fsbciccc-series-v1",
      title: String(d.info?.name || list[0].teams.join(" v ")).slice(0, 100),
      players,
      matches,
    },
    warnings,
  };
}
