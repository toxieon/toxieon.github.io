# TipDash Lab versions

Baseline: 0.1.0. Same rules as Models (models/VERSIONING.md): fixes increment the last number; features increment the middle number and reset the last to 1.

Every merge touching the app updates VERSION, APP_VERSION, every `?v=` in index.html and sw.js, and CHANGELOG.md.

Changelog format: `## X.Y.Z · YYYY-MM-DD · slug · summary`.