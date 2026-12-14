# v0.2.29 — Trade comparison

- Both teams' trade candidate lists display previous finalised Test points and published series totals, with zero distinct from no recorded score. Individual points include bench contributions.
- Team colours, country and role are displayed; names sit beside the checkbox. Narrow screens stack the teams.
- Release dropdown also shows series points, consistent with the free-agent signing dropdown.
- Uses existing published state. No additional provider requests, rule changes, migrations, or trade payload changes.
- Deploy the cumulative package over v0.2.28 (or earlier v0.2.26/27); retain the existing Cloudflare configuration and secrets. Back up first; refresh and check both sides of a trade offer without submitting it.
- Repository housekeeping is intentionally separate; no historic files removed.
