# v0.2.21: run-out and partial-scorecard scoring fixes

Built from v0.2.20 after an independent review on 8 December 2026. **No database change.** The draft, ownership, lineups, accounts, weights, match IDs and schedules are untouched; existing data needs no migration. Keep your existing `wrangler.toml` and secrets.

## Fixes (both were launch blockers for live scoring)

1. **A run-out froze the fielder's score for the rest of the Test.**
   - **v0.2.20 behaviour:** any player involved in a run-out had their whole record held back from every later import, because the run-out stays in the cumulative scorecard. Entering them manually then protected all 14 fields from later imports.
   - **Example (reproduced):** a player ran someone out on day 1. With v0.2.20, his 120 second-innings runs on day 3 would never be counted.
   - **Now:** a run-out fielder's runs, wickets, catches and stumpings update normally. Run-out fields are never written by imports, because the provider can't say direct or assisted. Each *new* run-out is listed once for you to classify; finalising waits until that's done.
   - Saving manual statistics now protects only the fields you actually changed (compared with what is stored, or with zero if nothing is stored yet). Run-out fields need no protection.
2. **Partial or faulty provider data could lower published scores.**
   - **Problem:** a snapshot with a missing innings or a provider error would silently overwrite good figures.
   - **Now:** any player whose figures would *go down* is held, with the affected fields named. Use "Publish and accept lower figures" only for a genuine scorer's correction.

## Smaller changes

- The review screen shows, per player, exactly what publishing will do: Ready, Updates and classify run-out, Held (lower than published) or Withheld (manual entry needed). This column is now second, so it's visible on a phone. The screen and the server use the same calculation (`reviewPlan`).
- The publish summary in the activity feed counts withheld players, held lower figures, and run-outs to classify.
- New internal counters (`runoutCounts`, `runoutReviewed`) are hidden from managers and the public, like other scoring internals.

## Unchanged by design

- Withholding for other flags: wicket-count mismatch, provider ID conflict, invalid statistic, unrecognised dismissal.
- Caught and bowled scores 20 with no extra catch.
- Substitutes' fielding points, appearance rules, the scheduler, permissions and the public scoreboard.

## Verification

- **Tests:** 101 automated tests pass. Four tests encoded the old run-out freeze or the old zero-placeholder rule; they were rewritten to check the new rules, keeping their original purpose. Four new tests cover:
  - a run-out on day 1 followed by runs on day 3;
  - each new run-out being asked about only once;
  - lower figures being held, and accepted explicitly;
  - a withheld player (wicket mismatch) still blocking finalising.
- **Independent replay:** both real API samples were re-scored with a separate calculation. All 22 players in the NZ v India Test match, as do all unflagged players in the T20 sample.
- **Data error caught:** the T20 sample contains a genuine provider mistake (a wicket credited to a different player ID, "Patkuri Nitish Reddy"), which the parser correctly flags.
- **Browser check (phone size):**
  - A staged card with a run-out and a missing innings showed "classify run-out" and "Held: lower than published".
  - Publishing updated the run-out fielder's 75 runs and kept the other figures.
  - No browser errors.
