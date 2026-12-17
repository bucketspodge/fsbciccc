import {
  labels,
  appearanceStatus,
  appearanceLabels, appearanceXIChoices,
  roles,
  countries,
  empty,
  score,
  playerSeriesPoints,
  currentFantasyTeam, fantasySelection,
  previousTest, previousTestPoints, previousLineup, lastTestEvidence, availabilityLabels,
  order,
  squad,
  legal,
  locked,
  teamScore,
  scheduleDiagnostics,
  ladderSnapshot,
  fixtures,
  initial,
  apply,
  visible,
  parsePlayerImport,
  validatePlayerImport,
  validateSeriesImport,
  overrideFields,
  reviewPlan,
  RUNOUT_FIELDS,
  statName,
  tradingStatus,
  activeLoan,
  nextTest,
  lastTestStatus,
  validateLastTestXI,
  validateCareerImport,
  commissionerPermissions,
  draftTimer,
  draftTimerRemaining,
} from "./engine.js?v=0.2.32";
import {
  defaultDraftFilters,
  draftPlayerRows,
} from "./draft-filters.js?v=0.2.32";
import { scoringWeightsView } from "./scoring-editor.js?v=0.2.32";
import { renderLadder } from "./ladder-view.js?v=0.2.32";
import { publishedPlayerRows, freeAgentRows, tradePlayerRows } from "./player-scores.js?v=0.2.32";
let ladderChoice = null;
const $ = (id) => document.getElementById(id),
  e = (v) =>
    String(v ?? "").replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c],
    );
function safeGet(store, key) {
  try {
    return store.getItem(key);
  } catch {
    return null;
  }
}
function safeSet(store, key, value) {
  try {
    store.setItem(key, value);
  } catch {}
}
function safeRemove(store, key) {
  try {
    store.removeItem(key);
  } catch {}
}
const invitation = new URLSearchParams(location.hash.slice(1));
const managerNames = ["Ben", "Rodney", "Matt", "Mitch"];
const demo =
  new URLSearchParams(location.search).has("demo") ||
  location.protocol === "file:";
// Sign-in persists on this device (managers 14 days, administrator 12 hours).
const saveToken = (t) => {
  safeSet(localStorage, "fs-token", t);
  safeRemove(sessionStorage, "fs-token");
};
const clearToken = () => {
  safeRemove(localStorage, "fs-token");
  safeRemove(sessionStorage, "fs-token");
};
let token =
    safeGet(localStorage, "fs-token") ||
    safeGet(sessionStorage, "fs-token") ||
    "",
  actor = null,
  s = null,
  version = -1,
  tab = "Overview",
  matchId = 1,
  teamId = 1,
  draftFilters = defaultDraftFilters(),
  scorePlayer = "",
  archive = [],
  forcePick = false,
  tradeWith = 0;
let demoState = initial();
const examples = [
  ["Travis Head", "AUS", "Batter"],
  ["Steven Smith", "AUS", "Batter"],
  ["Marnus Labuschagne", "AUS", "Batter"],
  ["Usman Khawaja", "AUS", "Batter"],
  ["Alex Carey", "AUS", "Wicket-keeper / Batter"],
  ["Cameron Green", "AUS", "All-rounder / Batter"],
  ["Pat Cummins", "AUS", "Bowler"],
  ["Mitchell Starc", "AUS", "Bowler"],
  ["Josh Hazlewood", "AUS", "Bowler"],
  ["Nathan Lyon", "AUS", "Bowler"],
  ["Scott Boland", "AUS", "Bowler"],
  ["Beau Webster", "AUS", "All-rounder"],
  ["Kane Williamson", "NZ", "Batter"],
  ["Tom Latham", "NZ", "Batter"],
  ["Devon Conway", "NZ", "Batter"],
  ["Daryl Mitchell", "NZ", "Batter"],
  ["Rachin Ravindra", "NZ", "All-rounder / Batter"],
  ["Tom Blundell", "NZ", "Wicket-keeper / Batter"],
  ["Matt Henry", "NZ", "Bowler"],
  ["Kyle Jamieson", "NZ", "Bowler"],
  ["Will O’Rourke", "NZ", "Bowler"],
  ["Mitchell Santner", "NZ", "All-rounder / Bowler"],
  ["Glenn Phillips", "NZ", "All-rounder"],
  ["Tim Seifert", "NZ", "Wicket-keeper / Batter"],
  ["Will Young", "NZ", "Batter"],
  ["Jacob Duffy", "NZ", "Bowler"],
  ["Michael Bracewell", "NZ", "All-rounder"],
  ["Ben Sears", "NZ", "Bowler"],
];
if (demo) {
  try {
    demoState = JSON.parse(safeGet(localStorage, "fs-demo")) || initial();
  } catch {}
  if (!demoState.players.length)
    demoState.players = examples.map(([name, country, role], i) => ({
      id: `demo-${i}`,
      name,
      country,
      role,
      apiId: "",
    }));
}
function toast(msg, bad = false) {
  let n = $("notice");
  n.textContent = msg;
  n.className = bad ? "error" : "";
  n.style.display = "block";
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (n.style.display = "none"), 4500);
}
let clockOffset = Date.now() - performance.now();
const draftNow = () => performance.now() + clockOffset;
async function api(path, data) {
  if (demo) {
    if (path === "login") {
      actor = {
        role: data.account === "admin" ? "admin" : "manager",
        team: Number(data.account),
      };
      return { token: "demo", actor };
    }
    if (path === "action") {
      if (data.type === "fetch")
        throw Error("Demo does not call external APIs");
      let copy = structuredClone(demoState);
      apply(copy, actor, data);
      demoState = copy;
      safeSet(localStorage, "fs-demo", JSON.stringify(copy));
      version++;
    }
    return { state: visible(demoState, actor), actor, version };
  }
  const sent = performance.now();
  let res = await fetch("/api/" + path, {
    method: data ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + token,
    },
    ...(data ? { body: JSON.stringify(data) } : {}),
  });
  let j;
  try {
    j = await res.json();
  } catch {
    throw Error("Unexpected response from server (" + res.status + ")");
  }
  if (res.status === 401 && path !== "login" && path !== "password") {
    clearToken();
    token = "";
    actor = null;
    s = null;
    login();
    throw Error("Your session has ended. Please sign in again.");
  }
  if (!res.ok) throw Error(j.error || "Request failed");
  if (Number.isFinite(j.serverTime)) clockOffset = j.serverTime - (sent + performance.now()) / 2;
  return j;
}
async function load(renderNow = true) {
  let j = await api("state");
  s = j.state;
  actor = j.actor;
  version = j.version;
  if (renderNow) render();
}
async function act(a) {
  try {
    let j = await api("action", a);
    s = j.state;
    actor = j.actor;
    version = j.version;
    const fetched = a.type === "fetch" ? s.matches.find(m=>m.id===a.match)?.lastUpdate : null;
    toast(fetched?.status === "failed" ? fetched.message : fetched?.status === "awaiting review" ? "Scorecard retrieved — review before publishing" : "Saved", fetched?.status === "failed");
    render();
  } catch (err) {
    toast(err.message, true);
  }
}
const admin = () => actor?.role === "admin",
  can = permission => admin() || !!actor?.permissions?.includes(permission),
  commissioner = () => !admin() && !!actor?.permissions?.length,
  team = (t) => s.teams.find((x) => x.id === t),
  player = (id) => s.players.find((p) => p.id === id),
  m = () => s.matches.find((x) => x.id === matchId),
  chip = (v, cl = "") => `<span class="chip ${cl}">${e(v)}</span>`,
  btn = (t, a, cl = "", disabled = false) =>
    `<button data-action="${e(JSON.stringify(a))}" class="${cl}" ${disabled ? "disabled" : ""}>${e(t)}</button>`,
  name = (t) =>
    `<span class="teamdot" style="background:${e(team(t)?.color)}"></span>${e(team(t)?.name)}`,
  opts = (list, value) =>
    list
      .map(
        ([v, n]) =>
          `<option value="${e(v)}" ${String(v) === String(value) ? "selected" : ""}>${e(n)}</option>`,
      )
      .join(""),
  field = (label, body) => `<label>${label}${body}</label>`,
  inp = (n, v = "", type = "text", extra = "") =>
    `<input name="${n}" value="${e(v)}" type="${type}" ${extra}>`,
  form = (id, body, button = "Save") =>
    `<form data-form="${id}">${body}<button type="submit">${button}</button></form>`,
  matchSelect = () =>
    `<select id="match-select">${opts(
      s.matches.map((x) => [x.id, x.name]),
      matchId,
    )}</select>`,
  teamSelect = () =>
    admin()
      ? `<select id="team-select">${opts(
          s.teams.map((x) => [x.id, x.name]),
          teamId,
        )}</select>`
      : "",
  table = (head, rows) =>
    `<div class="tablewrap"><table><thead><tr>${head.map((h) => `<th>${e(h)}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
