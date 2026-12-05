# v0.2.9 - Manager-based draft order

Cumulative application update based on the verified v0.2.8 launch release.

- Admin > Series & draft now lists the four permanent managers, their current team names and colours. Drag rows on desktop or use the accessible up/down buttons on desktop and mobile. Top row picks first.
- Reordering moves existing manager rows, rather than accepting duplicate selections or raw IDs. The second-round preview follows the selected draft mode. Saving persists the same existing numeric order array; the server still validates that it is a permutation of the four team IDs.
- Team-name fields now identify the manager instead of just Team 1-4. Team-name permissions are unchanged.
- Once the draft opens, reordering and the series save button are disabled. The server continues to enforce its existing draft lock.
- Automatic background state refresh is skipped in Admin so returning to the tab does not discard unsaved order changes. Refresh or reopen the Admin page to see external changes.
- Version markers updated to v0.2.9; HTML points to versioned JS and CSS URLs.

## Verification

48 Node tests pass (46 existing + two new tests covering all 24 permutations in both draft modes, invalid IDs, authorisation and post-start lock). The engine and database schema are unchanged. An isolated Chromium demo DOM test exercised dragging, arrow controls, round previews, saving and reopening Admin, a 390px-wide viewport, the next pick and disabled controls after opening the draft. The local browser navigation environment blocked normal HTTP navigation, so full browser-to-local-server and live Cloudflare tests remain outstanding.

## Deploy to existing GitHub repository

Extract this ZIP, upload all its files/folders at the root of your existing repository, and commit `v0.2.9 - Manager draft order`. The ZIP deliberately excludes wrangler.toml to preserve the live database and runtime configuration. No schema migration, password changes or additional secrets required. Confirm Cloudflare deployment is Ready, hard refresh, and check the footer. Save the new order before opening the draft. If already open, no change to the saved draft order is made by installing this update.
