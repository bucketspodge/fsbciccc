# FSBCICCC v0.2.12: import fix and draft search on phones

Prepared 5 December 2026. Builds on v0.2.11 and includes everything before it. **No database changes.** Upload as usual and keep your own `wrangler.toml`.

## Fixes

1. **Series import after a player import.**
   - **Problem:** importing the series JSON was rejected ("duplicate player") if the players had already been imported from the CSV, so the Test dates and deadlines could not be loaded.
   - **Fix:** the series import now keeps players already in the pool (same name and country) unchanged and adds only new ones. The four Tests are always configured.
   - If the file gives a player a different classification from the one already saved, **your saved classification is kept**, and the preview lists the difference so you can review it.
   - Duplicates within the file itself are still rejected.
2. **Draft search on phones.** If another manager picked while you were typing in the draft search or changing a filter, the whole page refreshed and the phone keyboard could close. Now only the draft board and player list update; the search box and filters are left alone.

## Verification

- 59 automated tests pass. The series test was updated for the new behaviour: re-importing adds no duplicates, existing classifications are kept, and duplicates within a file are rejected.
- Browser check on a phone-sized screen:
  - Imported the 29 players first, then imported the series JSON through Admin.
  - Result: 29 players with no duplicates, and all four Tests set (Perth deadline 9 Dec 1:20 pm AEDT).
  - No browser errors.
