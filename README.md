# FSBCICCC v0.2.31 — complete application source

Current release: v0.2.31 adds an administrator-only current live Test lineup override. See [CHANGES-v0.2.31.md](CHANGES-v0.2.31.md). v0.2.30 adds bulk appearance confirmation and official XI paste in Scoring. See [CHANGES-v0.2.30.md](CHANGES-v0.2.30.md). v0.2.29 adds last-Test and series points to both sides of team trades. See [CHANGES-v0.2.29.md](CHANGES-v0.2.29.md). v0.2.28 reorders the manager navigation for the active series. See [CHANGES-v0.2.28.md](CHANGES-v0.2.28.md). v0.2.27 adds fantasy-team labels to player scores, a read-only manager Player scores tab, and a ranked current free-agent list under Trades. See [CHANGES-v0.2.27.md](CHANGES-v0.2.27.md). v0.2.26 adds previous-Test points and appearance evidence, per-Test advisory availability, previous-lineup reuse, saved submission times and a Melbourne-time deadline countdown. Includes all v0.2.25 features; deploy directly over v0.2.24. See [CHANGES-v0.2.26.md](CHANGES-v0.2.26.md). v0.2.25 adds individual series fantasy points to team selection alongside selected-Test points. See [CHANGES-v0.2.25.md](CHANGES-v0.2.25.md). v0.2.24 added live provisional standings and an official ladder toggle to the manager overview, Ladder tab and public scoreboard. See [CHANGES-v0.2.24.md](CHANGES-v0.2.24.md). Manual/API reconciliation from [CHANGES-v0.2.23.md](CHANGES-v0.2.23.md) remains unchanged.

v0.2.4 fixed the launch issues found in the independent review; v0.2.5 added the follow-up fixes from the second review; v0.2.6 added swaps with undrafted players, trades and one-Test trades; v0.2.7 added trade offer expiry; v0.2.8 allows players to be added after the draft. v0.2.9 replaces numeric draft order entry with manager-name reordering. v0.2.10 adds draft player filters, sorting and greyed-out owned players below available players. v0.2.11 adds private manager shortlists and latest completed Test XI indicators. v0.2.12 permits re-importing a series over existing players. v0.2.13 makes scoring weights read-only until explicitly edited. See CHANGES-v0.2.13.md and CHANGES-v0.2.12.md. See CHANGES-v0.2.11.md and CHANGES-v0.2.10.md. See CHANGES-v0.2.9.md and CHANGES-v0.2.8.md, ../CHANGES-v0.2.7.md, ../CHANGES-v0.2.6.md, ../CHANGES-v0.2.5.md and ../CHANGES-v0.2.4.md for every change and the upgrade steps for the existing site.

A small invite-only fantasy Test cricket application for four managers. Plain HTML, CSS and JavaScript frontend; JavaScript ES modules in a Cloudflare Worker; D1 (SQLite) database. No React, Supabase, build bundler, external client CDN or Google Apps Script runtime dependency. All source files required to run this release are in this directory. See ../START-HERE.md and ../review/REVIEW-BRIEF.md for context.

## Local review (Windows/macOS/Linux)

Node.js 22 or later, with built-in node:sqlite support. From this directory:

```sh
npm test
npm run local
```

Open http://127.0.0.1:8787. Local administrator password: `local-admin-demo-password`. Invite a manager from Admin and redeem the invitation in a different browser session. Local SQLite is created as `local.sqlite`. The runner binds loopback, uses deliberately non-production demo secrets, and does not run scheduled events. `?demo` is a separate browser-only demonstration with fictional/example player data and no provider calls. Do not use its data as the official squad. To test Wrangler's emulator or deploy, install dev dependencies with `npm install` (internet and npm required). Wrangler is pinned to an exact version and `package-lock.json` is included, so `npm ci` reproduces the tested tooling.

## Files

- `public/_headers`: security headers (Content Security Policy and others) for the static pages.
- `public/index.html`, `style.css`, `app.js`: application shell, presentation and UI, including account registration, draft, selection, scoring, archive and admin controls.
- `public/engine.js`: rules shared with the browser for preview/calculations; currently identical to `src/engine.mjs`, which is authoritative on the server.
- `public/archive.json`, `src/archive.mjs`: static historical data from the two recent series; only the public JSON is currently loaded by the UI. No older series or per-player historical migration implemented.
- `src/engine.mjs`: state initialization, roles, rules, state actions, schedule and import validation, visibility.
- `src/provider.mjs`: CricketData/CricAPI adapter, scheduled fetch eligibility, setup search and scorecard review parsing.
- `src/worker.mjs`: API endpoints, authentication, rate limiting, database state persistence and scheduler.
- `schema.sql`: three D1 tables, safe CREATE TABLE IF NOT EXISTS; no deletion of existing data.
- `local.mjs`: loopback test server and SQLite adapter for the Worker handler.
- `tests/`: 48 automated Node tests across engine, accounts, series import, the v0.2.4/v0.2.5 fixes and trades (`v024.test.mjs`, `v025.test.mjs`, `trades.test.mjs`).
- `wrangler.toml`: original deploy template; placeholder D1 ID; compare with production settings before deploying.
- `.gitignore`, `package.json`: excludes local secrets/databases and declares Wrangler development tooling.

