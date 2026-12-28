# Dead Wreckoning

Co-op boat game, live at `/wreckoning/`. The original battleship game in `/battleship/` is separate and unchanged.

- `js/core.js` numbers (cargo, warships, boats, upgrades, quotas), waves, boat handling
- `js/sim.js` the host's world, and Gary
- `js/game.js` runs a match, `js/net.js` crews and voice, `js/view.js` + `js/models.js` drawing, `js/sfx.js` sound, `js/main.js` menus and controls
- `vendor/three.min.js` is three.js 0.188 (MIT), trimmed with esbuild to the parts used. Fonts: Bowlby One and Barlow Semi Condensed (SIL OFL).

No build step. Crews of up to 4 use the existing `dead-reckoning-mp` relay (rooms CODE1 to CODE3), then switch to a direct connection where possible.
`?debug` exposes `window.DW`, `?auto&debug` makes the game drive itself. `?noview` lets a browser without 3D graphics test crews.
