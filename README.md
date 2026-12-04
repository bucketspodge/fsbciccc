# FSBCICCC v0.1 — working starter

A mobile-friendly browser application with a server-side rules engine. This is a first build, not an already deployed website. The example data in demo mode is **not an official 2026–27 squad**. Production starts with an empty player pool and unconfirmed Test dates, so an administrator must enter the confirmed players, dates, deadlines and CricAPI match IDs. Historical results and ladders are copied from the two uploaded Excel exports; the historic per-player records are not yet migrated.

## Try it locally (Windows, macOS or Linux)

Install Node.js 22 or newer. Extract the ZIP and run from its root:

```
npm test
npm run local
```

Open http://127.0.0.1:8787 in a browser. Local admin password: `local-admin-demo-password`; team 1 password: `local-team-1-demo-password` (replace 1 with 2, 3 or 4 for other teams). These passwords are intentionally local-only and must never be used for public deployment. Local data is stored in `local.sqlite`. The local runner does not invoke scheduled fetches. Visit http://127.0.0.1:8787/?demo for a separate illustrative, local-browser-only sandbox, with example players and no API calls.

## Deploy for external access (Cloudflare Worker + D1)

The starter uses one Cloudflare Worker and D1 database rather than the originally proposed React/Supabase combination. It is dependency-light and needs only one hosting provider. The Cloudflare deployment has not been executed or verified in a live account.

1. Create a Cloudflare account; install Node.js and run `npm install` then `npx wrangler login`.
2. Create a database: `npx wrangler d1 create fsbciccc`. Copy the returned database ID into `wrangler.toml` in place of `REPLACE_WITH_D1_DATABASE_ID`.
3. Initialise the database: `npx wrangler d1 execute fsbciccc --remote --file schema.sql`.
4. Configure distinct high-entropy random passwords of at least 16 characters (prefer 24+) for each account, and a random session secret of at least 32 characters. Run `npx wrangler secret put ADMIN_PASSWORD`, `npx wrangler secret put TEAM1_PASSWORD`, then TEAM2_PASSWORD, TEAM3_PASSWORD, TEAM4_PASSWORD, and SESSION_SECRET. Never commit passwords or API credentials to source. Give each manager only their team password. Account passwords identify a team, not individual people. Rotation invalidates existing sessions for that account.
5. OPTIONAL: Regenerate the previously exposed CricAPI key in the provider account, check access and permitted usage for the Fantasy Scorecard endpoint, and run `npx wrangler secret put CRICAPI_KEY`. Never paste the old key into this project.
6. Run `npm run deploy` and use the URL Wrangler reports. Configure Cloudflare login rate limiting and review security before sharing the URL. Test with separate manager sessions and a real scorecard, then share the link and team account numbers/passwords privately. Free-tier availability and limits depend on the account and current provider plans.
7. In Admin set competition title, team names, draft order and squad size. Enter official player pool and Test details. Verify player roles and make sure at least 24 draftable players are available. Open the draft, then select lineups. The administrator must explicitly open and finalise each Test.

## Scoring and schedule

Default schedule: 13:00 and 18:30 **Australia/Melbourne** local time. A third time is optional. The worker cron checks every 15 minutes, makes at most one scheduled fetch attempt per enabled Test/slot/day, only within the configured dates, and does not fetch after finalisation. This is two requests per day per active Test by default, plus any administrator-initiated refreshes. A failed fetch preserves previous published scores and any prior staged import. A successful fetch stages the latest snapshot for review. A validated import is published by the administrator; the automatic importer deliberately does not publish on its own in v0.1. Manual entries (including zero) are preserved unless their override is explicitly removed. Warnings on unmapped players, uncertain run-outs or wicket mismatches block publishing the snapshot; discard it and use manual scoring until the adapter is validated. The real provider schema and availability have not been live tested. The imported innings refer to the player's batting or fielding/bowling innings by innings number, as in the old sheet.

## Implemented rules and known limits

- Four fantasy teams; six-player squads by default (seven optional); snake or standard draft; four active players; at least two batting-eligible and one bowling-eligible. All-rounder is eligible for either, role-specific all-rounder and keeper use their nominated role. This is a proposed policy, to confirm.
- Three round-robin Tests, fourth Test grand final 1 v 2 plus third-place playoff 3 v 4. Win 2, draw 1, loss 0. Percentage breaks ladder ties; equal percentage uses team ID provisionally, zero against with positive for is infinity. Finals tie policy still needs agreement. Historical different finals formats preserved in archive results.
- Draft ownership, turn order, selection deadlines and permissions enforced server-side; version-checked database updates protect against concurrent writes. Draft eligibility checks individual team's ability to assemble a legal lineup; global scarcity and real availability remain admin responsibilities.
- No trades, post-draft replacements, full historical player statistics, notifications, custom logos, separate multiple live series, CSV upload, password reset UI, or configurable scoring weights yet. No automatic cricket XI detection or zero-versus-did-not-play flag yet. The score centre requires explicit values for selected players before finalisation. No reopen-final action in this version.
- Five separate role-based accounts via passwords configured as secrets; no self-registration or account recovery. Strong passwords, HTTPS, rate limiting, backups and live deployment tests are required before external use. The demo has no security and never calls the provider.

## Verification

`npm test` covers scoring, draft order, ownership, manager permissions, legal lineups and deadlines, completed-match ladder/zero draw, finals, manual overrides, provider classification and Melbourne-time scheduling. The local server uses SQLite to exercise the same Worker handler; it does not simulate Cloudflare's production infrastructure or scheduler. Do not treat the prototype as a production security audit.
