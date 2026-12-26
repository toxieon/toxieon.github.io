/* Offline support. The rules live in shared/nd-sw.js; the page's own scripts and styles are saved without being listed. */
importScripts("../shared/nd-sw.js?h=30ac0c67");

const CACHE_VERSION = 'hub-v23'; // v23: hub 0.9.7 — new code on the first load after an update; v22: hub 0.9.6 — Black Book tile icon; v21: hub 0.9.5 — owner email from shared nd-config; v20: hub 0.9.4 — Black Book tile for everyone, no image; v19: hub 0.9.3 — Model Stats tile for horse-server members (no owner check); v18: hub 0.9.2 — owner-only Model Stats tile; v17: hub 0.9.1 — owner-only Black Book tile; v16: hub 0.8.1 — Chess Lab tile; v15: hub 0.7.6 — Content-Security-Policy meta; v14: hub 0.7.5 — precache nd-backend/nd-config/nd-auth/nd-gate-codes; v12: hub 0.7.3 — owner-only private app shortcut (server-provided link; signed-in devices only); v11: hub 0.7.2 — bug sweep: window.NDMatch/NDRecentJobs/NDUI in app.js; v10: v10: hub 0.7.1 — Recent jobs quick launch (shared/nd-recent-jobs.js precached); v9: hub 0.6.5 — hub icons back to the teal Suite hub icon (favicon, apple-touch, manifest, maskable); v8: hub 0.6.4 — Neill Data (ND) suite logo: favicon, apple-touch, manifest + maskable icons; v7: hub 0.6.3 — header clears the sync badge; v6: hub 0.6.2 — opaque PNG home-screen icons (icon-180 apple-touch-icon); v5: apps.json + HTML network-first
const SHELL_ASSETS = [
  "./index.html",
  "./manifest.json",
  "./icons/icon-180.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/maskable-192.png",
  "./icons/maskable-512.png",
  "./apps.json",
  "./favicon.svg?v=0.6.5"
];

NDSW.start({ cache: CACHE_VERSION, shell: SHELL_ASSETS, latest: /\/hub\/apps\.json$/ });
