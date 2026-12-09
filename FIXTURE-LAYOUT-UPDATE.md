# Public fixture alignment (v0.2.19 layout-only patch)

For the live competition, this is a small presentation patch rather than a new application release. Upload `public/fixture-alignment.css` and `public/spectator.html` to the existing `public` directory in GitHub. Do not replace the entire application or change the Worker configuration. If your spectator.html has changed since v0.2.19, retain your current file and add `<link rel="stylesheet" href="/fixture-alignment.css?v=1">` immediately before its closing `</head>` instead.

After Cloudflare deploys, refresh the public matches page. The stylesheet is scoped to the fixture grid, keeps badges below titles, aligns dates and scores with CSS subgrid, and uses a balanced two-column tablet layout and single-column phone layout. No JavaScript, API, scores, stored data, or server code is changed.

Verification: Chromium layout checked at 1292, 850 and 390 pixels with the actual v0.2.19 rendering script and the screenshot's example data. Desktop card heights and row positions match. Direct navigation to a local test URL is blocked by the environment, so the check used an in-memory page with a mocked API. The existing suite reports 90/91 passing both before and after the patch: the late-lineup test has a fixed 9 December 2026 deadline and fails after it passes. No live deployment or live API verification performed.
