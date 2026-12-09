# v0.2.23 — Manual/API scoring reconciliation

Based on the complete v0.2.22 release. No database migration, API changes, scoring weight changes, draft changes or public score calculation changes.

## Pending API review

- The review table now displays stored points (the currently published total, including manual entries), API first and second innings points, the API total and the projected publish total. API points omit run-outs; the publish total includes manually classified run-outs and retained manual fields. Held records show the stored total and, for lower figures, the total if the lower figures are explicitly accepted.
- Below the table, expand or collapse the manual/API comparison for each player with protected fields or manually entered non-zero run-outs. It displays each relevant statistic, innings, stored manual value and incoming API value. By default, all manual overrides remain in place. Tick Use API to return an individual protected field to automatic updates. Equal figures can also be released. Other protected fields are unaffected.
- Selecting Use API updates the preview only. Publishing confirms the choice and atomically removes protection from selected fields for successfully applied records. Discarding the review or refreshing without publishing does not save selections. Later API snapshots can update released fields normally.
- Run-outs remain manual-only. A flagged/withheld player cannot have fields released from the review. Lower figures retain the existing hold and explicit accept-lower safeguard; a held record retains all its overrides. A review replaced after the page was loaded or changed selected values will be rejected. Existing scoring permissions are enforced.

## Deploy and check

1. Download a current competition backup.
2. Upload the v0.2.23 source to the existing GitHub repository using the usual deployment process; keep the existing Cloudflare bindings and secrets.
3. Refresh the page and confirm v0.2.23. Open Scoring and the Perth Test. A review already staged in v0.2.22 can be used without fetching again, provided it has not been published or discarded.
4. Compare manual values and API values, for example for Smith, O'Rourke and Renshaw if their manual overrides remain. Tick only fields that should return to API control. Check projected points and publish when satisfied. If a lower value is correct, use the separate explicit accept-lower action; otherwise keep the manual value or hold the record for checking. Manual run-outs remain unaffected.
5. At the next routine API retrieval, verify that released fields update and remaining manual fields are preserved.

## Verification

115 automated tests passed (108 existing plus 7 new tests). The new tests cover default manual protection, preview agreement, selective release, later API updates, matching-value release, lower-value holds and explicit acceptance, stale/invalid/duplicate choices, run-out protection, withheld records and commissioner permissions. JavaScript syntax and mirrored engine files checked. Browser navigation was blocked by the environment; the live interface has not been verified. No external API calls were made.
