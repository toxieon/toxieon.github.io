## 1.2.7 · 2026-12-27 · first-load-updates · After an update, the first visit now runs the new version straight away, instead of only from the second visit. If the signal is poor or an update is only half there, the app opens the last complete version from the phone within a few seconds and finishes updating in the background. Service worker assets-1.2.7.

## 1.2.6 · 2026-11-16 · chess-lab-icon · Visual library catalogue includes the Chess Lab hub tile icon, and the Inspect favicon that was already on disk. Service worker `assets-1.2.6`

## 1.2.5 · 2026-10-20 · planner-split · Planner icons and palette are now read live from planner/js/state.js (Planner split app.js into planner/js). Service worker `assets-1.2.5`

## 1.2.4 · 2026-10-19 · 3d-venues · Visual library adds a **3D Venues** section: eight procedural stadium demos (three.js, pinned CDN) plus oval stadium and athlete figure GLB downloads (web meshopt builds and full-quality files). Service worker `assets-1.2.4`

## 1.2.3 · 2026-10-11 · reelreader-icon · Visual library catalogue now includes the Reel Reader suite icon and home-screen PNGs (244 items). Service worker `assets-1.2.3`

## 1.2.2 · 2026-10-11 · reelreader-catalog · Visual library catalogue now includes the Reel Reader icon. Service worker `assets-1.2.2`

## 1.2.1 · 2026-10-10 · visual-inventory · Full visual asset library at `/1234567890/visual/`: scans the suite apps for logos, icons, SVGs and illustrations, grouped by app (Hub, Planner, Quote, SWB, …), plus TipDash art (bookmaker marks, match FX, brand icons, AFL guernsey SVGs; allow-listed folders only). Removed internal-only assets. Fonts under the SIL OFL are not included (permissive licences only); see assets/tipdash/NOTICES.txt. Build: `npm run visual:catalog`. Service worker `assets-1.2.1` (cleans up only its own old caches)

## 1.1.1 · 2026-10-06 · assets-scrape · Planner + suite design kit. Showroom sections are now Components (the existing 16 cards), **Favicons & icons** (ND suite logo as a brand asset, per-app home-screen icons, Planner UI icons, ICO generator output) and a new **Styles & tokens** category (suite nd-core tokens, Planner palette, plan node markers, room overlays and title pin, report cover and print styles), plus a **GitHub reference assets** table of the permissive open-source libraries and in-house tooling the suite uses. Items are referenced in place: icons, palette and tokens are read live from planner/app.js, planner/styles.css and shared/nd-core.css, and the ICO preview uses ico/ico-canvas.js. The one copy is the retired ND suite logo, saved to assets/brand/nd-logo/ because the Hub went back to the Suite hub icon in 0.6.5. Assets catalogue entries [27]-[35] are in assets/ASSETS.txt. Versioning starts here (baseline 1.0.0 = Asset Studio 1.0.0)
