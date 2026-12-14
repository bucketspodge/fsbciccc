# v0.2.25 — Series points on team selection

- The My team selection screen now shows the selected Test's points and the player's cumulative series fantasy points side by side.
- Series totals include all committed statistics from live and final Tests, independent of fantasy selection, current owner or appearance classification. Pending reviews and pending Test statistics are excluded, matching the public player leaderboard. A recorded zero displays as 0; no recorded performance displays as a dash.
- Responsive point columns preserve the checkbox and player name layout.
- No changes to scoring rules, lineup validation, API retrieval, draft, ladder or database schema. No API requests used.

## Deployment

Download a competition backup, then upload the extracted application files to the existing repository as usual. Preserve existing Cloudflare runtime secrets and database binding. Refresh the website and check My team with the Adelaide Test selected. Compare the series totals against the public player leaderboard.

## Verification

124/124 automated tests passed on Node.js 22.16.0, including three new series-total tests. Browser navigation was blocked by the environment (ERR_BLOCKED_BY_ADMINISTRATOR); live visual verification remains outstanding.
