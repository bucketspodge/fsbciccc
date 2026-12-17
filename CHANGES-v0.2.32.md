# FSBCICCC v0.2.32 — Test status, scheduled fetch diagnostics and live matchups

**Update-only package for v0.2.31.** Compatible with both the original v0.2.31 repository and its cleaned documentation version. All paths are relative to the existing repository root. Do not replace the entire repository with this ZIP; overlay the included files. No old change files need to be removed.

## Install
1. Sign in as administrator and download a competition backup from Admin (precaution only; do not restore it unless needed).
2. Unzip into the existing v0.2.31 repository root and replace the matching files.
3. Run `npm test` (Node 22+), then commit/push the changes using the usual GitHub workflow. Wait for the Cloudflare deployment to complete.
4. Reload the application (hard refresh if necessary) and verify the footer shows v0.2.32.

**Do not change** `wrangler.toml`, `schema.sql`, existing D1 database, secrets, accounts, or any current scores, squads, selections or schedule settings. No migration, data import, reset, or additional CricAPI endpoint is required. Older change files and any consolidated CHANGELOG.md are deliberately not included; keep whichever documentation is already in the repository.

## Adelaide / current Test
- Admin → Test configuration → select Test 2 (or Scoring → select Test 2).
- If still Upcoming, use **Mark live / open Test**. This uses the established open-Test rules: all four legal lineups are required, with the existing manual carry-forward fallback. Check the selections first. Opening makes already-saved scores visible; no cricket provider request is made.
- Live Tests can be finalised only via the existing checks; finalised Tests may be reopened for corrections subject to the existing finals restrictions. There is deliberately no status downgrade to Upcoming or force-finalise shortcut.
- Existing administrator-only live lineup overrides (with reason and stale-selection validation) are unchanged.
- After a successful manual or scheduled scorecard fetch, a pending Test opens automatically only when the same provider response reports the exact configured match ID and boolean `matchStarted: true`, the Melbourne dates cover today, the deadline passed, the draft is complete, earlier Tests are finalised, no other Test is live and four legal currently owned/eligible lineups are already saved. No automatic lineup carry-forward or replacement. Missing information leaves the Test pending with a diagnostic reason. No automatic finalisation.
- Fresh API statistics are staged for review. Publish approved records in Scoring; manual-field overrides and existing lower-score/flagged-player safeguards still apply. Provider failures keep saved scores and the prior review.

## Scheduling
- Admin and Scoring show the last cron check, number of due slots, today's Melbourne slot outcomes, last retrieval attempt/source/outcome, last successful retrieval, latest score publication, current review status and automatic-opening decision.
- A heartbeat is written to the existing competition JSON on each successful 15-minute cron check, even if zero slots are due. No schema change; older states simply lack the new optional fields.
- The existing 30-minute slot window and one retry for a failed request are retained. No extra CricAPI request to check a status. An interrupted/in-flight slot is shown as started; refresh saved data or manually fetch if needed (manual fetching uses quota). The scheduler rechecks enabled settings at claim time.
- Refresh saved data calls the local competition endpoint, not CricAPI; it will discard unsaved changes on that page after confirmation. Admin/Scoring editing views aren't silently reloaded.
- Public matchup pages show Test status, provisional lead/margin once both sides have a score, and the last score-publication timestamp. The public page and manager Overview/Ladder/Player scores refresh their saved data on their normal one-minute cycle; public page also refreshes when becoming visible. No ball-by-ball fetch or automatic publishing. Missing selected-player scores display as dashes in matchup views.

## Verification
157/157 Node tests pass, including all prior 150 regression tests and 7 new tests for automatic/manual status, Melbourne scheduling, mock provider matching, SQLite Worker cron, preserved stats and selections, and authenticated UI controls. The existing public DOM navigation test now exercises score refresh on return to the page. Browser and server engine files are byte-identical. The test suite uses mock provider responses, not a live key. A full graphical browser smoke test could not run because Chromium's executable was unavailable in the environment; actual UI markup was exercised against a DOM stub. Production Worker, provider coverage and cron deployment have not been tested. After deploying, confirm a cron heartbeat within 15 minutes; use existing manual scores first or make one real fetch only if quota allows.
