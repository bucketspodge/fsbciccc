# v0.2.15 — Career Test statistics

Based on v0.2.14. All existing manager accounts, competition setup, commissioner grants, shortlists, draft picks and match scores remain in place. No schema migration or secret changes are required. Keep your existing wrangler.toml.

## Draft view

The player pool and private shortlist display career Test appearances, batting average and bowling average. The player pool includes expandable career runs/wickets, retrieval date and source link. No rating is calculated. Unknown or undefined averages display as a dash; a confirmed zero-Test player is marked Uncapped. Zero is a valid batting average when defined. New sorts: highest batting average, lowest bowling average and most career Tests. Missing values sort last within each availability group; owned players still appear below available players. The statistics are reference information only; they do not alter scoring, draft eligibility or participation tracking.

## Import

Admin > Import career Test statistics (also available to commissioners granted player management). Upload the JSON file, review Preview, then Import reviewed statistics and confirm. Preview checks the current player pool, and the server repeats validation before saving. Files can be imported before or after the draft. The import changes only career statistics for matched players; no player is created. Import any new players separately first.

```json
{"format":"fsbciccc-career-v1","players":[{"name":"Example Player","country":"AUS","tests":10,"batAvg":35.2,"bowlAvg":24.5,"runs":352,"wickets":20,"date":"2026-12-07","source":"https://example.com/player"}]}
```

- 1–200 rows, each matching exactly one existing player by normalised name and country (`AUS` or `NZ`). Same name normalisation as the XI import, including Matt/Matthew Renshaw. No duplicate players, unknown players or ambiguous matches.
- `tests`, `batAvg`, and `bowlAvg` must be present. Nonnegative numeric values or explicit JSON `null` for unknown/undefined. Tests, runs and wickets are integers. Optional `runs` and `wickets` default to null. If tests are zero, averages must be null and totals zero or null; if wickets are zero the bowling average must be null.
- `date` is the date the reference was retrieved, YYYY-MM-DD, not necessarily the date the source last updated its stats. No future date or replacement of a newer imported record. `source` must be an HTTPS URL.
- Career statistics are public within the competition and stored with player records. Backups include and validate them. Old backups remain supported.

## Draft preparation — 8 December 2026

The separate Jake Weatherald CSV adds only the new Australian reserve batter announced on 6 December. Import it only if he is not already present. The career statistics JSON covers the original 29 plus Weatherald. Sources are linked per row; unavailable or undefined figures use null. These are snapshots of published figures, not live verified career totals. No CricAPI requests needed.

## Verification

73/73 automated tests passed, including five new career-statistics tests. Both supplied player CSVs and the 30-player career file were validated and imported through the rules engine, and backup validation passed. Browser navigation to localhost was blocked by the environment; visual testing and live deployment remain outstanding. No scoring-provider changes or substitute-fielder rules are included.
