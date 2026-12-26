/* Offline support. The rules live in shared/nd-sw.js; the page's own scripts and styles are saved without being listed. */
importScripts("../shared/nd-sw.js?h=30ac0c67");

const CACHE_VERSION = "lab-0.1.1";
const SHELL_ASSETS = [
  "./index.html",
  "./manifest.json",
  "./favicon.svg"
];

NDSW.start({ cache: CACHE_VERSION, shell: SHELL_ASSETS });