## Fresh Cloudflare deployment (not required for independent review)

Create a private GitHub repository with the contents of `application/` at the root, not the entire review archive. Use Cloudflare Workers & Pages, not static Pages. Create D1 database `fsbciccc`, replace `REPLACE_WITH_D1_DATABASE_ID` in `wrangler.toml` with your own database ID, and run schema.sql against that database (D1 console or Wrangler). Keep `workers_dev = true` and `preview_urls = false` as top-level TOML settings if using a workers.dev production URL. Review `../review/wrangler-production.example.toml` for the intended shape.

Create **production Runtime variables and secrets**, not Builds variables:

| Secret | Requirement |
|---|---|
| ADMIN_PASSWORD | random password 16–256 characters |
| SESSION_SECRET | random signing secret at least 32 characters, 64 recommended |
| PASSWORD_PEPPER | recommended: separate random secret at least 32 characters, used only for stored passwords and invitations. Lets you rotate SESSION_SECRET later without breaking manager passwords. Never change it once set. |
| CRICAPI_KEY | optional, valid regenerated CricketData key with required endpoint access |

Save/deploy runtime variables as Secret. Do not commit them. No TEAM1–TEAM4_PASSWORD secrets are used. Connect repository main branch to the Worker, root `/`, blank build command, deploy `npx wrangler deploy`, preview builds off. Or from a terminal: `npm install`, `npx wrangler login`, `npx wrangler d1 create fsbciccc`, configure database ID, `npx wrangler d1 execute fsbciccc --remote --file schema.sql`, set runtime secrets via `npx wrangler secret put NAME`, then `npm run deploy`. Verify target database/account before commands.

### Existing deployment

User has already deployed on Cloudflare, connected GitHub and D1, and confirmed administrator login after moving secrets from Builds to production Runtime variables. Do not overwrite `wrangler.toml` with the placeholder. Do not re-create or reset the database. The incremental v0.2.3 ZIP in reference/previous-releases is intended for the existing v0.2.1 install (the prior v0.2 account schema must already exist). This full review bundle is not a production database backup. Never upload reference workbooks, release archives or review documentation into `public/`.

## Operational workflow

1. Admin: set series title, 4 team names, 6 or 7 squad size, draft order (IDs 1–4), snake mode by default.
2. Admin: import a JSON series setup, paste CSV/TSV player rows or upload CSV. Preview, validate and save. Alternatively search CricAPI, load provider series, review first-Test squad and dates, and import. Review the supplied data's role choices and deadlines. Series import appends validated players rather than clearing the pool. Individual players and bulk imports can also be added after the draft starts (for example late squad call-ups); they join as undrafted players that managers can sign with a swap. Removing players is only possible before the draft. Do not import the CSV as well as the complete JSON.
3. Admin: change scoring weights if needed before any Test is opened; integer values 0–1000, all 7 required. The server locks weights after first open; static historic results remain unchanged.
4. Admin: set Test dates, selection deadlines, optional provider match IDs and fetch enablement. Dates/deadlines are not verified by the application against official schedules. Enable API only after confirming access and match IDs.
5. Admin: issue a unique 48-hour invitation per manager, share privately. Managers choose their own 16–256-character passwords. Test account permissions, invite reuse and reset behaviour before inviting real users.
6. Start draft. Managers pick in turn; admin may pick for the current team, pause/resume, undo last pick prior to lineup submission. Ownership and valid squad feasibility are enforced on server. After draft, managers select 4 owned players before each deadline (2 batting, 1 bowling, 1 flexible).
7. Managers' lineups lock at the deadline. Until the Test is opened, the administrator can still enter or change any team's lineup (logged in the activity feed). When a Test opens, a team with no lineup automatically keeps its most recent previous lineup; for Test 1 there is none, so the administrator must enter it. Enter 14 stats per player (7 per innings), or retrieve and review the scorecard. Fields changed manually are protected from later API publishes; other fields keep updating. A staged import with warnings can be published as "clean records": flagged players (for example run-out fielders or a bowler whose wicket count does not reconcile) are left unchanged for manual entry; players outside the pool are ignored; identified substitute fielders receive their fielding points independently of official appearances. Structural scorecard problems still block publishing. Flagged players stay listed under "Flagged players to review" until their statistics are corrected, confirmed by the administrator, or updated by a later clean import; a Test cannot be finalised while a selected player is still flagged. Finalise only after stats for every selected player are confirmed. A finalised Test can be reopened for corrections; regular-season Tests cannot be reopened once the finals Test has opened.
8. Regular ladder counts only finalised first 3 Tests. Grand final and 3rd-place playoff are seeded from that ladder and frozen when Test 4 opens. Historical archive is read-only.
9. Trades tab (after the draft): managers swap a squad player for an undrafted player, and propose trades to other teams (uneven allowed, one-Test option). The receiving manager accepts or declines. The proposer chooses when the offer expires: 24 hours, 48 hours, or the next selection deadline (never later than that deadline). Swaps and trades are closed from each Test's selection deadline until that Test is finalised. One-Test trades return automatically when that Test is finalised; loaned players can only be selected for that Test and cannot be released or traded on. Every squad must still be able to field a legal four. Points stay with the team that selected the player in each Test. The administrator can act for any team, record an agreed trade directly, reverse a permanent trade, or end a one-Test trade early.
10. Admin → Backup and restore: download a backup after the draft and after each Test. Restore replaces the competition state after checking teams, players, draft picks, lineups, statistics and settings for consistency; manager accounts and passwords are not part of the backup.

