# v0.2.13 — Protect scoring weights from accidental changes

- Admin scoring weights display as plain text by default. Edit scoring weights explicitly opens the form; Cancel discards unsaved changes without a request. Saving requires confirmation and returns to read-only mode on success; failed saves retain the form for correction.
- Existing server-side administrator authorization, integer limits (0–1000) and the lock after a Test opens are unchanged. No database or secret changes.
- Versioned browser engine imports reduce stale code following deployment.
- The separate proposal to track official Test appearances independently from substitute fielding points is not included in this update.

## Deployment
Extract the cumulative application update and upload its contents to the existing repository root. The package deliberately excludes wrangler.toml. Wait for Cloudflare to show Ready, then use Ctrl+F5. Check Admin > Scoring weights: read-only, Edit, Cancel and Save with confirmation. Existing settings are retained.

## Verification
62 automated tests passed, including three new scoring-editor rendering tests. Existing engine tests cover admin authorization, numeric validation and post-open locking. Browser navigation in the test environment was blocked, so interactive browser verification remains outstanding.
