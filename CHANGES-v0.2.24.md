# v0.2.24 - Live and official ladders

Based on the complete v0.2.23 manual/API review release. No changes to fantasy point weights, API fetch/review rules, draft, or finals seeding. No database migration is required.

- The manager Overview and Ladder tab, and public Ladder page, share the same ladder rendering and calculation. The live view defaults on when a regular-season Test is open. The toggle remains selected while navigating and refreshing data in the current page session.
- The official ladder retains its original calculation (finalised regular-season rounds only). The live ladder adds provisional outcomes of opened regular-season fixtures using committed scores, not pending API reviews. A fixture with no recorded selected-player statistics is not yet counted. Once either team has a recorded selected-player score, current totals determine the provisional outcome, including a recorded 0-0 draw. Both views exclude Test 4. Final pairings are determined solely by the official ladder.
- P is the number of counted fantasy matches. Win = 2 competition points, draw = 1, loss = 0. The existing percentage and tie-break rules are unchanged. Arrows compare live position to the official ladder once a regular round is finalised; there is no arbitrary movement comparison before then.
- Existing team colours and public team links are retained. The public team detail page follows the current ladder choice and labels provisional ranks. The last recorded scoring update is displayed in Melbourne time. Future committed manual saves and successful API publishes record their timestamps; older records may not have a known timestamp. A fetch or held review is not a scoring update.
- Both views read the existing database and refresh through the existing 60-second visible-page polling. No extra provider calls.

## Deployment

1. Download a current competition backup.
2. Extract this complete release and upload to the existing GitHub repository. Preserve production Cloudflare configuration and secrets. Deploy and refresh the browser; confirm v0.2.24.
3. Open Overview and Ladder, switch between Live ladder and Official ladder. Verify the live standings against the published fixture totals. During Test 1, official competition points remain zero until finalisation.
4. Open /spectator.html#ladder in a signed-out window, check both views and team links. After the next normal scoring publication, confirm scores/rank refresh within about a minute on visible pages.
5. Leave the existing API schedule and manual review controls unchanged unless independently required.

## Verification

121 automated tests pass (115 existing plus six new tests). Tests cover live result changes, recorded zero draws, pending data and Test 4 exclusion, finals qualification, public/manager agreement, timestamp tracking and the shared rendering. The public navigation test also exercises both toggle actions with a DOM stub. Chromium navigation was blocked by the environment (ERR_BLOCKED_BY_ADMINISTRATOR), so full browser and live deployment checks remain outstanding. No live API calls were used.