function login() {
  if (!demo && invitation.has("invite")) return registration();
  $("nav").innerHTML = "";
  $("identity").textContent = "";
  $("app").innerHTML =
    `<div class="card login"><h1>Competition sign in</h1><p class="muted">Managers access their own team. Administrator controls the competition.</p>${demo ? '<div class="demo">Local demonstration · no external data or accounts. Choose any role; password not required.</div>' : ""}${form("login", `<div class="stack" style="margin-bottom:15px">${field("Account", `<select name="account">${opts([["admin", "Administrator"], ...demoState.teams.map((t) => [t.id, demo ? `Team ${t.id} · ${t.name}` : managerNames[t.id - 1]])], "admin")}</select>`)}${demo ? "" : field("Password", inp("password", "", "password", 'required autocomplete="current-password"'))}</div>`, "Sign in")}${demo ? "" : '<p class="section"><a href="/spectator.html">View public matches, ladder and player scores</a> · No sign-in required</p>'}</div>`;
}
function registration() {
  $("nav").innerHTML = "";
  $("identity").textContent = "";
  let id = Number(invitation.get("team"));
  $("app").innerHTML =
    `<div class="card login"><h1>Set your password</h1><p>Invitation for ${e(managerNames[id - 1] || "manager")}. Choose a unique password (at least 16 characters).</p>${form("register", field("Password", inp("password", "", "password", 'required minlength="16" maxlength="256" autocomplete="new-password"')) + field("Confirm password", inp("confirm", "", "password", 'required minlength="16" maxlength="256" autocomplete="new-password"')), "Activate account")}</div>`;
}
function accountPanel() {
  return `<div class="card"><h2>Manager accounts</h2><p>Generate a private, single-use invitation valid for 48 hours. A reset invitation replaces the existing password only when redeemed, and then signs out old sessions.</p>${managerNames.map((n, i) => `<div class="player"><div><strong>${e(n)}</strong><br><small id="account-status-${i + 1}">Checking status…</small></div><button class="secondary" data-invite="${i + 1}">Create invitation</button></div>`).join("")}<div id="invite-result"></div><button class="secondary" id="refresh-accounts">Refresh account status</button></div>`;
}
function permissionsView() {
  return `<div class="card"><h2>Commissioner permissions</h2><p class="muted">Grant individual competition privileges to existing manager accounts. No new password is needed. Changes take effect on the server immediately.</p>${s.teams.map(t => {
    const current = s.commissioners?.[t.id] || [];
    return `<details class="section" ${current.length ? "open" : ""}><summary><strong>${e(managerNames[t.id - 1])}</strong> · ${current.length ? "Commissioner" : "Manager"}</summary>${form("permissions", `<input type="hidden" name="team" value="${t.id}"><div class="row"><button type="button" class="secondary" data-permission-choice="all">Select all</button><button type="button" class="secondary" data-permission-choice="none">Clear all</button></div>${Object.entries(commissionerPermissions).map(([key,label]) => `<label class="check"><input type="checkbox" name="permission" value="${key}" ${current.includes(key) ? "checked" : ""}>${e(label)}</label>`).join("")}`, "Save permissions")}</details>`;
  }).join("")}</div>`;
}
function activityView() {
  return `<div class="card"><h2>Activity log</h2><p class="muted">Last 100 recorded competition changes. Private shortlists are never logged.</p>${table(["Time", "Account", "Action"], s.activity.map(x => [e(new Date(x.at).toLocaleString()), e(x.actor || "Legacy / unknown"), e(x.message)]))}</div>`;
}
async function refreshAccounts() {
  if (demo || !admin() || tab !== "Admin") return;
  try {
    let j = await api("accounts");
    for (let a of j.accounts) {
      let el = $("account-status-" + a.team);
      if (el)
        el.textContent =
          (a.active ? "Active" : "Not registered") +
          (a.invited ? " · Invitation pending" : "");
    }
  } catch (err) {
    toast(err.message, true);
  }
}
async function createInvitation(team) {
  if (
    !confirm(
      "Create a new invitation for " +
        managerNames[team - 1] +
        "? Any earlier unused link will stop working.",
    )
  )
    return;
  try {
    let j = await api("invite", { team });
    let url =
      location.origin +
      "/#team=" +
      j.team +
      "&invite=" +
      encodeURIComponent(j.invite);
    let el = $("invite-result");
    if (!el) return;
    el.innerHTML = `<p><strong>Private invitation for ${e(managerNames[team - 1])}</strong> · Expires in 48 hours</p><input id="invite-link" readonly value="${e(url)}"><button id="copy-invite" class="secondary">Copy invitation link</button><p class="muted">Send only to this manager. Anyone with the link can set their password.</p>`;
    await refreshAccounts();
  } catch (err) {
    toast(err.message, true);
  }
}
function teamNamesView() {
  return `<div class="card"><h2>Team names</h2><p class="muted">Names can be changed independently of draft settings, even after the draft. Manager accounts, team colours, picks and scores stay the same.</p><button type="button" class="secondary" id="use-manager-names">Use manager names</button>${form("teamNames", `<div class="formgrid section">${s.teams.map(t => field(e(managerNames[t.id - 1]) + " · team name", inp("name" + t.id, t.name, "text", 'required maxlength="100"'))).join("")}</div>`, "Save team names")}</div>`;
}
function ownTeamNameView() {
  return `<div class="card"><h2>My team name</h2><p class="muted">${s.draft.status === "complete" ? "Choose your team name for this series. Your manager login and squad stay the same." : "You can choose your own team name once the draft is complete."}</p>${s.draft.status === "complete" ? form("renameTeam", field("Team name", inp("name", team(actor.team)?.name, "text", 'required maxlength="100"')), "Save team name") : `<p><strong>${e(team(actor.team)?.name)}</strong></p>`}</div>`;
}
function passwordView() {
  return ownTeamNameView() + `<div class="card"><h1>Change password</h1>${form("password", field("Current password", inp("current", "", "password", 'required autocomplete="current-password"')) + field("New password (16+ characters)", inp("password", "", "password", 'required minlength="16" maxlength="256" autocomplete="new-password"')) + field("Confirm new password", inp("confirm", "", "password", 'required minlength="16" maxlength="256" autocomplete="new-password"')), "Change password")}</div>`;
}
const fixtureColor = id => /^#[0-9a-f]{6}$/i.test(team(id)?.color || '') ? team(id).color : '#6c8377';
const fixtureStatus = status => ({pending:'Upcoming',live:'In progress',final:'Final'}[status] || status);
function matchCard(x) {
  const f = fixtures(s, x.id);
  const tile = id => `<div class="fixture-team" style="--team-color:${fixtureColor(id)}"><span class="fixture-team-name">${e(team(id)?.name || 'TBC')}</span><strong>${x.status === 'pending' || !(x.lineups[id]||[]).some(p=>Object.hasOwn(x.stats,p)) ? '—' : teamScore(s, x, id)}</strong></div>`;
  return `<article class="card fixture-round"><h3 class="fixture-round-title">${e(x.name)}</h3><div class="fixture-round-status">${chip(fixtureStatus(x.status), x.status === 'final' ? 'good' : x.status === 'live' ? 'live-status' : '')}</div><small class="fixture-round-date">${e(x.start || 'Dates to be confirmed')}${x.end ? ' – ' + e(x.end) : ''}</small>${f.length ? f.map(([a,b],i) => `${x.id===4 ? `<h3 class="fixture-label fixture-label-${i}">${i===0?'Grand final':'Third-place playoff'}</h3>` : ''}<div class="fixture fixture-match-${i}">${tile(a)}<span>v</span>${tile(b)}</div><p class="fixture-link fixture-link-${i}"><a class="public-detail-link" href="/spectator.html#match-${x.id}-${a}">View matchup</a></p>`).join('') : '<p class="muted fixture-empty">Finals opponents determined after three rounds.</p>'}</article>`;
}
function overview() {
  const done = s.matches.filter(x => x.status === 'final').length;
  const live = s.matches.find(x => x.status === 'live');
  const current = live || s.matches.find(x => x.status === 'pending');
  const schedule = current ? (current.slots || s.slots) : s.slots;
  const draftCount = s.draft.picks.length, draftTotal = s.squadSize * 4;
  return `<div class="overview-dashboard"><div class="hero overview-hero"><div><small>FANTASY TEST SERIES</small><h1>${e(s.title)}</h1><p>Four Tests. Four fantasy teams. One champion.</p></div><div class="overview-hero-meta">${chip('Draft: ' + s.draft.status)} ${chip(done + '/4 Tests finalised')}${current ? chip((live?'Live: ':'Next: ')+current.name) : ''}</div></div><div class="overview-metrics"><div class="card"><small>Draft picks</small><div class="kpi">${draftCount}<span class="overview-kpi-denom">/${draftTotal}</span></div><div class="bar"><i style="width:${Math.min(100,100*draftCount/Math.max(1,draftTotal))}%"></i></div></div><div class="card"><small>Player pool</small><div class="kpi">${s.players.length}</div><small>Series players</small></div><div class="card"><small>Active players / team</small><div class="kpi">4</div><small>Per Test</small></div><div class="card"><small>Scheduled fetches / day</small><div class="kpi">${current?.auto ? schedule.length : 0}</div><small>${current?.auto ? e(schedule.join(' · '))+' Melbourne time' : 'Automatic fetching off'}</small></div></div><div class="overview-heading"><h2>Fixtures &amp; scores</h2><a class="public-detail-link" href="/spectator.html#matches">Public scoreboard</a></div><div class="fixture-board">${s.matches.map(matchCard).join('')}</div><h2 class="section">Ladder</h2>${ladderView()}<h2 class="section">Recent activity</h2><div class="card overview-activity">${s.activity.slice(0,6).map(x => `<div class="player"><span>${e(x.message)}${x.actor ? ' · '+e(x.actor) : ''}</span><small>${e(new Date(x.at).toLocaleString())}</small></div>`).join('') || '<p class="muted">No activity yet.</p>'}</div></div>`;
}
function draftFilterControls() {
  const options = (key, list) =>
    `<select id="draft-filter-${key}" data-draft-filter="${key}">${opts(list, draftFilters[key])}</select>`;
  const countriesInPool = [...new Set(s.players.map((p) => p.country))].sort();
  return `<div class="draft-filter-grid">
    ${field("Search players", `<input id="search" type="search" value="${e(draftFilters.search)}" placeholder="Name, country or role" autocomplete="off">`)}
    ${field("International team", options("country", [["", "All countries"], ...countriesInPool.map((c) => [c, countries[c] || c])]))}
    ${field("Speciality", options("role", [["", "All specialities"], ...Object.keys(roles).map((r) => [r, r])]))}
    ${field(
      "Lineup eligibility",
      options("eligibility", [
        ["", "Any role"],
        ["B", "Counts as batter"],
        ["W", "Counts as bowler"],
      ]),
    )}
    ${field("Fantasy team / availability", options("owner", [["all", "All players (available first)"], ["available", "Available only"], ["owned", "Owned players"], ...s.teams.map((t) => [t.id, `${managerNames[t.id - 1]} · ${t.name}`])]))}
    ${field(
      "Last completed Test",
      options("lastTest", [
        ["", "All players"],
        ["played", "Played"],
        ["not-played", "Did not play"],
        ["unknown", "Unknown"],
      ]),
    )}
    ${
      !admin()
        ? field(
            "Shortlist",
            options("shortlist", [
              ["", "All players"],
              ["yes", "My shortlist only"],
            ]),
          )
        : ""
    }
    ${field("Sort by", options("sort", [["name", "Name A–Z"], ["country", "Country, then name"], ["role", "Speciality, then name"], ["pick", "Draft pick order"], ["batAvg", "Highest Test batting average"], ["bowlAvg", "Lowest Test bowling average"], ["tests", "Most career Tests"], ...(!admin() ? [["priority", "My shortlist priority"]] : [])]))}
    <button type="button" class="secondary" id="draft-filter-reset">Reset filters</button>
  </div>`;
}
function lastTestNote(p, match = Infinity) {
  const r = lastTestEvidence(s,p,match);
  const labels = { played:"Played last Test", inferred:"Played last Test (inferred)", substitute:"Last Test: substitute only", "not-played":"Did not play last Test", unknown:"Last Test unconfirmed" };
  return `${chip(labels[r.status] || labels.unknown, r.status === "played" ? "good" : r.status === "inferred" ? "warn" : "")}${r.match ? ` <small>${e(r.match)}${r.date ? ` · ${e(r.date)}` : ""}</small>` : ""}`;
}
const careerAvg = v => v == null ? "—" : v.toFixed(2);
function careerNote(p, details = false) {
  const c = p.career;
  if (!c) return '<small class="career-note muted">Career Test stats not imported</small>';
  return `<small class="career-note">${c.tests === 0 ? "Uncapped · " : ""}Tests: ${c.tests ?? "—"} · Bat avg: ${careerAvg(c.batAvg)} · Bowl avg: ${careerAvg(c.bowlAvg)}</small>${details ? `<details class="career-details"><summary>Career details</summary><small>Runs: ${c.runs ?? "—"} · Wickets: ${c.wickets ?? "—"}<br>Retrieved ${e(c.date)} · <a href="${e(c.source)}" target="_blank" rel="noopener noreferrer">Source</a></small></details>` : ""}`;
}
function shortlistView() {
  if (admin()) return "";
  const list = (s.myShortlist || []).map(player).filter(Boolean);
  const owners =
    s.owner ?? Object.fromEntries(s.draft.picks.map((p) => [p.player, p.team]));
  const closed = s.draft.status === "complete";
  return `<div class="card"><h2>My pre-draft shortlist (${list.length})</h2><p class="muted">Private to your manager account. Rank your targets before or during the draft. Nothing here reserves a player or makes an automatic pick.</p>${list.map((p, i) => `<div class="player ${owners[p.id] != null ? "draft-player-owned" : ""}"><div><strong>${i + 1}. ${e(p.name)}</strong><br><small>${e(p.country)} · ${e(p.role)}${owners[p.id] != null ? " · Drafted by " + e(team(owners[p.id])?.name) : " · Available"}</small><br>${careerNote(p)}</div><div class="row">${btn("↑", { type: "shortlist", player: p.id, move: -1 }, "secondary", closed || i === 0)}${btn("↓", { type: "shortlist", player: p.id, move: 1 }, "secondary", closed || i === list.length - 1)}${btn("Remove", { type: "shortlist", player: p.id, selected: false }, "secondary", closed)}</div></div>`).join("") || '<p class="muted">Use Shortlist beside any player below to start planning.</p>'}</div>`;
}
function draftResults() {
  const { rows, total, available } = draftPlayerRows(s, draftFilters);
  const next = order(s)[s.draft.picks.length];
  const force = admin() && forcePick;
  return `<p class="muted draft-result-count" role="status">Showing ${rows.length} of ${total} players · ${available} available · ${total - available} owned</p>${
    rows
      .map(({ player: p, owner, pick }) => {
        const rank = (s.myShortlist || []).indexOf(p.id);
        return `<div class="player draft-player${owner !== null ? " draft-player-owned" : ""}"><div><strong>${e(p.name)}</strong>${rank >= 0 ? ` ${chip("Shortlist #" + (rank + 1))}` : ""}<br><small>${e(countries[p.country] || p.country)} · ${e(p.role)}</small><br>${careerNote(p,true)}<br>${lastTestNote(p)}${pick ? `<br><small>Draft pick ${pick}</small>` : ""}</div><div class="row draft-player-actions">${!admin() && s.draft.status !== "complete" ? btn(rank >= 0 ? "★ Shortlisted" : "☆ Shortlist", { type: "shortlist", player: p.id, selected: rank < 0 }, "secondary") : ""}${owner !== null ? `<div class="draft-player-owner">${chip("Owned")}<br><small>${name(owner)}</small></div>` : btn("Draft", { type: "pick", team: next, player: p.id, ...(force ? { force: true } : {}) }, "secondary", s.draft.status !== "live" || !next || (!admin() && actor.team !== next))}</div></div>`;
      })
      .join("") ||
    '<p class="muted">No players match these filters. Reset filters or change your search.</p>'
  }`;
}
function patchDraft() {
  const app = $("app"),
    keep = app.querySelector(".draft-filter-grid")?.closest(".card"),
    tpl = document.createElement("template");
  tpl.innerHTML = draft();
  const fresh = [...tpl.content.children],
    live = [...app.children];
  if (!keep || fresh.length !== live.length) return render();
  fresh.forEach((node, i) => {
    if (live[i] !== keep) return live[i].replaceWith(node);
    const results = node.querySelector("#draft-results");
    if (results) $("draft-results").replaceWith(results);
  });
}
function refreshDraftResults() {
  const results = $("draft-results");
  if (results) results.innerHTML = draftResults();
}
function timerLabel() {
  const d = s.draft, t = draftTimer(d), left = draftTimerRemaining(d, draftNow());
  if (!t.seconds) return { text: "Unlimited", note: "No countdown", tone: "" };
  if (left === null) return { text: "Not started", note: "Set a timer to begin", tone: "" };
  const seconds = Math.ceil(left / 1000);
  return { text: `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2,"0")}`,
    note: d.status === "setup" ? "Per pick · soft limit" : d.status === "paused" ? "Paused" : seconds === 0 ? "Time expired — you can still draft" : "Soft limit · pick stays open",
    tone: seconds <= 10 && d.status === "live" ? "timer-red" : seconds <= 30 && d.status === "live" ? "timer-orange" : "" };
}
function tickDraftTimer() {
  const el = $("draft-timer-value"), note = $("draft-timer-note");
  if (!el || !note || !s) return;
  const t = timerLabel();
  el.textContent = t.text;
  el.className = "draft-timer-value " + t.tone;
  if (note.textContent !== t.note) note.textContent = t.note;
}
function draftTimerView() {
  const d = s.draft, t = draftTimer(d), label = timerLabel();
  if (d.status === "complete") return "";
  const action = (command, extra = {}) => ({type: "draftTimer", command, pick: d.picks.length, ...extra});
  return `<div class="draft-timer"><div><small>Pick timer</small><div id="draft-timer-value" class="draft-timer-value ${label.tone}" role="timer">${e(label.text)}</div><small id="draft-timer-note" aria-live="polite">${e(label.note)}</small></div>${can("draft") ? `<div class="draft-timer-controls"><div class="row">${[[120,"2 min"],[300,"5 min"],[0,"Unlimited"]].map(([seconds, title]) => btn(title, action("set", {seconds}), t.seconds === seconds ? "" : "secondary", t.seconds === seconds)).join("")}</div>${["live","paused"].includes(d.status) && t.seconds ? `<div class="row">${btn("Reset timer", action("reset"), "secondary")}${btn("+30 seconds", action("extend"), "secondary")}</div>` : ""}<small>Changing duration restarts the current countdown.</small></div>` : ""}</div>`;
}
function draft() {
  let next = order(s)[s.draft.picks.length];
  let force = admin() && forcePick;
  return `<h1>Draft room</h1><p class="muted">${s.squadSize} rounds · ${e(s.draft.mode)} draft · one owner per player</p><div class="card"><div class="row between"><div>${chip(s.draft.status)}<h2 style="margin-top:8px">${next ? e(team(next).name) + " on the clock" : "Draft complete"}</h2><small>Pick ${Math.min(s.draft.picks.length + 1, s.squadSize * 4)} of ${s.squadSize * 4}</small></div><div class="row">${can("draft") ? (s.draft.status === "setup" ? btn("Open draft", { type: "startDraft" }) : ["paused", "live"].includes(s.draft.status) ? btn(s.draft.status === "live" ? "Pause" : "Resume", { type: "pauseDraft" }, "secondary") : "") + (s.draft.picks.length ? btn("Undo last pick", { type: "undoPick" }, "secondary") : "") : ""}</div></div>${draftTimerView()}</div><div class="card"><h2>Draft board</h2>${table(
    ["Round", ...s.draft.order.map((t) => team(t).name)],
    Array.from({ length: s.squadSize }, (_, r) => [
      r + 1,
      ...s.draft.order.map((t) => {
        let p = s.draft.picks.filter((x) => x.team === t)[r];
        return p ? e(player(p.player)?.name) : "—";
      }),
    ]),
  )}</div>${shortlistView()}<div class="card"><h2>Player pool</h2>${draftFilterControls()}${admin() && s.draft.status === "live" ? `<label class="check"><input type="checkbox" id="force-pick" ${force ? "checked" : ""}>Override lineup check (only if the draft is stuck)</label>` : ""}<div id="draft-results">${draftResults()}</div></div>`;
}
const melbourneDate = value => new Date(value).toLocaleString("en-AU", {timeZone:"Australia/Melbourne", dateStyle:"medium", timeStyle:"short"}) + " (Melbourne)";
function selectionCountdown(x, now = draftNow()) {
  if (x.status !== "pending") return "Selections locked";
  if (!x.deadline) return "Deadline not configured";
  const seconds = Math.max(0, Math.ceil((Date.parse(x.deadline)-now)/1000));
  if (!seconds) return "Selection deadline passed";
  const d=Math.floor(seconds/86400), h=Math.floor(seconds/3600)%24, min=Math.floor(seconds/60)%60, sec=seconds%60;
  return `${d ? d+"d " : ""}${String(h).padStart(2,"0")}:${String(min).padStart(2,"0")}:${String(sec).padStart(2,"0")} remaining`;
}
function availabilityNote(x,p) {
  const r=x.availability?.[p.id];
  if (!r) return `<small class="muted">Availability unconfirmed</small>`;
  return `${chip(availabilityLabels[r.status], ["injured","withdrawn","unavailable","doubtful"].includes(r.status) ? "warn" : r.status === "confirmed" ? "good" : "")} ${r.note ? `<small>${e(r.note)}</small>` : ""}<small class="availability-date"> Updated ${e(melbourneDate(r.at))}</small>`;
}
function lineup() {
  let t = admin() ? teamId : actor.team, x = m(), ids = x.lineups[t] || [],
    players = squad(s,t), closed = locked(x,draftNow()) && !(admin() && x.status === "pending"),
    late = locked(x,draftNow()) && x.status === "pending", prev = previousLineup(s,x.id,t),
    editable = !closed && s.draft.status === "complete", prior=previousTest(s,x.id),
    overrideAllowed = admin() && s.draft.status === "complete" && x.status === "live" && s.matches.find(m=>m.status!=="final")?.id === x.id && !s.matches.some(m=>m.id>x.id && m.status!=="pending");
  // A traded-away player must still be visible in their historical selected lineup.
  if (x.status !== "pending") players = [...players, ...ids.filter(id=>!players.some(p=>p.id===id)).map(player).filter(Boolean)];
  const pts=(v)=>v ?? "—", saved = ids.length ? (x.lineupSubmittedAt?.[t] ? `Saved ${melbourneDate(x.lineupSubmittedAt[t])}` : "Lineup recorded · submission time not available") : "No lineup submitted";
  return `<h1>Team selection</h1><div class="row section">${matchSelect()}${teamSelect()}</div><div class="card"><h2>${name(t)}</h2><p class="muted">Select 4 players: at least 2 batters and 1 bowler. One flexible slot.</p><p>${chip(locked(x,draftNow()) ? "Locked" : "Open", locked(x,draftNow()) ? "warn" : "good")} ${x.deadline ? "Deadline: " + e(melbourneDate(x.deadline)) : "Deadline not configured"}</p><p class="lineup-deadline" id="lineup-deadline" role="timer">${e(selectionCountdown(x))}</p><p id="lineup-saved">${chip(saved, ids.length ? "good" : "warn")}</p>${prev.match && editable ? `<div class="row section"><button type="button" class="secondary" id="previous-lineup" ${prev.valid ? "" : "disabled"}>Use previous Test lineup</button><small>${prev.valid ? `From ${e(prev.match.name)} · review and save to submit` : "Previous lineup no longer eligible or complete; select manually."}</small></div>` : ""}<form data-form="lineup">${overrideAllowed ? `<div class="section"><label class="check"><input type="checkbox" id="lineup-override"> <strong>Override locked lineup (administrator only)</strong></label><p class="muted">Correct an exceptional selection issue for this live Test. Published team totals will be recalculated; other teams remain locked.</p><label>Reason for override<input name="overrideReason" id="lineup-override-reason" maxlength="240" placeholder="e.g. agreed late injury replacement" disabled></label></div>` : ""}${players.length ? `<div class="lineup-points-header" aria-hidden="true"><span></span><span>Player</span><span>Test points</span><span title="${e(prior?.name || "No previous finalised Test")}">Last Test</span><span>Series total</span></div>` : ""}${players.map(p=>`<label class="player check lineup-player"><input type="checkbox" name="ids" value="${e(p.id)}" ${ids.includes(p.id)?"checked":""} ${editable?"":"disabled"}><span class="lineup-player-name"><strong>${e(p.name)}</strong>${loanNote(p.id)}<br><small>${e(p.country)} · ${e(p.role)}</small><span class="lineup-evidence">${lastTestNote(p,x.id)}</span><span class="lineup-evidence">${availabilityNote(x,p)}</span></span><span class="lineup-test-points">${pts(Object.hasOwn(x.stats,p.id) && x.status!=="pending" ? score(x.stats[p.id],s.weights):null)}</span><span class="lineup-last-points">${pts(previousTestPoints(s,x.id,p.id))}</span><strong class="lineup-series-points">${pts(playerSeriesPoints(s,p.id))}</strong></label>`).join("") || '<p class="muted">Draft your squad first.</p>'}<p class="muted lineup-points-note">Last Test points are from the previous finalised series Test${prior ? ` (${e(prior.name)})` : ""}. Series totals include all published individual scores, including bench points. A dash means no recorded score. Availability is advisory and manually updated.</p><p id="lineup-status">${ids.length}/4 selected · ${legal(s,ids)?"Legal lineup":"Select a legal lineup"}</p>${late ? `<p class="muted">${admin()?"Deadline passed: as administrator you can still enter this lineup until the Test opens.":"Deadline passed. Ask the administrator if a change is needed."} If a team has no lineup, opening the Test may reuse its previous eligible lineup.</p>` : ""}<button id="save-lineup" ${editable?"":"disabled"}>${overrideAllowed?"Save locked lineup override":"Save lineup"}</button></form></div>`;
}
function tickLineupDeadline() {
  const el=$("lineup-deadline"); if (!el || !s) return;
  const x=m(); el.textContent=selectionCountdown(x);
  if (locked(x,draftNow()) && !(admin() && x.status === "pending")) {
    const armed = admin() && x.status === "live" && $("lineup-override")?.checked;
    document.querySelectorAll('form[data-form="lineup"] input[name="ids"], #save-lineup, #previous-lineup, #lineup-override-reason').forEach(el=>el.disabled=!armed);
  }
}
function lineupDirty() {
  const f=document.querySelector('form[data-form="lineup"]'); if (!f || !s) return false;
  if ($("lineup-override")?.checked) return true;
  const ids=[...f.querySelectorAll('input[name="ids"]:checked')].map(el=>el.value).sort();
  return JSON.stringify(ids)!==JSON.stringify([...(m().lineups[admin()?teamId:actor.team] || [])].sort());
}
function refreshLineupStatus() {
  const ids=[...document.querySelectorAll('form[data-form="lineup"] input[name="ids"]:checked')].map(el=>el.value);
  if ($("lineup-status")) $("lineup-status").textContent=ids.length+"/4 selected · "+(legal(s,ids)?"Legal lineup":"Not yet legal")+(lineupDirty()?" · Unsaved changes":"");
  if ($("lineup-saved")) $("lineup-saved").classList.toggle("muted",lineupDirty());
}
const names = (ids) => ids.map((id) => e(player(id)?.name || id)).join(", ");
const loanNote = (id) => {
  let l = activeLoan(s, id);
  return l ? ` ${chip(`On loan for Test ${l.loanMatch}`, "warn")}` : "";
};
const incoming = () =>
  (s.trades || []).filter(
    (tr) => tr.status === "proposed" && (admin() ? true : tr.to === actor.team),
  ).length;
