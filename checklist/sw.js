/* Offline support. The rules live in shared/nd-sw.js; the page's own scripts and styles are saved without being listed. */
importScripts("../shared/nd-sw.js?h=30ac0c67");

const CACHE_VERSION = 'checklist-0.1.5';
const SHELL_ASSETS = [
  "./index.html",
  "./manifest.json",
  "./favicon.svg",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "../shared/vendor/pdfjs/pdf.min.mjs?h=f401927e",
  "../shared/vendor/pdfjs/pdf.worker.min.mjs?h=a33cfe72"
];

NDSW.start({ cache: CACHE_VERSION, shell: SHELL_ASSETS });
