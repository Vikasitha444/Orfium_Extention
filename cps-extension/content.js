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
    durationTiers: [
      { max: 3, text: "⚠️ DO NOT CLAIM SUB 3 ⚠️", bg: "#d93025", color: "#fff" },
      { max: 7, text: "⏱️ SHORT USE", bg: "#f9ab00", color: "#202124" },
    ],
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
  if (!counted) return removeBanner();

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
    !(pinEl && composedContains(found.box, pinEl)) &&Me code eke, mouse eka hover kalama,  Subcribers and Videos count eka show karana, default settings ain karaala thiyenaw. Eka aye hdala den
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
    if (!loggedNoRow) {
      loggedNoRow = true;
      console.log("[CPS] Video row header eka (Published / Total views) hoyaganna bari una");
    }
    return;
  }
  const { key, cands } = getRowInfo(row);
  if (!key || !cands.length) return;

  const rec = rowStats.get(key);
  if (!rec) {
    const a = rowAttempts.get(key) || { n: 0, t: 0 };
    if (!statsBusy && a.n < 4 && now - a.t > 3000) {
      rowAttempts.set(key, { n: a.n + 1, t: now });
      captureStats(key, cands, row);
    }
    return;
  }

  const target = cands.find((c) => c.text === rec.name);
  if (!target) return;

  let pin = document.getElementById("cps-channel-stats");
  if (!pin) {
    pin = document.createElement("div");
    pin.id = "cps-channel-stats";
  }
  const subs = parseSubs(rec.stats);
  const big = subs !== null && subs >= BIG_CHANNEL_MIN_SUBS;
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
}

// ---------- main loop ----------
function applyTweaks() {
  let durationActive = false;
  let statsActive = false;
  for (const tweak of TWEAKS) {
    if (tweak.urlIncludes && !location.href.includes(tweak.urlIncludes)) continue;
    if (tweak.hideButtonsWithText) hideButtonsByText(tweak.hideButtonsWithText);
    if (tweak.showChannelStats) {
      statsActive = true;
      showChannelStats();
    }
    if (tweak.durationTiers) {
      durationActive = true;
      updateDuration(tweak.durationTiers);
    }
  }
  if (!durationActive) removeBanner();
  if (!statsActive) removeChannelStats();
}

let timer = null;
new MutationObserver(() => {
  clearTimeout(timer);
  timer = setTimeout(applyTweaks, 150);
}).observe(document.documentElement, { childList: true, subtree: true });
setInterval(applyTweaks, 250);
applyTweaks();