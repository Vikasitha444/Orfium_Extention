// ===== CPS Dashboard Tweaks =====
// Aluth tweak ekak add karanna: TWEAKS array ekata danna, applyTweaks() eke handle karanna.

const TWEAKS = [
  {
    name: "Hide review/claim buttons",
    urlIncludes: "/claims/manual",
    //hideButtonsWithText: ["Mark as reviewed", "Claim"],
  },
  {
    name: "Sub-3s warning",
    urlIncludes: "/claims/manual",
    // Udin patan: palaveni match wena tier eka pennanawa (max = seconds, inclusive)
    // escalate: true -> me tier eka match wenakota "Mark as reviewed" hide wela, Claim + "Submit for escalate" pennanawa
    durationTiers: [
      { max: 3, text: "⚠️ DO NOT CLAIM SUB 3 ⚠️", bg: "#d93025", color: "#fff" },
      { max: 7, text: "⏱️ SHORT USE", bg: "#f9ab00", color: "#202124", escalate: true },
    ],
  },
  {
    name: "Remember timestamps",
    urlIncludes: "/claims/manual",
    persistSegments: true,
  },
  {
    name: "Auto sort: Daily engaged views",
    // Composition asset -> Sound recordings -> Linked tab eke
    urlIncludes: "/sound_recordings",
    autoSortDailyViews: true,
    topSrBadge: true,
  },
  {
    name: "Show channel subs permanently",
    urlIncludes: "/claims/manual",
    showChannelStats: true,
  },
];

// ---------- helpers ----------
function parentOf(el) {
  if (el.parentElement) return el.parentElement;
  const root = el.getRootNode && el.getRootNode();
  return root && root.host ? root.host : null; // shadow root eken eliyata
}

function* walk(root) {
  const stack = [root];
  while (stack.length) {
    const node = stack.pop();
    yield node;
    if (node.shadowRoot) stack.push(node.shadowRoot);
    const kids = node.children ? Array.from(node.children) : [];
    for (let i = kids.length - 1; i >= 0; i--) stack.push(kids[i]); // DOM order
  }
}

function isTab(el) {
  return !!el.closest(
    '[role="tab"], [role="tablist"], tp-yt-paper-tab, tp-yt-paper-tabs, ytcp-tabs'
  );
}

// ---------- tweak 1: hide buttons ----------
function hideButtonsByText(texts) {
  const wanted = texts.map((t) => t.trim().toLowerCase());
  for (const node of walk(document.body)) {
    if (!(node instanceof Element)) continue;
    const tag = node.tagName.toLowerCase();
    if (tag !== "ytcp-button" && tag !== "button") continue;
    if (isTab(node)) continue;
    const label = (node.innerText || node.textContent || "").trim().toLowerCase();
    if (!wanted.includes(label)) continue;
    const target = node.closest("ytcp-button") || node;
    target.style.setProperty("display", "none", "important");
  }
}

// ---------- tweak 2: duration tracker + warning ----------
function parseTime(str) {
  // "00:03", "0:03.5", "1:02:03", "3" -> seconds. Empty/invalid -> null
  if (!str || !str.trim()) return null;
  const parts = str.trim().split(":").map(Number);
  if (parts.some((n) => Number.isNaN(n))) return null;
  return parts.reduce((acc, n) => acc * 60 + n, 0);
}

function fieldKind(input) {
  // Input eka udata yaddi palaveni "Start time" ho "End time" label eka hamuwena thanin kind eka denawa
  const own = ((input.getAttribute("aria-label") || "") + " " + (input.placeholder || "")).toLowerCase();
  if (own.includes("start time")) return "start";
  if (own.includes("end time")) return "end";

  let el = input;
  for (let i = 0; i < 8 && el; i++) {
    el = parentOf(el);
    if (!el) break;
    const text = (el.innerText || el.textContent || "").toLowerCase();
    const hasStart = text.includes("start time");
    const hasEnd = text.includes("end time");
    if (hasStart && hasEnd) break; // godak udata giya
    if (hasStart) return "start";
    if (hasEnd) return "end";
  }
  return null;
}

let loggedMissing = false;
function findTimeInputs() {
  // Segments okkoma, DOM order eken
  const starts = [];
  const ends = [];
  let count = 0;
  for (const node of walk(document.body)) {
    if (!(node instanceof Element) || node.tagName !== "INPUT") continue;
    count++;
    const kind = fieldKind(node);
    if (kind === "start") starts.push(node);
    else if (kind === "end") ends.push(node);
  }
  if ((!starts.length || !ends.length) && !loggedMissing) {
    loggedMissing = true;
    console.log("[CPS] Start/End time inputs hoyaganna bari una. Inputs found:", count);
  }
  return { starts, ends };
}

function findAssetLabel() {
  for (const node of walk(document.body)) {
    if (
      node instanceof Element &&
      node.classList &&
      node.classList.contains("asset-select-label") &&
      (node.textContent || "").includes("Asset for claim")
    ) {
      return node;
    }
  }
  return null;
}

function getBanner() {
  let banner = document.getElementById("cps-duration-banner");
  if (!banner) {
    banner = document.createElement("span");
    banner.id = "cps-duration-banner";
    banner.style.cssText =
      "margin-left:12px;padding:3px 10px;border-radius:6px;font:700 13px Roboto,Arial,sans-serif;white-space:nowrap;";
  }
  const label = findAssetLabel();
  if (label) {
    // "Asset for claim" ekata dakunu paththe pennanna
    label.style.setProperty("display", "flex", "important");
    label.style.setProperty("align-items", "center", "important");
    if (banner.parentElement !== label) label.appendChild(banner);
  } else if (!banner.isConnected) {
    // Label eka na nam, page eka udata fixed widiyata
    banner.style.position = "fixed";
    banner.style.top = "80px";
    banner.style.right = "20px";
    banner.style.zIndex = "99999";
    document.body.appendChild(banner);
  }
  return banner;
}

