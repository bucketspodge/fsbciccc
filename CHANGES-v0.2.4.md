# FSBCICCC v0.2.4: review fixes

Prepared 5 December 2026. This release fixes the problems found in the independent review of v0.2.3. The application is in `application/`; everything else in the package is unchanged from the v0.2.3 review bundle.

The source files are now formatted (one statement per line) instead of compressed onto a few long lines, so they are easier to read and review. The logic is unchanged apart from the fixes below. `public/engine.js` is still a byte-identical copy of `src/engine.mjs`.

## Upgrading the existing site

There are **no database changes**. `schema.sql` is unchanged and existing data is kept.

1. In your GitHub repository, replace `src/`, `public/`, `tests/`, `package.json`, `local.mjs` and `README.md` with the versions from `application/`, and add `package-lock.json`. **Keep your own `wrangler.toml`** (it holds your real database ID).
2. Recommended, ideally **before managers register**: in Cloudflare, add a production runtime secret `PASSWORD_PEPPER` (random, at least 32 characters). Once it is set, never change it. Accounts created before it was added still work and are upgraded automatically at their next login.
3. Deploy, then check: administrator login works, the footer shows v0.2.4, and the page response includes a `Content-Security-Policy` header (browser developer tools → Network).
4. Do a practice run on a separate test database or the local runner (`npm run local`): draft, lineups, open, scores, finalise, reopen.
5. After the draft, download a backup from Admin → Backup and restore.

Managers' sign-in now lasts 14 days on their device (administrator 12 hours). Existing signed-in sessions continue to work.

## Launch blockers fixed

| Problem in v0.2.3 | Fix in v0.2.4 | Where |
|---|---|---|
| A missed lineup deadline stalled the Test: nobody, including the administrator, could save a lineup after the deadline, but the Test could not open without four lineups. | The administrator can enter or change any lineup after the deadline until the Test opens (logged as "entered by administrator after the deadline"). When a Test opens, a team without a lineup keeps its most recent previous lineup. Managers are still locked out at the deadline. | `engine.mjs` `lineup`, `openMatch`; `app.js` `lineup()` |
| A finalised Test could never be corrected. | New "Reopen for corrections" (administrator only). Tests 1–3 cannot be reopened once Test 4 has opened, because that would change the finals pairings; the finals pairings are now frozen when Test 4 opens. | `engine.mjs` `reopenMatch`, `fixtures`, `openMatch` |
| Anyone could lock out the administrator or a manager with 12 wrong passwords; successful logins also counted. | Only failed attempts count. The limit is 10 failures per network address per account per 10 minutes, so one person cannot lock out another. A much higher account-wide cap (100) still stops wide-scale guessing. | `worker.mjs` `limited`, `failed`, `login`, `register`, `changePassword` |
| Changing `SESSION_SECRET` broke every manager password and invitation. | Optional `PASSWORD_PEPPER` secret for passwords and invitations. Older hashes made with `SESSION_SECRET` are accepted and upgraded on login, so `SESSION_SECRET` can then be rotated (this signs everyone out but keeps passwords). | `worker.mjs` `pepperKeys`, `verifyPassword`, `passwordHash` |

## High-priority fixes

| Problem | Fix | Where |
|---|---|---|
| Any scorecard warning blocked publishing the whole scorecard. Every run-out, substitute fielder or hit wicket caused a warning. | Warnings are split into structural problems (still block: unrecognised or duplicate innings, missing batting/fielding data) and player flags. "Publish clean records" applies everyone else and leaves flagged players unchanged for manual entry. Substitute fielders are ignored. Players not in the pool are listed but ignored. "Hit wicket" counts as an unassisted wicket. A missing record for a selected player is still caught when finalising. | `provider.mjs` `parseScorecard`; `engine.mjs` `publishReview`; `app.js` `reviewView` |
| Manual entry froze a player's whole record against later API updates. | Only the fields the administrator actually changed are protected; other fields keep updating. Older whole-record overrides still work. | `engine.mjs` `stats`, `publishReview`, `overrideFields` |
| The browser asked for updates every 5 seconds on any open tab (about 17,000 requests a day per tab), close to the free-plan limit of 100,000 a day. Each check also wrote to the database. | Updates are checked only while the page is visible: every 5 seconds during a live draft, every 60 seconds otherwise, and immediately when the page comes back into view. Reading the competition no longer writes to the database. | `app.js` `poll`; `worker.mjs` `read` |
| One update schedule for every Test; for Perth the 13:00 update ran before play and nothing ran after stumps. | Each Test can have its own two or three update times (Admin → Test configuration), falling back to the default. | `engine.mjs` `matchSettings`; `provider.mjs` `due` |
| No backup or restore. | Admin → Backup and restore: download the full competition as JSON, and restore from a file (validated first, confirmation required, logged). Manager accounts are not included and are not affected. | `worker.mjs` `/api/export`, `/api/restore`; `engine.mjs` `validateBackup` |
| One failing scheduled update stopped the others in the same run. | Each Test is pulled independently and failures are logged. | `worker.mjs` `scheduled` |

## Medium fixes

- **Draft check is now exact and constant-time.** The four nested loops are replaced by a count of batting-only, bowling-only and flexible players. A test compares it with the old method on more than 10,000 random positions and they always agree. It still checks only the picking team, so as a safety valve the administrator can tick "Override lineup check" to force a pick if a draft ever gets stuck (logged). In 6,000 simulated drafts with the Australia v New Zealand pool, none got stuck.
- **Correct error codes.** Rule or input errors return 400 with the message; cricket provider failures 502; simultaneous-update conflicts 409; anything unexpected returns 500 with a generic message, and the details go to the Cloudflare log, not the browser.
- **Security headers.** `public/_headers` adds a Content Security Policy (scripts only from the site itself), anti-framing, no-referrer and nosniff headers. API responses also send nosniff.
- **Versions harmonised** to 0.2.4 (footer, `package.json`, diagnostics). Wrangler pinned to 4.171.0 with `package-lock.json`.
- **Expired sessions** now return to the sign-in screen with a message instead of failing silently.

## Verification

- 29 automated tests pass (the original 16 plus 13 new ones in `tests/v024.test.mjs`). Two original tests were updated for the intended changes: the failure limit (10, was 12) and the version string. See `review/test-results-v0.2.4.txt`.
- The phone-sized (390 px) browser smoke test against the local runner covered: administrator sign-in kept on the device; importing the Australia v New Zealand series; a full 24-pick draft; per-Test update times saved from the Admin form; backup download; an administrator lineup entered through the form after the deadline; publishing clean records with one flagged player skipped; finalising and reopening. No browser console errors.

## Not verified, still to do

- Real CricAPI responses (field names for substitutes, hit wicket and run-outs) have not been tested; the parser follows the field names already used in v0.2.3.
- How long password checks take on the Cloudflare free plan (10 ms processing limit) has not been measured. Test login on the live site.
- The `_headers` file depends on Cloudflare Workers static assets support; check that the header appears after deploying.
- Scoring has not been reconciled against the historical spreadsheets.
- Test dates and start times, including Test 2's, have not been checked against official sources.
- Still not built: player replacements and trades, a finals tie-break rule, and support for formats other than 4 teams and 4 Tests.
