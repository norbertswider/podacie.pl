/**
 * @file parser.js
 * W 100% deterministyczny polski parser dat ważności produktów (zero API / zero AI).
 * Obsługuje wpisy pojedyncze i zbiorcze, odmiany polskich nazw miesięcy i dni tygodnia,
 * wyrażenia względne, przełom roku oraz twardą walidację błędnych dat.
 */

const MONTH_MAP = new Map([
  ['sty', 1], ['styczen', 1], ['stycznia', 1], ['styczniu', 1], ['styczniowi', 1],
  ['lut', 2], ['luty', 2], ['lutego', 2], ['lutym', 2],
  ['mar', 3], ['marzec', 3], ['marca', 3], ['marcu', 3],
  ['kwi', 4], ['kwiecien', 4], ['kwietnia', 4], ['kwietniu', 4],
  ['maj', 5], ['maja', 5], ['maju', 5],
  ['cze', 6], ['czerwiec', 6], ['czerwca', 6], ['czerwcu', 6],
  ['lip', 7], ['lipiec', 7], ['lipca', 7], ['lipcu', 7],
  ['sie', 8], ['sierpien', 8], ['sierpnia', 8], ['sierpniu', 8],
  ['wrz', 9], ['wrzesien', 9], ['wrzesnia', 9], ['wrzesniu', 9],
  ['paz', 10], ['pazdziernik', 10], ['pazdziernika', 10], ['pazdzierniku', 10],
  ['lis', 11], ['listopad', 11], ['listopada', 11], ['listopadzie', 11],
  ['gru', 12], ['grudzien', 12], ['grudnia', 12], ['grudniu', 12],
]);

const WEEKDAY_MAP = new Map([
  ['poniedzialek', 1], ['poniedzialku', 1], ['pon', 1],
  ['wtorek', 2], ['wtorku', 2], ['wt', 2],
  ['sroda', 3], ['srode', 3], ['srody', 3], ['sr', 3],
  ['czwartek', 4], ['czwartku', 4], ['czw', 4],
  ['piatek', 5], ['piatku', 5], ['pt', 5],
  ['sobota', 6], ['sobote', 6], ['soboty', 6], ['sob', 6],
  ['niedziela', 0], ['niedziele', 0], ['niedzieli', 0], ['nd', 0], ['niedz', 0],
]);

const NUMBER_WORDS = new Map([
  ['jeden', 1], ['jedna', 1], ['jedno', 1],
  ['dwa', 2], ['dwie', 2],
  ['trzy', 3],
  ['cztery', 4],
  ['piec', 5],
  ['szesc', 6],
  ['siedem', 7],
  ['osiem', 8],
  ['dziewiec', 9],
  ['dziesiec', 10],
  ['jedenascie', 11],
  ['dwanascie', 12],
  ['trzynascie', 13],
  ['czternascie', 14],
  ['pietnascie', 15],
  ['dwadziescia', 20],
  ['trzydziesci', 30],
]);

const POLISH_MONTH_SHORT = [
  'sty', 'lut', 'mar', 'kwi', 'maj', 'cze',
  'lip', 'sie', 'wrz', 'paź', 'lis', 'gru',
];

/**
 * Usuwa polskie znaki diakrytyczne i zmienia na małe litery do dopasowań słownikowych.
 * @param {string} text
 * @returns {string}
 */
