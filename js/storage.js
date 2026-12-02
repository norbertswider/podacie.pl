/**
 * @file storage.js
 * Bezpieczna warstwa zapisu w localStorage z automatycznym planem awaryjnym (RAM)
 * dla produktów, preferencji, statystyk "Uratowane", mini-listy zakupów
 * oraz prywatnego słownika skrótów użytkownika (samouczące się aliasy 100% lokalnie).
 */

const PRODUCTS_KEY = 'podacie_products_v1';
const PREFS_KEY = 'podacie_prefs_v1';
const STATS_KEY = 'podacie_stats_v1';
const SHOPPING_KEY = 'podacie_shopping_v1';
const ALIASES_KEY = 'podacie_aliases_v1';

export const MAX_NAME_LENGTH = 80;
export const MAX_PRODUCTS = 200;
export const MAX_CUSTOM_ALIASES = 100;
export const ESTIMATED_ITEM_VALUE_PLN = 12;
export const ESTIMATED_CO2_KG_PER_ITEM = 0.8;

export const RESCUE_LEVELS = [
  { level: 1, minXp: 0, maxXp: 60, badge: '🥗 Młody Oszczędzacz', title: 'Młody Oszczędzacz', nextTitle: 'Łowca Okazji' },
  { level: 2, minXp: 60, maxXp: 160, badge: '🥕 Łowca Okazji', title: 'Łowca Okazji', nextTitle: 'Szef Kuchni' },
  { level: 3, minXp: 160, maxXp: 340, badge: '👨‍🍳 Szef Kuchni', title: 'Szef Kuchni', nextTitle: 'Pogromca Marnowania' },
  { level: 4, minXp: 340, maxXp: 620, badge: '🔥 Pogromca Marnowania', title: 'Pogromca Marnowania', nextTitle: 'Mistrz Zero Waste' },
  { level: 5, minXp: 620, maxXp: 1000, badge: '👑 Mistrz Zero Waste', title: 'Mistrz Zero Waste', nextTitle: 'Legenda Lodówki' },
  { level: 6, minXp: 1000, maxXp: 1000, badge: '🌟 Legenda Lodówki', title: 'Legenda Lodówki', nextTitle: null },
];

let memoryProducts = [];
let memoryPrefs = {};
let memoryStats = { savedCount: 0, wastedCount: 0, frozenCount: 0, xp: 0, streakDays: 0, lastSavedDate: '' };
let memoryShopping = [];
let memoryAliases = {};
let storageFallbackActive = false;

function foldAliasKey(text) {
  let out = '';
  for (let i = 0; i < text.length; i += 1) {
    const lower = text[i].toLowerCase();
    const mapped =
      lower === 'ą' ? 'a' :
      lower === 'ć' ? 'c' :
      lower === 'ę' ? 'e' :
      lower === 'ł' ? 'l' :
      lower === 'ń' ? 'n' :
      lower === 'ó' ? 'o' :
      lower === 'ś' ? 's' :
      lower === 'ź' || lower === 'ż' ? 'z' :
      lower;
    out += mapped.length === 1 ? mapped : ' ';
  }
  return out.replace(/\s+/g, ' ').trim();
}

/**
 * Sprawdza poprawność daty w formacie YYYY-MM-DD w kalendarzu lokalnym.
 * @param {string} dateStr
 * @returns {boolean}
 */
export function isValidIsoDate(dateStr) {
  if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return false;
  }
  const [y, m, d] = dateStr.split('-').map(Number);
  if (y < 1970 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) {
    return false;
  }
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

/**
 * Normalizuje nazwę pojedynczego produktu (przycięcie białych znaków i limit 80 znaków).
 * @param {unknown} rawName
 * @returns {string}
 */
export function sanitizeProductName(rawName) {
  if (typeof rawName !== 'string') return '';
  return rawName.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME_LENGTH);
}

/**
 * Generuje prosty, unikalny identyfikator wpisu bez zależności zewnętrznych.
 * @returns {string}
 */
export function createProductId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Waliduje i normalizuje tablicę produktów z pamięci lub importu.
 * @param {unknown} rawList
 * @returns {Array<{id: string, name: string, date: string, createdAt: number, tag?: string}>}
 */
export function sanitizeProductList(rawList) {
  if (!Array.isArray(rawList)) return [];
  const clean = [];
  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue;
    const name = sanitizeProductName(item.name);
    const date = typeof item.date === 'string' ? item.date.trim() : '';
    if (!name || !isValidIsoDate(date)) continue;
    const id =
      typeof item.id === 'string' && item.id.trim().length > 0
        ? item.id.trim().slice(0, 64)
        : createProductId();
    const createdAt =
      typeof item.createdAt === 'number' && Number.isFinite(item.createdAt)
        ? item.createdAt
        : Date.now();
    const tag = item.tag === 'frozen' || item.tag === 'opened' ? item.tag : undefined;
    clean.push(tag ? { id, name, date, createdAt, tag } : { id, name, date, createdAt });
    if (clean.length >= MAX_PRODUCTS) break;
  }
  return clean;
}

