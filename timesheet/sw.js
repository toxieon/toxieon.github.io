/* Offline support. The rules live in shared/nd-sw.js; the page's own scripts and styles are saved without being listed. */
importScripts("../shared/nd-sw.js?h=c55e88bf");

const CACHE_VERSION = 'timesheet-0.8.7';
const SHELL_ASSETS = [
  "./index.html",
  "./manifest.json",
  "./assets/nd-logo.svg",
  "./assets/icons/icon-192.png",
  "./assets/icons/icon-512.png"
];

NDSW.start({ cache: CACHE_VERSION, shell: SHELL_ASSETS });