function removeBanner() {
  const b = document.getElementById("cps-duration-banner");
  if (b) b.remove();
}

// ---------- Short Use: Claim button hide -> "Submit for escalate" button ----------
const ESCALATE_BTN_ID = "cps-submit-escalate";
let escalateBtn = null;
let escalateOn = false;
let durationEscalate = false; // Short use (4s-7s)
let bigChannelEscalate = false; // 3M+ subscribers channel

function findClaimButton() {
  for (const n of walk(document.body)) {
    if (n instanceof Element && n.tagName === "YTCP-BUTTON" && n.id === "create-claim") return n;
  }
  return null;
}

function buildEscalateButton() {
  const b = document.createElement("button");
  b.id = ESCALATE_BTN_ID;
  b.type = "button";
  b.textContent = "Submit for escalate";
  b.setAttribute("aria-label", "Submit for escalate");
  b.style.cssText =
    "background:#3ea6ff;color:#0f0f0f;border:none;border-radius:18px;padding:0 16px;height:36px;" +
    "font:500 14px Roboto,Arial,sans-serif;cursor:pointer;margin-left:8px;white-space:nowrap;";
  // click karama kisima de wenne na
  return b;
}

function findMarkReviewedButton() {
  for (const n of walk(document.body)) {
    if (n instanceof Element && n.tagName === "YTCP-BUTTON" && n.id === "mark-video-reviewed") return n;
  }
  return null;
}

// Short use HO 3M+ channel nam: "Mark as reviewed" hide, Claim pennanawa, + "Submit for escalate" button eka
function syncEscalate() {
  const on = durationEscalate || bigChannelEscalate;
  const claim = findClaimButton();
  const mark = findMarkReviewedButton();
  if (!on) {
    if (escalateOn || escalateBtn) {
      if (claim) claim.style.removeProperty("display");
      if (mark) mark.style.removeProperty("display");
      if (escalateBtn) {
        escalateBtn.remove();
        escalateBtn = null;
      }
    }
    escalateOn = false;
    return;
  }
  escalateOn = true;
  if (mark) mark.style.setProperty("display", "none", "important");
  if (!claim) return;
  claim.style.removeProperty("display");
  if (!escalateBtn) escalateBtn = buildEscalateButton();
  if (claim.nextElementSibling !== escalateBtn) claim.insertAdjacentElement("afterend", escalateBtn);
}

function setShortUseMode(on) {
  durationEscalate = !!on;
  syncEscalate();
}

function setBigChannelMode(on) {
  bigChannelEscalate = !!on;
  syncEscalate();
}

function updateDuration(tiers) {
  const { starts, ends } = findTimeInputs();
  const pairs = Math.min(starts.length, ends.length);

  let total = 0;
  let counted = 0;
  for (let i = 0; i < pairs; i++) {
    const s = parseTime(starts[i].value);
    const e = parseTime(ends[i].value);
    if (s === null || e === null || e < s) continue; // adu / waradi segment skip
    total += e - s;
    counted++;
  }
  if (!counted) {
    setShortUseMode(false);
    return removeBanner();
  }

  const banner = getBanner();
  const tier = tiers.find((t) => total <= t.max);
  const info = `${total.toFixed(1)}s`;

  if (tier) {
    banner.textContent = `${tier.text} (${info})`;
    banner.style.background = tier.bg;
    banner.style.color = tier.color;
  } else {
    banner.textContent = `Duration: ${info}`;
    banner.style.background = "#e6f4ea";
    banner.style.color = "#137333";
  }

  setShortUseMode(!!(tier && tier.escalate));
}


// ---------- tweak 3: channel subscribers (hover nathuwa, channel name ekata yatin) ----------
// Wada karana widiya:
// 1. Video row eka (Published / Total views thiyena header eka) hoyaganna
// 2. ee row eka athule channel name eka hoyaganna (title eka, "By:", date, views wage ewa skip karala)
// 3. Channel name ekata hover event fire karala, hover card eke subs text eka kiyawala cache karanawa
// 4. Hover card eka hide karala, channel name ekata yatin permanent pin ekak danawa
const STATS_RE = /[\d.,]+\s*[KMB]?\s*subscribers?/i;
// Me ganata wadi subscribers innawa nam channel eka wishesha karala pennanawa (3,000,000)
const BIG_CHANNEL_MIN_SUBS = 3000000;

// "9,700 subscribers" / "3.2M subscribers" / "1.25B subscribers" -> number
function parseSubs(text) {
  const m = (text || "").match(/([\d.,]+)\s*(million|billion|thousand|[KMB])?\s*subscribers?/i);
  if (!m) return null;
  let numStr = m[1];
  const suffix = (m[2] || "").toLowerCase();
  if (suffix) {
    // "3.2M": decimal point ekak, comma eka decimal wenna puluwan ("3,2M")
    numStr = numStr.includes(".") ? numStr.replace(/,/g, "") : numStr.replace(",", ".");
  } else {
    numStr = numStr.replace(/[.,]/g, ""); // "9,700" -> 9700
  }
  const n = parseFloat(numStr);
  if (Number.isNaN(n)) return null;
  const mult = { k: 1e3, thousand: 1e3, m: 1e6, million: 1e6, b: 1e9, billion: 1e9 }[suffix] || 1;
  return n * mult;
}