export function isStorageFallbackActive() {
  return storageFallbackActive;
}

export function loadProducts() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      storageFallbackActive = true;
      return [...memoryProducts];
    }
    const raw = window.localStorage.getItem(PRODUCTS_KEY);
    if (!raw) {
      storageFallbackActive = false;
      return [];
    }
    const parsed = JSON.parse(raw);
    const sanitized = sanitizeProductList(parsed);
    memoryProducts = sanitized;
    storageFallbackActive = false;
    return sanitized;
  } catch {
    storageFallbackActive = true;
    return [...memoryProducts];
  }
}

export function saveProducts(products) {
  const sanitized = sanitizeProductList(products);
  memoryProducts = sanitized;
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      storageFallbackActive = true;
      return { ok: false, fallback: true };
    }
    window.localStorage.setItem(PRODUCTS_KEY, JSON.stringify(sanitized));
    storageFallbackActive = false;
    return { ok: true, fallback: false };
  } catch {
    storageFallbackActive = true;
    return { ok: false, fallback: true };
  }
}

const DEFAULT_PREFS = {
  theme: 'auto',
  installBannerDismissed: false,
  icsReminderDays: 1,
};

export function loadPrefs() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { ...DEFAULT_PREFS, ...memoryPrefs };
    }
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_PREFS };
    const theme = ['auto', 'light', 'dark'].includes(parsed.theme) ? parsed.theme : 'auto';
    const icsReminderDays = [0, 1, 2].includes(parsed.icsReminderDays) ? parsed.icsReminderDays : 1;
    const prefs = {
      theme,
      installBannerDismissed: Boolean(parsed.installBannerDismissed),
      icsReminderDays,
    };
    memoryPrefs = prefs;
    return prefs;
  } catch {
    return { ...DEFAULT_PREFS, ...memoryPrefs };
  }
}

export function savePrefs(patch) {
  const current = loadPrefs();
  const next = {
    theme: ['auto', 'light', 'dark'].includes(patch.theme) ? patch.theme : current.theme,
    installBannerDismissed:
      typeof patch.installBannerDismissed === 'boolean'
        ? patch.installBannerDismissed
        : current.installBannerDismissed,
    icsReminderDays: [0, 1, 2].includes(patch.icsReminderDays)
      ? patch.icsReminderDays
      : current.icsReminderDays,
  };
  memoryPrefs = next;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(PREFS_KEY, JSON.stringify(next));
    }
  } catch {
    storageFallbackActive = true;
  }
  return next;
}

function normalizeStatsObject(parsed) {
  const savedCount =
    parsed && Number.isFinite(Number(parsed.savedCount)) && Number(parsed.savedCount) >= 0
      ? Math.round(Number(parsed.savedCount))
      : 0;
  const wastedCount =
    parsed && Number.isFinite(Number(parsed.wastedCount)) && Number(parsed.wastedCount) >= 0
      ? Math.round(Number(parsed.wastedCount))
      : 0;
  const frozenCount =
    parsed && Number.isFinite(Number(parsed.frozenCount)) && Number(parsed.frozenCount) >= 0
      ? Math.round(Number(parsed.frozenCount))
      : 0;
  const hasExplicitXp = parsed && Number.isFinite(Number(parsed.xp)) && Number(parsed.xp) >= 0;
  const xp = hasExplicitXp ? Math.round(Number(parsed.xp)) : savedCount * 15;
  const streakDays =
    parsed && Number.isFinite(Number(parsed.streakDays)) && Number(parsed.streakDays) >= 0
      ? Math.round(Number(parsed.streakDays))
      : 0;
  const lastSavedDate =
    parsed && typeof parsed.lastSavedDate === 'string' && isValidIsoDate(parsed.lastSavedDate)
      ? parsed.lastSavedDate
      : '';
  return { savedCount, wastedCount, frozenCount, xp, streakDays, lastSavedDate };
}

/**
 * Zwraca poziom ratowania żywności, postęp XP, skuteczność (%) i szacowaną oszczędność.
 * @param {{ savedCount?: number, wastedCount?: number, frozenCount?: number, xp?: number, streakDays?: number }} stats
 */
