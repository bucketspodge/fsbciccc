# FSBCICCC v0.2.5: follow-up fixes from the second review

Prepared 5 December 2026. Builds on v0.2.4 (see `CHANGES-v0.2.4.md`). There are **no database changes**, and the upgrade steps are the same as for v0.2.4: replace `src/`, `public/`, `tests/`, `package.json`, `package-lock.json`, `local.mjs` and `README.md`, and keep your own `wrangler.toml`. If you have not yet installed v0.2.4, install this version instead; it includes everything from v0.2.4.

## Fixes

| Second-review finding | Fix | Where |
|---|---|---|
| **High.** A flagged player skipped by an API publish keeps older figures (for example Day 1 runs), and the Test could still be finalised. | Flagged players are recorded as unresolved and listed on the Scoring tab under "Flagged players to review". Finalising is refused while any **selected** player is unresolved. A flag clears when the administrator saves corrected statistics, presses "Confirm current figures" (logged), or a later import includes the player cleanly. Managers do not see these flags. | `engine.mjs` `publishReview`, `stats`, `confirmFlag`, `finalise`; `app.js` `unresolvedView` |
| **High.** Restore accepted damaged data (for example negative scoring weights or invalid teams). | Restore now checks the series title; teams (IDs, unique names, colours); scoring weights (whole numbers 0–1000); squad size; update times; players (unique IDs, valid roles and countries); draft picks (in the correct turn order, known players, no player picked twice, status consistent with the picks); each Test's status, dates, lineups (legal and owned), statistics, overrides and finals pairings; and that the finals Test is not open before the regular season is finished. Any failure gives a specific "Backup rejected: …" reason, and nothing is changed. | `engine.mjs` `validateBackup` |
| **Medium.** A missed scheduled update was not retried. | A slot stays eligible for 30 minutes, so if one 15-minute run is missed the next one catches it. A failed attempt is retried once (marked "failed after retry" if it fails again). It still runs at most once successfully per slot. | `provider.mjs` `due`; `worker.mjs` `pull` |

## Second-review findings not changed in code, and why

- **The account-wide login limit could still lock someone out.** That would now take 100 failed attempts within 10 minutes, spread across at least 10 different networks, which means a deliberate, coordinated attack on a 4-person site. If it happens, the lock clears after 10 minutes. Removing the limit entirely would allow unlimited password guessing, so it stays.
- **An administrator-forced draft pick can leave a team unable to field a legal lineup.** That is the purpose of the override: it is only for a draft that is already stuck, where no available pick is legal. It is logged. Without it the draft cannot finish.
- **Finals ties and injury replacements.** These need competition rules decided by the managers before anything can be built; see the questions in the reply.
- **Testing password hashing on Cloudflare** needs the live site: register one real manager and log in on a phone before inviting the others.

## Verification

- 33 automated tests pass (29 from v0.2.4 plus 4 new ones in `tests/v025.test.mjs`). The new tests reproduce both of the second reviewer's scenarios: stale flagged figures (Day 1 import, Day 2 run-out), and 18 kinds of damaged backup, each of which is now rejected.
- The phone-sized browser smoke test was rerun: full Australia v New Zealand draft, late admin lineup, partial publish, finalising refused while a selected player was flagged, "Confirm current figures", then finalise and reopen. A real backup downloaded from that competition was restored successfully. The only browser error was the deliberately refused finalise (HTTP 400).
