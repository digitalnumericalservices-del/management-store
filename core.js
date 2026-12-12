/* الكود المشترك بين index.html و qr.html */
const SHEET_CSV_URL = "https://docs.google.com/spreadsheets/d/e/2PACX-1vTF7_WrX0EoqA5abmK3LPu5q_RQEtwTaTXdNM1MkQUhaPA5D_BkyHjVXI7bVp7EilHISwTj5Cz3eqJZ/pub?gid=0&single=true&output=csv";

/* رابط CSV مستقل لكل زبون (اتركه فارغاً لاستخدام الرابط العام أو JSON الاحتياطي) */
const CLIENT_CSV_URLS = {
  cafe_atlas: "https://docs.google.com/spreadsheets/d/e/2PACX-1vTZ8wgpwXBa3lgZII5Sndc20KFAtQk5M9iBlRDNO_SB6aqkngm7Xfy2zmnEaUylqw/pub?gid=1462003819&single=true&output=csv",
  house_burger: "https://docs.google.com/spreadsheets/d/2PACX-1vQHAeWMgkhTPduRJMcjkC2_XMag_rwN_lmkW5yJkYOkOd9SCfYABUypiRRpo7PqQA/export?format=csv&gid=0",
  ak_kitchen: "https://docs.google.com/spreadsheets/d/e/2PACX-1vTu7S5OpsjpwTvxMEV1aZf58WhWx6sc6L0dElt7AQ0WBFCsIQ0M6-jkmjIaSufctA/pub?gid=1457972063&single=true&output=csv",
  papa_zain: "https://docs.google.com/spreadsheets/d/1pG8DJqpFxUjSWO51SP03UaixdK3IgGV5JJXBPF7vkSI/export?format=csv&gid=0",
  napoli_woodfire: "",
  al_sham_grills: "",
  sakura_sushi: "https://docs.google.com/spreadsheets/d/e/2PACX-1vRgyyVJJyh1TslNt-YOfwu4WP6iDPNlErlwi2Cf2Ityx3AR0Q-_E5suy1-qV5F1Qw/pub?gid=1758582182&single=true&output=csv",
  matcha_and_brew: ""
};

const FALLBACK_JSON = "menus.json";
const CLIENT_JSON_DIR = "menus/json";
const FETCH_TIMEOUT_MS = 8000;
const CACHE_PREFIX = "menu_csv_cache_v3_";

function safeGet(key) { try { return localStorage.getItem(key); } catch { return null; } }
function safeSet(key, v) { try { localStorage.setItem(key, v); } catch { /* ignore */ } }

function getTargetClientId() {
  const params = new URLSearchParams(location.search);
  return (params.get("id") || "").trim();
}

function getCsvUrlForClient(clientId) {
  if (clientId && CLIENT_CSV_URLS[clientId] && /^https?:\/\//i.test(CLIENT_CSV_URLS[clientId].trim())) {
    return CLIENT_CSV_URLS[clientId].trim();
  }
  return SHEET_CSV_URL;
}

function normalize(s) {
  return (s || "").toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f\u064b-\u065f\u0670\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").trim();
}

function parseCSV(text) {
  text = text.replace(/^\uFEFF/, "");
  const rows = [];
  let row = [], cell = "", inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i], next = text[i + 1];
    if (ch === '"' && inQuotes && next === '"') { cell += '"'; i++; }
    else if (ch === '"') { inQuotes = !inQuotes; }
    else if (ch === "," && !inQuotes) { row.push(cell.trim()); cell = ""; }
    else if ((ch === "\n" || ch === "\r") && !inQuotes) {
      if (ch === "\r" && next === "\n") i++;
      row.push(cell.trim()); rows.push(row); row = []; cell = "";
    } else { cell += ch; }
  }
  if (cell.length > 0 || row.length > 0) { row.push(cell.trim()); rows.push(row); }
  return rows.filter(r => r.some(c => c !== ""));
}

function csvToRecords(csvText) {
  const rows = parseCSV(csvText);
  if (rows.length < 2) throw new Error("empty sheet");
  const headers = rows[0].map(h => h.trim());
  return rows.slice(1).map(r => {
    const o = {};
    headers.forEach((h, i) => { o[h] = (r[i] || "").trim(); });
    return o;
  });
}

function pickLangField(val, langKey = "ar") {
  if (val && typeof val === "object") {
    return String(val[langKey] ?? val.ar ?? Object.values(val)[0] ?? "").trim();
  }
  return String(val ?? "").trim();
}

