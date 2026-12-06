# v0.2.14 - Commissioner permissions

## Changes
- Existing manager accounts may receive any combination of six commissioner privileges: draft management, Test lifecycle, scorecard fetch/review/manual statistics, player additions and XI import, future selection deadlines, and conditional backup download.
- Administrator: Admin > Commissioner permissions > expand manager (e.g. Mitch), select individual checkboxes or Select all, Save permissions, confirm. Clear all and save to revoke. No privileges are granted automatically. Credentials and sessions remain valid. The manager sees Commissioner and/or Scoring navigation according to the grants; they keep their normal team, shortlist and account settings.
- Authorization is based on the current competition state on the server, not a role claim supplied by the browser. Mutations check grants on the optimistic write path; manual fetch checks again when claiming the fetch. An already-authorized fetch may finish after revocation. Existing tokens immediately lose authorization on subsequent requests; the interface refreshes on navigation/reload or polling.
- Commissioners cannot edit scoring weights, competition/draft configuration, provider/scheduling settings, remove players, assign permissions, manage passwords/invitations for others, restore backups, force draft picks, or act on other managers' teams or trades. They may open a Test only after its deadline. They cannot move an already-passed deadline or choose a deadline beyond the Test's Melbourne start date. A commissioner is still a trusted competition official: a granted scoring privilege permits changing statistics, including for their own players.
- Shortlists remain private. Unreleased lineups and other managers' private trade records are not exposed by the Commissioner state response. Full backup downloads are denied if they would expose another manager's confidential data (including nonpublic historical trades); the administrator can always export. All exports omit shortlists and commissioner grants. Restore keeps current grants, private shortlists and recent activity rather than rewinding access permissions or the activity log.
- Recent activity records now identify the account responsible, including manual API fetch requests and permission changes. Older entries have unknown actors. The log retains 100 entries; it is not an immutable security audit trail.
- No database schema or secret changes; existing scoring edit protection remains. Independent appearance/substitute scoring changes and ratings remain future work.

## Deployment and checks
1. Download a current administrator backup. Extract the update to the existing GitHub repository root. Preserve the existing production wrangler.toml (not included), database binding and secrets.
2. Wait for Cloudflare deployment, hard-refresh, confirm footer v0.2.14. Check that existing teams, draft, and schedule are intact.
3. Sign in as Administrator and grant only the privileges desired to Mitch. Ask him to refresh or sign back into his normal account. Check Commissioner and Scoring tabs, if granted, and his own team and shortlist. Do not share the admin password.
4. Temporarily revoke a privilege; check that the control disappears on refresh and access is denied. Re-enable as desired. Verify that ordinary managers still see only their usual tabs.

## Verification
68 automated tests pass (62 existing and six new commissioner tests), using an in-memory SQLite D1 adapter for authenticated HTTP calls. JavaScript syntax checks pass. Browser navigation to the local app was blocked with ERR_BLOCKED_BY_ADMINISTRATOR, so visual and live deployment verification remains outstanding. No live credentials, API fetches or production data were used.
