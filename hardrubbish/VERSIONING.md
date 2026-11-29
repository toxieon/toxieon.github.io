# Hard Rubbish versions

Baseline: 0.1.1 (2026-11-29). Same rules as Planner (planner/VERSIONING.md): fixes increment the last number. Features increment the middle number and reset the last number to 1 (0.1.4 -> 0.2.1).

Every merge that touches this app updates VERSION, APP_VERSION in app.js, the `app.js?v=X.Y.Z` query in index.html and CHANGELOG.md, then `node hub/build-apps.cjs` regenerates hub/apps.json. No service worker yet. The version shows in the top bar.

Council data lives at the top of app.js (`COUNCILS`, `SUBURBS`). When you refresh it, update `CHECKED` and the windows' dates/status.

Changelog format: `## X.Y.Z · YYYY-MM-DD · slug · summary`, newest first.