export function foldPolish(text) {
  return text
    .toLowerCase()
    .replace(/ł/g, 'l')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/**
 * Zwraca dzisiejszą datę lokalną (bez przesunięć UTC).
 * @param {Date} [now]
 * @returns {Date}
 */
export function getLocalToday(now = new Date()) {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

/**
 * Formatuje obiekt Date jako YYYY-MM-DD w czasie lokalnym.
 * @param {Date} date
 * @returns {string}
 */
export function toIsoDate(date) {
  const y = String(date.getFullYear()).padStart(4, '0');
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Parsuje YYYY-MM-DD do lokalnego obiektu Date lub zwraca null.
 * @param {string} iso
 * @returns {Date | null}
 */
export function parseIsoDate(iso) {
  if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [y, m, d] = iso.split('-').map(Number);
  return buildValidatedDate(y, m, d);
}

/**
 * Formatuje YYYY-MM-DD jako DD.MM.YYYY.
 * @param {string} iso
 * @returns {string}
 */
export function formatDisplayDate(iso) {
  if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const [y, m, d] = iso.split('-');
  return `${d}.${m}.${y}`;
}

/**
 * Formatuje YYYY-MM-DD krótko jako DD.MM.
 * @param {string} iso
 * @returns {string}
 */
export function formatShortDate(iso) {
  if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const [, m, d] = iso.split('-');
  return `${d}.${m}`;
}

/**
 * Tworzy datę i weryfikuje brak przepełnienia kalendarza (np. 31.02 -> null).
 * @param {number} year
 * @param {number} month 1..12
 * @param {number} day 1..31
 * @returns {Date | null}
 */
export function buildValidatedDate(year, month, day) {
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    year < 1970 ||
    year > 2100 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return null;
  }
  const dt = new Date(year, month - 1, day);
  if (dt.getFullYear() !== year || dt.getMonth() !== month - 1 || dt.getDate() !== day) {
    return null;
  }
  return dt;
}

/**
 * Dodaje określoną liczbę dni kalendarzowych w czasie lokalnym.
 * @param {Date} base
 * @param {number} days
 * @returns {Date}
 */
export function addDays(base, days) {
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + days);
}

/**
 * Dodaje określoną liczbę miesięcy z bezpiecznym przycięciem do końca miesiąca.
 * @param {Date} base
 * @param {number} months
 * @returns {Date}
 */
export function addMonths(base, months) {
  const targetMonthIndex = base.getMonth() + months;
  const probe = new Date(base.getFullYear(), targetMonthIndex, 1);
  const lastDay = new Date(probe.getFullYear(), probe.getMonth() + 1, 0).getDate();
  const clampedDay = Math.min(base.getDate(), lastDay);
  return new Date(probe.getFullYear(), probe.getMonth(), clampedDay);
}

/**
 * Rozwiązuje rok dla daty bez podanego roku (krytyczny edge-case przełomu roku).
 * Jeśli ta sama data w bieżącym roku już minęła względem today, przesuwa na kolejny rok.
 * @param {number} month
 * @param {number} day
 * @param {Date} today
 * @returns {{ date: Date | null, error?: string }}
 */
function resolveYearlessDate(month, day, today) {
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return { date: null, error: `Nieprawidłowa data: ${String(day).padStart(2, '0')}.${String(month).padStart(2, '0')}` };
  }
  const y = today.getFullYear();
  let candidate = buildValidatedDate(y, month, day);

  // Obsługa 29.02 bez roku: jeśli obecny rok nie jest przestępny, sprawdź następny przestępny (lub odrzuć jeśli data niemożliwa)
  if (!candidate) {
    if (month === 2 && day === 29) {
      for (let offset = 1; offset <= 8; offset += 1) {
        const nextLeap = buildValidatedDate(y + offset, 2, 29);
        if (nextLeap) {
          candidate = nextLeap;
          break;
        }
      }
    }
    if (!candidate) {
      return {
        date: null,
        error: `Nieistniejąca data w kalendarzu: ${String(day).padStart(2, '0')}.${String(month).padStart(2, '0')}`,
      };
    }
  }

  if (candidate.getTime() < today.getTime()) {
    const nextYearCandidate = buildValidatedDate(y + 1, month, day);
    if (nextYearCandidate) {
      candidate = nextYearCandidate;
    } else if (month === 2 && day === 29) {
      for (let offset = 1; offset <= 8; offset += 1) {
        const nextLeap = buildValidatedDate(y + offset, 2, 29);
        if (nextLeap && nextLeap.getTime() >= today.getTime()) {
          candidate = nextLeap;
          break;
        }
      }
    }
  }

  return { date: candidate };
}