function shopObjectToRecords(id, shop) {
  const out = [];
  const langs = ["ar", "en", "fr", "es"];

  for (const it of shop.items || []) {
    const rawShopName = shop.shop_name ?? shop.name;
    const rawItemName = it.item_name ?? it.name;

    const rec = {
      client_id: id,
      shop_name: pickLangField(rawShopName, "ar"),
      tagline: pickLangField(shop.tagline, "ar"),
      currency: pickLangField(shop.currency, "ar"),
      accent_color: shop.accent_color || "",
      whatsapp: shop.whatsapp || "",
      category: pickLangField(it.category, "ar"),
      item_name: pickLangField(rawItemName, "ar"),
      description: pickLangField(it.description, "ar"),
      portion_size: it.portion_size || "",
      price: String(it.price ?? ""),
      available: String(it.available ?? "TRUE"),
      image: it.image || (it.dish_photo_file ? `images/${it.dish_photo_file}` : ""),
    };

    for (const lg of langs) {
      if (rawShopName && typeof rawShopName === "object" && rawShopName[lg]) rec[`shop_name_${lg}`] = rawShopName[lg];
      if (shop.tagline && typeof shop.tagline === "object" && shop.tagline[lg]) rec[`tagline_${lg}`] = shop.tagline[lg];
      if (shop.currency && typeof shop.currency === "object" && shop.currency[lg]) rec[`currency_${lg}`] = shop.currency[lg];
      if (it.category && typeof it.category === "object" && it.category[lg]) rec[`category_${lg}`] = it.category[lg];
      if (rawItemName && typeof rawItemName === "object" && rawItemName[lg]) rec[`item_name_${lg}`] = rawItemName[lg];
      if (it.description && typeof it.description === "object" && it.description[lg]) rec[`description_${lg}`] = it.description[lg];
    }

    for (const k of Object.keys(shop)) {
      const m = k.match(/^(shop_name|name|tagline|currency)_([a-z]{2})$/);
      if (m) rec[(m[1] === "name" ? "shop_name" : m[1]) + "_" + m[2]] = shop[k];
    }
    for (const k of Object.keys(it)) {
      const m = k.match(/^(item_name|name|description|category)_([a-z]{2})$/);
      if (m) rec[(m[1] === "name" ? "item_name" : m[1]) + "_" + m[2]] = it[k];
    }

    out.push(rec);
  }
  return out;
}

function jsonToRecords(data) {
  if (!data || typeof data !== "object") return [];
  if (data.client_id && Array.isArray(data.items)) {
    return shopObjectToRecords(data.client_id, data);
  }
  const out = [];
  for (const [id, shop] of Object.entries(data)) {
    out.push(...shopObjectToRecords(id, shop));
  }
  return out;
}

async function fetchWithTimeout(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: ctrl.signal, cache: "no-store" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    return res;
  } finally { clearTimeout(timer); }
}

/* جلب سجلات زبون محدد أو الرابط العام */
async function loadRecords(explicitClientId = "") {
  const targetClient = (explicitClientId || getTargetClientId()).trim();
  const csvUrl = getCsvUrlForClient(targetClient);
  const cacheKey = CACHE_PREFIX + (targetClient || "default");

  try {
    const sep = csvUrl.includes("?") ? "&" : "?";
    const res = await fetchWithTimeout(csvUrl + sep + "t=" + Date.now());
    const text = await res.text();
    const records = csvToRecords(text);
    safeSet(cacheKey, text);
    return { records, fromCache: false };
  } catch (e) {
    const cached = safeGet(cacheKey);
    if (cached) {
      try { return { records: csvToRecords(cached), fromCache: true }; } catch { /* continue */ }
    }
    if (targetClient) {
      try {
        const clientRes = await fetchWithTimeout(`${CLIENT_JSON_DIR}/${encodeURIComponent(targetClient)}.json?t=${Date.now()}`);
        return { records: jsonToRecords(await clientRes.json()), fromCache: true };
      } catch { /* fallback to master menus.json */ }
    }
    const res = await fetchWithTimeout(`${FALLBACK_JSON}?t=${Date.now()}`);
    return { records: jsonToRecords(await res.json()), fromCache: true };
  }
}

