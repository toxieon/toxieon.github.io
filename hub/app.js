/* Hub v0.9.7 — registry, not crawler (§5.1). See hub/VERSION.
 * Apps come from apps.json, generated at build time by hub/build-apps.cjs from
 * each top-level folder's index.html (nd:* meta tags); search is nd-match fuzzy;
 * "Recent jobs" lists the last 5 jobs/plans opened in any suite app, read from
 * shared/nd-recent-jobs.js (localStorage nd:recent:v1). Built with DOM nodes and
 * textContent only: stored strings never go through innerHTML. */
const grid = document.getElementById("grid");
const statusEl = document.getElementById("status");
const visibleCount = document.getElementById("visibleCount");
const searchInput = document.getElementById("searchInput");
const recentsRow = document.getElementById("recentsRow");
const recentsList = document.getElementById("recentsList");
const cardTemplate = document.getElementById("cardTemplate");

let apps = [];

let lastLoad = 0;
async function loadHub() {
  lastLoad = Date.now();
  try {
    const r = await fetch("./apps.json", { cache: "no-cache" });
    const payload = await r.json();
    apps = (payload.apps || []).filter((a) => !a.hidden).sort((a, b) => (a.order || 99) - (b.order || 99));
    await injectOwnerGateCodesTile();
    await injectBlackBookTile();
    await injectMembersModelsTile();
    await injectOwnerOllieTile();
    statusEl.textContent = "Neill Data suite";
  } catch (e) {
    statusEl.textContent = "Could not load apps.json";
    apps = [];
  }
  renderGrid();
  renderRecents();
}

function filteredApps() {
  const q = (searchInput.value || "").trim();
  if (!q || !window.NDMatch) return apps;
  return window.NDMatch.fuzzyFilter(q, apps, (a) => [a.name, a.id, a.path]);
}