const PIN_BASE_CSS = "display:block;font:16px Roboto,Arial,sans-serif;margin-top:2px;white-space:nowrap;";
const PIN_NORMAL_CSS = PIN_BASE_CSS + "color:#8ab4f8;";
const PIN_BIG_CSS =
  PIN_BASE_CSS +
  "display:inline-block;color:#fff;background:#169456;font-weight:100;padding:2px 8px;border-radius:6px;";
const SKIP_TEXT_RE =
  /^(published|total views|not reviewed|reviewed|sort by|relevance|claim|takedown|\d+(\.\d+)?\s*[KMB]?|\d{1,2}:\d{2}(:\d{2})?|[A-Za-z]{3,9} \d{1,2}, \d{4})$/i;
const ENTER_EVENTS = ["pointerover", "pointerenter", "mouseover", "mouseenter", "mousemove"];
const LEAVE_EVENTS = ["pointermove", "pointerout", "pointerleave", "mouseout", "mouseleave"];

const BIG_CHANNEL_LABEL = "🚨 3M+ SUBS"; // rathu patiye text eka

const rowStats = new Map(); // row key (video title) -> { name, stats }
const rowAttempts = new Map(); // row key -> { n, t }
let statsBusy = false;
let lastGoodSig = null; // palaveni hari giya channel element eke tag+class, ilaga video ekatath eka palaveni try karanna
let loggedNoRow = false;
let lastStatsRun = 0;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const norm = (s) => (s || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
const cleanText = (el) => (el.textContent || "").replace(/\s+/g, " ").trim();
const isVisible = (el) => {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
};
const sigOf = (el) => el.tagName + "." + (typeof el.className === "string" ? el.className : "");

function composedContains(root, node) {
  let el = node;
  while (el) {
    if (el === root) return true;
    el = parentOf(el);
  }
  return false;
}

// Row header eka: "Published" + "Total views" dekama thiyena, height eka podi (<140px) wadi ma ancestor eka
function findRowHeader() {
  let pub = null;
  let views = null;
  for (const n of walk(document.body)) {
    if (!(n instanceof Element) || n.children.length) continue;
    const t = cleanText(n);
    if (!pub && t === "Published" && isVisible(n)) pub = n;
    else if (!views && t === "Total views" && isVisible(n)) views = n;
    if (pub && views) break;
  }
  if (!pub) return null;
  let row = null;
  let el = pub;
  for (let i = 0; i < 12; i++) {
    el = parentOf(el);
    if (!el || !(el instanceof Element)) break;
    if (el.getBoundingClientRect().height > 140) break;
    if (!views || composedContains(el, views)) row = el;
  }
  return row;
}

// Row eke thiyena text leaf okkoma + channel name candidates (rank karala)
function getRowInfo(row) {
  const leaves = [];
  for (const n of walk(row)) {
    if (!(n instanceof Element) || n.children.length) continue;
    if (n.closest("#cps-channel-stats")) continue;
    const text = cleanText(n);
    if (!text || !isVisible(n)) continue;
    leaves.push({ el: n, text, rect: n.getBoundingClientRect() });
  }
  if (!leaves.length) return { key: "", cands: [] };

  const title = leaves.reduce((a, b) => (b.text.length > a.text.length ? b : a));
  const cands = leaves.filter(
    (l) =>
      l !== title &&
      l.text.length >= 2 &&
      l.text.length <= 60 &&
      !SKIP_TEXT_RE.test(l.text) &&
      !/^by\s*:/i.test(l.text) &&
      !l.el.closest("button, ytcp-button, [role=\"tab\"]")
  );
  const score = (l) => {
    let s = 0;
    if (lastGoodSig && sigOf(l.el) === lastGoodSig) s -= 100;
    if (l.el.closest('a[href*="/channel/"], a[href*="/@"]')) s -= 20;
    if (l.rect.top >= title.rect.bottom - 4) s -= 10; // title ekata yatin
    if (l.rect.left < title.rect.left + 40) s -= 5; // title ekath ekka align
    return s;
  };
  cands.sort((a, b) => score(a) - score(b) || a.rect.top - b.rect.top);
  return { key: title.text, cands };
}

function fireHover(el, types) {
  const r = el.getBoundingClientRect();
  const x = r.left + r.width / 2;
  const y = r.top + r.height / 2;
  for (const t of types) {
    const Ctor = t.startsWith("pointer") && window.PointerEvent ? PointerEvent : MouseEvent;
    el.dispatchEvent(
      new Ctor(t, { bubbles: true, cancelable: true, composed: true, view: window, clientX: x, clientY: y })
    );
  }
}

// Hover card eka hoyaganna: "N subscribers" thiyena, channel name ekath ekkama thiyena box ekak
// "N subscribers" text thiyena elements okkoma (hover card eka pennanna kalin / passe compare karanna)
function listStatsNodes() {
  const out = [];
  for (const node of walk(document.body)) {
    if (!(node instanceof Element) || node.closest("#cps-channel-stats")) continue;
    const text = (node.innerText || "").replace(/\s+/g, " ").trim();
    if (text && text.length <= 120 && STATS_RE.test(text)) out.push({ node, text });
  }
  return out;
}

// Hover card eka hoyaganna. Card eka kiyanne: stats text eka thiyena, hover karapu channel element eka NOTHIYENA
// ancestor ekak. (Channel name eka thiyena container eka hide wenna beri wenna meka thamai.)
// Card eke channel name eka thiyenawa nam eka validate karanawa; nathnam hover karanakota aluthen aapu node ekak widiyata ganna.
function findCardFor(name, hoverEl, baseline) {
  const needle = norm(name);
  let best = null;
  for (const { node, text } of listStatsNodes()) {
    if (composedContains(node, hoverEl)) continue; // channel element eka athule nam skip
    if (best && text.length >= best.text.length) continue;

    // card box eka: hoverEl eka nathi udama ancestor eka (levels 6k wethath)
    let box = node;
    let top = node;
    let hasName = false;
    for (let i = 0; i < 6 && box; i++) {
      if (composedContains(box, hoverEl)) break;
      top = box;
      if (norm(box.innerText || box.textContent || "").includes(needle)) hasName = true;
      box = parentOf(box);
    }
    const isNew = baseline && !baseline.has(node);
    if (!hasName && !isNew) continue;
    best = { node, box: top, text };
  }
  if (!best) return null;
  // "9,700 subscribers" witharak wage nam, parent eken videos count ekath ganna
  let stats = best.text;
  const parent = parentOf(best.node);
  if (parent instanceof Element && !composedContains(parent, hoverEl)) {
    let ptxt = (parent.innerText || "").replace(/\s+/g, " ").trim();
    const idx = ptxt.toLowerCase().indexOf(name.toLowerCase());
    if (idx !== -1) ptxt = (ptxt.slice(0, idx) + ptxt.slice(idx + name.length)).trim();
    if (ptxt && ptxt.length <= 60 && STATS_RE.test(ptxt)) stats = ptxt;
  }
  return { node: best.node, box: best.box, text: stats };
}

async function captureStats(key, cands, row) {
  statsBusy = true;
  const tried = [];
  try {
    for (const c of cands.slice(0, 6)) {
      tried.push(c.text);
      const baseline = new Set(listStatsNodes().map((x) => x.node));
      let found = findCardFor(c.text, c.el, null);
      if (!found) {
        fireHover(c.el, ENTER_EVENTS);
        for (let i = 0; i < 12 && !found; i++) {
          await sleep(100);
          found = findCardFor(c.text, c.el, baseline);
        }
      }
      if (found) {
        // Flicker nowenna capture karana welawata witharak card eka hide karanawa
        const pinEl = document.getElementById("cps-channel-stats");
        const safe =
          !composedContains(found.box, c.el) &&
          !composedContains(found.box, row) &&
          !(pinEl && composedContains(found.box, pinEl)) &&
          found.box !== document.body &&
          found.box !== document.documentElement;
        if (safe) {
          found.box.style.setProperty("visibility", "hidden", "important");
          found.box.style.setProperty("pointer-events", "none", "important");
        }
        fireHover(c.el, LEAVE_EVENTS);

        // Card eka close wela iwara unata passe hide ain karala, normal hover aye wada karanna haduwa
        if (safe) {
          const box = found.box;
          setTimeout(() => {
            box.style.removeProperty("visibility");
            box.style.removeProperty("pointer-events");
          }, 500);
        }

        rowStats.set(key, { name: c.text, stats: found.text.replace(/\s+/g, " ") });
        lastGoodSig = sigOf(c.el);
        console.log("[CPS] Channel stats:", c.text, "->", found.text, safe ? "(card hidden temporarily)" : "(card not hidden)");
        return;
      }
      fireHover(c.el, LEAVE_EVENTS);
    }
    console.log("[CPS] Subscriber hover card eka hoyaganna bari una. Try karapu elements:", tried);
  } finally {
    statsBusy = false;
  }
}

function showChannelStats() {
  const now = Date.now();
  if (now - lastStatsRun < 400) return;
  lastStatsRun = now;

  const row = findRowHeader();
  if (!row) {
    setBigChannelMode(false);
    if (!loggedNoRow) {
      loggedNoRow = true;
      console.log("[CPS] Video row header eka (Published / Total views) hoyaganna bari una");
    }
    return;
  }
  const { key, cands } = getRowInfo(row);
  if (!key || !cands.length) {
    setBigChannelMode(false);
    return;
  }

  const rec = rowStats.get(key);
  if (!rec) {
    setBigChannelMode(false);
    const a = rowAttempts.get(key) || { n: 0, t: 0 };
    if (!statsBusy && a.n < 4 && now - a.t > 3000) {
      rowAttempts.set(key, { n: a.n + 1, t: now });
      captureStats(key, cands, row);
    }
    return;
  }

  const target = cands.find((c) => c.text === rec.name);
  if (!target) {
    setBigChannelMode(false);
    return;
  }

  let pin = document.getElementById("cps-channel-stats");
  if (!pin) {
    pin = document.createElement("div");
    pin.id = "cps-channel-stats";
  }
  const subs = parseSubs(rec.stats);
  const big = subs !== null && subs >= BIG_CHANNEL_MIN_SUBS;
  setBigChannelMode(big); // 3M+ nam Claim hide + Submit for escalate
  const text = big ? `${BIG_CHANNEL_LABEL} :${rec.stats}` : rec.stats;
  if (pin.textContent !== text) pin.textContent = text;
  const mode = big ? "big" : "normal";
  if (pin.dataset.mode !== mode) {
    pin.dataset.mode = mode;
    pin.style.cssText = big ? PIN_BIG_CSS : PIN_NORMAL_CSS;
  }
  if (pin.previousElementSibling !== target.el) target.el.insertAdjacentElement("afterend", pin);
}

function removeChannelStats() {
  const p = document.getElementById("cps-channel-stats");
  if (p) p.remove();
  setBigChannelMode(false);
}

// ---------- tweak 4: timestamps save / restore (tab close / refresh wenakota ain wenne nathi wenna) ----------
// Wada karana widiya:
// 1. Page eke "Video ID" eka hoyaganna, e video ekata kiyala timestamps (start/end okkoma segments) chrome.storage.local eke save karanawa
// 2. Tab eka close karala / refresh karala aye aapu gaman, ee video ekatama save wela thiyena timestamps tika aye fill karanawa
//    (segments wadi nam "Add additional segment" click karala rows hadanawa)
// 3. Restore wela iwara wenakam kisima save ekak karanne na (default/empty values walin save eka overwrite wenna epa)
// 4. "Your claims: N" (N > 0) nam e video eka claim karala iwarai, so save eka ain karanawa
const SEG_STORE_KEY = "cps_saved_segments";
const SEG_TTL_MS = 48 * 60 * 60 * 1000; // 48 hours passe save eka auto ain wenawa

const seg = {
  videoId: null,
  loading: false,
  saved: null, // [{s, e}, ...] ho null
  settled: false, // true wunata passe witharai save karanne
  touched: false, // user (isTrusted) input ekak gahuwa nam
  skip: false, // already claimed
  failed: false,
  startedAt: 0,
  lastAdd: 0,
  matchedAt: 0,
  applies: 0,
  lastSig: "",
  prevRows: null, // aitha tick eke rows (delete detect karanna)
  deleted: [], // delete wuna segments [{s,e}] (undo karanna)
  dirtyDel: false,
  undoPending: null,
  doneUntil: 0, // "restored" badge eka pennana welawa
  active: false,
};

// User ma type karapu input events witharak (script eken dispatch karana ewa isTrusted=false)
document.addEventListener(
  "input",
  (e) => {
    if (!e.isTrusted) return;
    const first = e.composedPath ? e.composedPath()[0] : e.target;
    if (first instanceof HTMLInputElement) seg.touched = true;
  },
  true
);

async function segLoadAll() {
  try {
    const r = await chrome.storage.local.get(SEG_STORE_KEY);
    return r[SEG_STORE_KEY] || {};
  } catch (err) {
    return {}; // extension reload wela context invalid unoth
  }
}

async function segWrite(videoId, rows, del) {
  try {
    const all = await segLoadAll();
    const now = Date.now();
    for (const k of Object.keys(all)) if (now - (all[k].t || 0) > SEG_TTL_MS) delete all[k];
    const dels = del || [];
    if ((rows && rows.length) || dels.length) all[videoId] = { segs: rows || [], del: dels, t: now };
    else delete all[videoId];
    await chrome.storage.local.set({ [SEG_STORE_KEY]: all });
  } catch (err) {
    /* ignore */
  }
}

// Page eken Video ID + "Your claims: N" hoyaganna (1s ekakata parak witharai walk karanne)
// "Video ID" label eka ekak, id eka child element ekak wela thiyenna puluwan nisa element eke OWN text eka balanawa
function ownText(el) {
  let t = "";
  for (const c of el.childNodes) if (c.nodeType === 3) t += c.nodeValue;
  return t.replace(/\s+/g, " ").trim();
}

let pageInfoCache = { t: 0, videoId: null, yourClaims: null };
function scanPageInfo() {
  const now = Date.now();
  if (now - pageInfoCache.t < 1000) return pageInfoCache;
  let videoId = null;
  let imgId = null;
  let yourClaims = null;
  for (const n of walk(document.body)) {
    if (!(n instanceof Element)) continue;
    if (!imgId && n.tagName === "IMG") {
      const m = (n.src || "").match(/\/vi(?:_webp)?\/([A-Za-z0-9_-]{11})\//);
      if (m) imgId = m[1];
    }
    const own = ownText(n);
    if (!own || own.length > 40) continue;
    if (!videoId && /video id/i.test(own)) {
      for (const holder of [cleanText(n), parentOf(n) ? cleanText(parentOf(n)) : ""]) {
        const m = holder.match(/video id\s*:?\s*([A-Za-z0-9_-]{11})\b/i);
        if (m) {
          videoId = m[1];
          break;
        }
      }
    }
    if (yourClaims === null && /^your claims/i.test(own)) {
      for (const holder of [cleanText(n), parentOf(n) ? cleanText(parentOf(n)) : ""]) {
        const m = holder.match(/your claims:?\s*(\d+)/i);
        if (m) {
          yourClaims = parseInt(m[1], 10);
          break;
        }
      }
    }
  }
  if (!videoId) {
    const u = location.href.match(/(?:video_id=|\/video\/)([A-Za-z0-9_-]{11})/);
    videoId = (u && u[1]) || imgId || null;
  }
  if (!videoId && !scanPageInfo.warned) {
    scanPageInfo.warned = true;
    console.log("[CPS] Video ID eka hoyaganna bari una (timestamps save/restore wada na)");
  }
  pageInfoCache = { t: now, videoId, yourClaims };
  return pageInfoCache;
}

function findAddSegmentButton() {
  for (const node of walk(document.body)) {
    if (!(node instanceof Element)) continue;
    const tag = node.tagName.toLowerCase();
    if (tag !== "ytcp-button" && tag !== "button") continue;
    const label = (node.innerText || node.textContent || "").trim().toLowerCase();
    if (label === "add additional segment") return node;
  }
  return null;
}

function setFieldValue(input, value) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
  input.focus();
  setter.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
  input.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
  input.blur();
}

// saved value eka "" nam / parse wenne nathnam restore karanna ona na kiyala hithanawa (match wela kiyala)
function sameTime(current, saved) {
  if (!saved || !saved.trim()) return true;
  const b = parseTime(saved);
  if (b === null) return true;
  return parseTime(current) === b;
}

function collectRows(starts, ends) {
  const pairs = Math.min(starts.length, ends.length);
  const rows = [];
  for (let i = 0; i < pairs; i++) rows.push({ s: starts[i].value || "", e: ends[i].value || "" });
  return rows;
}

function restoreStep(starts, ends, now) {
  if (!seg.startedAt) seg.startedAt = now;
  if (now - seg.startedAt > 20000) {
    if (!seg.failed) {
      seg.failed = true;
      console.log("[CPS] Timestamps restore karanna bari una (20s). Save eka thiyenawa, user type karanakam overwrite karanne na.");
    }
    return;
  }
  const pairs = Math.min(starts.length, ends.length);
  const need = seg.saved.length;

  // Thiyena rows palaweni fill karanawa (Add button eka enable wenna kalin)
  let allMatch = true;
  for (let i = 0; i < Math.min(pairs, need); i++) {
    const sv = seg.saved[i];
    if (!sameTime(starts[i].value, sv.s) || !sameTime(ends[i].value, sv.e)) {
      allMatch = false;
      if (seg.applies < 40) {
        seg.applies++;
        if (sv.s && !sameTime(starts[i].value, sv.s)) setFieldValue(starts[i], sv.s);
        if (sv.e && !sameTime(ends[i].value, sv.e)) setFieldValue(ends[i], sv.e);
      }
    }
  }

  // Segments adu nam aluth row ekak add karanawa
  if (pairs < need) {
    seg.matchedAt = 0;
    if (now - seg.lastAdd > 800) {
      const btn = findAddSegmentButton();
      if (btn) {
        btn.click();
        seg.lastAdd = now;
      }
    }
    return;
  }

  if (!allMatch) {
    seg.matchedAt = 0;
    return;
  }
  // Okkoma match wela, 2.5s thiyala page eka eka reset karanne nathnam restore iwarai
  if (!seg.matchedAt) seg.matchedAt = now;
  if (now - seg.matchedAt > 2500) {
    seg.settled = true;
    seg.lastSig = JSON.stringify(collectRows(starts, ends));
    seg.prevRows = collectRows(starts, ends);
    seg.doneUntil = Date.now() + 2500;
    console.log("[CPS] Timestamps restore una:", seg.saved);
  }
}

function resetSeg(videoId) {
  seg.videoId = videoId;
  seg.loading = true;
  seg.saved = null;
  seg.settled = false;
  seg.touched = false;
  seg.skip = false;
  seg.failed = false;
  seg.startedAt = 0;
  seg.lastAdd = 0;
  seg.matchedAt = 0;
  seg.applies = 0;
  seg.lastSig = "";
  seg.prevRows = null;
  seg.deleted = [];
  seg.dirtyDel = false;
  seg.undoPending = null;
  seg.doneUntil = 0;
  segLoadAll().then((all) => {
    if (seg.videoId !== videoId) return; // ehemam wena video ekakata gihin
    const rec = all[videoId];
    seg.saved = rec && Array.isArray(rec.segs) && rec.segs.length ? rec.segs : null;
    seg.deleted = rec && Array.isArray(rec.del) ? rec.del : [];
    seg.loading = false;
    console.log("[CPS] Video:", videoId, "| save wela thiyena timestamps:", seg.saved);
  });
}

// ---------- Undo delete ----------
function diffRemoved(prev, cur) {
  const counts = {};
  for (const r of cur) counts[r.s + "|" + r.e] = (counts[r.s + "|" + r.e] || 0) + 1;
  const removed = [];
  for (const r of prev) {
    const k = r.s + "|" + r.e;
    if (counts[k] > 0) counts[k]--;
    else removed.push(r);
  }
  return removed;
}

function undoDelete() {
  if (!seg.deleted.length || seg.undoPending) return;
  const item = seg.deleted.pop();
  seg.undoPending = { item, startCount: null, target: undefined, startedAt: Date.now(), lastAdd: 0 };
  updateUndoButton();
}

function handleUndo(starts, ends) {
  const u = seg.undoPending;
  const now = Date.now();
  const pairs = Math.min(starts.length, ends.length);
  if (now - u.startedAt > 10000) {
    seg.deleted.push(u.item); // bari una, aye list ekata danawa
    seg.undoPending = null;
    seg.dirtyDel = true;
    console.log("[CPS] Undo karanna bari una");
    updateUndoButton();
    return;
  }
  if (u.startCount === null && u.target === undefined) {
    // End eka empty row ekak thiyenawa nam eka use karanawa, nathnam aluth row ekak add karanawa
    for (let i = 0; i < pairs; i++) {
      if (!ends[i].value.trim()) {
        u.target = i;
        break;
      }
    }
    if (u.target === undefined) u.startCount = pairs;
  }
  if (u.target === undefined && pairs > u.startCount) u.target = pairs - 1;
  if (u.target === undefined) {
    if (now - u.lastAdd > 800) {
      const btn = findAddSegmentButton();
      if (btn) {
        btn.click();
        u.lastAdd = now;
      }
    }
    return;
  }
  const i = u.target;
  if (!starts[i] || !ends[i]) return;
  if (!sameTime(starts[i].value, u.item.s)) setFieldValue(starts[i], u.item.s);
  if (!sameTime(ends[i].value, u.item.e)) setFieldValue(ends[i], u.item.e);
  if (sameTime(starts[i].value, u.item.s) && sameTime(ends[i].value, u.item.e)) {
    console.log("[CPS] Undo una:", u.item);
    seg.undoPending = null;
    seg.prevRows = null;
    seg.lastSig = "";
    seg.dirtyDel = true;
    updateUndoButton();
  }
}

function updateUndoButton() {
  let b = document.getElementById("cps-undo-btn");
  const n = seg.deleted.length;
  if (!n) {
    if (b) b.style.display = "none";
    return;
  }
  if (!b) {
    b = document.createElement("button");
    b.id = "cps-undo-btn";
    b.style.cssText =
      "position:fixed;left:16px;bottom:16px;z-index:2147483647;padding:8px 14px;border:1px solid #3ea6ff;border-radius:18px;background:#212121;color:#3ea6ff;font:500 13px Roboto,Arial,sans-serif;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.5)";
    b.addEventListener("click", undoDelete);
    document.body.appendChild(b);
  }
  const last = seg.deleted[seg.deleted.length - 1];
  b.textContent = "\u21B6 Undo delete (" + n + ") \u2022 " + last.s + " \u2013 " + last.e + "  [Alt+Z]";
  b.style.display = "block";
}

document.addEventListener(
  "keydown",
  (e) => {
    if (e.altKey && !e.ctrlKey && !e.shiftKey && e.key.toLowerCase() === "z" && seg.deleted.length) {
      e.preventDefault();
      undoDelete();
    }
  },
  true
);

function persistSegmentsInner() {
  const info = scanPageInfo();
  seg.active = !!info.videoId;
  if (!info.videoId) {
    const b = document.getElementById("cps-undo-btn");
    if (b) b.style.display = "none";
    return;
  }
  if (info.videoId !== seg.videoId) resetSeg(info.videoId);
  if (seg.loading || seg.skip) return;

  // Already claimed nam save eka ain karanawa
  if (info.yourClaims > 0) {
    seg.skip = true;
    if (seg.saved || seg.deleted.length) segWrite(seg.videoId, null, []);
    seg.saved = null;
    seg.deleted = [];
    updateUndoButton();
    return;
  }

  const { starts, ends } = findTimeInputs();
  if (!Math.min(starts.length, ends.length)) return;

  if (!seg.settled) {
    if (!seg.saved || seg.touched) seg.settled = true;
    else {
      restoreStep(starts, ends, Date.now());
      return;
    }
  }

  updateUndoButton();
  if (seg.undoPending) {
    handleUndo(starts, ends);
    return;
  }

  const rows = collectRows(starts, ends);

  // Row ekak delete wuna da kiyala balanawa
  if (seg.prevRows && rows.length < seg.prevRows.length) {
    const removed = diffRemoved(seg.prevRows, rows).filter((r) => r.e.trim() !== "");
    if (removed.length) {
      seg.deleted.push(...removed);
      if (seg.deleted.length > 10) seg.deleted.splice(0, seg.deleted.length - 10);
      seg.dirtyDel = true;
      console.log("[CPS] Delete una:", removed);
      updateUndoButton();
    }
  }
  seg.prevRows = rows;

  const sig = JSON.stringify(rows);
  if (sig === seg.lastSig && !seg.dirtyDel) return;
  seg.lastSig = sig;
  seg.dirtyDel = false;
  const meaningful = rows.some((r) => r.e.trim() !== "");
  console.log("[CPS] Timestamps save kala:", seg.videoId, meaningful ? rows : "(empty)");
  segWrite(seg.videoId, meaningful ? rows : null, seg.deleted);
}

// ---------- Restore status badge (loading indicator) ----------
function showStatus(kind, text) {
  let b = document.getElementById("cps-status-badge");
  if (!kind) {
    if (b) b.style.display = "none";
    return;
  }
  if (!document.getElementById("cps-status-style")) {
    const st = document.createElement("style");
    st.id = "cps-status-style";
    st.textContent =
      "@keyframes cps-spin{to{transform:rotate(360deg)}}" +
      "#cps-status-badge .cps-spin{display:inline-block;width:12px;height:12px;margin-right:8px;border:2px solid #3ea6ff;border-top-color:transparent;border-radius:50%;animation:cps-spin .8s linear infinite;vertical-align:-2px}";
    document.head.appendChild(st);
  }
  if (!b) {
    b = document.createElement("div");
    b.id = "cps-status-badge";
    b.style.cssText =
      "position:fixed;top:72px;left:50%;transform:translateX(-50%);z-index:2147483647;padding:8px 16px;border-radius:18px;background:#212121;font:500 13px Roboto,Arial,sans-serif;box-shadow:0 2px 8px rgba(0,0,0,.5);pointer-events:none";
    document.body.appendChild(b);
  }
  const colors = { restoring: "#3ea6ff", done: "#4caf50", failed: "#ffb300" };
  const html = (kind === "restoring" ? '<span class="cps-spin"></span>' : "") + text;
  b.style.color = colors[kind];
  b.style.border = "1px solid " + colors[kind];
  if (b.dataset.html !== html) {
    b.innerHTML = html;
    b.dataset.html = html;
  }
  b.style.display = "block";
}

function refreshStatus() {
  if (!seg.active || seg.skip) return showStatus(null);
  if (seg.saved && !seg.settled && !seg.failed && !seg.loading) {
    return showStatus("restoring", "Restoring timestamps (" + seg.saved.length + ")...");
  }
  if (seg.failed && !seg.settled) {
    return showStatus("failed", "\u26A0 Timestamps restore karanna bari una");
  }
  if (Date.now() < seg.doneUntil) return showStatus("done", "\u2713 Timestamps restored");
  showStatus(null);
}

function persistSegments() {
  persistSegmentsInner();
  refreshStatus();
}

// ---------- tweak 5: Sound recordings table eka "Daily engaged views" walin auto sort (descending) ----------
// Wada karana widiya:
// 1. Page eke (shadow DOM ekath ekka) "Daily engaged views" header eka hoyaganna
// 2. Eka already sorted (descending) nam kisima karanne na
// 3. Nathnam header eka click karanawa (page ekakata parak). Detect karanna bari nam (aria-sort naththam) click 1k witharai
const SORT_LABEL = "daily engaged views";
const autoSort = { key: "", done: false, attempts: 0, lastClick: 0, startedAt: 0 };

function findSortHeader() {
  for (const n of walk(document.body)) {
    if (!(n instanceof Element) || n.children.length) continue;
    if (cleanText(n).toLowerCase() !== SORT_LABEL || !isVisible(n)) continue;
    // aria-sort / sorted attribute thiyena ancestor eka hoyanawa
    let el = n;
    let holder = null;
    for (let i = 0; i < 6 && el; i++) {
      if (el.hasAttribute && (el.hasAttribute("aria-sort") || el.hasAttribute("sorted"))) {
        holder = el;
        break;
      }
      el = parentOf(el);
    }
    return { leaf: n, holder };
  }
  return null;
}

function sortStateOf(h) {
  if (h.holder && h.holder.hasAttribute("aria-sort")) {
    const v = (h.holder.getAttribute("aria-sort") || "").toLowerCase();
    return { known: true, sorted: v === "descending" || v === "ascending", dir: v };
  }
  if (h.holder && h.holder.hasAttribute("sorted")) {
    const dir = (h.holder.getAttribute("sort-direction") || h.holder.getAttribute("sort-order") || "descending").toLowerCase();
    return { known: true, sorted: h.holder.getAttribute("sorted") !== "false", dir };
  }
  // Fallback: sorted column eke header text eka bold (screenshot eke wage)
  const w = parseInt(getComputedStyle(h.leaf).fontWeight, 10) || 400;
  return { known: false, sorted: w >= 600, dir: "descending" };
}

function autoSortDailyViews() {
  const key = location.pathname;
  const now = Date.now();
  if (autoSort.key !== key) {
    Object.assign(autoSort, { key, done: false, attempts: 0, lastClick: 0, startedAt: now });
  }
  if (autoSort.done) return;
  if (now - autoSort.startedAt > 30000) {
    autoSort.done = true; // 30s ekak athule header eka hambune na
    console.log("[CPS] Daily engaged views header eka hoyaganna bari una");
    return;
  }
  const h = findSortHeader();
  if (!h) return; // table eka load wenakam balan inna
  if (now - autoSort.lastClick < 1500) return; // click ekakata passe sort wenna welawa denna

  const st = sortStateOf(h);
  if (st.sorted && st.dir !== "ascending") {
    autoSort.done = true;
    console.log("[CPS] Daily engaged views sorted (descending)");
    return;
  }
  const maxClicks = st.known ? 3 : 1; // state eka detect karanna bari nam, toggle wenna epa
  if (autoSort.attempts >= maxClicks) {
    autoSort.done = true;
    return;
  }
  autoSort.attempts++;
  autoSort.lastClick = now;
  // Click handler eka thiyenne header eke <button class="header-name"> ekata (div eka click kale wada na)
  const target =
    h.leaf.closest("button") ||
    (h.holder && h.holder.querySelector("button.header-name, button")) ||
    h.leaf;
  target.click();
  console.log("[CPS] Daily engaged views click kala (attempt " + autoSort.attempts + ")");
}

// ---------- tweak 6: "Top SR" badge (Daily engaged views descending nam, palaveni row eke title ekata yatin) ----------
function removeTopSr() {
  document.querySelectorAll("#cps-top-sr").forEach((b) => b.remove());
}

function markTopSR() {
  // Click karala sort wenakam inna (palaveni row eka wena wenna puluwan)
  if (Date.now() - autoSort.lastClick < 1500) return;
  const h = findSortHeader();
  if (!h) return removeTopSr();
  const st = sortStateOf(h);
  if (!st.sorted || st.dir === "ascending") return removeTopSr(); // descending nam witharai "Top"

  // Table eke udama (visible) row eka
  let top = null;
  let topY = Infinity;
  for (const n of walk(document.body)) {
    if (!(n instanceof Element) || n.tagName !== "YTCMS-ASSET-ROW") continue;
    const r = n.getBoundingClientRect();
    if (r.width > 0 && r.height > 0 && r.top < topY) {
      top = n;
      topY = r.top;
    }
  }
  if (!top) return removeTopSr();

  let title = null;
  for (const n of walk(top)) {
    if (n instanceof Element && n.classList && n.classList.contains("asset-title-link")) {
      title = n;
      break;
    }
  }
  if (!title) return removeTopSr();

  let badge = document.getElementById("cps-top-sr");
  if (!badge) {
    badge = document.createElement("span");
    badge.id = "cps-top-sr";
    badge.textContent = "Top SR";
    badge.style.cssText =
      "display:inline-block;flex:none;margin-left:8px;padding:1px 8px;border-radius:10px;background:#f9ab00;color:#202124;font:700 11px Roboto,Arial,sans-serif;white-space:nowrap;vertical-align:middle;";
  }
  if (title.nextElementSibling !== badge) title.insertAdjacentElement("afterend", badge);
}

// ---------- main loop ----------
function applyTweaks() {
  let durationActive = false;
  let statsActive = false;
  let topSrActive = false;
  for (const tweak of TWEAKS) {
    if (tweak.urlIncludes && !location.href.includes(tweak.urlIncludes)) continue;
    if (tweak.hideButtonsWithText) hideButtonsByText(tweak.hideButtonsWithText);
    if (tweak.showChannelStats) {
      statsActive = true;
      showChannelStats();
    }
    if (tweak.persistSegments) persistSegments();
    if (tweak.autoSortDailyViews) autoSortDailyViews();
    if (tweak.topSrBadge) {
      topSrActive = true;
      markTopSR();
    }
    if (tweak.durationTiers) {
      durationActive = true;
      updateDuration(tweak.durationTiers);
    }
  }
  if (!durationActive) {
    removeBanner();
    setShortUseMode(false);
  }
  if (!statsActive) removeChannelStats();
  if (!topSrActive) removeTopSr();
}

let timer = null;
new MutationObserver(() => {
  clearTimeout(timer);
  timer = setTimeout(applyTweaks, 150);
}).observe(document.documentElement, { childList: true, subtree: true });
setInterval(applyTweaks, 250);
applyTweaks();