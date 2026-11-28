/**
 * @file storage.js
 * Bezpieczna warstwa zapisu w localStorage z automatycznym planem awaryjnym (RAM)
 * na wypadek trybu prywatnego, blokady cookies/storage lub przepełnienia pamięci.
 */

const PRODUCTS_KEY = 'podacie_products_v1';
const PREFS_KEY = 'podacie_prefs_v1';
export const MAX_NAME_LENGTH = 80;
export const MAX_PRODUCTS = 200;

let memoryProducts = [];
let memoryPrefs = {};
let storageFallbackActive = false;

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
 * Normalizuje nazwę produktu (przycięcie białych znaków i limit znaków).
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
 * @returns {Array<{id: string, name: string, date: string, createdAt: number}>}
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
    clean.push({ id, name, date, createdAt });
    if (clean.length >= MAX_PRODUCTS) break;
  }
  return clean;
}

/**
 * Informuje UI, czy zapis działa w trybie awaryjnym (bez trwałego localStorage).
 * @returns {boolean}
 */
export function isStorageFallbackActive() {
  return storageFallbackActive;
}

/**
 * Odczytuje listę produktów z localStorage (z try/catch i planem awaryjnym).
 * @returns {Array<{id: string, name: string, date: string, createdAt: number}>}
 */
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

/**
 * Zapisuje listę produktów do localStorage (lub RAM w trybie awaryjnym).
 * @param {Array<{id: string, name: string, date: string, createdAt: number}>} products
 * @returns {{ ok: boolean, fallback: boolean }}
 */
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
  theme: 'auto', // 'auto' | 'light' | 'dark'
  installBannerDismissed: false,
  icsReminderDays: 1, // 0 | 1 | 2
};

/**
 * Odczytuje preferencje użytkownika.
 * @returns {{ theme: string, installBannerDismissed: boolean, icsReminderDays: number }}
 */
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

/**
 * Zapisuje preferencje użytkownika.
 * @param {Partial<{ theme: string, installBannerDismissed: boolean, icsReminderDays: number }>} patch
 */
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
    // Celowo ignorujemy błąd zapisu preferencji w trybie awaryjnym.
  }
  return next;
}