function renderGrid() {
  const visible = filteredApps();
  grid.innerHTML = "";
  visible.forEach((app) => {
    const node = cardTemplate.content.cloneNode(true);
    const link = node.querySelector(".app-link");
    link.href = app.path;
    link.removeAttribute("target");
    const img = node.querySelector("img");
    if (app.icon) {
      img.src = app.icon;
      img.onerror = () => { img.hidden = true; node.querySelector(".fallback-icon")?.removeAttribute("hidden"); };
    } else {
      img.hidden = true; // no image yet: show the plain fallback tile
      node.querySelector(".fallback-icon")?.removeAttribute("hidden");
    }
    node.querySelector(".app-title").textContent = app.name;
    node.querySelector(".app-path").textContent = app.path.replace(/\//g, "");
    const card = node.querySelector(".app-card");
    if (app.color) card.style.setProperty("--app-color", app.color);
    grid.appendChild(node);
  });
  visibleCount.textContent = String(visible.length);
}

function renderRecents() {
  const store = window.NDRecentJobs;
  const recents = store ? store.list(5) : [];
  recentsList.replaceChildren();
  if (!recents.length) { recentsRow.hidden = true; return; }
  recents.forEach((r) => {
    const app = apps.find((a) => a.id === r.app);
    const link = document.createElement("a");
    link.className = "recent-chip";
    link.href = r.url || (app ? app.path : "/" + encodeURIComponent(r.app) + "/");
    const img = document.createElement("img");
    img.src = (app && app.icon) || "/favicon.svg";
    img.alt = ""; img.width = 20; img.height = 20;
    const text = document.createElement("span");
    const strong = document.createElement("strong");
    strong.textContent = r.label;
    const small = document.createElement("small");
    small.textContent = (app ? app.name : r.app) + " · " + timeAgo(r.ts);
    text.append(strong, small);
    link.append(img, text);
    recentsList.appendChild(link);
  });
  recentsRow.hidden = false;
}

// Another tab (e.g. Planner) opening a job updates the list live.
window.addEventListener("storage", (e) => {
  if (!window.NDRecentJobs || e.key === null || e.key === window.NDRecentJobs.KEY) renderRecents();
});

function timeAgo(ts) {
  const m = Math.round((Date.now() - ts) / 60000);
  if (m < 1) return "now";
  if (m < 60) return m + "m ago";
  const h = Math.round(m / 60);
  if (h < 24) return h + "h ago";
  return Math.round(h / 24) + "d ago";
}

searchInput.addEventListener("input", renderGrid);
// An installed hub resumed from the background never reloads the page, so refresh
// the app list when it becomes visible again (at most once a minute) and when a
// new service worker takes over, so newly deployed tiles show without a reload.
document.addEventListener("visibilitychange", () => {
  if (document.hidden) return;
  if (Date.now() - lastLoad > 60000) loadHub(); else renderRecents();
});
if ("serviceWorker" in navigator) navigator.serviceWorker.addEventListener("controllerchange", () => loadHub());

async function injectOwnerGateCodesTile() {
  if (!window.NDAuth || !window.NDGateCodes) return;
  // Only for a device that has signed in to the suite before: no silent GIS calls for everyone else.
  if (!(NDAuth.hasPriorSession && NDAuth.hasPriorSession())) return;
  try {
    const cfg = window.NDConfig && NDConfig.forApp("timesheet");
    NDAuth.init({ clientId: cfg.googleClientId, scopes: cfg.scopes });
    if (!NDAuth.isSignedIn()) await NDAuth.ensureToken().catch(() => {});
    const profile = NDAuth.getProfile();
    const ownerEmail = String((window.ND && ND.config && ND.config.ownerEmail) || "").toLowerCase();
    if (!ownerEmail || !profile || String(profile.email).toLowerCase() !== ownerEmail) return;
    const link = await NDGateCodes.ownerAppLink();
    if (!link || !link.ok || !link.app) return;
    if (apps.some((a) => a.id === link.app.id)) return;
    apps.push(Object.assign({ hidden: false }, link.app));
    apps.sort((a, b) => (a.order || 99) - (b.order || 99));
  } catch (e) { /* path only from backend */ }
}

/** Black Book tile: shows for everyone, (the page itself is gated by Discord sign-in, noindex, and
 * not in apps.json or the sitemap; the folder has .nd-private). Black Book does not link back to the hub. */
async function injectBlackBookTile() {
  if (apps.some((a) => a.id === "black-book")) return;
  apps.push({
    id: "black-book",
    name: "Black Book",
    path: "/blackbook/",
    icon: "/blackbook/favicon.svg",
    color: "#5b8cff",
    order: 16,
    hidden: false,
    description: "Horse watchlist with upcoming runs (Discord sign-in).",
  });
  apps.sort((a, b) => (a.order || 99) - (b.order || 99));
}

/** TipBot model stats: open to horse-server members (TipBot checks membership on Discord sign-in), so the tile
 * shows for everyone with no Google owner check. Still not in apps.json, discovery or the sitemap (.nd-private),
 * and the page itself is noindex and shows only the Discord gate when signed out. */
async function injectMembersModelsTile() {
  if (apps.some((a) => a.id === "tipbot-models")) return;
  apps.push({
    id: "tipbot-models",
    name: "Model Stats",
    path: "/models/",
    icon: "/models/favicon.svg",
    color: "#7aa2f7",
    order: 17,
    hidden: false,
    description: "With, Without and Agree model stats for horse server members (Discord sign-in).",
  });
  apps.sort((a, b) => (a.order || 99) - (b.order || 99));
}

/** Ollie Maker tile: only on a device where the owner has signed in to the suite or already opened the app. Private page:
 * not in apps.json, discovery or the sitemap (.nd-private). The page itself is locked by Discord and Google. */
async function injectOwnerOllieTile() {
  if (apps.some((a) => a.id === "ollie-maker")) return;
  let show = false;
  try { show = localStorage.getItem("nd_ollie_ok") === "1"; } catch (e) { /* storage blocked */ }
  if (!show) {
    const owner = String((window.ND && ND.config && ND.config.ownerEmail) || "").toLowerCase();
    let email = "";
    try { email = String(JSON.parse(localStorage.getItem("nd.auth.identity.v1") || "{}").email || "").toLowerCase(); } catch (e) { /* not signed in here */ }
    show = !!owner && email === owner;
  }
  if (!show) return;
  apps.push({
    id: "ollie-maker",
    name: "Ollie Maker",
    path: "/ollie/",
    icon: "/ollie/favicon.svg",
    color: "#ffd257",
    order: 18,
    hidden: false,
    description: "Where's Ollie video maker (private).",
  });
  apps.sort((a, b) => (a.order || 99) - (b.order || 99));
}

loadHub();

/* §1.6 suite-wide water-fill sync tube (shared). The hub is a launcher with no
 * write queue, so the tube reflects connection state to stay visually consistent. */
if (window.NDUI && window.NDUI.syncTube) {
  window.NDUI.syncTube(null, { labels: { synced: "Online", pending: "Offline" } });
}