/**
 * Konwertuje token liczbowy lub słowny na liczbę całkowitą.
 * @param {string} raw
 * @returns {number | null}
 */
function parseCountToken(raw) {
  if (/^\d+$/.test(raw)) {
    const num = Number(raw);
    return num >= 0 && num <= 3650 ? num : null;
  }
  const folded = foldPolish(raw);
  return NUMBER_WORDS.has(folded) ? NUMBER_WORDS.get(folded) : null;
}

/**
 * Czyści wyodrębnioną nazwę produktu z łączników i nadmiarowych spacji.
 * @param {string} raw
 * @returns {string}
 */
function cleanProductName(raw) {
  return raw
    .replace(/^[\s\-–—:,;]+|[\s\-–—:,;]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
}

/**
 * Usuwa dopasowany fragment daty z ciągu i zwraca czystą nazwę produktu.
 * @param {string} original
 * @param {number} matchIndex
 * @param {number} matchLength
 * @returns {string}
 */
function stripMatchedDate(original, matchIndex, matchLength) {
  const before = original.slice(0, matchIndex);
  const after = original.slice(matchIndex + matchLength);
  return cleanProductName(`${before} ${after}`);
}

/**
 * Parsuje pojedynczy wpis produktu (np. "Szynka 12.12", "Mleko 3,2% za 4 dni", "Jogurt jutro").
 * @param {string} rawEntry
 * @param {Date} [now]
 * @returns {{
 *   raw: string,
 *   name: string,
 *   date: string | null,
 *   status: 'valid' | 'missing-date' | 'invalid',
 *   error: string | null
 * }}
 */
export function parseSingleEntry(rawEntry, now = new Date()) {
  const raw = typeof rawEntry === 'string' ? rawEntry.trim() : '';
  if (!raw) {
    return { raw: '', name: '', date: null, status: 'invalid', error: 'Pusty wpis' };
  }

  const today = getLocalToday(now);
  // Zachowujemy indeksowanie znak-po-znaku przy podstawowym obniżeniu znaków (uwaga: ł -> l 1:1)
  const folded = foldPolish(raw);

  // 1. Format ISO YYYY-MM-DD
  const isoMatch = raw.match(/(?:^|[\s\-–—:;,(])(\d{4})[-./](\d{1,2})[-./](\d{1,2})(?=$|[\s).,;!?\n])/);
  if (isoMatch) {
    const fullOffset = isoMatch.index + isoMatch[0].indexOf(isoMatch[1]);
    const tokenLen = isoMatch[1].length + 1 + isoMatch[2].length + 1 + isoMatch[3].length;
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    const dt = buildValidatedDate(y, m, d);
    const name = stripMatchedDate(raw, fullOffset, tokenLen);
    if (!dt) {
      return {
        raw,
        name: name || raw,
        date: null,
        status: 'invalid',
        error: `Nieprawidłowa data: ${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`,
      };
    }
    return { raw, name, date: toIsoDate(dt), status: 'valid', error: null };
  }

  // 2. Format DD.MM.YYYY / DD-MM-YYYY / DD/MM/YYYY
  const dmyMatch = raw.match(/(?:^|[\s\-–—:;,(])(\d{1,2})[./-](\d{1,2})[./-](\d{4}|\d{2})(?=$|[\s).,;!?\n])/);
  if (dmyMatch) {
    const fullOffset = dmyMatch.index + dmyMatch[0].indexOf(dmyMatch[1]);
    const tokenLen = dmyMatch[1].length + 1 + dmyMatch[2].length + 1 + dmyMatch[3].length;
    const d = Number(dmyMatch[1]);
    const m = Number(dmyMatch[2]);
    let y = Number(dmyMatch[3]);
    if (dmyMatch[3].length === 2) y += 2000;
    const dt = buildValidatedDate(y, m, d);
    const name = stripMatchedDate(raw, fullOffset, tokenLen);
    if (!dt) {
      return {
        raw,
        name: name || raw,
        date: null,
        status: 'invalid',
        error: `Nieprawidłowa data: ${dmyMatch[1]}.${dmyMatch[2]}.${y}`,
      };
    }
    return { raw, name, date: toIsoDate(dt), status: 'valid', error: null };
  }

  // 3. Nazwy miesięcy po polsku: np. "12 grudnia", "5 sty 2027", "do 15 stycznia"
  const monthNamesPattern = Array.from(MONTH_MAP.keys()).join('|');
  const monthRegex = new RegExp(
    `(?:^|[\\s\\-–—:;,()])(?:(?:do|na)\\s+)?(\\d{1,2})\\s+(${monthNamesPattern})(?:\\s+(\\d{4}))?(?=$|[\\s.,;!?\\n])`,
    'i'
  );
  const monthMatch = folded.match(monthRegex);
  if (monthMatch) {
    const dayNum = Number(monthMatch[1]);
    const monthNum = MONTH_MAP.get(monthMatch[2].toLowerCase());
    const yearNum = monthMatch[3] ? Number(monthMatch[3]) : null;
    // Znajdź początek samej liczby dnia lub "do/na"
    const innerText = monthMatch[0].replace(/^[\s\-–—:;,()]+/, '');
    const startIdx = monthMatch.index + (monthMatch[0].length - innerText.length);
    const name = stripMatchedDate(raw, startIdx, innerText.length);

    if (yearNum !== null) {
      const dt = buildValidatedDate(yearNum, monthNum, dayNum);
      if (!dt) {
        return {
          raw,
          name: name || raw,
          date: null,
          status: 'invalid',
          error: `Nieprawidłowa data: ${dayNum} ${monthMatch[2]} ${yearNum}`,
        };
      }
      return { raw, name, date: toIsoDate(dt), status: 'valid', error: null };
    }

    const resolved = resolveYearlessDate(monthNum, dayNum, today);
    if (!resolved.date) {
      return { raw, name: name || raw, date: null, status: 'invalid', error: resolved.error || 'Nieprawidłowa data' };
    }
    return { raw, name, date: toIsoDate(resolved.date), status: 'valid', error: null };
  }

  // 4. Format DD.MM / DD-MM / DD/MM (z ochroną przed "3.2%" albo "1.5l")
  const dmRegex = /(?:^|[\s\-–—:;,(])(\d{1,2})([./-])(\d{1,2})(?![%\d])(?=$|[\s.,;!?\n])/g;
  let dmMatch;
  while ((dmMatch = dmRegex.exec(raw)) !== null) {
    const afterChar = raw.slice(dmMatch.index + dmMatch[0].length);
    // Jeśli bezpośrednio po liczbie stoi jednostka (np. 1.5l, 3.2kg, 0.5g), pomiń jako ilość/procent
    if (/^(?:%|kg|g|ml|l|mg|szt)\b/i.test(afterChar.trimStart()) && dmMatch[2] === '.' && dmMatch[3].length === 1) {
      continue;
    }
    if (/^(?:%|kg|g|ml|l)\b/i.test(afterChar)) {
      continue;
    }
    const fullOffset = dmMatch.index + dmMatch[0].indexOf(dmMatch[1]);
    const tokenLen = dmMatch[1].length + 1 + dmMatch[3].length;
    const d = Number(dmMatch[1]);
    const m = Number(dmMatch[3]);
    const name = stripMatchedDate(raw, fullOffset, tokenLen);
    const resolved = resolveYearlessDate(m, d, today);
    if (!resolved.date) {
      return { raw, name: name || raw, date: null, status: 'invalid', error: resolved.error || 'Nieprawidłowa data' };
    }
    return { raw, name, date: toIsoDate(resolved.date), status: 'valid', error: null };
  }

  // 5. Wyrażenia względne: "za X dni", "+X dni", "+Xd", "za X tygodnie", "za X mies."
  const numberWordAlt = Array.from(NUMBER_WORDS.keys()).join('|');
  const relDaysRegex = new RegExp(
    `(?:^|[\\s\\-–—:;,()])(?:za\\s+(\\d+|${numberWordAlt})\\s*(?:dzien|dni|dnia|d)|\\+(\\d+)\\s*(?:dzien|dni|dnia|d)?)(?=$|[\\s.,;!?\\n])`,
    'i'
  );
  const relDaysMatch = folded.match(relDaysRegex);
  if (relDaysMatch) {
    const token = relDaysMatch[1] || relDaysMatch[2];
    const count = parseCountToken(token);
    if (count !== null) {
      const inner = relDaysMatch[0].replace(/^[\s\-–—:;,()]+/, '');
      const startIdx = relDaysMatch.index + (relDaysMatch[0].length - inner.length);
      const name = stripMatchedDate(raw, startIdx, inner.length);
      return { raw, name, date: toIsoDate(addDays(today, count)), status: 'valid', error: null };
    }
  }

  const relWeeksRegex = new RegExp(
    `(?:^|[\\s\\-–—:;,()])za\\s+(?:(\\d+|${numberWordAlt})\\s+)?(?:tydzien|tygodnie|tygodni|tyg)(?=$|[\\s.,;!?\\n])`,
    'i'
  );
  const relWeeksMatch = folded.match(relWeeksRegex);
  if (relWeeksMatch) {
    const count = relWeeksMatch[1] ? parseCountToken(relWeeksMatch[1]) : 1;
    if (count !== null) {
      const inner = relWeeksMatch[0].replace(/^[\s\-–—:;,()]+/, '');
      const startIdx = relWeeksMatch.index + (relWeeksMatch[0].length - inner.length);
      const name = stripMatchedDate(raw, startIdx, inner.length);
      return { raw, name, date: toIsoDate(addDays(today, count * 7)), status: 'valid', error: null };
    }
  }

  const relMonthsRegex = new RegExp(
    `(?:^|[\\s\\-–—:;,()])za\\s+(?:(\\d+|${numberWordAlt})\\s+)?(?:miesiac|miesiace|miesiecy|msc)(?=$|[\\s.,;!?\\n])`,
    'i'
  );
  const relMonthsMatch = folded.match(relMonthsRegex);
  if (relMonthsMatch) {
    const count = relMonthsMatch[1] ? parseCountToken(relMonthsMatch[1]) : 1;
    if (count !== null) {
      const inner = relMonthsMatch[0].replace(/^[\s\-–—:;,()]+/, '');
      const startIdx = relMonthsMatch.index + (relMonthsMatch[0].length - inner.length);
      const name = stripMatchedDate(raw, startIdx, inner.length);
      return { raw, name, date: toIsoDate(addMonths(today, count)), status: 'valid', error: null };
    }
  }

  // 6. Dziś / jutro / pojutrze
  const simpleRelMatch = folded.match(/(?:^|[\s\-–—:;,()])(?:(?:na|do)\s+)?(dzisiaj|dzis|jutro|pojutrze)(?=$|[\s.,;!?\n])/i);
  if (simpleRelMatch) {
    const word = simpleRelMatch[1].toLowerCase();
    const offset = word === 'pojutrze' ? 2 : word === 'jutro' ? 1 : 0;
    const inner = simpleRelMatch[0].replace(/^[\s\-–—:;,()]+/, '');
    const startIdx = simpleRelMatch.index + (simpleRelMatch[0].length - inner.length);
    const name = stripMatchedDate(raw, startIdx, inner.length);
    return { raw, name, date: toIsoDate(addDays(today, offset)), status: 'valid', error: null };
  }

  // 7. Dni tygodnia po polsku (najbliższe nadchodzące wystąpienie)
  const weekdayAlt = Array.from(WEEKDAY_MAP.keys()).join('|');
  const weekdayRegex = new RegExp(
    `(?:^|[\\s\\-–—:;,()])(?:(?:w|we|na|do)\\s+)?(${weekdayAlt})(?=$|[\\s.,;!?\\n])`,
    'i'
  );
  const weekdayMatch = folded.match(weekdayRegex);
  if (weekdayMatch) {
    const targetDow = WEEKDAY_MAP.get(weekdayMatch[1].toLowerCase());
    if (typeof targetDow === 'number') {
      const todayDow = today.getDay();
      let diff = (targetDow - todayDow + 7) % 7;
      if (diff === 0) diff = 7; // Najbliższy kolejny taki dzień tygodnia
      const inner = weekdayMatch[0].replace(/^[\s\-–—:;,()]+/, '');
      const startIdx = weekdayMatch.index + (weekdayMatch[0].length - inner.length);
      const name = stripMatchedDate(raw, startIdx, inner.length);
      return { raw, name, date: toIsoDate(addDays(today, diff)), status: 'valid', error: null };
    }
  }

  // Brak rozpoznanej daty — zwracamy samą oczyszczoną nazwę
  return {
    raw,
    name: cleanProductName(raw),
    date: null,
    status: 'missing-date',
    error: null,
  };
}

/**
 * Rozbija tekst wejściowy (wielolinijkowy lub oddzielony przecinkami/średnikami)
 * z zachowaniem przecinków ułamkowych wewnątrz liczb (np. "Mleko 3,2% jutro, Ser 12.12").
 * @param {string} input
 * @param {Date} [now]
 * @returns {Array<ReturnType<typeof parseSingleEntry>>}
 */
export function parseBatchInput(input, now = new Date()) {
  if (typeof input !== 'string' || !input.trim()) return [];
  const chunks = input
    .split(/\r?\n|;|,(?!\d)/)
    .map((part) => part.trim())
    .filter(Boolean);
  return chunks.map((chunk) => parseSingleEntry(chunk, now));
}

/**
 * Oblicza różnicę dni między datą produktu a dzisiejszą datą lokalną
 * oraz zwraca status sygnalizacji świetlnej i czytelną etykietę po polsku.
 * @param {string} isoDate
 * @param {Date} [now]
 * @returns {{
 *   diffDays: number,
 *   level: 'urgent' | 'warning' | 'ok',
 *   label: string,
 *   shortLabel: string,
 *   displayDate: string,
 *   isExpired: boolean
 * }}
 */
export function getProductStatus(isoDate, now = new Date()) {
  const target = parseIsoDate(isoDate);
  const today = getLocalToday(now);
  if (!target) {
    return {
      diffDays: 0,
      level: 'urgent',
      label: 'Nieznana data',
      shortLabel: '?',
      displayDate: isoDate,
      isExpired: false,
    };
  }

  const msPerDay = 86400000;
  const diffDays = Math.round((target.getTime() - today.getTime()) / msPerDay);
  const displayDate = formatDisplayDate(isoDate);

  if (diffDays < 0) {
    const ago = Math.abs(diffDays);
    const label = ago === 1 ? 'Po terminie (wczoraj)' : `Po terminie (${ago} dni temu)`;
    return { diffDays, level: 'urgent', label, shortLabel: `${diffDays}d`, displayDate, isExpired: true };
  }
  if (diffDays === 0) {
    return { diffDays, level: 'urgent', label: 'Dziś!', shortLabel: 'Dziś', displayDate, isExpired: false };
  }
  if (diffDays === 1) {
    return { diffDays, level: 'urgent', label: 'Jutro', shortLabel: 'Jutro', displayDate, isExpired: false };
  }
  if (diffDays <= 3) {
    return { diffDays, level: 'warning', label: `Za ${diffDays} dni`, shortLabel: `+${diffDays}d`, displayDate, isExpired: false };
  }
  return { diffDays, level: 'ok', label: `Za ${diffDays} dni`, shortLabel: `+${diffDays}d`, displayDate, isExpired: false };
}

/**
 * Zwraca czytelną polską datę opisową (np. "28 lis 2026") na potrzeby nagłówków i PNG.
 * @param {Date} [now]
 * @returns {string}
 */
export function formatPolishTodayLong(now = new Date()) {
  const d = getLocalToday(now);
  return `${d.getDate()} ${POLISH_MONTH_SHORT[d.getMonth()]} ${d.getFullYear()}`;
}
