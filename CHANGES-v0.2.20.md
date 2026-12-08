# v0.2.20 — Scoring reliability

Built from v0.2.19. Existing draft, team names, lineups, accounts, weights, match IDs and schedule settings are unchanged. No D1 schema change. Keep the existing wrangler.toml and Cloudflare runtime secrets.

- Parse all innings using the existing scoring weights. Cumulative API imports replace the relevant stats while preserving manual overrides. Recognised substitutes in the player pool receive catches and stumpings; dismissal records fill missing fielder summaries without counting both sources twice. Unknown identities are warned; contradictory provider IDs are flagged.
- Batting/bowling evidence is labelled inferred. Fielding-only evidence does not imply an official appearance. Explicit substitute markers are recorded separately. Scoring users can confirm played, substitute, not played or unknown independently of points, or return to evidence-based status. Manual status survives later pulls. Confirmed and inferred appearances are shown separately on the public leaderboard for opened Tests. No automatic official XI import: provider sample did not include an XI.
- Run-outs remain flagged for manual classification, not assumed direct. Flagged players' entire scores are withheld from the new publication until reviewed, as in earlier releases. Caught and bowled is a 20-point unassisted wicket without a second catch award.
- Added a separate admin-only schedule enable/disable action in Scoring, available after a Test opens. Scheduled requests stage a review, never automatically publish. Match dates and IDs remain unchanged.
- Show the last successful retrieval and clear safe error messages for a missing scorecard or mismatched match ID.
- 99 automated tests passed, including 8 new tests and replay of the supplied four-innings NZ v India scorecard with all 11 NZ fantasy totals verified. Fixture is stripped of the API key. Live provider data, official playing XI, actual substitute/run-out provider formats, Cloudflare deployment and visual browser checks remain unverified. Historical data and the prior last-Test XI badge are not automatically refreshed.

## Deployment
1. Download a fresh competition backup. Do not restore it unless needed.
2. Upload the application files to GitHub; retain existing wrangler.toml and secrets. Confirm Cloudflare deployment and refresh browser; footer v0.2.20.
3. Confirm Test 1 match ID, saved update times, four lineups and disabled schedule.
4. Once play is underway and lineups are locked, open Test 1; fetch one scorecard. If unavailable, do not repeatedly retry. Review against official scorecard. Confirm or manually correct uncertain stats. Publish only when satisfied.
5. Only then use the new Enable scheduled fetches control in Scoring. Scheduled snapshots still need review/publish. Manual entry remains available if the feed fails.
