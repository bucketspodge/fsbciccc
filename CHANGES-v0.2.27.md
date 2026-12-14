# v0.2.27 - Fantasy team labels, manager player scores and free agents

Cumulative release based on v0.2.26. Includes all v0.2.25/26 lineup improvements.

- The scoring centre and public leaderboard show current fantasy ownership with team colours, including free agents. The individual Test view separately identifies the team that selected a player in that Test. Historical bench ownership is not reconstructed from current ownership. Future selections remain private.
- All signed-in managers have a separate read-only Player scores tab, with Test selection, published Test points, series totals, appearance evidence and current fantasy team/selection information. Administrative scoring actions and pending review details remain protected by existing permissions. The ordinary manager view omits internal score-source/override information.
- Trades and swaps displays all currently unowned players, ranked by published series points, with previous finalised Test points, country and role. Includes players released in earlier swaps. No recorded points are shown as a dash, not zero. The list remains visible when trading is closed; the existing trade window and eligibility rules remain unchanged.
- Built-in name matching now recognises Mitch/Mitchell Swepson and Matt/Matthew Kuhnemann.
- Squad changes are a separate player CSV import; no players are automatically added or removed by this release.

Deployment: download a backup, upload complete source to the existing GitHub repository, retain production wrangler.toml and runtime secrets, refresh all devices. Verify the manager Player scores tab and Trades page, and public leaderboard. No migration or scoring-weight changes. 137 Node tests passed; live browser deployment not tested. No provider requests made.
