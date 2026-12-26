/* Offline support. The rules live in shared/nd-sw.js; the page's own scripts and styles are saved without being listed. */
importScripts("../shared/nd-sw.js?h=30ac0c67");

const CACHE_VERSION = 'planner-0.25.2';
const SHELL_ASSETS = [
  "./index.html",
  "./manifest.json",
  "../shared/vendor/exifr.umd.js?h=2bd05117",
  "../shared/vendor/pdfjs/pdf.min.mjs?h=f401927e",
  "../shared/vendor/pdfjs/pdf.worker.min.mjs?h=a33cfe72",
  "../shared/vendor/html2canvas-pro/html2canvas-pro.min.js?h=218839b4",
  "../shared/vendor/jspdf/jspdf.umd.min.js?h=98ccf17a",
  "./icons/icon-180.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./favicon.svg",
  "../logo.png"
];

NDSW.start({ cache: CACHE_VERSION, shell: SHELL_ASSETS });
