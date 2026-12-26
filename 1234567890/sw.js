/* Offline support. The rules live in shared/nd-sw.js; the page's own scripts and styles are saved without being listed. */
importScripts("../shared/nd-sw.js?h=30ac0c67");

const CACHE_VERSION = "assets-1.2.7";
const SHELL_ASSETS = [
  "./index.html",
  "./manifest.json",
  "./icons/icon-180.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./visual/index.html",
  "./visual-catalog.json",
  "../assets/suite-icons/apps/assets.svg?v=1.2.0"
];

NDSW.start({ cache: CACHE_VERSION, shell: SHELL_ASSETS });
