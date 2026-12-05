# FSBCICCC v0.2.7: trade offer expiry

Prepared 5 December 2026. Builds on v0.2.6 (see `CHANGES-v0.2.6.md`). **No database changes**, and the upgrade steps are the same as before (keep your own `wrangler.toml`). This release includes everything in v0.2.4 to v0.2.6.

## Change

- When making a trade offer, the proposer chooses when it expires: **in 24 hours**, **in 48 hours** (the default), or **at the next Test's selection deadline**.
- An offer never lasts past the next selection deadline. For example, 48 hours chosen one hour before a deadline expires at that deadline, because swaps and trades close then.
- "At the next selection deadline" needs that Test's deadline to be set; otherwise the app asks for 24 or 48 hours.
- Expired offers can't be accepted. They show as "expired" and drop off the open-offers list. Each offer shows its expiry time.
- Backups accept the new "expired" status and the expiry time.

## Not changed

- The finals tie rule has been left undecided for now, as agreed. Ties currently fall back to team number, as before.

## Verification

- 45 automated tests pass (43 from v0.2.6 plus 2 new expiry tests in `tests/trades.test.mjs`).
- Phone-sized browser check: an offer made with "In 24 hours" showed its expiry time to the receiving manager, who accepted it. There were no browser errors.
