# v0.2.28 - Navigation order

Cumulative release based on v0.2.27.

Main navigation: Overview, My team, Player scores, Ladder, Trades, Draft, Archive, followed by existing role-specific Scoring/Admin/Commissioner/Account controls and Public results. No change to permissions or routes. Public spectator navigation remains Matches, Ladder, Player scores. Existing trade notification counts are retained.

No scoring, database, API, draft or lineup changes. Includes all v0.2.25-v0.2.27 changes. Keep production wrangler.toml, runtime secrets and D1 data. Back up the competition before deploying. Refresh after deployment; asset version references are updated. The Adelaide player CSV is a separate import and is not required for this navigation change.

Validation: run npm test; navigation order regression assertion updated. Live browser check remains necessary.
