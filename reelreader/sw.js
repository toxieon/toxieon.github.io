/* Offline support. The rules live in shared/nd-sw.js; the page's own scripts and styles are saved without being listed. */
importScripts("../shared/nd-sw.js?h=30ac0c67");

const CACHE_VERSION = "reelreader-0.3.5";
const SHELL_ASSETS = [
  "./index.html",
  "./manifest.json",
  "./favicon.svg",
  "./icons/icon-180.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png"
];

NDSW.start({ cache: CACHE_VERSION, shell: SHELL_ASSETS });
