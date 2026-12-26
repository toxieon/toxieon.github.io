/* Offline support. The rules live in shared/nd-sw.js; the page's own scripts and styles are saved without being listed. */
importScripts("../shared/nd-sw.js?h=c55e88bf");

const CACHE_VERSION = 'ico-0.1.9';
const SHELL_ASSETS = [
  "./index.html",
  "./manifest.json",
  "./favicon.svg",
  "./icons/icon-180.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./fonts/DejaVuSans.ttf",
  "./fonts/DejaVuSans-Bold.ttf"
];

NDSW.start({ cache: CACHE_VERSION, shell: SHELL_ASSETS });
