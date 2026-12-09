# v0.2.22 — Player identity and overview/public layout

Built directly from the user's uploaded `fsbciccc-main.zip` (v0.2.21), not the older v0.2.19 merge patch. No live API requests were made. No schema, database ID, cron configuration, credentials, draft or scoring-weight changes.

## Changes
- The active scorecard parser now matches Steven Smith to Steve Smith, William ORourke / William O'Rourke to Will O'Rourke, and Matt/Matthew Renshaw. Existing unique IDs take precedence subject to conflict checks. Ambiguous matches are not guessed.
- Player management supports editing the display name, provider ID and alternative names without changing the internal player ID. Country and speciality are locked after draft opening. Player-management permissions are required. Mapping an ignored name in an API review additionally requires scoring permission.
- Editing identities clears staged reviews (not committed scores or manual overrides), so a fresh fetch is required. The built-in aliases themselves do not require a player edit. The old staged review does not automatically acquire the new mappings.
- Existing v0.2.21 scorecard classification, run-out review and official-appearance safeguards are retained. An in-flight fetch cannot stage results against a changed player pool.
- Overview now uses a compact summary, aligned responsive fixture cards, existing team colours and direct public matchup links. The schedule tile reflects whether automatic fetching is enabled for the displayed Test and its effective slots.
- Public match boxes, ladder team links, matchup scorecards and team pages use saved team colours. Public data projection and privacy gates are unchanged. Test player leaderboard remains neutral.
- Browser asset URLs and footer versions updated. Fixed existing date-dependent test by injecting an explicit test clock.

## Deployment
1. Download a current competition backup. Do not restore it unless recovery is needed.
2. Extract the release and upload the source files to the existing repository, preserving `wrangler.toml` and runtime secrets. Do not apply the older .patch files separately. Deploy normally.
3. Refresh and check v0.2.22. Check the Overview, public matches, ladder and team drill-down.
4. With quota exhausted, leave scheduled fetching off for now if it is not already off. No need to make new API requests tonight. When quota is available, discard the OLD pending import (if present) and fetch a fresh Perth scorecard. This discards only unpublished review data.
5. Verify Steve Smith and Will O'Rourke match, compare statistics and resolve any warnings/manual run-outs. Publish clean records after review. If a manual field is protected, verify that the retained value is correct; the API does not silently override it.

## Verification
- 108 automated tests pass, including synthetic scorecard replay for both reported names, provider ID conflicts, commissioner access, preserving existing selections and stats, repeated fetch/manual overrides, public privacy and colours.
- Offline Chromium rendering of the actual overview and public template output checked at 1440, 850 and 390 px. The supplied preview images use sample local state, including the earlier screenshot's scores, not today's latest live data.
- Full live navigation in the local browser was blocked by the environment. Live deployment and a real authenticated provider pull are not verified.