const enableIf = (html, ok) =>
  html.replace(
    '<button type="submit">',
    `<button type="submit" ${ok ? "" : "disabled"}>`,
  );
function tradesView() {
  let head = "<h1>Trades and swaps</h1>";
  if (s.draft.status !== "complete")
    return head + '<p class="muted">Available once the draft is complete.</p>';
  let t = admin() ? teamId : actor.team,
    w = tradingStatus(s),
    mine = squad(s, t),
    others = s.teams.filter((x) => x.id !== t);
  if (!others.some((x) => x.id === tradeWith)) tradeWith = others[0].id;
  let theirs = squad(s, tradeWith).filter((p) => !activeLoan(s, p.id)),
    freeRows = freeAgentRows(s, nextTest(s)),
    free = freeRows.map(r=>r.player),
    next = nextTest(s),
    trades = s.trades || [],
    open = trades.filter((tr) => tr.status === "proposed"),
    shown = admin() ? open : open.filter((tr) => tr.from === t || tr.to === t),
    releasable = mine.filter((p) => !activeLoan(s, p.id));
  const offer = (tr) =>
    `<div class="player"><div><strong>${name(tr.from)}</strong> gives ${names(tr.give)}<br><strong>${name(tr.to)}</strong> gives ${names(tr.get)}<br><small>${tr.loan ? "One Test only · " : ""}Offered ${e(new Date(tr.proposedAt).toLocaleString())}${tr.expiresAt ? ` · Expires ${e(new Date(tr.expiresAt).toLocaleString())}` : ""}</small></div><div class="row">${
      admin() || tr.to === t
        ? btn(
            "Accept",
            { type: "respondTrade", trade: tr.id, accept: true },
            "",
            !w.open,
          ) +
          btn(
            "Decline",
            { type: "respondTrade", trade: tr.id, accept: false },
            "secondary",
          )
        : ""
    }${admin() || tr.from === t ? btn("Withdraw", { type: "cancelTrade", trade: tr.id }, "secondary") : ""}</div></div>`;
  const done = trades
    .filter((tr) => ["accepted", "returned", "reversed"].includes(tr.status))
    .slice()
    .reverse();
  const prior = previousTest(s,next?.id ?? Infinity);
  const pick = (list, field) => list.length
    ? `<div class="trade-points-header" aria-hidden="true"><span></span><span>Player</span><span>Last Test</span><span>Series</span></div>${tradePlayerRows(s,list,next).map(({player:p,last,series})=>
        `<label class="player check trade-player"><input type="checkbox" name="${field}" value="${e(p.id)}"><span class="trade-player-name"><strong>${e(p.name)}</strong><br><small>${e(p.country)} · ${e(p.role)}</small></span><span class="trade-last-points" aria-label="Last Test points: ${last ?? 'not recorded'}">${last ?? '—'}</span><strong class="trade-series-points" aria-label="Series points: ${series ?? 'not recorded'}">${series ?? '—'}</strong></label>`).join("")}`
    : '<p class="muted">No tradeable players.</p>';
  return `${head}<div class="row section">${teamSelect()}${chip(w.open ? "Open" : "Closed", w.open ? "good" : "warn")}</div><p class="muted">${e(w.reason)}. Swaps and trades close at each Test's selection deadline and reopen when that Test is finalised. Points always stay with the team that selected the player for that Test.</p><div class="card"><h2>Trade offers${shown.length ? ` (${shown.length})` : ""}</h2>${shown.map(offer).join("") || '<p class="muted">No open offers.</p>'}</div><div class="card"><h2>Swap with an undrafted player</h2>${
    free.length && releasable.length
      ? enableIf(
          form(
            "swap",
            `<div class="formgrid">${field(
              "Release",
              `<select name="drop">${opts(
                releasable.map((p) => [p.id, `${p.name} · ${p.role} · ${playerSeriesPoints(s,p.id) ?? "—"} series pts`]),
                "",
              )}</select>`,
            )}${field(
              "Sign",
              `<select name="add">${opts(
                free.map((p) => [p.id, `${p.name} · ${p.country} · ${p.role} · ${playerSeriesPoints(s,p.id) ?? "—"} series pts`]),
                "",
              )}</select>`,
            )}</div>`,
            "Swap players",
          ),
          w.open,
        )
      : '<p class="muted">No undrafted players available.</p>'
  }</div><div class="card"><h2>Available free agents (${freeRows.length})</h2><p class="muted">Currently unowned players, including released players. Ranked by published individual series points. Last Test refers to the latest finalised Test; a dash means no recorded score.</p>${freeRows.length ? table(["Player","Country","Speciality","Last Test","Series points"],freeRows.map(({player:p,last,series})=>[e(p.name),e(p.country),e(p.role),last??"—",`<strong>${series??"—"}</strong>`])) : '<p class="muted">No available free agents.</p>'}</div><div class="card"><h2>${admin() ? "Propose or record a trade" : "Propose a trade"}</h2><label>Trade with<select id="trade-with">${opts(
    others.map((x) => [x.id, x.name]),
    tradeWith,
  )}</select></label>${enableIf(
    form(
      "trade",
      `<p class="muted trade-points-note">Last Test: ${e(prior?.name || "No finalised Test yet")}. Series points include all published individual scores, even when benched. A dash means no recorded score.</p><div class="grid wide trade-squads"><div><h3>${name(t)} gives</h3>${pick(releasable, "give")}</div><div><h3>${name(tradeWith)} gives</h3>${pick(theirs, "get")}</div></div><label class="check"><input type="checkbox" name="loan">One Test only: players go back after ${e(next?.name || "the next Test")} is finalised</label>${field(
        "Offer expires",
        `<select name="expiry">${opts(
          [
            ["24h", "In 24 hours"],
            ["48h", "In 48 hours"],
            [
              "deadline",
              `At the ${next?.name || "next Test"} selection deadline`,
            ],
          ],
          "48h",
        )}</select>`,
      )}<p class="muted">Offers always close by the next selection deadline at the latest.</p>${admin() ? '<label class="check"><input type="checkbox" name="record">Record as agreed now (both managers have already agreed)</label>' : ""}<p class="muted">Uneven trades (for example 2 for 1) are allowed if both teams can still field a legal four.</p>`,
      admin() ? "Submit trade" : "Send offer",
    ),
    w.open,
  )}</div><div class="card"><h2>Current squads</h2>${s.teams
    .map(
      (x) =>
        `<h3>${name(x.id)}</h3><p>${
          squad(s, x.id)
            .map((p) => e(p.name) + loanNote(p.id))
            .join(", ") || "—"
        }</p>`,
    )
    .join("")}</div>${
    admin() && done.length
      ? `<div class="card"><h2>Completed trades</h2>${done
          .map(
            (tr) =>
              `<div class="player"><div>${name(tr.from)} ↔ ${name(tr.to)}<br><small>${names(tr.give)} for ${names(tr.get)} · ${e(tr.loan ? `one Test (Test ${tr.loanMatch})` : "permanent")} · ${e(tr.status)}</small></div>${
                tr.status === "accepted"
                  ? tr.loan
                    ? btn(
                        "End early",
                        { type: "returnLoan", trade: tr.id },
                        "secondary",
                      )
                    : btn(
                        "Reverse",
                        { type: "reverseTrade", trade: tr.id },
                        "secondary",
                        !w.open,
                      )
                  : ""
              }</div>`,
          )
          .join("")}</div>`
      : ""
  }<div class="card"><h2>History</h2>${
    (s.moves || [])
      .slice(0, 30)
      .map(
        (x) =>
          `<div class="player"><span>${e(x.text)}</span><small>${e(new Date(x.at).toLocaleString())}</small></div>`,
      )
      .join("") || '<p class="muted">No swaps or trades yet.</p>'
  }</div>`;
}
function ladderView() {
  return renderLadder(ladderSnapshot(s), ladderChoice, name, table);
}
function scoreTeamCell(p, x) {
  const owner = currentFantasyTeam(s,p.id), selection = fantasySelection(s,x,p.id);
  const ownership = owner === null ? '<span class="muted">Free agent</span>' : name(owner);
  const detail = selection.status === "selected" ? `Selected${selection.team !== owner ? ` for ${name(selection.team)}` : ""}` : selection.status === "not-selected" ? "Not selected this Test" : "Selection not released";
  return `<div class="score-team-cell">${ownership}<small>${detail}</small></div>`;
}
function playerScoresCard(x, showSource = false) {
  const rows = publishedPlayerRows(s,x);
  return `<div class="card"><h2>Player scores</h2><p class="muted">Published points only. Fantasy team shows current ownership; selection status refers to this Test. Series totals include all individual scores, including bench points.</p>${rows.length ? table(
    ["Player", "Current fantasy team", "Test points", "Series points", "Appearance", ...(showSource ? ["Source"] : [])],
    rows.map(({player:p,points,series,appearance})=>[e(p.name),scoreTeamCell(p,x),points??"—",series??"—",e(appearanceLabels[appearance]), ...(showSource ? [x.overrides?.[p.id] ? overrideFields(x.overrides[p.id]).length===14 ? "Manual" : "API + manual" : "API"] : [])])
  ) : '<p class="muted">No published player records for this Test yet.</p>'}</div>`;
}
function playerScoresView() {
  const x=m();
  return `<h1>Player scores</h1><div class="row section">${matchSelect()}${chip(x.status)}</div>${playerScoresCard(x,can("scoring"))}`;
}
function bulkAppearanceView(x) {
  const editable=x.status!=="final";
  const statuses=[["auto","Use scorecard evidence"],["played","Confirmed played"],["substitute","Substitute only"],["not-played","Did not play"],["unknown","Unconfirmed"]];
  const groups=Object.entries(countries).map(([country,label])=>{
    const list=s.players.filter(p=>p.country===country).sort((a,b)=>a.name.localeCompare(b.name));
    if(!list.length) return "";
    const rows=list.map(p=>{
      const before=x.appearanceOverrides?.[p.id] ?? "auto", evidence=x.appearances?.[p.id] ?? "unknown", status=appearanceStatus(x,p.id);
      return `<div class="appearance-row"><span><strong>${e(p.name)}</strong><small>${e(p.role)}</small></span><span class="appearance-evidence">${chip(appearanceLabels[status],status==="played"?"good":status==="inferred"||status==="unknown"?"warn":"")}<small>API: ${e(appearanceLabels[evidence])}</small></span><span class="appearance-points">${Object.hasOwn(x.stats,p.id)?score(x.stats[p.id],s.weights):"—"}</span>${editable?`<select aria-label="Appearance for ${e(p.name)}" data-appearance-id="${e(p.id)}" data-before="${e(before)}" data-evidence="${e(evidence)}">${opts(statuses,before)}</select>`:""}</div>`;
    }).join("");
    return `<section class="appearance-country" data-country="${e(country)}"><div class="row between"><h3>${e(label)}</h3><small data-appearance-count>${list.filter(p=>appearanceStatus(x,p.id)==="played").length} confirmed · ${list.filter(p=>appearanceStatus(x,p.id)==="inferred").length} inferred · ${list.filter(p=>appearanceStatus(x,p.id)==="unknown").length} unconfirmed · ${list.filter(p=>appearanceStatus(x,p.id)==="substitute").length} substitute</small></div>${editable?`<div class="row"><button type="button" class="secondary" data-appearance-inferred>Confirm inferred players</button></div><details class="appearance-paste"><summary>Paste official playing XI</summary><label>11 full names, one per line<textarea rows="5" data-appearance-xi placeholder="Paste confirmed names here"></textarea></label><button type="button" class="secondary" data-appearance-fill>Fill from XI</button><small>Unlisted players without appearance or fielding evidence become Did not play. Conflicting evidence and possible replacements stay as recorded; review these manually. Unmatched names must be resolved first.</small></details>`:""}<div class="appearance-row appearance-header"><span>Player</span><span>Current / evidence</span><span>Points</span>${editable?"<span>Set appearance</span>":""}</div>${rows}</section>`;
  }).join("");
  return `<div class="card" id="bulk-appearances"><h2>Bulk Test appearance confirmation</h2><p class="muted">Confirm the actual international playing XI, not fantasy selections. Paste the official XI for each country or review all players below, then save both teams together. Fielding points and fantasy scores are not changed. Official replacements can be confirmed separately.</p>${editable?`<form data-form="bulkAppearance" data-match="${x.id}">${groups}<div class="row section"><button type="submit" id="save-bulk-appearances" disabled>Save appearance changes</button><button type="button" class="secondary" id="reset-bulk-appearances">Reset unsaved changes</button><strong id="appearance-change-count" aria-live="polite">No unsaved changes</strong></div></form>`:`<p class="muted">Finalised Test — reopen for corrections if needed, then finalise again.</p>${groups}`}</div>`;
}
function appearanceRows(form) { return [...form.querySelectorAll("[data-appearance-id]")]; }
function bulkAppearanceDirty() { const f=document.querySelector('form[data-form="bulkAppearance"]'); return !!f && appearanceRows(f).some(el=>el.value!==el.dataset.before); }
function refreshBulkAppearance() {
  const f=document.querySelector('form[data-form="bulkAppearance"]'); if(!f) return;
  const rows=appearanceRows(f), changes=rows.filter(el=>el.value!==el.dataset.before).length;
  const status=el=>el.value==="auto"?el.dataset.evidence:el.value;
  f.querySelectorAll(".appearance-country").forEach(group=>{
    const statuses=appearanceRows(group).map(status), counts=key=>statuses.filter(v=>v===key).length;
    group.querySelector("[data-appearance-count]").textContent=`${counts("played")} confirmed · ${counts("inferred")} inferred · ${counts("unknown")} unconfirmed · ${counts("substitute")} substitute`;
  });
  $("save-bulk-appearances").disabled=!changes;
  $("appearance-change-count").textContent=changes?`${changes} unsaved change${changes===1?"":"s"}`:"No unsaved changes";
}
function testStatusControls(x) {
  return `<p>Test status: ${chip(fixtureStatus(x.status),x.status==="live"?"live-status":x.status==="final"?"good":"")} · ${!admin()&&!locked(x)?"Lineups private until deadline":Object.keys(x.lineups).length+"/4 lineups saved"} · ${Object.keys(x.stats).length} player records</p>
    <div class="row">${can("tests")&&x.status==="pending"?btn("Mark live / open Test",{type:"openMatch",match:x.id},"",!admin()&&!locked(x)):""}
    ${can("tests")&&x.status==="live"?btn("Finalise result",{type:"finalise",match:x.id}):""}
    ${can("tests")&&x.status==="final"?btn("Reopen for corrections",{type:"reopenMatch",match:x.id},"secondary"):""}
    ${can("scoring")?btn("Fetch scorecard",{type:"fetch",match:x.id},"secondary",x.status==="final"||!x.apiId):""}
    ${tab==="Admin"&&x.review?'<button type="button" data-tab="Scoring">Review staged scores</button>':""}
    <button type="button" class="secondary" id="refresh-test-data">Refresh saved data</button></div>
    <p class="muted">${x.status==="pending"?"Opening locks selections and shows saved scores publicly. Missing lineups may carry forward from an eligible previous Test; review all teams first.":x.status==="live"?"Scores remain provisional until finalised. Locked selection corrections use the existing administrator override.":"Final result locked. Reopen only for a correction."}</p>`;
}
function fetchDiagnosticsView(x) {
  const d=scheduleDiagnostics(s,x,draftNow()), last=x.lastFetch||x.lastUpdate;
  const stamp=at=>at&&Number.isFinite(Date.parse(at))?e(melbourneDate(at)):"Not recorded";
  const cron=s.scheduler, stale=cron&&draftNow()-Date.parse(cron.at)>45*60000;
  return `<div class="card"><h2>Scheduled fetch diagnostics</h2>
    <p>${chip(d.reason,x.auto&&x.status!=="final"?"good":"")} · ${e(d.day)} (Melbourne)</p>
    <p><strong>Last scheduler check:</strong> ${stamp(cron?.at)}${cron?` · ${e(cron.due)} due across series`:""} ${stale?chip("No recent check","warn"):""}</p>
    ${!cron?'<p class="muted">No cron check recorded since this update. Allow up to 15 minutes after deploying; if still absent, check the Cloudflare Worker cron trigger.</p>':""}
    ${table(["Today’s slot (Melbourne)","Outcome"],d.slots.map(slot=>[e(slot.slot),e(slot.status)]))}
    <p><strong>${x.lastFetch?"Last fetch attempt":"Last recorded update"}:</strong> ${stamp(last?.at)}${last?.source?` · ${e(last.source)}`:""}${last?.slot?` · ${e(last.slot)}`:""} · ${e(last?.status||"none")}</p>
    ${last?.message?`<p class="muted">${e(last.message)}</p>`:""}
    <p><strong>API review:</strong> ${x.review?"Pending — review in Scoring":"None pending"}<br><strong>Last successful retrieval:</strong> ${stamp(x.lastSuccessfulFetch)}<br><strong>Last score publication:</strong> ${stamp(x.lastScorePublishedAt)}</p>
    ${x.status==="pending"&&x.liveTransition?`<p>${chip("Automatic opening held","warn")} ${e(x.liveTransition.message)}</p>`:x.status==="live"&&x.liveTransition?.outcome==="opened"?`<p>${chip("Opened automatically","good")} ${e(x.liveTransition.message)}</p>`:""}
    <p class="muted">Cron checks every 15 minutes; each slot has a 30-minute window and at most one failed-fetch retry. A successful fetch stages a review, never changes published statistics. A verified start can open a Test only after the deadline with four valid saved lineups.</p>
    ${admin()&&x.status!=="final"?btn(x.auto?"Disable scheduled fetches":"Enable scheduled fetches",{type:"scheduleEnabled",match:x.id,enabled:!x.auto},"secondary",!x.auto&&(!x.apiId||!x.start||!x.end)):""}</div>`;
}
function scoring() {
  let x = m(),
    p = player(scorePlayer) || s.players[0],
    vals = p ? x.stats[p.id] || empty() : empty();
  return `<h1>Scoring centre</h1><p class="muted">Review imported statistics or enter them manually. Fields you change manually are protected from later API updates; other fields still update.</p><div class="row section">${matchSelect()}${chip(x.status)}</div><div class="grid wide"><div class="card"><h2>Match controls</h2>${testStatusControls(x)}</div>${can("scoring")?fetchDiagnosticsView(x):""}</div>${
    x.review ? reviewView(x) : ""
  }${can("scoring") ? unresolvedView(x) + bulkAppearanceView(x) + `<div class="card"><h2>Manual player statistics</h2>${
    p
      ? `<select id="score-player">${opts(
          s.players.map((p) => [p.id, p.name + " · " + p.country]),
          p.id,
        )}</select><p>${chip(x.overrides[p.id] ? `Manual override: ${overrideFields(x.overrides[p.id]).length} of 14 fields` : "Not manually overridden")} ${x.overrides[p.id] ? btn("Remove override", { type: "clearOverride", match: x.id, player: p.id }, "secondary", x.status === "final") : ""}</p><p>Official Test appearance: ${chip(appearanceLabels[appearanceStatus(x,p.id)])}</p>${form("appearance", `<label>Appearance confirmation<select name="appearance">${opts([["auto","Use scorecard evidence"],["unknown","Unconfirmed"],["played","Confirmed played (XI / official replacement)"],["substitute","Substitute fielder only"],["not-played","Did not play"]],x.appearanceOverrides?.[p.id] ?? "auto")}</select></label>`, "Save appearance status")}<p class="muted">Fielding points count independently of official appearances. Confirm zero-point XI members manually. Inferred appearances are provisional.</p><form data-form="stats"><div class="scoregrid"><small>Statistic</small><small>1st inn.</small><small>2nd inn.</small>${labels.map((l, i) => `<span>${e(l)} <small>× ${s.weights[i]}</small></span>${inp("v" + i, vals[i], "number", 'min="0" max="2000" required')}${inp("v" + (i + 7), vals[i + 7], "number", 'min="0" max="2000" required')}`).join("")}</div><p>Fantasy points: <strong id="score-total">${score(vals, s.weights)}</strong></p><button ${x.status === "final" ? "disabled" : ""}>Save manual statistics</button></form>`
      : "<p>Add players first.</p>"
  }</div>` : ""}${playerScoresCard(x,can("scoring"))}`;
}
function unresolvedView(x) {
  let list = Object.entries(x.unresolved || {});
  if (!list.length) return "";
  let selected = new Set(Object.values(x.lineups).flat());
  return `<div class="card"><h2>Flagged players to review (${list.length})</h2><p class="muted">These players were skipped by an API publish, so their stored figures may be out of date. Correct them under Manual player statistics, or confirm the current figures. Selected players must be reviewed before the Test can be finalised.</p>${list
    .map(
      ([id, reasons]) =>
        `<div class="player"><div><strong>${e(player(id)?.name || id)}</strong>${selected.has(id) ? " " + chip("Selected", "warn") : ""}<br><small>${e((reasons || []).join("; "))}</small><br><small>Stored points: ${Object.hasOwn(x.stats, id) ? score(x.stats[id], s.weights) : "none"}</small></div>${btn("Confirm current figures", { type: "confirmFlag", match: x.id, player: id }, "secondary", x.status === "final" || !Object.hasOwn(x.stats, id))}</div>`,
    )
    .join("")}</div>`;
}
function unmatchedNamesView(x) {
  if (!can("players") || !can("scoring")) return "";
  const prefix = "Not in player pool (ignored): ";
  const names = [...new Set((x.review?.warnings || []).filter(w => w.startsWith(prefix)).map(w => w.slice(prefix.length)))];
  if (!names.length) return "";
  return `<details class="section"><summary>Resolve unmatched provider names</summary><p class="muted">Only map confirmed identities. Saving discards pending reviews, not published points. Fetch again when quota permits. You can also edit multiple players under player management before fetching.</p>${names.map(alias => form("mapProviderName", `<input type="hidden" name="alias" value="${e(alias)}"><label>${e(alias)}<select name="player" required><option value="">Choose existing player</option>${opts(s.players.map(p=>[p.id,p.name+" ("+p.country+")"]), "")}</select></label>`, "Save mapping")).join("")}</details>`;
}
// A review choice is local until Publish is clicked; the server revalidates
// the reviewed values and clears only overrides on successfully published records.
function reviewChoices() {
  return [...document.querySelectorAll("[data-review-choice]:checked")].map(el => JSON.parse(el.dataset.reviewChoice));
}
function reviewReleases(choices) {
  const map = new Map();
  for (const {id,field} of choices) {
    if (!map.has(id)) map.set(id,new Set());
    map.get(id).add(field);
  }
  return map;
}
function reviewStatus(x, id, step, releases = new Map()) {
  if (!step) return "Ready";
  if (step.action === "withheld") return "<strong>Withheld: manual entry needed</strong>";
  if (step.action === "lower") return `<strong>Held: lower than published</strong><br><small>${e(step.lower.map(statName).join(", "))}</small>`;
  const remaining = overrideFields(x.overrides?.[id]).filter(i => !releases.get(id)?.has(i));
  return (step.classify ? "Updates; <strong>classify run-out</strong>" : "Ready") +
    (remaining.length ? "<br><small>Manual fields kept</small>" : "") +
    (releases.has(id) ? "<br><small>Selected fields return to API</small>" : "");
}
function reviewProjected(x, id, step) {
  if (step?.action === "lower") return `${score(x.stats[id],s.weights)} (held) / ${score(step.next,s.weights)} if accepted`;
  if (!step || step.action !== "apply") return Object.hasOwn(x.stats,id) ? score(x.stats[id],s.weights) + " (held)" : "— (held)";
  return String(score(step.next,s.weights));
}
function refreshReviewChoices() {
  const x = m();
  if (!x?.review) return;
  const releases = reviewReleases(reviewChoices()), plan = reviewPlan(s,x,x.review,releases);
  for (const el of document.querySelectorAll("[data-review-status]")) {
    const id = el.dataset.reviewStatus; el.innerHTML = reviewStatus(x,id,plan[id],releases);
  }
  for (const el of document.querySelectorAll("[data-review-projected]")) {
    const id = el.dataset.reviewProjected; el.textContent = reviewProjected(x,id,plan[id]);
  }
  const lower = Object.values(plan).filter(p=>p.action === "lower").length;
  const lowerBtn = $("publish-lower-review");
  if (lowerBtn) {lowerBtn.hidden = !lower; lowerBtn.textContent = `Publish and accept lower figures (${lower})`;}
}
function manualComparisonView(x, plan) {
  const r = x.review;
  const records = Object.entries(r.stats).filter(([id]) => x.stats[id] && (overrideFields(x.overrides?.[id]).length || RUNOUT_FIELDS.some(i=>x.stats[id][i])));
  if (!records.length) return "";
  return `<div class="review-comparisons section"><h3>Manual vs API statistics</h3><p class="muted">Manual values stay protected unless you select Use API. This releases only the chosen field when publishing, so later pulls can update it. Run-outs remain manual. A lower or withheld record still needs its normal review.</p>${records.map(([id,v])=>{
    const old=x.stats[id], protectedFields=overrideFields(x.overrides?.[id]);
    const fields=[...new Set([...protectedFields,...RUNOUT_FIELDS.filter(i=>old[i])])].sort((a,b)=>a-b);
    const allowed=can("scoring") && plan[id]?.action!=="withheld" && Array.isArray(r.blocking) && !r.blocking.length;
    return `<details class="review-compare" open><summary><strong>${e(player(id)?.name || id)}</strong> · ${fields.length} manual field${fields.length===1?"":"s"}</summary>${table(["Statistic","Manual value","API value","Use API"],fields.map(i=>[
      e(statName(i)),String(old[i]),RUNOUT_FIELDS.includes(i)?"—":String(v[i]),
      RUNOUT_FIELDS.includes(i)?"Manual only":!allowed?"Manual kept":`<label class="check review-choice"><input type="checkbox" aria-label="Use API for ${e(player(id)?.name || id)}: ${e(statName(i))}" data-review-choice="${e(JSON.stringify({id,field:i,manual:old[i],api:v[i]}))}"><span>Use API</span></label>`
    ]))}</details>`;
  }).join("")}</div>`;
}
function reviewView(x) {
  let r = x.review,
    blocking = r.blocking || [],
    legacy = !Array.isArray(r.blocking),
    canAccept = !legacy && !blocking.length,
    plan = reviewPlan(s, x, r),
    count = (k) => Object.values(plan).filter((p) => p.action === k).length,
    withheld = count("withheld"),
    lower = count("lower");
  const publishBtn = !r.warnings.length
    ? btn("Publish validated import", { type: "publishReview", match: x.id, reviewAt: r.at })
    : canAccept
      ? btn(`Publish clean records${withheld ? ` (withhold ${withheld})` : ""}`, { type: "publishReview", match: x.id, reviewAt: r.at, accept: true })
      : btn("Publish validated import", { type: "publishReview", match: x.id, reviewAt: r.at }, "", true);
  const lowerBtn = canAccept ? `<button id="publish-lower-review" class="secondary" ${lower?"":"hidden"} data-action="${e(JSON.stringify({type:"publishReview",match:x.id,reviewAt:r.at,accept:true,acceptLower:true}))}">Publish and accept lower figures (${lower})</button>` : "";
  return `<div class="card"><h2>Pending API review</h2><p>${e(new Date(r.at).toLocaleString())} · ${Object.keys(r.stats).length} player records</p>${blocking.length ? `<p><strong>Scorecard structure problems (cannot publish):</strong></p>${blocking.map((w) => `<p class="chip warn">${e(w)}</p>`).join("")}` : ""}${r.warnings
    .filter((w) => !blocking.includes(w))
    .map((w) => `<p class="chip warn">${e(w)}</p>`)
    .join("")}${table(
    ["Player", "On publish", "Stored points", "API 1st inn.", "API 2nd inn.", "API total", "Publish total", "Appearance evidence"],
    Object.entries(r.stats).map(([id, v]) => [
      e(player(id)?.name),
      `<span data-review-status="${e(id)}">${reviewStatus(x,id,plan[id])}</span>`,
      Object.hasOwn(x.stats,id) ? score(x.stats[id],s.weights) : "—",
      score(v.slice(0, 7), s.weights),
      score(v.slice(7), s.weights),
      score(v, s.weights),
      `<strong data-review-projected="${e(id)}">${e(reviewProjected(x,id,plan[id]))}</strong>`,
      e(appearanceLabels[r.appearances?.[id] ?? "unknown"]),
    ]),
  )}${manualComparisonView(x,plan)}${unmatchedNamesView(x)}<div class="row">${publishBtn}${lowerBtn}${btn("Discard import", { type: "discardReview", match: x.id }, "secondary")}</div><p class="muted">API points exclude run-outs. Stored points include all currently published statistics, including any manual entries. Publish total includes the chosen manual fields and run-outs; held records show the retained total unless explicitly accepted. Classify new run-outs as direct or assisted under Manual player statistics. Withheld players keep their current figures until corrected or confirmed. Known substitute fielding points count but do not confirm an appearance.</p></div>`;
}
function bulkImportView() {
  return `<div class="section" style="border-top:1px solid #dce5df;padding-top:18px"><h3>Bulk import players</h3>${s.draft.status !== "setup" ? '<p class="muted">The draft has started: new players join as undrafted players that managers can sign with a swap.</p>' : ""}<p class="muted">Paste three columns (Name, Country, Role) from Excel or Google Sheets, or upload a CSV. A fourth Provider ID column is optional. Maximum 200 players per import.</p><label>Upload CSV or TSV file<input type="file" id="player-import-file" accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain"></label><label>Player data<textarea id="player-import-text" rows="7" style="display:block;width:100%;box-sizing:border-box" placeholder="Name,Country,Role,Provider ID&#10;Example Player,Australia,Batter,&#10;Example Bowler,New Zealand,Bowler,"></textarea></label><div class="row"><button type="button" id="preview-players">Preview import</button></div><div id="player-import-preview" aria-live="polite"></div></div>`;
}
let importPending = null;
function previewPlayers() {
  let el = $("player-import-preview");
  if (!el) return;
  importPending = null;
  try {
    let rows = validatePlayerImport(
      s,
      parsePlayerImport($("player-import-text").value),
    );
    importPending = rows;
    el.innerHTML = `<h3>${rows.length} players ready to import</h3>${table(
      ["Name", "Country", "Role", "Provider ID"],
      rows.map((p) => [e(p.name), e(p.country), e(p.role), e(p.apiId || "—")]),
    )}<button type="button" id="commit-player-import">Import ${rows.length} players</button>`;
  } catch (err) {
    el.innerHTML = `<p role="alert" style="color:#a52b22">${e(err.message)}</p>`;
  }
}
let seriesPending = null;
function seriesImportView() {
  if (s.draft.status !== "setup") return "";
  return `<div class="card"><h2>Import series setup</h2><p class="muted">Load an FSBCICCC series JSON file with players and four Tests, or look up a series in CricAPI. Review before saving. Existing team names, scores and accounts are preserved. Import adds players and replaces the four pending Test settings; automatic fetching remains off.</p><div class="formgrid"><label>Series file<input type="file" id="series-file" accept=".json,application/json"></label><label>CricAPI series search<input id="series-query" placeholder="Australia New Zealand"></label><label>CricAPI series ID<input id="series-id" placeholder="Provider series UUID"></label></div><div class="row"><button id="series-search" type="button" class="secondary">Search CricAPI</button><button id="series-fetch" type="button" class="secondary">Fetch series and first-Test squad</button></div><div id="series-results"></div><p id="series-warnings" role="status" class="muted"></p><label>Series setup (editable JSON)<textarea id="series-json" rows="7" style="display:block;width:100%;box-sizing:border-box"></textarea></label><button id="series-preview" type="button">Preview series import</button><div id="series-preview-result" aria-live="polite"></div></div>`;
}
function invalidateSeries() {
  seriesPending = null;
  let p = $("series-preview-result");
  if (p) p.innerHTML = "";
}
function previewSeries() {
  let out = $("series-preview-result");
  if (!out) return;
  invalidateSeries();
  try {
    let raw = $("series-json").value;
    if (raw.length > 100000) throw Error("Series file too large");
    let parsed = JSON.parse(raw),
      b = validateSeriesImport(s, parsed);
    // send the file as reviewed; the server repeats the same validation
    seriesPending = parsed;
    out.innerHTML = `<h3>${e(b.title)}</h3><p>${b.players.length} new players${b.existing.length ? `; ${b.existing.length} players already in the pool will be kept unchanged` : ""}; four pending Tests will be configured. Confirm roles and deadlines. Automatic fetches will remain disabled.</p>${b.differences.length ? `<p class="chip warn">Your current classification is kept for: ${e(b.differences.join("; "))}</p>` : ""}${table(
      ["Test", "Start", "End", "Deadline (device time)", "Provider ID"],
      b.matches.map((m) => [
        e(m.name),
        e(m.start),
        e(m.end),
        e(new Date(m.deadline).toLocaleString()),
        e(m.apiId || "Not set"),
      ]),
    )}${table(
      ["Player", "Country", "Role"],
      b.players.map((p) => [e(p.name), e(p.country), e(p.role)]),
    )}<button id="series-commit" type="button">Import reviewed series</button>`;
  } catch (err) {
    out.innerHTML = `<p role="alert" style="color:#a52b22">${e(err.message)}</p>`;
  }
}
async function seriesLookup(kind, button) {
  if (demo) {
    toast("API lookup unavailable in demo", true);
    return;
  }
  button.disabled = true;
  try {
    if (kind === "search") {
      let j = await api("setup-search", { query: $("series-query").value });
      let out = $("series-results");
      if (out)
        out.innerHTML = j.series.length
          ? table(
              ["Series", "Start", "Tests", ""],
              j.series.map((x) => [
                e(x.name),
                e(x.startDate),
                e(x.test),
                `<button type="button" data-series-id="${e(x.id)}" class="secondary">Select</button>`,
              ]),
            )
          : "<p>No matching series found.</p>";
    } else {
      let j = await api("setup-series", { id: $("series-id").value.trim() });
      let box = $("series-json");
      if (box) {
        box.value = JSON.stringify(j.bundle, null, 2);
        $("series-warnings").textContent = j.warnings.join(" ");
        previewSeries();
      }
    }
  } catch (err) {
    toast(err.message, true);
  } finally {
    button.disabled = false;
  }
}
function setWeightsEditing(editing) {
  const card = $("scoring-weights");
  if (!card || !admin() || tab !== "Admin") return;
  card.innerHTML = scoringWeightsView(s, editing);
  card.querySelector(editing ? 'input[name="weight0"]' : '#edit-weights')?.focus();
}
// Each manager appears exactly once. Reordering moves existing rows instead of
// editing IDs or choosing four independent values that could contain duplicates.
function draftOrderView() {
  const editable = s.draft.status === "setup";
  const roundTwo =
    s.draft.mode === "snake" ? [...s.draft.order].reverse() : s.draft.order;
  const manager = (id) => managerNames[id - 1];
  return `<section class="draft-order-control" aria-labelledby="draft-order-title">
    <h3 id="draft-order-title">Draft order · first round</h3>
    <p class="muted">${editable ? "Drag managers into order, or use the up and down buttons. The top manager picks first. Save series settings to apply." : "Draft order is locked because the draft has started."}</p>
    <ol id="draft-order-list" class="draft-order-list" data-editable="${editable}">${s.draft.order
      .map(
        (
          id,
          i,
        ) => `<li class="draft-order-row" data-draft-team="${id}" draggable="${editable}">
      <span class="draft-grip" aria-hidden="true">⋮⋮</span><span class="draft-position">${i + 1}</span>
      <span class="draft-manager"><strong><span class="teamdot" style="background:${e(team(id)?.color)}"></span>${e(manager(id))}</strong><small>${e(team(id)?.name)}</small></span>
      <span class="draft-order-buttons"><button type="button" class="secondary" data-draft-move="-1" aria-label="Move ${e(manager(id))} up" ${!editable || i === 0 ? "disabled" : ""}>↑</button><button type="button" class="secondary" data-draft-move="1" aria-label="Move ${e(manager(id))} down" ${!editable || i === s.draft.order.length - 1 ? "disabled" : ""}>↓</button></span>
    </li>`,
      )
      .join("")}</ol>
    <p class="draft-round-preview" aria-live="polite" id="draft-round-preview">Round 2: ${roundTwo.map(manager).map(e).join(" → ")}</p>
  </section>`;
}
function readDraftOrder(root = document) {
  return [
    ...root.querySelectorAll("#draft-order-list > [data-draft-team]"),
  ].map((row) => Number(row.dataset.draftTeam));
}
function refreshDraftOrder(list) {
  const rows = [...list.children];
  const editable = list.dataset.editable === "true";
  rows.forEach((row, i) => {
    row.querySelector(".draft-position").textContent = i + 1;
    row.querySelector('[data-draft-move="-1"]').disabled = !editable || i === 0;
    row.querySelector('[data-draft-move="1"]').disabled =
      !editable || i === rows.length - 1;
  });
  const ids = readDraftOrder(list.closest("form"));
  const mode = list.closest("form").elements.mode.value;
  const roundTwo = mode === "snake" ? [...ids].reverse() : ids;
  $("draft-round-preview").textContent =
    "Round 2: " + roundTwo.map((id) => managerNames[id - 1]).join(" → ");
}
let draggedDraftRow = null;
function clearDraftDrag() {
  draggedDraftRow?.classList.remove("draft-dragging");
  document
    .querySelectorAll(".draft-drop-target")
    .forEach((row) => row.classList.remove("draft-drop-target"));
  draggedDraftRow = null;
}
document.addEventListener("dragstart", (ev) => {
  const row = ev.target.closest?.("[data-draft-team]");
  if (!row || row.parentElement.dataset.editable !== "true") return;
  draggedDraftRow = row;
  ev.dataTransfer.effectAllowed = "move";
  ev.dataTransfer.setData("text/plain", row.dataset.draftTeam);
  row.classList.add("draft-dragging");
});
document.addEventListener("dragover", (ev) => {
  const row = ev.target.closest?.("[data-draft-team]");
  if (
    !draggedDraftRow ||
    !row ||
    row.parentElement !== draggedDraftRow.parentElement
  )
    return;
  ev.preventDefault();
  ev.dataTransfer.dropEffect = "move";
  document
    .querySelectorAll(".draft-drop-target")
    .forEach((r) => r.classList.remove("draft-drop-target"));
  if (row !== draggedDraftRow) row.classList.add("draft-drop-target");
});
document.addEventListener("drop", (ev) => {
  const row = ev.target.closest?.("[data-draft-team]");
  if (
    !draggedDraftRow ||
    !row ||
    row.parentElement !== draggedDraftRow.parentElement
  )
    return;
  ev.preventDefault();
  const list = row.parentElement;
  if (row !== draggedDraftRow && list.dataset.editable === "true") {
    const rows = [...list.children];
    if (rows.indexOf(draggedDraftRow) < rows.indexOf(row))
      row.after(draggedDraftRow);
    else row.before(draggedDraftRow);
    refreshDraftOrder(list);
  }
  clearDraftDrag();
});
document.addEventListener("dragend", clearDraftDrag);
let careerPending = null;
function careerAdminView() {
  return `<div class="card"><h2>Import career Test statistics</h2><p class="muted">${s.players.filter(p=>p.career).length} of ${s.players.length} players have career data. Upload reference statistics at any time; player ownership, roles and match scores are unchanged. A dash means an unavailable or undefined average.</p><label>Statistics JSON file<input id="career-file" type="file" accept=".json,application/json"></label><label>Statistics JSON<textarea id="career-json" rows="5" placeholder='{"format":"fsbciccc-career-v1","players":[...]}'></textarea></label><button type="button" id="career-preview">Preview statistics</button><div id="career-result" aria-live="polite"></div></div>`;
}
function invalidateCareer() {
  careerPending = null;
  if ($("career-result")) $("career-result").innerHTML = "";
}
function previewCareer() {
  invalidateCareer();
  const out = $("career-result"); if (!out) return;
  try {
    const raw = $("career-json").value;
    if (raw.length > 100000) throw Error("Statistics file too large");
    const bundle = JSON.parse(raw), rows = validateCareerImport(s,bundle);
    careerPending = bundle;
    out.innerHTML = `<p>${rows.length} existing players will be updated. No players will be added.</p>${table(["Player","Tests","Bat avg.","Bowl avg.","Source date"],rows.map(r=>[e(r.name),r.career.tests ?? "—",careerAvg(r.career.batAvg),careerAvg(r.career.bowlAvg),e(r.career.date)]))}<button type="button" id="career-commit">Import reviewed statistics</button>`;
  } catch(err) {out.innerHTML = `<p role="alert">${e(err.message)}</p>`;}
}
function lastTestAdminView() {
  const records = Object.values(s.lastTestXI || {});
  return `<div class="card"><h2>Latest Test appearances</h2><p class="muted">Import the actual XI for each country's latest completed Test. This updates previous-Test evidence for selection and draft views, not ownership or scores. A more recent finalised series Test takes precedence; unknown series appearances remain unconfirmed. Review the scorecard before saving.</p>${records.map((r) => `<p><strong>${e(countries[r.country])}</strong> · ${e(r.date)} · ${e(r.match)} · <a href="${e(r.source)}" target="_blank" rel="noopener noreferrer">Scorecard source</a></p>`).join("")}${form("lastTestXI", `<label>XI data file<input id="last-test-file" type="file" accept=".json,application/json"></label><label>XI records (JSON)<textarea name="records" id="last-test-json" rows="7" placeholder='[{"country":"AUS","date":"2026-10-27","match":"vs South Africa, Cape Town","source":"https://...","xi":["...11 actual names..."]}]' required></textarea></label>`, "Save latest Test XIs")}</div>`;
}
function editPlayerView(p) {
  const setup = s.draft.status === "setup";
  return `<details><summary>Edit player</summary>${form("editPlayer", `<input type="hidden" name="player" value="${e(p.id)}"><div class="formgrid">${field("Display name", inp("name",p.name,"text",'required maxlength="100"'))}${setup ? field("Country", `<select name="country">${opts(Object.entries(countries),p.country)}</select>`) + field("Speciality", `<select name="role">${opts(Object.keys(roles).map(r=>[r,r]),p.role)}</select>`) : '<p class="muted">Country and speciality are locked after drafting.</p>'}${field("Provider player ID",inp("apiId",p.apiId || "","text",'maxlength="100"'))}${field("Alternative provider names (one per line)", `<textarea name="aliases" rows="3">${e((p.aliases || []).join("\n"))}</textarea>`)}</div><p class="muted">Keeps ownership, selections and published scores. Saving discards pending reviews; fetch again when quota permits.</p>`,"Save player details")}</details>`;
}
let availabilityMatch = 0, availabilityPlayer = "";
function availabilityAdminView() {
  const pending=s.matches.filter(x=>x.status==="pending");
  if (!pending.some(x=>x.id===availabilityMatch)) availabilityMatch=pending[0]?.id;
  if (!s.players.some(p=>p.id===availabilityPlayer)) availabilityPlayer=s.players[0]?.id;
  const x=pending.find(x=>x.id===availabilityMatch), r=x?.availability?.[availabilityPlayer];
  return `<div class="card"><h2>Upcoming Test availability</h2><p class="muted">Set advisory status per Test. Only use confirmed XI after the toss or an official confirmation. Clear old information with Unconfirmed; no effect on eligibility or scores.</p>${x && availabilityPlayer ? form("availability",`<div class="formgrid">${field("Test",`<select id="availability-match">${opts(pending.map(m=>[m.id,m.name]),x.id)}</select>`)}${field("Player",`<select id="availability-player">${opts(s.players.map(p=>[p.id,p.name]),availabilityPlayer)}</select>`)}${field("Status",`<select name="availabilityStatus">${opts([["unknown","Unconfirmed"],...Object.entries(availabilityLabels)],r?.status||"unknown")}</select>`)}${field("Note / source (optional)",inp("availabilityNote",r?.note||"","text",'maxlength="240"'))}</div>`,"Save availability")+`<div class="section">${Object.entries(x.availability||{}).map(([id,r])=>`<p><strong>${e(player(id)?.name||id)}</strong> · ${e(availabilityLabels[r.status])} ${e(r.note)}</p>`).join("")||'<p class="muted">No availability records for this Test yet.</p>'}</div>` : '<p class="muted">No pending Tests or players.</p>'}</div>`;
}
function playerAdminView() {
  return `<div class="card"><h2>Player pool (${s.players.length})</h2>${form(
    "player",
    `<div class="formgrid">${field("Name", inp("name", "", "text", "required"))}${field("Country", `<select name="country">${opts(Object.entries(countries), "AUS")}</select>`)}${field(
      "Role",
      `<select name="role">${opts(
        Object.keys(roles).map((x) => [x, x]),
        "Batter",
      )}</select>`,
    )}${field("Provider player ID (optional)", inp("apiId"))}</div>`,
    "Add player",
  )}${bulkImportView()}<div class="section">${table(
    ["Player", "Country", "Role", ""],
    s.players.map((p) => [
      e(p.name),
      e(p.country),
      e(p.role),
      editPlayerView(p) + (admin() ? btn(
        "Remove",
        { type: "removePlayer", player: p.id },
        "secondary",
        s.draft.status !== "setup",
      ) : ""),
    ]),
  )}</div></div>`;
}
function adminView() {
  return `<h1>Competition administration</h1><p class="muted">Configure the competition before opening the draft. Match details and scheduled updates are independently configurable.</p><div class="card"><h2>Series & draft</h2>${enableIf(
    form(
      "settings",
      `<div class="formgrid">${field("Series title", inp("title", s.title, "text", "required"))}${field(
        "Squad size",
        `<select name="squadSize">${opts(
          [
            [6, "6 players"],
            [7, "7 players"],
          ],
          s.squadSize,
        )}</select>`,
      )}${field(
        "Draft mode",
        `<select name="mode">${opts(
          [
            ["snake", "Snake"],
            ["standard", "Standard"],
          ],
          s.draft.mode,
        )}</select>`,
      )}</div>${draftOrderView()}`,
      "Save series settings",
    ),
    s.draft.status === "setup",
  )}</div>${teamNamesView()}${seriesImportView()}${playerAdminView()}${availabilityAdminView()}${lastTestAdminView()}${careerAdminView()}<div class="card"><h2>Test configuration</h2>${matchSelect()}${testStatusControls(m())}${m().status!=="pending"?'<p class="muted">Test setup is locked after opening. Use the schedule toggle below if needed.</p>':""}${enableIf(form("match", `<div class="formgrid section">${field("Test / venue name", inp("name", m().name, "text", "required"))}${field("Start date (Melbourne)", inp("start", m().start, "date"))}${field("End date (Melbourne)", inp("end", m().end, "date"))}${field("Selection deadline (your device time)", inp("deadline", m().deadline ? new Date(Date.parse(m().deadline) - new Date(m().deadline).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "", "datetime-local"))}${field("CricAPI match ID", inp("apiId", m().apiId))}${field("Update times for this Test (optional, e.g. 17:00, 21:30)", inp("slots", (m().slots || []).join(", "), "text", 'placeholder="Blank = default schedule"'))}<label class="check"><input type="checkbox" name="auto" ${m().auto ? "checked" : ""}>Enable scheduled fetches</label></div>`, "Save Test"),m().status==="pending")}</div>${fetchDiagnosticsView(m())}<div class="card"><h2>Update schedule</h2><p>Default for every Test: two daily fetches, with an optional third. Times are Melbourne local time. A Test can override these (for example Perth, where play finishes around 20:30 Melbourne time); make sure one update falls after stumps.</p>${form("slots", `<div class="formgrid">${[0, 1, 2].map((i) => field("Update " + (i + 1) + (i === 2 ? " (optional)" : ""), inp("slot" + i, s.slots[i] || "", "time", i < 2 ? "required" : ""))).join("")}</div>`, "Save update schedule")}</div><div class="card" id="scoring-weights">${scoringWeightsView(s)}</div>${demo ? "" : backupView()}`;
}
function commissionerView() {
  const x = m();
  const localDeadline = x.deadline ? new Date(Date.parse(x.deadline) - new Date(x.deadline).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "";
  return `<h1>Commissioner</h1><div class="card"><h2>Your privileges</h2><p class="muted">You still manage only your own fantasy team. Other managers' private shortlists, selections and trade offers remain private.</p>${actor.permissions.map(p => `<p>${e(commissionerPermissions[p])}</p>`).join("")}<div class="row">${can("draft") ? '<button data-tab="Draft">Draft management</button>' : ""}${can("tests") || can("scoring") ? '<button data-tab="Scoring">Scoring centre</button>' : ""}</div></div>${can("players") ? playerAdminView() + availabilityAdminView() + lastTestAdminView() + careerAdminView() : ""}${can("deadlines") ? `<div class="card"><h2>Selection deadlines</h2>${matchSelect()}<p class="muted">Only future deadlines on pending Tests can be changed. The administrator must handle deadlines that have already passed.</p>${enableIf(form("deadline", field("Deadline (your device time)", inp("deadline", localDeadline, "datetime-local", "required")), "Save deadline"), x.status === "pending" && !locked(x))}</div>` : ""}${can("backup") ? `<div class="card"><h2>Competition backup</h2><p class="muted">Download is only available when it will not expose another manager's confidential selections or trades. The administrator can always download a full backup.</p><button type="button" id="backup-download" class="secondary">Download backup</button></div>` : ""}${activityView()}`;
}
function backupView() {
  return `<div class="card"><h2>Backup and restore</h2><p class="muted">Download a copy after the draft and after each Test. Manager passwords are not included and are not affected by a restore.</p><div class="row"><button type="button" id="backup-download" class="secondary">Download backup</button></div><label>Restore from backup file<input type="file" id="backup-file" accept=".json,application/json"></label><p class="muted">Restoring replaces the whole competition (draft, lineups, scores) with the file's contents.</p></div>`;
}
async function downloadBackup() {
  try {
    let j = await api("export");
    let blob = new Blob([JSON.stringify(j, null, 2)], {
      type: "application/json",
    });
    let a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${j.exportedAt.slice(0, 10)}_FSBCICCC_backup.json`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast("Backup downloaded");
  } catch (err) {
    toast(err.message, true);
  }
}
async function restoreBackup(file) {
  try {
    if (file.size > 2000000) throw Error("Backup file too large");
    let backup = JSON.parse(await file.text());
    if (backup?.format !== "fsbciccc-backup-v1")
      throw Error("Not an FSBCICCC backup file");
    if (
      !confirm(
        `Replace the entire live competition with the backup from ${backup.exportedAt}? This cannot be undone (download a backup of the current state first).`,
      )
    )
      return;
    let j = await api("restore", { backup });
    s = j.state;
    version = j.version;
    toast("Backup restored");
    render();
  } catch (err) {
    toast(err.message, true);
  }
}
function archiveView() {
  return `<h1>Honour board</h1><p class="muted">Historical results imported from the two supplied Excel exports. Historical player-by-player data is not yet imported.</p>${archive
    .map(
      (a) =>
        `<div class="card"><small>${e(a.title)}</small><h2>🏆 ${e(a.champion)}</h2><div class="kpi">${e(a.final)}</div><h3 class="section">Final regular-season ladder</h3>${table(
          ["Team", "W", "L", "D", "For", "Against", "%", "Pts", "Rank"],
          a.ladder.map((r) =>
            r.map((v, i) => e(i === 6 ? Number(v).toFixed(1) : v)),
          ),
        )}<h3 class="section">Match results</h3>${table(
          ["Venue", "Round", "Team 1", "Score", "Team 2", "Score"],
          a.results.map((r) => r.map(e)),
        )}<small>Source: ${e(a.source)}</small></div>`,
    )
    .join("")}`;
}
function render() {
  if (!s || !actor) return login();
  $("identity").innerHTML =
    `${e(admin() ? "Administrator" : team(actor.team)?.name)}${commissioner() ? " · Commissioner" : ""}<br><button class="secondary" id="logout" style="padding:5px 9px;margin-top:5px">Sign out</button>`;
  let tabs = [
    "Overview",
    "My team",
    "Player scores",
    "Ladder",
    "Trades",
    "Draft",
    "Archive",
    ...(admin() ? ["Scoring", "Admin"] : demo ? [] : [...(can("scoring") || can("tests") ? ["Scoring"] : []), ...(commissioner() ? ["Commissioner"] : []), "Account"]),
  ];
  if (!tabs.includes(tab)) tab = "Overview";
  $("nav").innerHTML = tabs
    .map(
      (t) =>
        `<button data-tab="${e(t)}" class="${t === tab ? "active" : ""}">${e(t)}${t === "Trades" && incoming() ? ` (${incoming()})` : ""}</button>`,
    )
    .join("") + (demo ? "" : '<a class="spectator-link" href="/spectator.html">Public results</a>');
  $("app").innerHTML =
    (demo
      ? '<div class="demo">Demonstration only · example players, local storage, no external API. <button class="secondary" id="reset-demo">Reset demo</button></div>'
      : "") +
    {
      Overview: overview,
      Draft: draft,
      "My team": () => (admin() ? "" : ownTeamNameView()) + lineup(),
      Trades: tradesView,
      "Player scores": playerScoresView,
      Ladder: () => "<h1>Ladder</h1>" + ladderView(),
      Archive: archiveView,
      Scoring: scoring,
      Admin: () => (demo ? "" : accountPanel() + permissionsView()) + adminView() + activityView(),
      Commissioner: commissionerView,
      Account: passwordView,
    }[tab]();
  if (tab === "Scoring") refreshBulkAppearance();
  if (tab === "Admin") refreshAccounts();
}
document.addEventListener("click", (ev) => {
  let b = ev.target.closest("button");
  if (!b) return;
  if (b.id === "reset-bulk-appearances" || b.hasAttribute("data-appearance-inferred") || b.hasAttribute("data-appearance-fill")) {
    const f=b.closest('form[data-form="bulkAppearance"]'); if(!f) return;
    if(b.id==="reset-bulk-appearances") appearanceRows(f).forEach(el=>el.value=el.dataset.before);
    else {
      const group=b.closest(".appearance-country");
      if(b.hasAttribute("data-appearance-inferred")) {
        if(!confirm("Confirm these inferred appearances against the official XI? This does not confirm unverified fielders.")) return;
        appearanceRows(group).filter(el=>el.value==="auto" && el.dataset.evidence==="inferred").forEach(el=>el.value="played");
      } else {
        try {
          const names=group.querySelector("[data-appearance-xi]").value.split(/\r?\n/).map(n=>n.trim()).filter(Boolean);
          const choices=new Map(appearanceXIChoices(s,m(),group.dataset.country,names).map(row=>[row.id,row.status]));
          appearanceRows(group).forEach(el=>{if(choices.has(el.dataset.appearanceId)) el.value=choices.get(el.dataset.appearanceId);});
          toast("XI filled — review all statuses, including substitutes and replacements, then save");
        } catch(err) { toast(err.message,true); return; }
      }
    }
    refreshBulkAppearance(); return;
  }
  if (b.id === "previous-lineup") {
    const prev=previousLineup(s,matchId,admin()?teamId:actor.team);
    if (!prev.valid || (locked(m(),draftNow()) && !admin())) return;
    document.querySelectorAll('form[data-form="lineup"] input[name="ids"]').forEach(el=>el.checked=prev.ids.includes(el.value));
    refreshLineupStatus(); return;
  }
  if (b.dataset.ladderMode) { ladderChoice = b.dataset.ladderMode; render(); document.querySelector(`[data-ladder-mode="${ladderChoice}"]`)?.focus(); return; }
  if (b.id === "use-manager-names") {
    const f = b.parentElement.querySelector('form[data-form="teamNames"]');
    if (admin() && f) s.teams.forEach(t => { f.elements["name" + t.id].value = managerNames[t.id - 1]; });
    return;
  }
  if (b.id === "career-preview") { previewCareer(); return; }
  if (b.id === "career-commit") {
    if (!careerPending || !confirm("Update the reviewed career statistics?")) return;
    const bundle = careerPending; careerPending = null; b.disabled = true;
    act({type:"careerStats",bundle}).finally(()=>{if(document.contains(b)) previewCareer();}); return;
  }
  if (b.dataset.permissionChoice) {
    for (const el of b.closest("form").querySelectorAll('input[name="permission"]')) el.checked = b.dataset.permissionChoice === "all";
    return;
  }
  if (b.id === "edit-weights" || b.id === "cancel-weights") {
    setWeightsEditing(b.id === "edit-weights");
    return;
  }
  if (b.id === "draft-filter-reset") {
    draftFilters = defaultDraftFilters();
    render();
    $("search")?.focus();
    return;
  }
  if (b.dataset.draftMove) {
    const row = b.closest("[data-draft-team]"),
      list = row?.parentElement;
    if (!list || list.dataset.editable !== "true" || b.disabled) return;
    const direction = Number(b.dataset.draftMove);
    const target =
      direction === -1 ? row.previousElementSibling : row.nextElementSibling;
    if (!target) return;
    if (direction === -1) target.before(row);
    else target.after(row);
    refreshDraftOrder(list);
    if (b.disabled)
      row.querySelector(`[data-draft-move="${-direction}"]`).focus();
    else b.focus();
    return;
  }
  if (b.id === "series-search" || b.id === "series-fetch") {
    seriesLookup(b.id === "series-search" ? "search" : "fetch", b);
    return;
  }
  if (b.dataset.seriesId) {
    $("series-id").value = b.dataset.seriesId;
    return;
  }
  if (b.id === "series-preview") {
    previewSeries();
    return;
  }
  if (b.id === "series-commit") {
    if (
      !seriesPending ||
      !confirm(
        "Import these players and replace the four pending Test settings?",
      )
    )
      return;
    let bundle = seriesPending;
    seriesPending = null;
    b.disabled = true;
    act({ type: "importSeries", bundle }).finally(() => {
      if (document.contains(b)) {
        b.disabled = false;
        previewSeries();
      }
    });
    return;
  }
  if (b.id === "preview-players") {
    previewPlayers();
    return;
  }
  if (b.id === "commit-player-import") {
    if (!importPending) return;
    const rows = importPending;
    importPending = null;
    b.disabled = true;
    act({ type: "importPlayers", players: rows }).finally(() => {
      if (document.contains(b)) {
        b.disabled = false;
        previewPlayers();
      }
    });
    return;
  }
  if (b.id === "backup-download") {
    downloadBackup();
    return;
  }
  if (b.dataset.invite) {
    createInvitation(Number(b.dataset.invite));
    return;
  }
  if (b.id === "refresh-accounts") {
    refreshAccounts();
    return;
  }
  if (b.id === "copy-invite") {
    let el = $("invite-link");
    if (el) {
      el.select();
      navigator.clipboard
        .writeText(el.value)
        .then(() => toast("Copied"))
        .catch(() => toast("Select and copy the link manually", true));
    }
    return;
  }
  if (b.dataset.tab) {
    if (tab === "Scoring" && bulkAppearanceDirty() && !confirm("Discard unsaved appearance changes?")) return;
    tab = b.dataset.tab;
    render();
  }
  if (b.id === "refresh-test-data") {
    if (!confirm("Reload saved data? Unsaved changes on this page will be discarded. No cricket API call is made.")) return;
    load().catch(err=>toast(err.message,true));
    return;
  }
  if (b.dataset.action) {
    let a = JSON.parse(b.dataset.action);
    if (a.type === "publishReview") {
      a.useApiFields = reviewChoices();
      const message = [a.useApiFields.length ? `Return ${a.useApiFields.length} selected manual field(s) to automatic API updates when published.` : "", a.acceptLower ? "Accept lower figures for all eligible held records?" : ""].filter(Boolean).join("\n");
      if (message && !confirm(message)) return;
    }
    if (
      [
        "openMatch",
        "finalise",
        "undoPick",
        "discardReview",
        "reopenMatch",
        "confirmFlag",
        "reverseTrade",
        "returnLoan",
      ].includes(a.type) &&
      !confirm(b.textContent + "?")
    )
      return;
    if (
      a.type === "respondTrade" &&
      a.accept &&
      !confirm("Accept this trade? Players move immediately.")
    )
      return;
    act(a);
  }
  if (b.id === "logout") {
    clearToken();
    token = "";
    actor = null;
    s = null;
    draftFilters = defaultDraftFilters();
    login();
  }
  if (b.id === "reset-demo" && confirm("Reset all local demo data?")) {
    safeRemove(localStorage, "fs-demo");
    location.reload();
  }
});
document.addEventListener("change", (ev) => {
  let el = ev.target;
  if (el.id === "lineup-override") {
    if (!el.checked) {
      const ids = m().lineups[teamId] || [];
      document.querySelectorAll('form[data-form="lineup"] input[name="ids"]').forEach(box=>box.checked=ids.includes(box.value));
      $("lineup-override-reason").value="";
    }
    tickLineupDeadline(); refreshLineupStatus(); return;
  }
  if (el.hasAttribute("data-appearance-id")) { refreshBulkAppearance(); return; }
  if (el.id === "availability-match" || el.id === "availability-player") {
    if (el.id === "availability-match") availabilityMatch=Number(el.value); else availabilityPlayer=el.value;
    render(); return;
  }
  if (el.dataset.reviewChoice) { refreshReviewChoices(); return; }
  if (el.dataset.draftFilter) {
    draftFilters[el.dataset.draftFilter] = el.value;
    refreshDraftResults();
    return;
  }
  if (el.name === "mode" && el.closest('form[data-form="settings"]')) {
    refreshDraftOrder($("draft-order-list"));
    return;
  }
  if (el.id === "career-file") {
    invalidateCareer(); const file = el.files?.[0], target = $("career-json");
    if (target) target.value = "";
    if (file && file.size <= 100000) file.text().then(t=>{if(target && document.contains(target) && el.files?.[0] === file){target.value=t;previewCareer();}}).catch(()=>toast("Unable to read file",true));
    else if(file) toast("File exceeds 100 KB",true);
    return;
  }
  if (el.id === "last-test-file") {
    const file = el.files?.[0];
    if (file && file.size <= 100000)
      file
        .text()
        .then((t) => {
          if ($("last-test-json")) $("last-test-json").value = t;
        })
        .catch(() => toast("Unable to read file", true));
    else if (file) toast("File exceeds 100 KB", true);
    return;
  }
  if (el.id === "series-file") {
    let f = el.files?.[0];
    if (f) {
      if (f.size > 100000) {
        toast("File exceeds 100 KB", true);
        return;
      }
      f.text()
        .then((t) => {
          let box = $("series-json");
          if (box) {
            box.value = t;
            $("series-warnings").textContent = "";
            previewSeries();
          }
        })
        .catch(() => toast("Unable to read file", true));
    }
    return;
  }
  if (el.id === "player-import-file") {
    let file = el.files?.[0];
    if (file) {
      if (file.size > 100000) {
        toast("File exceeds 100 KB", true);
        return;
      }
      file
        .text()
        .then((t) => {
          let box = $("player-import-text");
          if (box) {
            box.value = t;
            previewPlayers();
          }
        })
        .catch(() => toast("Unable to read file", true));
    }
    return;
  }
  if (el.id === "backup-file") {
    let f = el.files?.[0];
    el.value = "";
    if (f) restoreBackup(f);
    return;
  }
  if (el.id === "trade-with") {
    tradeWith = Number(el.value);
    render();
    return;
  }
  if (el.id === "force-pick") {
    forcePick = el.checked;
    render();
    return;
  }
  if (el.id === "match-select") {
    if (tab === "Scoring" && bulkAppearanceDirty() && !confirm("Discard unsaved appearance changes?")) { el.value=String(matchId); return; }
    matchId = Number(el.value);
    render();
  }
  if (el.id === "team-select") {
    teamId = Number(el.value);
    render();
  }
  if (el.id === "score-player") {
    scorePlayer = el.value;
    render();
  }
  if (el.name === "ids") refreshLineupStatus();
});
document.addEventListener("input", (ev) => {
  let el = ev.target;
  if (el.id === "career-json") { invalidateCareer(); return; }
  if (el.id === "series-json") {
    invalidateSeries();
    return;
  }
  if (el.id === "player-import-text") {
    importPending = null;
    let p = $("player-import-preview");
    if (p) p.innerHTML = "";
    return;
  }
  if (el.id === "search") {
    draftFilters.search = el.value;
    refreshDraftResults();
    return;
  }
  if (/^v\d+$/.test(el.name) && $("score-total"))
    $("score-total").textContent = score(
      Array.from(
        { length: 14 },
        (_, i) => Number(document.querySelector(`[name=v${i}]`).value) || 0,
      ),
      s.weights,
    );
});
document.addEventListener("submit", async (ev) => {
  let f = ev.target;
  if (!f.dataset.form) return;
  ev.preventDefault();
  let d = new FormData(f),
    get = (k) => d.get(k),
    type = f.dataset.form;
  try {
    if (type === "register" || type === "password") {
      if (get("password") !== get("confirm"))
        throw Error("Passwords do not match");
      let j = await api(
        type,
        type === "register"
          ? {
              team: Number(invitation.get("team")),
              invite: invitation.get("invite"),
              password: get("password"),
            }
          : { current: get("current"), password: get("password") },
      );
      token = j.token;
      actor = j.actor;
      saveToken(token);
      if (type === "register") {
        history.replaceState(null, "", location.pathname);
        invitation.delete("invite");
        invitation.delete("team");
      }
      tab = "Overview";
      await load();
      toast("Password saved");
      return;
    }
    if (type === "login") {
      let j = await api("login", {
        account: get("account"),
        password: get("password") || "",
      });
      token = j.token;
      saveToken(token);
      actor = j.actor;
      await load();
      return;
    }
    let a = {};
    switch (type) {
      case "permissions": {
        if (!admin()) throw Error("Administrator only");
        const team = Number(get("team")), permissions = d.getAll("permission");
        if (!confirm(`Save ${permissions.length ? "commissioner permissions" : "manager-only access"} for ${managerNames[team - 1]}?`)) return;
        a = { type: "commissionerPermissions", team, permissions };
        break;
      }
      case "deadline": {
        if (!confirm("Change this Test's selection deadline?")) return;
        a = { type: "selectionDeadline", match: matchId, deadline: new Date(get("deadline")).toISOString() };
        break;
      }
      case "lastTestXI": {
        const records = validateLastTestXI(JSON.parse(String(get("records"))));
        if (
          !confirm(
            "Save verified XIs? " +
              records
                .map(
                  (r) =>
                    `${r.country}: ${r.date} ${r.match} (${r.xi.length} players)`,
                )
                .join("; "),
          )
        )
          return;
        a = { type: "lastTestXI", records };
        break;
      }
      case "weights": {
        if (!admin() || tab !== "Admin" || f !== $("scoring-weights")?.querySelector('form[data-form="weights"]') || !s.matches.every(m => m.status === "pending"))
          throw Error("Scoring weights are not open for editing");
        if (f.dataset.saving === "true") return;
        let weights = labels.map((_, i) => get("weight" + i));
        if (weights.some((v) => v === null || String(v).trim() === ""))
          throw Error("Enter all seven scoring weights");
        if (
          !confirm(
            "Save scoring weights for this series? All current player and team scores will use these values.",
          )
        )
          return;
        const next = weights.map(Number);
        if (next.some(n => !Number.isSafeInteger(n) || n < 0 || n > 1000))
          throw Error("Enter seven whole-number scoring weights from 0 to 1000");
        if (next.every((n, i) => n === s.weights[i])) {
          setWeightsEditing(false);
          return;
        }
        f.dataset.saving = "true";
        for (const control of f.elements) control.disabled = true;
        try {
          await act({ type: "weights", weights: next });
        } finally {
          if (document.contains(f)) {
            f.dataset.saving = "false";
            for (const control of f.elements) control.disabled = false;
          }
        }
        return;
      }
      case "teamNames": {
        if (!admin()) throw Error("Administrator only");
        const names = s.teams.map(t => String(get("name" + t.id) || "").trim());
        if (!confirm("Save these team names? " + names.join(" · "))) return;
        a = { type: "teamNames", names };
        break;
      }
      case "renameTeam": {
        const name = String(get("name") || "").trim();
        if (!confirm(`Change your team name to ${name}?`)) return;
        a = { type: "renameTeam", team: actor.team, name };
        break;
      }
      case "settings":
        a = {
          type: "settings",
          title: get("title"),
          squadSize: Number(get("squadSize")),
          mode: get("mode"),
          order: readDraftOrder(f),
        };
        break;
      case "editPlayer":
        if (!can("players")) throw Error("Player management permission required");
        if (!confirm("Save player details and discard any pending scorecard reviews? Published scores will be kept.")) return;
        a = {type:"editPlayer",player:get("player"),name:get("name"),apiId:get("apiId"),aliases:String(get("aliases") || "").split(/\r?\n/).map(n=>n.trim()).filter(Boolean), ...(get("country") ? {country:get("country"),role:get("role")} : {})};
        break;
      case "mapProviderName":
        if (!can("players") || !can("scoring")) throw Error("Player and scoring management permissions required");
        if (!get("player")) throw Error("Select an existing player");
        if (!confirm("Save mapping and discard pending scorecard reviews? Published scores will be kept.")) return;
        a = {type:"mapProviderName",match:matchId,player:get("player"),alias:get("alias")};
        break;
      case "player":
        a = {
          type: "addPlayer",
          name: get("name"),
          country: get("country"),
          role: get("role"),
          apiId: get("apiId"),
        };
        break;
      case "match":
        a = {
          type: "matchSettings",
          match: matchId,
          name: get("name"),
          start: get("start"),
          end: get("end"),
          deadline: get("deadline")
            ? new Date(get("deadline")).toISOString()
            : "",
          apiId: get("apiId"),
          auto: d.has("auto"),
          slots: String(get("slots") || "")
            .split(/[,\s]+/)
            .filter(Boolean)
            .map((t) => (/^\d:\d\d$/.test(t) ? "0" + t : t)),
        };
        break;
      case "slots":
        a = {
          type: "slots",
          slots: [0, 1, 2].map((i) => get("slot" + i)).filter(Boolean),
        };
        break;
      case "availability":
        a={type:"playerAvailability",match:availabilityMatch,player:availabilityPlayer,status:get("availabilityStatus"),note:get("availabilityNote")};
        break;
      case "lineup": {
        const ids=d.getAll("ids"), t=admin()?teamId:actor.team, x=m();
        if ($("lineup-override")?.checked) {
          if (!admin() || x.status!=="live") throw Error("Administrator only, current live Test required");
          const reason=String(get("overrideReason")||"").trim();
          if (!reason) throw Error("Enter a reason for overriding this locked lineup");
          if (!legal(s,ids)) throw Error("Select four eligible players before saving");
          if (!confirm(`Override ${team(t).name}'s locked lineup for ${x.name}? Published team scores will change. This action will be logged.`)) return;
          a={type:"lineupOverride",match:matchId,team:t,ids,before:[...(x.lineups[t]||[])],reason};
        } else a={type:"lineup",match:matchId,team:t,ids};
        break;
      }
      case "swap":
        a = {
          type: "swap",
          team: admin() ? teamId : actor.team,
          drop: get("drop"),
          add: get("add"),
        };
        break;
      case "trade":
        a = {
          type: "proposeTrade",
          ...(admin() ? { from: teamId } : {}),
          to: tradeWith,
          give: d.getAll("give"),
          get: d.getAll("get"),
          loan: d.has("loan"),
          expiry: get("expiry") || "48h",
          ...(admin() && d.has("record") ? { record: true } : {}),
        };
        if (!a.give.length || !a.get.length)
          throw Error("Choose at least one player from each team");
        break;
      case "bulkAppearance": {
        const changes=appearanceRows(f).filter(el=>el.value!==el.dataset.before).map(el=>({id:el.dataset.appearanceId,status:el.value,before:el.dataset.before,evidence:el.dataset.evidence}));
        if(!changes.length) return;
        if(!confirm(`Save ${changes.length} official appearance change(s)? Fantasy scores will not change.`)) return;
        a={type:"bulkAppearance",match:Number(f.dataset.match),changes};
        break;
      }
      case "appearance":
        a = {type:"appearance", match:matchId, player:scorePlayer || s.players[0].id,status:get("appearance")};
        break;
      case "stats":
        a = {
          type: "stats",
          match: matchId,
          player: scorePlayer || s.players[0].id,
          values: Array.from({ length: 14 }, (_, i) => Number(get("v" + i))),
        };
        break;
    }
    await act(a);
  } catch (err) {
    toast(err.message, true);
  }
});
if (globalThis.FS_ARCHIVE) {
  archive = globalThis.FS_ARCHIVE;
} else
  fetch("archive.json")
    .then((r) => r.json())
    .then((a) => {
      archive = a;
      if (tab === "Archive" && s) render();
    })
    .catch(() => {});
