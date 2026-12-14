# v0.2.30 — Bulk Test appearance confirmation

Cumulative release based on v0.2.29. Deploy directly over v0.2.29 or earlier cumulative releases. No database migration, configuration or secrets changes. No changes to fantasy points, manual scoring overrides, draft selections, player ownership or match lineups.

## Workflow

1. Back up the competition. Upload the full package to GitHub and confirm deployment; refresh the site.
2. In Scoring, choose the Test. Find **Bulk Test appearance confirmation**, above Manual player statistics.
3. Either review the country-grouped dropdowns or expand **Paste official playing XI** for each country. Paste exactly 11 full names, one per line, and click **Fill from XI**. Names use existing player aliases. An unmatched, ambiguous or duplicate name blocks the fill; add any missing players before trying again.
4. The fill marks listed players confirmed, and unlisted players without appearance or fielding evidence as Did not play. Existing substitute evidence, inferred appearances, confirmed replacements and unconfirmed fielding-only records outside the XI are preserved for manual review. Use the row dropdown to resolve these exceptions. The **Confirm inferred players** shortcut only promotes rows currently using inferred evidence and requires a confirmation; verify against the actual XI first.
5. Save appearance changes once for both countries. No scores or statistics are changed. Save validates every changed row before applying the batch. A stale override or changed evidence rejects the entire request. One activity entry records the changes.
6. Finalised Tests remain locked. If correcting one, use existing Reopen for corrections permission, make the correction and finalise again. Be mindful of existing finalisation/trade workflows.

Available to the administrator and commissioners with scoring permission. Managers remain read-only. No additional provider requests needed. The feature does not retrieve or verify official XIs automatically.

## Verification

146/146 automated tests passed on Node 22.16.0 (140 existing plus six new). Browser navigation was blocked by the execution environment, so live interface verification is outstanding. Check a small batch first and confirm the published points stay unchanged. No live API requests or live database changes were made.
