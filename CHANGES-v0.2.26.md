# v0.2.26 — Team selection improvements (cumulative)

Upgrade directly from v0.2.24 or v0.2.25. Includes the complete v0.2.25 lineup series-points feature. No D1 schema change, new secret, scoring change, automatic fetch change, or reset. Optional fields are stored inside the existing competition JSON; older saved competitions remain valid.

## Manager team selection
- Selected Test points, last finalised series Test points and cumulative series points, including bench performances. Missing records display a dash; recorded zero remains zero. Pending API reviews are excluded.
- Previous Test appearance evidence uses the latest finalised series Test, or applicable verified imported XI. Inferred appearances and ordinary substitutes are labelled separately; absent statistics do not imply a player did not play. Older imported XIs do not silently override newer series evidence. Finalise and confirm appearances in Scoring as usual; no fabricated XI or new API fetch is needed.
- Upcoming availability is advisory, per Test, and not a selection restriction. Unknown is the default. No live injury news or confirmed XI has been preloaded.
- Use previous Test lineup fills the checkboxes only. It is available when all four previous players still belong to the manager and satisfy loan and lineup rules. Review and click Save lineup to submit. Otherwise select manually.
- Submission timestamp for newly saved lineups; previous records with no timestamp display that limitation. Private submission times follow existing lineup visibility rules; public feed does not expose them. Trades clearing a lineup also clear its timestamp.
- Countdown uses the existing server clock offset, and deadlines display in Melbourne time. Existing server deadline and administrator exceptions remain authoritative. Unsaved changes are protected from polling re-renders; refresh after leaving an unsaved lineup if necessary.

## Administrator / authorised commissioner
Admin or Commissioner (player-management permission) -> Upcoming Test availability: choose pending Test, player, advisory status and optional note/source, then save. Select Unconfirmed to remove a record. Each Test has its own status; nothing rolls automatically into the next Test. Confirmed XI should be used only with verified information.

## Deployment
1. Download a competition backup.
2. Extract this complete release and upload/replace source files in the existing GitHub repository, retaining the existing wrangler.toml and runtime secrets. Do not replace the database or restore an old backup.
3. After Cloudflare deployment, refresh the website and confirm v0.2.26 in the footer.
4. In My team, choose Adelaide; compare last-Test and series points, check previous-lineup selection, and save only the desired lineup. Check availability controls and deadline countdown. Review any unknown/inferred previous appearances in Scoring as needed.

## Verification
130/130 Node automated tests passed (124 existing + 6 new). New coverage includes published points, substitute/inferred/confirmed appearance evidence, safe reuse, timestamp privacy, permission/backup validation. Browser and live site interaction not independently verified in this release. Zero live CricAPI requests.