if (!demo && invitation.has("invite")) {
  token = "";
  clearToken();
  login();
} else if (token && !demo) load().catch(() => login());
else login();
// Poll for changes only while the page is visible: every 5 seconds during a live
// draft, otherwise every 60 seconds. Keeps well inside Cloudflare's free daily limits.
let lastPoll = 0;
async function poll(force = false) {
  if (!s || demo || document.hidden || tab === "Admin") return;
  if (tab === "My team" && lineupDirty()) return; // preserve unsaved picks until saved or abandoned
  if (tab === "Scoring" && admin() && bulkAppearanceDirty()) return;
  const privilegeTab = ["Commissioner", "Scoring"].includes(tab) && !admin();
  if (document.activeElement?.tagName === "INPUT" && tab !== "Draft" && !force && !privilegeTab)
    return;
  if (
    !["Overview", "Draft", "Ladder", "My team", "Trades", "Player scores"].includes(tab) &&
    !force && !privilegeTab
  )
    return;
  let interval =
    (tab === "Draft" && s.draft.status !== "complete") || (s.draft.status === "live" && tab === "Overview")
      ? 5000
      : 60000;
  if (!force && Date.now() - lastPoll < interval) return;
  lastPoll = Date.now();
  try {
    let j = await api("state");
    if (tab === "My team" && lineupDirty()) return;
    if (tab === "Scoring" && admin() && bulkAppearanceDirty()) return;
    if (j.version > version) {
      const changedPermissions = JSON.stringify(actor?.permissions || []) !== JSON.stringify(j.actor.permissions || []);
      if (privilegeTab && !changedPermissions) return;
      actor = j.actor;
      s = j.state;
      version = j.version;
      if (changedPermissions) return render();
      if (
        tab === "Draft" &&
        document.activeElement?.closest?.(".draft-filter-grid")
      ) {
        // Someone picked while this manager is using the search or filters: update the
        // board and results around the controls without replacing them, so a phone
        // keyboard stays open and the cursor stays where it was.
        patchDraft();
      } else if (document.activeElement?.tagName !== "INPUT") render();
    }
  } catch {}
}
setInterval(poll, 5000);
setInterval(tickDraftTimer, 250);
setInterval(tickLineupDeadline, 1000);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) poll(true);
});
