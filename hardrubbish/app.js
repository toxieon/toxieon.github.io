/* Hard Rubbish tracker — Neill Data suite.
 * Static page: council reference data below + the user's own list in localStorage.
 * Nothing is fetched; council lookups are links out to each council's own page. */
(function () {
  "use strict";

  const APP_VERSION = "0.1.1";
  const CHECKED = "29 Nov 2026";
  const STORE_KEY = "nd.hardrubbish.v1";
  const SPOT_DAYS = 7; // spotted piles stay on the list this long

  /* ── Council data (checked 29 Nov 2026) ─────────────────────────────────
   * model: "scheduled" = council sweeps area by area on set weeks
   *        "booked"    = residents book; no area schedule exists
   * windows: upcoming sweep windows. status "confirmed" | "expected" | "tba".
   * setout: how many days before the Monday of the collection week items may go out. */
  const COUNCILS = {
    yarraranges: {
      name: "Yarra Ranges", model: "scheduled", setout: 7,
      how: "One sweep a year, late January to the end of March. Each area gets its own week, and the order can change from year to year.",
      rule: "Out by Sunday night before your week, and no more than a week early. Hard waste, metals and bundled branches go in separate piles (3 m³ each).",
      windows: [{ start: "2027-01-25", end: "2027-03-31", status: "expected", label: "2027 sweep",
        note: "The 2026 round started 27 Jan. Council reviewed the service in 2026, so check it's still running." }],
      url: "https://www.yarraranges.vic.gov.au/Our-services/Waste/Hard-rubbish",
      lookup: "Address lookup on the council's waste dates page"
    },
    stonnington: {
      name: "Stonnington", model: "scheduled", setout: 1,
      how: "Two sweeps a year, autumn and spring, by collection zone. Spring 2026 ran 7 Sep to 21 Oct.",
      rule: "Your zone's date arrives on a flyer. Paid booked pickups are also offered, but only during the sweep periods.",
      windows: [{ start: "2027-03-01", end: "2027-05-31", status: "tba", label: "Autumn 2027 sweep",
        note: "Dates not out yet. Council is deciding in December 2026 whether to switch to booked collections from 2027." }],
      url: "https://www.stonnington.vic.gov.au/Services/Waste-and-recycling/Find-your-hard-waste-dates",
      lookup: "Zone dates on the council's hard waste dates page"
    },
    frankston: {
      name: "Frankston", model: "scheduled", setout: 2,
      how: "One free sweep a year, street by street, between May and June. Paid extra pickups can be booked any time (collected on Mondays).",
      rule: "Out no earlier than the Saturday before your week and by 6am Monday. 2 m³ max, in five neat stacks.",
      windows: [{ start: "2027-05-03", end: "2027-06-30", status: "expected", label: "2027 annual sweep",
        note: "The 2026 sweep ran May to June. Your street's week shows in the council's My Address tool." }],
      url: "https://www.frankston.vic.gov.au/My-Property/Waste-and-recycling/Hard-waste-collection",
      lookup: "My Address tool on the council website"
    },
    monash: {
      name: "Monash", model: "booked", setout: 2,
      how: "The last annual sweep ran 13 Jul to 4 Sep 2026. From 2027 residents book up to 2 collections a year, so there are no more area weeks.",
      url: "https://www.monash.vic.gov.au/Waste-Sustainability/Hard-Waste/Annual-hard-waste-collection"
    },
    kingston: {
      name: "Kingston", model: "booked", setout: 2,
      how: "Booked, collected on your next bin day. Pickups pause from 19 Dec 2026 and start again 4 Jan 2027.",
      url: "https://www.kingston.vic.gov.au/services/rubbish-and-recycling/hard-waste"
    },
    casey: {
      name: "Casey", model: "booked", setout: 2,
      how: "Booked, 2 a year per household, collected in your booked week.",
      url: "https://www.casey.vic.gov.au/node/135"
    },
    dandenong: {
      name: "Greater Dandenong", model: "booked", setout: 2,
      how: "Booked, 1 free a year. Out from the Saturday before, by 6am Monday of the booked week.",
      url: "https://greaterdandenong.vic.gov.au/hardwaste"
    },
    cardinia: {
      name: "Cardinia", model: "booked", setout: 2,
      how: "Booked, 2 free a year. Out the weekend before the booked date.",
      url: "https://www.cardinia.vic.gov.au/hardwaste"
    },
    mornpen: {
      name: "Mornington Peninsula", model: "booked", setout: 2,
      how: "Booked by phone, paid with waste vouchers. Collection is 2 to 3 weeks after booking; out no earlier than the Sunday before.",
      url: "https://www.mornpen.vic.gov.au/My-property/Rubbish-and-recycling/Booked-hard-and-green-waste-service"
    },
    knox: {
      name: "Knox", model: "booked", setout: 2,
      how: "Booked, 2 a year per household.",
      url: "https://www.knox.vic.gov.au/HardRubbish"
    },
    gleneira: {
      name: "Glen Eira", model: "booked", setout: 1,
      how: "Booked, collected on your next green bin day.",
      url: "https://www.gleneira.vic.gov.au/services/rubbish-and-recycling/hard-rubbish-branches-and-cardboard"
    },
    bayside: {
      name: "Bayside", model: "booked", setout: 1,
      how: "Booked, 2 a year (6 weeks apart). Collected within about 4 working days of booking.",
      url: "https://bayside.vic.gov.au/hardwaste"
    },
    maroondah: {
      name: "Maroondah", model: "booked", setout: 2,
      how: "Booked, 2 a year shared with bundled prunings. No collections 21 Dec 2026 to 1 Jan 2027."
    },
    boroondara: {
      name: "Boroondara", model: "booked", setout: 2,
      how: "Booked, 2 a year. No area sweep.",
      url: "https://www.boroondara.vic.gov.au/waste-environment/hard-waste"
    },
    whitehorse: {
      name: "Whitehorse", model: "booked", setout: 2,
      how: "Booked, 2 a year.",
      url: "https://www.whitehorse.vic.gov.au/rubbish-recycling"
    }
  };

  // Suburb -> council id. Suburbs that straddle two councils list both.
  const SUBURBS = {
    frankston: "Frankston, Frankston North, Frankston South, Seaford, Carrum Downs, Langwarrin, Langwarrin South, Skye, Sandhurst",
    kingston: "Aspendale, Aspendale Gardens, Bonbeach, Carrum, Chelsea, Chelsea Heights, Edithvale, Patterson Lakes, Mordialloc, Parkdale, Mentone, Braeside, Dingley Village, Heatherton, Moorabbin, Clarinda, Clayton South, Waterways",
    mornpen: "Mornington, Mount Martha, Mount Eliza, Dromana, Safety Beach, McCrae, Rosebud, Capel Sound, Tootgarook, Rye, Blairgowrie, Sorrento, Portsea, Red Hill, Balnarring, Somerville, Tyabb, Hastings, Bittern, Crib Point, Baxter, Moorooduc, Flinders, Shoreham, Merricks",
    casey: "Cranbourne, Cranbourne North, Cranbourne East, Cranbourne South, Cranbourne West, Clyde, Clyde North, Berwick, Narre Warren, Narre Warren South, Narre Warren North, Hallam, Hampton Park, Lynbrook, Lyndhurst, Endeavour Hills, Doveton, Botanic Ridge, Junction Village, Devon Meadows, Harkaway",
    dandenong: "Dandenong, Dandenong North, Dandenong South, Noble Park, Noble Park North, Springvale, Springvale South, Keysborough, Bangholme",
    cardinia: "Pakenham, Officer, Beaconsfield, Beaconsfield Upper, Cockatoo, Gembrook, Koo Wee Rup, Lang Lang, Nar Nar Goon, Tynong, Garfield, Bunyip, Upper Beaconsfield",
    knox: "Bayswater, Boronia, Ferntree Gully, Upper Ferntree Gully, Knoxfield, Rowville, Scoresby, Wantirna, Wantirna South, The Basin",
    monash: "Clayton, Glen Waverley, Mount Waverley, Oakleigh, Oakleigh East, Hughesdale, Huntingdale, Mulgrave, Wheelers Hill, Notting Hill, Ashwood, Chadstone",
    gleneira: "Bentleigh, Bentleigh East, Carnegie, Caulfield, Caulfield North, Caulfield South, Caulfield East, Elsternwick, Gardenvale, Glen Huntly, McKinnon, Murrumbeena, Ormond",
    bayside: "Brighton, Brighton East, Hampton, Hampton East, Sandringham, Black Rock, Beaumaris",
    stonnington: "Armadale, Kooyong, Malvern, Malvern East, Prahran, South Yarra, Toorak, Windsor",
    yarraranges: "Lilydale, Mooroolbark, Chirnside Park, Mount Evelyn, Healesville, Yarra Glen, Coldstream, Belgrave, Tecoma, Upwey, Monbulk, Olinda, Kilsyth, Montrose, Mount Dandenong, Kallista, Sassafras, Seville, Wandin North, Yarra Junction, Warburton, Launching Place, Millgrove, Selby, Menzies Creek, The Patch, Kalorama, Ferny Creek",
    maroondah: "Ringwood, Ringwood East, Ringwood North, Croydon, Croydon North, Croydon South, Croydon Hills, Heathmont, Bayswater North, Warranwood",
    boroondara: "Hawthorn, Hawthorn East, Kew, Kew East, Camberwell, Balwyn, Balwyn North, Canterbury, Surrey Hills, Ashburton, Deepdene",
    whitehorse: "Box Hill, Box Hill North, Box Hill South, Blackburn, Blackburn North, Blackburn South, Burwood East, Mitcham, Nunawading, Vermont, Vermont South, Forest Hill, Mont Albert North"
  };
  const SPLIT = {
    "Pearcedale": ["casey", "mornpen"], "Glen Iris": ["stonnington", "boroondara"], "Highett": ["bayside", "kingston"],
    "Cheltenham": ["kingston", "bayside"], "Burwood": ["whitehorse", "monash"], "Lysterfield": ["knox", "yarraranges"],
    "Emerald": ["cardinia", "yarraranges"], "Mont Albert": ["whitehorse", "boroondara"]
  };

  const SUBURB_INDEX = new Map(); // lower-case name -> { name, councils[] }
  for (const [cid, list] of Object.entries(SUBURBS)) {
    for (const raw of list.split(",")) {
      const name = raw.trim();
      SUBURB_INDEX.set(name.toLowerCase(), { name, councils: [cid] });
    }
  }
  for (const [name, cids] of Object.entries(SPLIT)) SUBURB_INDEX.set(name.toLowerCase(), { name, councils: cids });

  /* ── Dates (local, day precision) ─────────────────────────────────────── */
  const DAY = 86400000;
  const parse = (iso) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d); };
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const today = () => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); };
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const diffDays = (a, b) => Math.round((a - b) / DAY);
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const fmt = (d) => `${WD[d.getDay()]} ${d.getDate()} ${MON[d.getMonth()]}${d.getFullYear() !== today().getFullYear() ? " " + d.getFullYear() : ""}`;
  const mondayOf = (d) => addDays(d, -((d.getDay() + 6) % 7));

  /* ── Store ────────────────────────────────────────────────────────────── */
  function load() {
    try { const v = JSON.parse(localStorage.getItem(STORE_KEY) || "[]"); return Array.isArray(v) ? v.filter(valid) : []; }
    catch (e) { return []; }
  }
  function save(list) { try { localStorage.setItem(STORE_KEY, JSON.stringify(list)); } catch (e) { toast("Couldn't save on this device"); } }
  function valid(e) {
    return e && typeof e.id === "string" && typeof e.suburb === "string" && /^\d{4}-\d{2}-\d{2}$/.test(e.date || "")
      && (e.kind === "week" || e.kind === "spotted");
  }
  let mine = load();

  function councilFor(text) {
    const s = String(text || "").toLowerCase();
    let hit = SUBURB_INDEX.get(s.split(",")[0].trim());
    if (!hit) { for (const [k, v] of SUBURB_INDEX) if (s.includes(k) && (!hit || k.length > hit.name.length)) hit = v; }
    return hit ? hit.councils[0] : null;
  }

  /* ── Build the timeline ───────────────────────────────────────────────── */
  function items() {
    const t = today();
    const out = [];
    for (const [cid, c] of Object.entries(COUNCILS)) {
      for (const w of c.windows || []) {
        const start = parse(w.start), end = parse(w.end);
        if (end < t) continue;
        out.push({ src: "council", cid, title: `${c.name}: ${w.label}`, start, end, setoutFrom: addDays(start, -c.setout),
          status: w.status, note: w.note, url: c.url });
      }
    }
    for (const e of mine) {
      const cid = councilFor(e.suburb);
      const c = cid ? COUNCILS[cid] : null;
      if (e.kind === "spotted") {
        const d = parse(e.date);
        out.push({ src: "mine", id: e.id, kind: "spotted", title: e.suburb, start: d, end: addDays(d, SPOT_DAYS), setoutFrom: d,
          note: e.note, council: c && c.name });
      } else {
        const start = parse(e.date);
        out.push({ src: "mine", id: e.id, kind: "week", title: e.suburb, start, end: addDays(start, 4),
          setoutFrom: addDays(start, -(c ? c.setout : 2)), note: e.note, council: c && c.name });
      }
    }
    return out.map((it) => Object.assign(it, { phase: phase(it, t) })).sort((a, b) => a.start - b.start);
  }

  function phase(it, t) {
    if (it.end < t) return "done";
    if (it.kind === "spotted") return "spot";
    if (it.status === "tba" || it.status === "expected") return t >= it.start ? "now" : "est";
    if (t >= it.setoutFrom) return "now";
    return diffDays(it.start, t) <= 14 ? "soon" : "later";
  }
  const PILL = { now: ["p-now", "Out now"], soon: ["p-soon", "Soon"], later: ["p-later", "Booked in"], est: ["p-est", "Expected"],
    done: ["p-done", "Done"], spot: ["p-spot", "Spotted"] };

  /* ── Rendering helpers ────────────────────────────────────────────────── */
  function el(tag, attrs, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === "class") n.className = v; else if (k.startsWith("on")) n.addEventListener(k.slice(2), v); else n.setAttribute(k, v);
    }
    for (const k of kids.flat()) if (k != null && k !== false) n.append(k.nodeType ? k : String(k));
    return n;
  }
  const pill = (p, text) => el("span", { class: "pill " + PILL[p][0] }, text || PILL[p][1]);
  const ext = (url, text) => el("a", { href: url, target: "_blank", rel: "noopener" }, text);

  function renderHero(all) {
    const hero = document.getElementById("hero");
    hero.replaceChildren();
    const t = today();
    const live = all.filter((i) => i.phase !== "done" && i.kind !== "spotted");
    const now = live.find((i) => i.phase === "now");
    const next = now || live[0];
    if (!next) {
      hero.append(el("div", { class: "kicker" }, "Next sweep"), el("div", { class: "where" }, "Nothing scheduled"),
        el("div", { class: "note" }, "Add a suburb week below when you find one."));
      return;
    }
    const isCouncil = next.src === "council";
    const where = isCouncil ? COUNCILS[next.cid].name : next.title;
    const kick = next.phase === "now" ? (isCouncil ? "Sweep under way" : "Out now") : "Next sweep";
    let when;
    if (next.status === "tba") when = `${next.title.split(": ")[1]} · dates not out yet (roughly ${MON[next.start.getMonth()]}–${MON[next.end.getMonth()]} ${next.end.getFullYear()})`;
    else if (isCouncil) when = `${next.status === "expected" ? "Expected from " : "From "}${fmt(next.start)} to ${fmt(next.end)}, a different week for each area`;
    else when = `Week of ${fmt(next.start)}. Piles can go out from ${fmt(next.setoutFrom)}`;
    hero.append(el("div", { class: "kicker" }, kick), el("div", { class: "where" }, where), el("div", { class: "when" }, when));

    if (next.phase !== "now") {
      const target = isCouncil ? next.start : next.setoutFrom;
      const d = Math.max(0, diffDays(target, t));
      const weeks = Math.floor(d / 7);
      hero.append(el("div", { class: "count" },
        el("div", {}, el("b", {}, String(d)), el("span", {}, d === 1 ? "day" : "days")),
        el("div", {}, el("b", {}, String(weeks)), el("span", {}, weeks === 1 ? "week" : "weeks")),
        el("div", {}, el("b", {}, fmtShort(target)), el("span", {}, isCouncil ? "starts" : "piles out"))));
    }
    const note = isCouncil ? next.note : next.note || (next.council ? `${next.council} council` : "");
    if (note) hero.append(el("div", { class: "note" }, note, isCouncil ? [" ", ext(next.url, "Council page")] : null));
  }
  const fmtShort = (d) => `${d.getDate()} ${MON[d.getMonth()]}`;

  function row(it, removable) {
    const d = it.kind === "spotted" ? it.start : it.start;
    const sub = [];
    if (it.src === "council") {
      sub.push(it.status === "tba" ? `Roughly ${MON[it.start.getMonth()]}–${MON[it.end.getMonth()]} ${it.end.getFullYear()}` : `${fmt(it.start)} to ${fmt(it.end)}`);
      if (it.note) sub.push(it.note);
    } else if (it.kind === "spotted") {
      sub.push(`Seen ${fmt(it.start)}${it.council ? " · " + it.council : ""}`);
      if (it.note) sub.push(it.note);
    } else {
      sub.push(`Week of ${fmt(it.start)} · out from ${fmt(it.setoutFrom)}${it.council ? " · " + it.council : ""}`);
      if (it.note) sub.push(it.note);
    }
    return el("div", { class: "row" },
      el("div", { class: "date" }, el("b", {}, String(d.getDate())), el("span", {}, MON[d.getMonth()])),
      el("div", { class: "body" },
        el("div", { class: "t" }, pill(it.phase), it.title),
        sub.map((s) => el("div", { class: "s" }, s)),
        it.src === "council" && it.url ? el("div", { class: "s" }, ext(it.url, "Find your week on the council site")) : null),
      removable ? el("button", { class: "x", type: "button", "aria-label": "Remove " + it.title, onclick: () => remove(it.id) }, "×") : null);
  }

  function renderLists(all) {
    const up = document.getElementById("upcoming");
    const live = all.filter((i) => i.phase !== "done");
    up.replaceChildren(...(live.length ? live.map((i) => row(i, i.src === "mine")) : [el("div", { class: "empty" }, "Nothing coming up.")]));

    const m = document.getElementById("mine");
    const own = all.filter((i) => i.src === "mine").sort((a, b) => (a.phase === "done") - (b.phase === "done") || a.start - b.start);
    m.replaceChildren(...(own.length ? own.map((i) => row(i, true))
      : [el("div", { class: "empty" }, "Your list is empty. When you find a suburb's collection week, or spot piles out on a street, add it above.")]));
  }

  function renderRef() {
    const rows = Object.values(COUNCILS).sort((a, b) => (a.model !== "scheduled") - (b.model !== "scheduled") || a.name.localeCompare(b.name))
      .map((c) => el("tr", {},
        el("td", {}, c.url ? ext(c.url, c.name) : c.name),
        el("td", {}, c.model === "scheduled" ? pill("soon", "Sweep") : pill("done", "Booked")),
        el("td", {}, c.how)));
    document.getElementById("ref").replaceChildren(el("table", {}, el("thead", {}, el("tr", {}, el("th", {}, "Council"), el("th", {}, "Type"), el("th", {}, "How it works"))), el("tbody", {}, rows)));
  }

  function renderLookup() {
    const q = document.getElementById("lookup").value.trim().toLowerCase();
    const out = document.getElementById("lookup-out");
    out.replaceChildren();
    if (!q) return;
    const exact = SUBURB_INDEX.get(q);
    if (!exact) {
      const matches = [...SUBURB_INDEX.values()].filter((s) => s.name.toLowerCase().startsWith(q) || s.name.toLowerCase().includes(" " + q)).slice(0, 8);
      if (!matches.length) { out.append(el("p", { class: "small muted" }, "That suburb isn't in the list yet. It covers the south-east, the Peninsula and the east.")); return; }
      out.append(el("div", { class: "sugg" }, matches.map((s) => el("button", { type: "button", onclick: () => { document.getElementById("lookup").value = s.name; renderLookup(); } }, s.name))));
      return;
    }
    if (exact.councils.length > 1) out.append(el("p", { class: "small muted" }, `${exact.name} is split between councils. Check which side your street is on.`));
    for (const cid of exact.councils) {
      const c = COUNCILS[cid];
      const t = today();
      const w = (c.windows || []).find((x) => parse(x.end) >= t);
      out.append(el("div", { class: "council" + (c.model === "booked" ? " booked" : ""), style: "margin-top:10px" },
        el("h3", {}, c.model === "scheduled" ? pill("soon", "Sweep") : pill("done", "Booked"), `${exact.name} · ${c.name} council`),
        el("p", {}, c.how),
        w ? el("p", {}, el("b", {}, w.status === "tba" ? `${w.label}: dates not out yet. ` : `${w.label}: ${w.status === "expected" ? "expected " : ""}${fmt(parse(w.start))} to ${fmt(parse(w.end))}. `), w.note) : null,
        c.rule ? el("p", { class: "muted" }, c.rule) : null,
        c.model === "booked" ? el("p", { class: "muted" }, "There's no area schedule here. Piles go out whenever someone books, so log them under Spotted piles when you see them.") : null,
        c.url ? el("p", {}, ext(c.url, c.lookup ? `${c.lookup} ↗` : "Council hard waste page ↗")) : null,
        c.model === "scheduled" ? el("button", { class: "btn ghost", type: "button", style: "margin-top:6px", onclick: () => prefill(exact.name) }, `Add ${exact.name}'s week`) : null));
    }
  }

  /* ── Add / remove / import / export ───────────────────────────────────── */
  let kind = "week";
  function setKind(k) {
    kind = k;
    document.querySelectorAll(".seg button").forEach((b) => b.classList.toggle("on", b.dataset.kind === k));
    const label = document.getElementById("f-date-wrap");
    label.firstChild.textContent = k === "week" ? "Week starts (Monday)" : "Date seen";
    document.getElementById("f-hint").textContent = k === "week"
      ? "Get the week from the council's address lookup or the flyer they mail out about 2 weeks before."
      : `For booked areas, where piles turn up whenever someone books. Stays on the list for ${SPOT_DAYS} days.`;
    if (k === "spotted") document.getElementById("f-date").value = iso(today());
  }
  function prefill(name) {
    setKind("week");
    document.getElementById("f-suburb").value = name;
    document.getElementById("add-form").scrollIntoView({ behavior: "smooth", block: "start" });
    document.getElementById("f-date").focus();
  }
  function add(ev) {
    ev.preventDefault();
    const suburb = document.getElementById("f-suburb").value.trim().slice(0, 80);
    let date = document.getElementById("f-date").value;
    const note = document.getElementById("f-note").value.trim().slice(0, 140);
    if (!suburb || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    if (kind === "week") {
      const mon = mondayOf(parse(date));
      if (iso(mon) !== date) toast(`Moved to the Monday: ${fmt(mon)}`);
      date = iso(mon);
    }
    mine.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), kind, suburb, date, note, added: iso(today()) });
    save(mine);
    ev.target.reset();
    setKind(kind);
    render();
    if (kind === "week") toast(`Added ${suburb}`);
  }
  function remove(id) {
    const gone = mine.find((e) => e.id === id);
    mine = mine.filter((e) => e.id !== id);
    save(mine); render();
    if (gone) toast(`Removed ${gone.suburb}`);
  }
  function exportList() {
    const blob = new Blob([JSON.stringify({ app: "nd-hardrubbish", version: 1, entries: mine }, null, 2)], { type: "application/json" });
    const a = el("a", { href: URL.createObjectURL(blob), download: `hard-rubbish-${iso(today())}.json` });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  function importList(file) {
    const r = new FileReader();
    r.onload = () => {
      try {
        const data = JSON.parse(r.result);
        const entries = (Array.isArray(data) ? data : data.entries || []).filter(valid);
        const have = new Set(mine.map((e) => e.id));
        const fresh = entries.filter((e) => !have.has(e.id));
        mine = mine.concat(fresh); save(mine); render();
        toast(`Imported ${fresh.length} ${fresh.length === 1 ? "entry" : "entries"}`);
      } catch (e) { toast("That file isn't a Hard Rubbish export"); }
    };
    r.readAsText(file);
  }

  let toastTimer;
  function toast(msg) {
    const t = document.getElementById("toast");
    t.textContent = msg; t.classList.add("on");
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("on"), 2400);
  }

  function render() { const all = items(); renderHero(all); renderLists(all); }

  /* ── Boot ─────────────────────────────────────────────────────────────── */
  document.getElementById("ver").textContent = "v" + APP_VERSION;
  document.getElementById("checked").textContent = CHECKED;
  document.getElementById("suburb-list").replaceChildren(...[...SUBURB_INDEX.values()].sort((a, b) => a.name.localeCompare(b.name)).map((s) => el("option", { value: s.name })));
  document.getElementById("lookup").addEventListener("input", renderLookup);
  document.getElementById("add-form").addEventListener("submit", add);
  document.querySelectorAll(".seg button").forEach((b) => b.addEventListener("click", () => setKind(b.dataset.kind)));
  document.getElementById("export").addEventListener("click", exportList);
  document.getElementById("import").addEventListener("click", () => document.getElementById("import-file").click());
  document.getElementById("import-file").addEventListener("change", (e) => { if (e.target.files[0]) importList(e.target.files[0]); e.target.value = ""; });
  window.addEventListener("storage", (e) => { if (e.key === STORE_KEY) { mine = load(); render(); } });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) render(); }); // roll the countdown over midnight
  renderRef();
  setKind("week");
  render();
})();
