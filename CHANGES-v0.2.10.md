# v0.2.10 - Draft player discovery

Cumulative update from v0.2.9. No database migration, secrets or changes to `wrangler.toml` are required.

- Draft room filters: text search, international country, exact speciality, lineup eligibility, ownership/availability, and sorting by name, country, speciality or draft pick order.
- Default view includes all players. Available players always appear first; owned players always appear below, regardless of the selected sort. Owned players are greyed out and retain the owning team's name and original draft pick number, when available. Only unowned players can have a Draft button.
- Available-only, owned-only and individual fantasy team filters remain available. Reset restores the default all-player view.
- Filters are presentation-only and remain in place as draft data refreshes. Pick validation is unchanged on the server. Undoing a pick restores that player's availability.
- Ratings are not included: official ICC Test rankings and fantasy points per actual Test appearance are proposed separate, optional data sets to avoid replacing existing player records or inventing ratings.

## Installation

Extract the application ZIP and upload its contents to the existing GitHub repository root. Commit, allow Cloudflare to deploy, then refresh the website. Do not replace the existing production `wrangler.toml`. Existing competition data is not reimported or reset.

## Tests

`npm test`: 54 tests passed, including 6 draft filter tests (availability grouping, role and country filters, text matching, ownership changes, sorting and pick/undo). `node --check public/app.js` passes. Live browser testing on the hosted site remains outstanding.
