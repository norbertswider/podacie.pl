/**
 * @file ics.js
 * Generator plików kalendarza .ics (RFC 5545) w 100% po stronie klienta.
 * Zapewnia twarde CRLF (\r\n), floating local time bez sufiksu Z (17:00),
 * unikalny deterministyczny UID, VALARM oraz poprawne escapowanie znaków.
 */

import { addDays, formatDisplayDate, parseIsoDate } from './parser.js';

const CRLF = '\r\n';

/**
 * Escapuje znaki specjalne zgodnie z RFC 5545 ( sekcja 3.3.11 Text ).
 * @param {string} value
 * @returns {string}
 */
export function escapeIcsText(value) {
  return String(value)
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

/**
 * Zawija linię dłuższą niż 75 bajtów UTF-8 zgodnie z RFC 5545 (folding).
 * @param {string} line
 * @returns {string}
 */
export function foldIcsLine(line) {
  const encoder = new TextEncoder();
  if (encoder.encode(line).length <= 75) return line;

  const chunks = [];
  let current = '';
  let currentBytes = 0;

  for (const ch of line) {
    const chBytes = encoder.encode(ch).length;
    const limit = chunks.length === 0 ? 75 : 74; // kolejna linia zaczyna się od spacji (1 bajt)
    if (currentBytes + chBytes > limit) {
      chunks.push(current);
      current = ch;
      currentBytes = chBytes;
    } else {
      current += ch;
      currentBytes += chBytes;
    }
  }
  if (current) chunks.push(current);
  return chunks.join(`${CRLF} `);
}

/**
 * Prosty, deterministyczny hash FNV-1a dla stabilnego UID wydarzeń.
 * @param {string} input
 * @returns {string}
 */
function stableHash(input) {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

/**
 * Formatuje Date do floating local time YYYYMMDDTHHMMSS (bez Z!).
 * @param {Date} dt
 * @param {number} hour
 * @param {number} minute
 * @returns {string}
 */
function formatFloatingDateTime(dt, hour, minute) {
  const y = String(dt.getFullYear()).padStart(4, '0');
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  const hh = String(hour).padStart(2, '0');
  const mm = String(minute).padStart(2, '0');
  return `${y}${m}${d}T${hh}${mm}00`;
}

/**
 * Formatuje DTSTAMP w UTC (wymagany przez RFC 5545).
 * @param {Date} now
 * @returns {string}
 */
function formatUtcStamp(now) {
  const y = String(now.getUTCFullYear()).padStart(4, '0');
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(now.getUTCDate()).padStart(2, '0');
  const hh = String(now.getUTCHours()).padStart(2, '0');
  const mm = String(now.getUTCMinutes()).padStart(2, '0');
  const ss = String(now.getUTCSeconds()).padStart(2, '0');
  return `${y}${m}${d}T${hh}${mm}${ss}Z`;
}

/**
 * Buduje zawartość pliku .ics dla podanej tablicy produktów.
 * @param {Array<{name: string, date: string}>} products
 * @param {{ reminderDays?: number, now?: Date }} [options]
 * @returns {string}
 */
export function buildIcsCalendar(products, options = {}) {
  const reminderDays = [0, 1, 2].includes(options.reminderDays) ? options.reminderDays : 1;
  const now =
    options.now instanceof Date && !Number.isNaN(options.now.getTime())
      ? options.now
      : new Date();
  const dtStamp = formatUtcStamp(now);

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//podacie.pl//Kontrola Terminow//PL',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:podacie.pl — Lodówka',
  ];

  for (const item of products) {
    if (!item || typeof item.name !== 'string' || typeof item.date !== 'string') continue;
    const expiryDate = parseIsoDate(item.date);
    if (!expiryDate) continue;

    const eventDate = addDays(expiryDate, -reminderDays);
    const dtStart = formatFloatingDateTime(eventDate, 17, 0);
    const dtEnd = formatFloatingDateTime(eventDate, 17, 15);
    const displayExpiry = formatDisplayDate(item.date);

    let summaryText = '';
    if (reminderDays === 0) {
      summaryText = `Dziś mija termin: ${item.name}`;
    } else if (reminderDays === 1) {
      summaryText = `Jutro mija termin: ${item.name} (${displayExpiry})`;
    } else {
      summaryText = `Za 2 dni mija termin: ${item.name} (${displayExpiry})`;
    }

    const descriptionText = `Produkt: ${item.name}\nTermin ważności: ${displayExpiry}\nDodano z aplikacji podacie.pl`;
    const uidHash = stableHash(`${item.name.toLowerCase()}|${item.date}|${reminderDays}`);
    const uid = `podacie-${item.date.replace(/-/g, '')}-${uidHash}@podacie.pl`;

    lines.push(
      'BEGIN:VEVENT',
      `UID:${uid}`,
      `DTSTAMP:${dtStamp}`,
      `DTSTART:${dtStart}`,
      `DTEND:${dtEnd}`,
      `SUMMARY:${escapeIcsText(summaryText)}`,
      `DESCRIPTION:${escapeIcsText(descriptionText)}`,
      'STATUS:CONFIRMED',
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeIcsText(summaryText)}`,
      'TRIGGER:-PT0M',
      'END:VALARM',
      'END:VEVENT'
    );
  }

  lines.push('END:VCALENDAR');

  return lines.map(foldIcsLine).join(CRLF) + CRLF;
}
