# v0.2.31 — Administrator locked-lineup correction

For the current live Test only, sign in as Administrator, select My team, choose the Test and fantasy team, tick **Override locked lineup (administrator only)**, adjust the four selected players, enter the reason, then save and confirm. If the Test is still pending but the selection deadline has passed, the existing administrator save option already works.

- The server checks administrator privileges, the current live Test, legal lineup, current squad ownership, loan eligibility, duplicate selections and the original lineup (stale changes rejected).
- Other managers and commissioners remain locked. Finalised Tests and later rounds cannot be edited via the live override.
- The previous and replacement selections, administrator, timestamp and reason are recorded in the existing activity log. Individual score records are not changed. Team scores, live ladder and public matchup pages use the corrected lineup, including previously published points for the newly selected player.
- No migration, reset, deadline change or cricket API call is required. All v0.2.30 features are included.
- Tests: 150 passed (including four new locked-lineup regression tests). Fixed existing time-sensitive visibility test behavior by passing the supplied time to the existing lock predicate. Updated the version diagnostic test.
- Live browser/deployment verification not performed. Download a backup before deploying; check the version footer after refreshing.
