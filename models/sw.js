/* Offline support. The rules live in shared/nd-sw.js; the page's own scripts and styles are saved without being listed. */
importScripts("../shared/nd-sw.js?h=c55e88bf");

const CACHE_VERSION = "models-0.12.2";
const SHELL_ASSETS = [
  "./index.html",
  "./manifest.json",
  "./favicon.svg"
];

NDSW.start({ cache: CACHE_VERSION, shell: SHELL_ASSETS, latest: /\/data\// });