## Scheduling and secrets

Default times 13:00 and 18:30 Australia/Melbourne; optional third slot. Each Test can override the default with its own two or three times (Admin → Test configuration), for example 17:00 and 21:30 for Perth, so that one update falls after stumps. Worker cron every 15 minutes checks whether a slot is due, not a fetch every 15 minutes. Each enabled, date-eligible, non-final Test gets at most one scheduled attempt per slot/day, with manual refresh extra. A slot stays eligible for 30 minutes, so one missed cron run is caught by the next, and a failed attempt is retried once. Scores are staged, not auto-published. Provider failure preserves published scores. Scorecard warnings no longer block the whole publish; see step 7. A scheduled failure for one Test no longer stops other due Tests. Use manual scoring when provider is unavailable. No real provider response tested in this package.

## Verification and remaining risks

The included source passed 46 local automated tests and a phone-sized browser smoke test, and actual supplied JSON/CSV parsed successfully. No live browser, Cloudflare CPU, API subscription, multi-manager load or security penetration test has been performed as part of this review packaging. Known security and usability issues are documented in ../review/REVIEW-BRIEF.md, Items fixed in v0.2.4 are listed in ../CHANGES-v0.2.4.md; lack of player replacements remains. Do not consider this production security certification.

### v0.2.14: Commissioner permissions

Use Admin > Commissioner permissions to grant selected privileges to existing managers, including Mitch. No new login, database migration or runtime secrets are needed. No grants are enabled by default. Commissioners retain normal manager ownership restrictions. See CHANGES-v0.2.14.md for the permission boundaries, backup privacy restrictions, deployment steps and verification limitations.

### v0.2.15: Career Test statistics

Import independently via Admin > Import career Test statistics (or Commissioner with player-management privileges). Career Tests, batting and bowling averages appear on the draft pool and private shortlist, with sorting and expanded source details. No database migration, secret changes or player reimport needed. See CHANGES-v0.2.15.md for the JSON contract and test results.

### v0.2.16: Team names

Use Admin > Team names > Use manager names > Save team names to draft under the four manager names. Existing names are not automatically reset on deployment. Once the draft is complete, managers may change their own team name in My team or Account; the administrator can change names at any stage without unlocking draft settings. See CHANGES-v0.2.16.md. All 78 automated tests pass; browser verification is outstanding.

### v0.2.17: Soft draft timer

In Draft, select 2 min (default), 5 min or Unlimited before opening the draft. Admin or commissioners with draft permission can change the duration, reset or extend the countdown; Pause and Resume also freeze and continue the clock. Expiry never blocks a legal pick or skips a manager. See CHANGES-v0.2.17.md. All 83 automated tests pass; browser verification remains outstanding.

### v0.2.18: Public spectator scoreboard

Share `/spectator.html` (or `#matches`, `#ladder`, `#players` tabs) without a manager login. Public views contain fantasy match scores, standings and a sortable current-series player leaderboard, not private account or planning data. Only committed stats from opened/finalised Tests are published. No database migration or provider calls are needed. See CHANGES-v0.2.18.md. All 88 automated tests pass; local browser navigation was blocked and live interface verification is outstanding.

### v0.2.19: Public match and team details

Click a team in the matches or ladder view to see that team's selected players and points for each opened/finalised Test. Click View matchup & selected players for a head-to-head breakdown. Pending selections are not published, even after the deadline, until the Test is opened. Existing series player leaderboard remains unchanged. No database migration or scoring changes. All 91 automated tests pass; navigation was tested with a DOM stub and live visual verification is outstanding. See CHANGES-v0.2.19.md.

### v0.2.20: Scoring reliability and appearance tracking

Deploy over v0.2.19 without resetting competition data. No database migration or changes to runtime secrets. Review each retrieval before publishing. Confirm appearances manually in Scoring when known; batting/bowling evidence is labelled inferred, and fielding alone never establishes an official Test appearance. The public player leaderboard separates confirmed and inferred appearances. Run-outs still require manual classification. Admin can enable or disable the saved schedule from Scoring even after a Test opens. See CHANGES-v0.2.20.md for verification and limitations.
