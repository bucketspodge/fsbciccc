# FSBCICCC v0.2.6: swaps, trades and one-Test trades

Prepared 5 December 2026. Builds on v0.2.5 and v0.2.4 (see their change files). **No database changes**; the upgrade steps are the same as for v0.2.4 (keep your own `wrangler.toml`). This release includes everything in v0.2.4 and v0.2.5.

## Rules implemented (as confirmed by the owner)

| Rule | How it works |
|---|---|
| Swaps with undrafted players | A manager releases one squad player and signs one undrafted player. The released player becomes available to everyone. |
| When swaps and trades are allowed | From the draft's completion until a Test's selection deadline. Closed from each deadline until that Test is finalised, then open again. |
| Trades between teams | One manager offers; the receiving manager accepts or declines. The offering manager can withdraw. The administrator can act for either side. |
| Trade sizes | Uneven trades are allowed (for example 2 for 1), at least one player each way. After any swap or trade, every squad must still be able to field a legal four (2 batting, 1 bowling, 1 either). |
| One-Test trades | Tick "One Test only". The trade covers the next Test not yet finalised. Players go back automatically when that Test is finalised. While on loan, those players can only be selected for that Test, and cannot be released or traded on. |
| Points | Always stay with the team that selected the player for that Test. Past lineups and scores never change when players move. |

## Details

- **Ownership:** when the draft completes, the app records who owns each player (`owner`). The draft board still shows the original picks; squads now come from current ownership. Competitions drafted before this version are handled automatically.
- **Knock-on effects:** if a player leaves a team, any saved lineup that team has for a Test that is still open is cleared, and the activity feed says so. Trade offers that can no longer happen are cancelled automatically ("Players no longer available").
- **Administrator tools (Trades tab):** act for any team with the team selector; record a trade both managers have already agreed ("Record as agreed now"); reverse a permanent trade (only while players are still where the trade put them); end a one-Test trade early (not during that Test).
- **Privacy:** managers see only the offers they are part of. Completed trades are visible to everyone.
- **History:** a "History" list on the Trades tab keeps up to 500 swaps, trades and returns, separately from the 100-entry activity feed.
- **Undo last pick** is blocked once any swap or trade has happened.
- **Backups** include ownership, trades and history, and restore checks them. Locked lineups from earlier Tests are treated as history, so they are not rejected just because the player has since moved.
- **Trades tab badge:** shows the number of offers waiting for this manager (for the administrator, all open offers).

## Verification

- 43 automated tests pass (33 from v0.2.5 plus 10 in `tests/trades.test.mjs`). They cover:
  - free agents after the draft;
  - a swap that clears an open lineup;
  - swaps and trades refused when a team could not field a legal four;
  - the window closing at the deadline and reopening at finalise;
  - a 2-for-1 trade, with permissions;
  - decline, withdraw and automatic cancellation of stale offers;
  - a one-Test trade where the player can only be selected that Test and returns automatically, while the points stay;
  - administrator record, reverse and end-early;
  - undo blocked after moves;
  - backups with trades.
- Phone-sized browser test with two real manager accounts:
  - Manager 1 swapped a player for an undrafted one and offered a one-Test trade.
  - Manager 2 saw "Trades (1)" and accepted.
  - Manager 1's team page showed "On loan for Test 1".
  - There were no browser errors.

## Not yet decided or built

- Finals tie-break rule.
- Any limit on squad size after uneven trades (none at present), or on the number of swaps.
- Whether a trade or swap offer should expire automatically (offers currently stay open until answered, withdrawn or made impossible, and can only be accepted while the window is open).
