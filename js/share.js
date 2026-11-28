/**
 * @file share.js
 * Bezpieczne kodowanie i dekodowanie listy produktów do parametru URL (#lista=...).
 * Zawiera twarde limity przeciwko przepełnieniu, uszkodzonym payloadom i XSS.
 */

import {
  MAX_NAME_LENGTH,
  MAX_PRODUCTS,
  createProductId,
  isValidIsoDate,
  sanitizeProductName,
} from './storage.js';

export const HASH_PREFIX = '#lista=';
export const MAX_HASH_PAYLOAD_LENGTH = 16384; // 16 KB

/**
 * Koduje bajty UTF-8 do Base64URL bez znaków dopełnienia '='.
 * @param {Uint8Array} bytes
 * @returns {string}
 */
function bytesToBase64Url(bytes) {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

/**
 * Dekoduje Base64URL do Uint8Array lub rzuca błąd przy niepoprawnym wejściu.
 * @param {string} base64url
 * @returns {Uint8Array}
 */
function base64UrlToBytes(base64url) {
  if (typeof base64url !== 'string' || !/^[A-Za-z0-9_-]+$/.test(base64url)) {
    throw new Error('Niepoprawny format Base64URL');
  }
  const padded = base64url.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  const base64 = padded + '='.repeat(padLen);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Koduje listę produktów do kompaktowego formatu #lista=<base64url>.
 * Jeśli lista przekracza limit 16 KB, obcina najdalsze wpisy lub zwraca błąd.
 * @param {Array<{name: string, date: string}>} products
 * @returns {{ ok: boolean, hash: string, urlFragment: string, truncated: boolean, count: number }}
 */
export function encodeShareHash(products) {
  if (!Array.isArray(products) || products.length === 0) {
    return { ok: false, hash: '', urlFragment: '', truncated: false, count: 0 };
  }

  const tuples = [];
  for (const item of products) {
    if (!item || typeof item !== 'object') continue;
    const name = sanitizeProductName(item.name);
    const date = typeof item.date === 'string' ? item.date.trim() : '';
    if (!name || !isValidIsoDate(date)) continue;
    tuples.push([name, date]);
    if (tuples.length >= MAX_PRODUCTS) break;
  }

  if (tuples.length === 0) {
    return { ok: false, hash: '', urlFragment: '', truncated: false, count: 0 };
  }

  const encoder = new TextEncoder();
  let count = tuples.length;
  let truncated = false;

  // Gwarancja zmieszczenia się w 16 KB hasha
  while (count > 0) {
    const payloadObj = { v: 1, i: tuples.slice(0, count) };
    const encoded = bytesToBase64Url(encoder.encode(JSON.stringify(payloadObj)));
    if (encoded.length <= MAX_HASH_PAYLOAD_LENGTH) {
      return {
        ok: true,
        hash: `${HASH_PREFIX}${encoded}`,
        urlFragment: encoded,
        truncated,
        count,
      };
    }
    truncated = true;
    count = Math.floor(count * 0.85);
  }

  return { ok: false, hash: '', urlFragment: '', truncated: true, count: 0 };
}

/**
 * Bezpiecznie dekoduje parametr #lista=... z paska adresu.
 * Nigdy nie rzuca wyjątku i nie przepuszcza niepoprawnych danych.
 * @param {string} rawHash
 * @returns {{
 *   ok: boolean,
 *   items: Array<{id: string, name: string, date: string, createdAt: number}>,
 *   error: string | null
 * }}
 */
export function decodeShareHash(rawHash) {
  if (typeof rawHash !== 'string' || !rawHash.startsWith(HASH_PREFIX)) {
    return { ok: false, items: [], error: null };
  }

  const payload = rawHash.slice(HASH_PREFIX.length).trim();
  if (!payload) {
    return { ok: false, items: [], error: 'Link z listą jest pusty.' };
  }
  if (payload.length > MAX_HASH_PAYLOAD_LENGTH) {
    return { ok: false, items: [], error: 'Link z listą przekracza dozwolony rozmiar (16 KB).' };
  }

  try {
    const bytes = base64UrlToBytes(payload);
    const decoder = new TextDecoder('utf-8', { fatal: true });
    const jsonText = decoder.decode(bytes);
    const parsed = JSON.parse(jsonText);

    let rawEntries = null;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && parsed.v === 1 && Array.isArray(parsed.i)) {
      rawEntries = parsed.i;
    } else if (Array.isArray(parsed)) {
      rawEntries = parsed;
    }

    if (!rawEntries) {
      return { ok: false, items: [], error: 'Nieobsługiwany format udostępnionej listy.' };
    }

    if (rawEntries.length > MAX_PRODUCTS) {
      rawEntries = rawEntries.slice(0, MAX_PRODUCTS);
    }

    const items = [];
    const now = Date.now();
    for (const entry of rawEntries) {
      let rawName = '';
      let rawDate = '';

      if (Array.isArray(entry) && entry.length >= 2) {
        rawName = entry[0];
        rawDate = entry[1];
      } else if (entry && typeof entry === 'object') {
        rawName = entry.name ?? entry.n;
        rawDate = entry.date ?? entry.d;
      }

      if (typeof rawName !== 'string' || typeof rawDate !== 'string') continue;
      const name = sanitizeProductName(rawName).slice(0, MAX_NAME_LENGTH);
      const date = rawDate.trim();
      if (!name || !isValidIsoDate(date)) continue;

      items.push({
        id: createProductId(),
        name,
        date,
        createdAt: now,
      });
    }

    if (items.length === 0) {
      return { ok: false, items: [], error: 'Link nie zawiera poprawnych produktów.' };
    }

    return { ok: true, items, error: null };
  } catch {
    return { ok: false, items: [], error: 'Link z listą jest uszkodzony lub niekompletny.' };
  }
}
