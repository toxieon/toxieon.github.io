/* Offline support. The rules live in shared/nd-sw.js; the page's own scripts and styles are saved without being listed. */
importScripts("../shared/nd-sw.js?h=c55e88bf");

const CACHE_VERSION = 'inspect-0.3.3';
const SHELL_ASSETS = [
  "./index.html",
  "./manifest.json",
  "./favicon.svg",
  "../shared/vendor/pdfjs/pdf.min.mjs?h=f401927e",
  "../shared/vendor/pdfjs/pdf.worker.min.mjs?h=a33cfe72"
];

NDSW.start({ cache: CACHE_VERSION, shell: SHELL_ASSETS });
