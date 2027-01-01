# Ollie Maker gate versions

Same rules as the other apps: fixes bump the last number, features bump the middle number and reset the last to 1. A change updates VERSION, APP_VERSION in gate.js, the `?v=` queries in index.html and CHANGELOG.md.

Only the sign-in page lives here. The app is one file, `ollie-app.json`, in the owner's Drive: Where's Ollie / Ollie Video Assets / App (do not delete). Its source is a zip in the same folder. To update the app, put a newer `ollie-app.json` there. No site deploy is needed.
