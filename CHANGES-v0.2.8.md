# FSBCICCC v0.2.8: late squad additions

Prepared 5 December 2026. Builds on v0.2.7. **No database changes**, and the upgrade steps are the same as before (keep your own `wrangler.toml`). This release includes everything in v0.2.4 to v0.2.7.

## Change

- **Problem:** in v0.2.7 the player pool locked when the draft opened. A player added to either squad during the series (Australia's 14th player, or New Zealand injury call-ups) could not be added. Managers could not sign them with a swap, and the scorecard import ignored them as "not in player pool".
- **Fix:** the administrator can now add players (one at a time or by bulk import) at any time.
  - Before the draft they join the pool as before.
  - After the draft starts, they join as undrafted players that any manager can sign with a swap.
  - The activity feed says "added as an undrafted player".
- Removing players is still only allowed before the draft, so a drafted player can never disappear from a squad.

## Verification

- 46 automated tests pass. One new test covers adding a player after the draft and signing them in a swap. One existing test, which expected the pool to stay locked, was updated to the new rule.