export function getRescueSummary(stats = {}) {
  const s = normalizeStatsObject(stats);
  let current = RESCUE_LEVELS[0];
  for (const lvl of RESCUE_LEVELS) {
    if (s.xp >= lvl.minXp) current = lvl;
  }
  const xpToNext = current.nextTitle ? Math.max(0, current.maxXp - s.xp) : 0;
  const span = Math.max(1, current.maxXp - current.minXp);
  const progressPct = current.nextTitle
    ? Math.min(100, Math.max(6, Math.round(((s.xp - current.minXp) / span) * 100)))
    : 100;
  const totalFinished = s.savedCount + s.wastedCount;
  const rescueRate = totalFinished > 0 ? Math.round((s.savedCount / totalFinished) * 100) : 100;
  const savedPln = s.savedCount * ESTIMATED_ITEM_VALUE_PLN;
  const savedCo2Kg = Number((s.savedCount * ESTIMATED_CO2_KG_PER_ITEM).toFixed(1));

  return {
    ...s,
    ...current,
    xpToNext,
    progressPct,
    rescueRate,
    savedPln,
    savedCo2Kg,
  };
}

export function loadStats() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { ...memoryStats };
    }
    const raw = window.localStorage.getItem(STATS_KEY);
    if (!raw) return normalizeStatsObject(null);
    const parsed = JSON.parse(raw);
    memoryStats = normalizeStatsObject(parsed);
    return { ...memoryStats };
  } catch {
    return { ...memoryStats };
  }
}

export function saveStats(stats) {
  const next = normalizeStatsObject(stats);
  memoryStats = next;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(STATS_KEY, JSON.stringify(next));
    }
  } catch {
    storageFallbackActive = true;
  }
  return next;
}

export function loadShoppingList() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return [...memoryShopping];
    }
    const raw = window.localStorage.getItem(SHOPPING_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const clean = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const name = sanitizeProductName(item.name);
      if (!name) continue;
      const id = typeof item.id === 'string' && item.id ? item.id.slice(0, 64) : createProductId();
      clean.push({ id, name, checked: Boolean(item.checked) });
      if (clean.length >= 100) break;
    }
    memoryShopping = clean;
    return clean;
  } catch {
    return [...memoryShopping];
  }
}

export function saveShoppingList(list) {
  const clean = Array.isArray(list)
    ? list
        .filter((i) => i && typeof i.name === 'string' && sanitizeProductName(i.name))
        .slice(0, 100)
        .map((i) => ({
          id: typeof i.id === 'string' && i.id ? i.id : createProductId(),
          name: sanitizeProductName(i.name),
          checked: Boolean(i.checked),
        }))
    : [];
  memoryShopping = clean;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(SHOPPING_KEY, JSON.stringify(clean));
    }
  } catch {
    storageFallbackActive = true;
  }
  return clean;
}

function sanitizeAliasesRecord(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const clean = {};
  const entries = Object.entries(raw);
  for (const [k, v] of entries) {
    if (Object.keys(clean).length >= MAX_CUSTOM_ALIASES) break;
    const key = foldAliasKey(sanitizeProductName(k));
    const val = sanitizeProductName(v);
    if (key.length < 2 || !val || key === foldAliasKey(val)) continue;
    clean[key] = val;
  }
  return clean;
}

/**
 * Wczytuje prywatny słownik skrótów użytkownika (np. "kabanoski z biedry" -> "Kabanosy").
 * @returns {Record<string, string>}
 */
export function loadCustomAliases() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { ...memoryAliases };
    }
    const raw = window.localStorage.getItem(ALIASES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    const clean = sanitizeAliasesRecord(parsed);
    memoryAliases = clean;
    return { ...clean };
  } catch {
    return { ...memoryAliases };
  }
}

export function saveCustomAliases(aliases) {
  const clean = sanitizeAliasesRecord(aliases);
  memoryAliases = clean;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(ALIASES_KEY, JSON.stringify(clean));
    }
  } catch {
    storageFallbackActive = true;
  }
  return { ...clean };
}

/**
 * Zapisuje lokalnie korektę nazwy wykonaną przez użytkownika w oknie edycji.
 * Następnym razem aplikacja automatycznie rozpozna tę frazę bez udziału AI.
 * @param {string} rawFrom
 * @param {string} canonicalTo
 * @returns {{ learned: boolean, aliases: Record<string, string> }}
 */
export function learnCustomAlias(rawFrom, canonicalTo) {
  const fromKey = foldAliasKey(sanitizeProductName(rawFrom));
  const toVal = sanitizeProductName(canonicalTo);
  const current = loadCustomAliases();

  if (fromKey.length < 3 || !toVal || fromKey === foldAliasKey(toVal)) {
    return { learned: false, aliases: current };
  }

  // Jeśli przekraczamy limit, usuwamy najstarszy wpis (FIFO)
  const keys = Object.keys(current);
  if (!Object.prototype.hasOwnProperty.call(current, fromKey) && keys.length >= MAX_CUSTOM_ALIASES) {
    delete current[keys[0]];
  }

  current[fromKey] = toVal;
  const saved = saveCustomAliases(current);
  return { learned: true, aliases: saved };
}