/* جلب مطعم واحد فقط عبر ?id= (لمنع اطلاع الزبون على باقي المطاعم) */
async function loadSingleShopRecords(explicitClientId = "") {
  const targetClient = (explicitClientId || getTargetClientId()).trim();
  if (!targetClient) {
    return { records: [], fromCache: false, missingId: true };
  }

  const csvUrl = getCsvUrlForClient(targetClient);
  const cacheKey = CACHE_PREFIX + "single_" + targetClient;
  const filterByClient = (recs) =>
    (recs || []).filter(r => String((r && r.client_id) || "").trim() === targetClient);

  try {
    const sep = csvUrl.includes("?") ? "&" : "?";
    const res = await fetchWithTimeout(csvUrl + sep + "t=" + Date.now());
    const text = await res.text();
    const filtered = filterByClient(csvToRecords(text));
    if (filtered.length) {
      safeSet(cacheKey, JSON.stringify(filtered));
      return { records: filtered, fromCache: false, missingId: false };
    }
  } catch (e) { /* try cache / json fallback */ }

  const cached = safeGet(cacheKey);
  if (cached) {
    try {
      const parsed = JSON.parse(cached);
      if (Array.isArray(parsed) && parsed.length) {
        return { records: parsed, fromCache: true, missingId: false };
      }
    } catch { /* ignore */ }
  }

  try {
    const clientRes = await fetchWithTimeout(`${CLIENT_JSON_DIR}/${encodeURIComponent(targetClient)}.json?t=${Date.now()}`);
    const filtered = filterByClient(jsonToRecords(await clientRes.json()));
    if (filtered.length) return { records: filtered, fromCache: true, missingId: false };
  } catch { /* fallback to master menus.json */ }

  try {
    const res = await fetchWithTimeout(`${FALLBACK_JSON}?t=${Date.now()}`);
    const filtered = filterByClient(jsonToRecords(await res.json()));
    if (filtered.length) return { records: filtered, fromCache: true, missingId: false };
  } catch { /* ignore */ }

  return { records: [], fromCache: true, missingId: false };
}

/* جلب جميع الزبائن (لصفحة qr.html فقط) */
async function loadAllShopsRecords() {
  const base = await loadRecords("");
  const all = [...base.records];

  for (const [cid, url] of Object.entries(CLIENT_CSV_URLS)) {
    if (!url || !/^https?:\/\//i.test(url.trim())) continue;
    try {
      const sep = url.includes("?") ? "&" : "?";
      const res = await fetchWithTimeout(url.trim() + sep + "t=" + Date.now());
      const recs = csvToRecords(await res.text());
      all.push(...recs);
    } catch {
      try {
        const clientRes = await fetchWithTimeout(`${CLIENT_JSON_DIR}/${encodeURIComponent(cid)}.json?t=${Date.now()}`);
        all.push(...jsonToRecords(await clientRes.json()));
      } catch { /* ignore */ }
    }
  }

  return { records: all, fromCache: base.fromCache };
}

function isNonEmptyValue(v) {
  return v !== undefined && v !== null && String(v).trim() !== "";
}

function mergeShopMeta(rows) {
  const meta = {};
  for (const r of rows || []) {
    if (!r || typeof r !== "object") continue;
    for (const [k, v] of Object.entries(r)) {
      if (!isNonEmptyValue(meta[k]) && isNonEmptyValue(v)) {
        meta[k] = typeof v === "string" ? v.trim() : v;
      }
    }
  }
  return meta;
}

function groupShops(records) {
  const map = new Map();
  for (const r of records || []) {
    const id = (r && r.client_id ? String(r.client_id) : "").trim();
    if (!id) continue;

    if (!map.has(id)) {
      map.set(id, { id, rows: [], items: [] });
    }
    const entry = map.get(id);
    entry.rows.push(r);
    if (isNonEmptyValue(r.item_name)) {
      entry.items.push(r);
    }
  }

  return [...map.values()].map(s => ({
    id: s.id,
    meta: mergeShopMeta(s.rows),
    items: s.items,
    categories: new Set(
      s.items
        .map(i => (i.category ? String(i.category).trim() : ""))
        .filter(Boolean)
    ).size,
  }));
}

function validColor(c) { return /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(c || ""); }

function validImage(u) {
  const s = String(u || "").trim();
  if (!s) return false;
  if (/^https:\/\//i.test(s)) return true;
  if (/^(images\/|\.\/images\/)/i.test(s) && !s.includes("..")) return true;
  return false;
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function parsePriceNumber(price) {
  const cleaned = String(price ?? "").replace(/[^0-9.,-]/g, "").replace(",", ".");
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function cleanWhatsAppPhone(raw) {
  let digits = String(raw || "").replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  return digits.length >= 8 && digits.length <= 15 ? digits : "";
}

function buildItemKey(item, idx = 0) {
  return `${item.category || ""}||${item.item_name || ""}||${item.price || ""}||${idx}`;
}
