/**
 * @file parser.js
 * W 100% deterministyczny polski parser dat ważności produktów (zero API / zero AI).
 * Zoptymalizowany pod dyktowanie głosowe bez interpunkcji, potoczne zwroty kuchenne,
 * czyszczenie słów-wypełniaczy oraz automatyczne dopasowanie ikonek jedzenia.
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

const LEADING_FILLERS = [
  'do tego', 'poza tym', 'a takze', 'dodatkowo', 'jeszcze',
  'kupilem', 'kupilam', 'wzialem', 'wzielam', 'mam', 'mamy',
  'jest', 'sa', 'zostalo', 'zostala', 'dodaj', 'wpisz',
  'wazne do', 'wazna do', 'wazny do', 'termin do',
  'wazne', 'wazna', 'wazny', 'oraz', 'plus', 'no', 'to', 'do', 'na', 'i', 'a',
];

const TRAILING_FILLERS = [
  'wazne do', 'wazna do', 'wazny do', 'termin do', 'do tego',
  'wazne', 'wazna', 'wazny', 'termin', 'oraz', 'plus', 'do', 'na', 'i', 'a',
];

const FOOD_CATEGORIES = [
  { icon: '🥛', category: 'dairy', keywords: ['mleko', 'kefir', 'maslank', 'smietan', 'jogurt', 'twarog', 'twaroz', 'serek', 'skyr', 'ricotta'] },
  { icon: '🧀', category: 'cheese', keywords: ['ser', 'mozzarella', 'parmezan', 'cheddar', 'feta', 'gouda', 'camembert', 'maslo', 'margaryn'] },
  { icon: '🥚', category: 'egg', keywords: ['jajk', 'jaja', 'jajo'] },
  { icon: '🥩', category: 'meat', keywords: ['szynk', 'mieso', 'kurczak', 'indyk', 'wolowin', 'wieprzow', 'kielbas', 'parowk', 'kabanos', 'boczek', 'salami', 'pasztet', 'schab', 'poledwic', 'mielone'] },
  { icon: '🐟', category: 'fish', keywords: ['ryb', 'losos', 'sledz', 'tunczyk', 'dorsz', 'makrel', 'pstrag', 'krewet'] },
  { icon: '🍞', category: 'bakery', keywords: ['chleb', 'bulk', 'bagietk', 'tost', 'pieczyw', 'rogal', 'tortilla', 'ciasto', 'drozdzowk'] },
  { icon: '🥬', category: 'veg', keywords: ['salat', 'szpinak', 'rukola', 'kapust', 'ogorek', 'pomidor', 'papryk', 'marchew', 'brokul', 'cukini', 'pieczark', 'grzyb', 'cebula', 'warzyw', 'awokado', 'rzodkiew'] },
  { icon: '🍎', category: 'fruit', keywords: ['jablk', 'banan', 'truskawk', 'malin', 'borowk', 'jagod', 'pomarancz', 'cytryn', 'winogron', 'gruszk', 'owoc'] },
  { icon: '🧃', category: 'drink', keywords: ['sok', 'woda', 'napoj', 'lemoniad', 'koktajl', 'smoothie', 'kompot', 'piwo', 'wino'] },
  { icon: '🍲', category: 'meal', keywords: ['zupa', 'rosol', 'barszcz', 'pierog', 'nalesnik', 'kotlet', 'hummus', 'sos', 'majonez', 'ketchup', 'musztard', 'tofu'] },
];

/**
 * Składa znak po znaku do postaci bez polskich znaków diakrytycznych
 * z gwarancją zachowania 1:1 indeksów znaków w oryginalnym ciągu.
 * @param {string} text
 * @returns {string}
 */
export function foldPolish(text) {
  let out = '';
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const lower = ch.toLowerCase();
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
  return out;
}

/**
 * Zwraca ikonę i kategorię kolorystyczną jedzenia na podstawie lokalnego słownika (zero AI).
 * @param {string} name
 * @returns {{ icon: string, category: string }}
 */
export function getFoodMeta(name) {
  if (typeof name !== 'string' || !name.trim()) return { icon: '🥗', category: 'veg' };
  const folded = foldPolish(name);
  for (const group of FOOD_CATEGORIES) {
    for (const kw of group.keywords) {
      if (folded.includes(kw)) return { icon: group.icon, category: group.category };
    }
  }
  return { icon: '🥗', category: 'veg' };
}

/**
 * Dopasowuje estetyczną ikonkę jedzenia na podstawie lokalnego słownika (zero AI).
 * @param {string} name
 * @returns {string}
 */
export function getFoodIcon(name) {
  return getFoodMeta(name).icon;
}

export function getLocalToday(now = new Date()) {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

export function toIsoDate(date) {
  const y = String(date.getFullYear()).padStart(4, '0');
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseIsoDate(iso) {
  if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [y, m, d] = iso.split('-').map(Number);
  return buildValidatedDate(y, m, d);
}

export function formatDisplayDate(iso) {
  if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const [y, m, d] = iso.split('-');
  return `${d}.${m}.${y}`;
}

export function formatShortDate(iso) {
  if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const [, m, d] = iso.split('-');
  return `${d}.${m}`;
}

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

export function addDays(base, days) {
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + days);
}

export function addMonths(base, months) {
  const targetMonthIndex = base.getMonth() + months;
  const probe = new Date(base.getFullYear(), targetMonthIndex, 1);
  const lastDay = new Date(probe.getFullYear(), probe.getMonth() + 1, 0).getDate();
  const clampedDay = Math.min(base.getDate(), lastDay);
  return new Date(probe.getFullYear(), probe.getMonth(), clampedDay);
}

function resolveYearlessDate(month, day, today) {
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return {
      date: null,
      error: `Nieprawidłowa data: ${String(day).padStart(2, '0')}.${String(month).padStart(2, '0')}`,
    };
  }
  const y = today.getFullYear();
  let candidate = buildValidatedDate(y, month, day);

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

function parseCountToken(raw) {
  if (/^\d+$/.test(raw)) {
    const num = Number(raw);
    return num >= 0 && num <= 3650 ? num : null;
  }
  const folded = foldPolish(raw);
  return NUMBER_WORDS.has(folded) ? NUMBER_WORDS.get(folded) : null;
}

/**
 * Usuwa z początku i końca nazwy słowa-wypełniacze z dyktowania głosowego
 * ("do tego", "i", "oraz", "plus", "a także", "mam", "jest", "do", "ważne do", "ważna do")
 * i nakłada limit 80 znaków dopiero na pojedynczy produkt.
 * @param {string} raw
 * @returns {string}
 */
export function cleanProductName(raw) {
  let text = String(raw)
    .replace(/^[\s\-–—:,;.!?]+|[\s\-–—:,;.!?]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  let changed = true;
  while (changed && text.length > 0) {
    changed = false;
    const folded = foldPolish(text);

    for (const phrase of LEADING_FILLERS) {
      if (folded === phrase) {
        text = '';
        changed = true;
        break;
      }
      if (folded.startsWith(`${phrase} `)) {
        text = text.slice(phrase.length).replace(/^[\s\-–—:,;.]+/, '').trim();
        changed = true;
        break;
      }
    }
    if (!text) break;

    const foldedAfterLead = foldPolish(text);
    for (const phrase of TRAILING_FILLERS) {
      if (foldedAfterLead === phrase) {
        text = '';
        changed = true;
        break;
      }
      if (foldedAfterLead.endsWith(` ${phrase}`)) {
        text = text.slice(0, text.length - phrase.length).replace(/[\s\-–—:,;.]+$/, '').trim();
        changed = true;
        break;
      }
    }
  }

  if (!text) return '';
  // Kapitalizacja pierwszej litery (np. po podziale ciągu mówionego z mikrofonu)
  const first = text[0];
  const second = text[1] || '';
  if (first === first.toLowerCase() && second === second.toLowerCase()) {
    text = first.toUpperCase() + text.slice(1);
  }
  return text.slice(0, 80);
}

/**
 * Wyszukuje wszystkie niepokrywające się wzorce dat w tekście (pod dyktowanie bez przecinków).
 * @param {string} raw
 * @param {Date} today
 * @returns {Array<{
 *   start: number,
 *   end: number,
 *   date: string | null,
 *   status: 'valid' | 'invalid',
 *   error: string | null,
 *   tag?: 'frozen' | 'opened'
 * }>}
 */
function findAllDateMatches(raw, today) {
  const folded = foldPolish(raw);
  const matches = [];

  const overlaps = (start, end) =>
    matches.some((m) => !(end <= m.start || start >= m.end));

  const addMatch = (start, end, payload) => {
    if (start >= end || overlaps(start, end)) return;
    matches.push({ start, end, ...payload });
  };

  const prefixRegex = /(?:^|[\s\-–—:;,()])((?:(?:wa[zż]n[eaąy]|termin)\s+)?(?:do|na)\s+)?/;
  const BOUNDARY_START = '(?:^|[\\s\\-–—:;,()])';
  const BOUNDARY_END = '(?=$|[\\s.,;!?\\n])';
  const PREFIX_OPT = '(?:(?:(?:wazne|wazna|wazny|termin)\\s+)?(?:do|na)\\s+)?';

  // 1. ISO YYYY-MM-DD
  {
    const rx = new RegExp(`${BOUNDARY_START}${PREFIX_OPT}(\\d{4})[-./](\\d{1,2})[-./](\\d{1,2})${BOUNDARY_END}`, 'g');
    let m;
    while ((m = rx.exec(folded)) !== null) {
      const leadLen = m[0].length - m[0].replace(/^[\s\-–—:;,()]+/, '').length;
      const start = m.index + leadLen;
      const end = m.index + m[0].length;
      const dt = buildValidatedDate(Number(m[1]), Number(m[2]), Number(m[3]));
      addMatch(start, end, dt
        ? { date: toIsoDate(dt), status: 'valid', error: null }
        : { date: null, status: 'invalid', error: `Nieprawidłowa data: ${m[1]}-${m[2]}-${m[3]}` });
    }
  }

  // 2. DD.MM.YYYY / DD-MM-YYYY / DD/MM/YYYY
  {
    const rx = new RegExp(`${BOUNDARY_START}${PREFIX_OPT}(\\d{1,2})[./-](\\d{1,2})[./-](\\d{4}|\\d{2})${BOUNDARY_END}`, 'g');
    let m;
    while ((m = rx.exec(folded)) !== null) {
      const leadLen = m[0].length - m[0].replace(/^[\s\-–—:;,()]+/, '').length;
      const start = m.index + leadLen;
      const end = m.index + m[0].length;
      let y = Number(m[3]);
      if (m[3].length === 2) y += 2000;
      const dt = buildValidatedDate(y, Number(m[2]), Number(m[1]));
      addMatch(start, end, dt
        ? { date: toIsoDate(dt), status: 'valid', error: null }
        : { date: null, status: 'invalid', error: `Nieprawidłowa data: ${m[1]}.${m[2]}.${y}` });
    }
  }

  // 3. Nazwy miesięcy po polsku: np. "do 12 grudnia", "5 sty 2027"
  {
    const monthAlt = Array.from(MONTH_MAP.keys()).join('|');
    const rx = new RegExp(
      `${BOUNDARY_START}${PREFIX_OPT}(\\d{1,2})\\s+(${monthAlt})(?:\\s+(\\d{4}))?${BOUNDARY_END}`,
      'g'
    );
    let m;
    while ((m = rx.exec(folded)) !== null) {
      const leadLen = m[0].length - m[0].replace(/^[\s\-–—:;,()]+/, '').length;
      const start = m.index + leadLen;
      const end = m.index + m[0].length;
      const dNum = Number(m[1]);
      const mNum = MONTH_MAP.get(m[2]);
      const yNum = m[3] ? Number(m[3]) : null;
      if (yNum !== null) {
        const dt = buildValidatedDate(yNum, mNum, dNum);
        addMatch(start, end, dt
          ? { date: toIsoDate(dt), status: 'valid', error: null }
          : { date: null, status: 'invalid', error: `Nieprawidłowa data: ${dNum} ${m[2]} ${yNum}` });
      } else {
        const res = resolveYearlessDate(mNum, dNum, today);
        addMatch(start, end, res.date
          ? { date: toIsoDate(res.date), status: 'valid', error: null }
          : { date: null, status: 'invalid', error: res.error || 'Nieprawidłowa data' });
      }
    }
  }

  // 4. DD.MM / DD-MM / DD/MM (z ochroną przed "3.2%" i "1.5l")
  {
    const rx = new RegExp(`${BOUNDARY_START}${PREFIX_OPT}(\\d{1,2})([./-])(\\d{1,2})(?![%\\d])${BOUNDARY_END}`, 'g');
    let m;
    while ((m = rx.exec(folded)) !== null) {
      const after = folded.slice(m.index + m[0].length);
      if (/^(?:%|kg|g|ml|l|mg|szt)\b/i.test(after.trimStart()) && m[2] === '.' && m[3].length === 1) {
        continue;
      }
      if (/^(?:%|kg|g|ml|l)\b/i.test(after)) {
        continue;
      }
      const leadLen = m[0].length - m[0].replace(/^[\s\-–—:;,()]+/, '').length;
      const start = m.index + leadLen;
      const end = m.index + m[0].length;
      const res = resolveYearlessDate(Number(m[3]), Number(m[1]), today);
      addMatch(start, end, res.date
        ? { date: toIsoDate(res.date), status: 'valid', error: null }
        : { date: null, status: 'invalid', error: res.error || 'Nieprawidłowa data' });
    }
  }

  // 5. Potoczne zwroty wielowyrazowe (kuchenne i potoczne bez AI)
  {
    const colloquialRules = [
      {
        pattern: `${BOUNDARY_START}${PREFIX_OPT}(?:koniec|do konca)\\s+tygodnia${BOUNDARY_END}`,
        resolve: () => {
          const dow = today.getDay();
          const diff = dow === 0 ? 0 : 7 - dow;
          return { date: toIsoDate(addDays(today, diff)), status: 'valid', error: null };
        },
      },
      {
        pattern: `${BOUNDARY_START}(?:na|w|do)\\s+weekend(?:u)?${BOUNDARY_END}`,
        resolve: () => {
          const dow = today.getDay();
          const diff = dow === 6 ? 7 : (6 - dow + 7) % 7;
          return { date: toIsoDate(addDays(today, diff)), status: 'valid', error: null };
        },
      },
      {
        pattern: `${BOUNDARY_START}po\\s+weekendzie${BOUNDARY_END}`,
        resolve: () => {
          const dow = today.getDay();
          const diff = dow === 1 ? 7 : (8 - dow) % 7 || 7;
          return { date: toIsoDate(addDays(today, diff)), status: 'valid', error: null };
        },
      },
      {
        pattern: `${BOUNDARY_START}za\\s+poltora\\s+tygodnia${BOUNDARY_END}`,
        resolve: () => ({ date: toIsoDate(addDays(today, 10)), status: 'valid', error: null }),
      },
      {
        pattern: `${BOUNDARY_START}(?:za\\s+(?:pare|kilka)\\s+dni|na\\s+dniach)${BOUNDARY_END}`,
        resolve: () => ({ date: toIsoDate(addDays(today, 3)), status: 'valid', error: null }),
      },
      {
        pattern: `${BOUNDARY_START}(?:w\\s+przyszlym\\s+tygodniu|przyszly\\s+tydzien)${BOUNDARY_END}`,
        resolve: () => ({ date: toIsoDate(addDays(today, 7)), status: 'valid', error: null }),
      },
      {
        pattern: `${BOUNDARY_START}za\\s+pol\\s+roku${BOUNDARY_END}`,
        resolve: () => ({ date: toIsoDate(addMonths(today, 6)), status: 'valid', error: null }),
      },
      {
        pattern: `${BOUNDARY_START}(?:do\\s+zamrazarki|w\\s+zamrazarce|zamrozone|zamrozic)${BOUNDARY_END}`,
        resolve: () => ({ date: toIsoDate(addDays(today, 30)), status: 'valid', error: null, tag: 'frozen' }),
      },
      {
        pattern: `${BOUNDARY_START}(?:otwarte|otworzylem|otworzylam|napoczete)${BOUNDARY_END}`,
        resolve: () => ({ date: toIsoDate(addDays(today, 3)), status: 'valid', error: null, tag: 'opened' }),
      },
    ];

    for (const rule of colloquialRules) {
      const rx = new RegExp(rule.pattern, 'g');
      let m;
      while ((m = rx.exec(folded)) !== null) {
        const leadLen = m[0].length - m[0].replace(/^[\s\-–—:;,()]+/, '').length;
        addMatch(m.index + leadLen, m.index + m[0].length, rule.resolve());
      }
    }
  }

  // 6. Wyrażenia względne ("za X dni", "+Xd", "za tydzień", "za X miesięcy")
  {
    const numAlt = Array.from(NUMBER_WORDS.keys()).join('|');

    const rxDays = new RegExp(
      `${BOUNDARY_START}${PREFIX_OPT}(?:za\\s+(\\d+|${numAlt})\\s*(?:dzien|dni|dnia|d)|\\+(\\d+)\\s*(?:dzien|dni|dnia|d)?)${BOUNDARY_END}`,
      'g'
    );
    let m;
    while ((m = rxDays.exec(folded)) !== null) {
      const count = parseCountToken(m[1] || m[2]);
      if (count !== null) {
        const leadLen = m[0].length - m[0].replace(/^[\s\-–—:;,()]+/, '').length;
        addMatch(m.index + leadLen, m.index + m[0].length, {
          date: toIsoDate(addDays(today, count)),
          status: 'valid',
          error: null,
        });
      }
    }

    const rxWeeks = new RegExp(
      `${BOUNDARY_START}${PREFIX_OPT}za\\s+(?:(\\d+|${numAlt})\\s+)?(?:tydzien|tygodnie|tygodni|tyg)${BOUNDARY_END}`,
      'g'
    );
    while ((m = rxWeeks.exec(folded)) !== null) {
      const count = m[1] ? parseCountToken(m[1]) : 1;
      if (count !== null) {
        const leadLen = m[0].length - m[0].replace(/^[\s\-–—:;,()]+/, '').length;
        addMatch(m.index + leadLen, m.index + m[0].length, {
          date: toIsoDate(addDays(today, count * 7)),
          status: 'valid',
          error: null,
        });
      }
    }

    const rxMonths = new RegExp(
      `${BOUNDARY_START}${PREFIX_OPT}za\\s+(?:(\\d+|${numAlt})\\s+)?(?:miesiac|miesiace|miesiecy|msc)${BOUNDARY_END}`,
      'g'
    );
    while ((m = rxMonths.exec(folded)) !== null) {
      const count = m[1] ? parseCountToken(m[1]) : 1;
      if (count !== null) {
        const leadLen = m[0].length - m[0].replace(/^[\s\-–—:;,()]+/, '').length;
        addMatch(m.index + leadLen, m.index + m[0].length, {
          date: toIsoDate(addMonths(today, count)),
          status: 'valid',
          error: null,
        });
      }
    }
  }

  // 7. Dziś / jutro / pojutrze (z ochroną przed "Dzisiaj kupiłem..." na początku zdania)
  {
    const rx = new RegExp(`${BOUNDARY_START}(${PREFIX_OPT})(dzisiaj|dzis|jutro|pojutrze)${BOUNDARY_END}`, 'g');
    let m;
    while ((m = rx.exec(folded)) !== null) {
      const hasPrefix = Boolean(m[1] && m[1].trim());
      const word = m[2];
      const leadLen = m[0].length - m[0].replace(/^[\s\-–—:;,()]+/, '').length;
      const start = m.index + leadLen;
      const end = m.index + m[0].length;
      if ((word === 'dzis' || word === 'dzisiaj') && !hasPrefix && !cleanProductName(raw.slice(0, start)) && folded.slice(end).trim().length > 0) {
        continue;
      }
      const offset = word === 'pojutrze' ? 2 : word === 'jutro' ? 1 : 0;
      addMatch(start, end, {
        date: toIsoDate(addDays(today, offset)),
        status: 'valid',
        error: null,
      });
    }
  }

  // 8. Dni tygodnia (w tym z "przyszłego" / "następnego")
  {
    const wdAlt = Array.from(WEEKDAY_MAP.keys()).join('|');
    const rx = new RegExp(
      `${BOUNDARY_START}(?:(?:(?:wazne|wazna|wazny|termin)\\s+)?(?:w|we|na|do)\\s+)?((?:przyszly|przyszlego|przyszla|nastepny|nastepnego|nastepna)\\s+)?(${wdAlt})${BOUNDARY_END}`,
      'g'
    );
    let m;
    while ((m = rx.exec(folded)) !== null) {
      const targetDow = WEEKDAY_MAP.get(m[2]);
      if (typeof targetDow === 'number') {
        let diff = (targetDow - today.getDay() + 7) % 7;
        if (diff === 0) diff = 7;
        if (m[1] && diff < 7) {
          // Jeśli mówimy "przyszły piątek" w poniedziałek, lub "w przyszły piątek"
          diff += 7;
        }
        const leadLen = m[0].length - m[0].replace(/^[\s\-–—:;,()]+/, '').length;
        addMatch(m.index + leadLen, m.index + m[0].length, {
          date: toIsoDate(addDays(today, diff)),
          status: 'valid',
          error: null,
        });
      }
    }
  }

  matches.sort((a, b) => a.start - b.start);
  void prefixRegex;
  return matches;
}

/**
 * Parsuje pojedynczy wpis produktu.
 */
export function parseSingleEntry(rawEntry, now = new Date()) {
  const raw = typeof rawEntry === 'string' ? rawEntry.trim() : '';
  if (!raw) {
    return { raw: '', name: '', date: null, status: 'invalid', error: 'Pusty wpis' };
  }
  const today = getLocalToday(now);
  const matches = findAllDateMatches(raw, today);
  if (matches.length === 0) {
    return {
      raw,
      name: cleanProductName(raw),
      date: null,
      status: 'missing-date',
      error: null,
    };
  }
  const first = matches[0];
  const rawName = `${raw.slice(0, first.start)} ${raw.slice(first.end)}`;
  const name = cleanProductName(rawName);
  if (first.status === 'invalid') {
    return {
      raw,
      name: name || cleanProductName(raw),
      date: null,
      status: 'invalid',
      error: first.error || 'Nieprawidłowa data',
    };
  }
  return {
    raw,
    name,
    date: first.date,
    status: 'valid',
    error: null,
    tag: first.tag,
  };
}

/**
 * Rozbija cały tekst wejściowy (z przecinkami LUB ciągłe dyktowanie głosowe bez interpunkcji)
 * używając wykrytych wzorców dat jako naturalnych separatorów końca każdego produktu.
 * @param {string} input
 * @param {Date} [now]
 */
export function parseBatchInput(input, now = new Date()) {
  if (typeof input !== 'string' || !input.trim()) return [];
  const today = getLocalToday(now);

  // Dzielenie po jawnych separatorach linii / średnika / przecinka (z zachowaniem 3,2%)
  const segments = input
    .split(/\r?\n|;|,(?!\d)/)
    .map((part) => part.trim())
    .filter(Boolean);

  const results = [];

  for (const segment of segments) {
    const matches = findAllDateMatches(segment, today);
    if (matches.length === 0) {
      const cleaned = cleanProductName(segment);
      if (cleaned) {
        results.push({
          raw: segment,
          name: cleaned,
          date: null,
          status: 'missing-date',
          error: null,
        });
      }
      continue;
    }

    let cursor = 0;
    for (let idx = 0; idx < matches.length; idx += 1) {
      const m = matches[idx];
      const nameSlice = segment.slice(cursor, m.start);
      let name = cleanProductName(nameSlice);
      const rawChunk = segment.slice(cursor, m.end).trim();

      // Jeśli data stała na samym początku przed nazwą (np. "12.12 Szynka") i to jedyna data w segmencie
      if (!name && idx === 0 && matches.length === 1) {
        name = cleanProductName(segment.slice(m.end));
        cursor = segment.length;
      } else {
        cursor = m.end;
      }

      if (m.status === 'invalid') {
        results.push({
          raw: rawChunk,
          name: name || cleanProductName(rawChunk),
          date: null,
          status: 'invalid',
          error: m.error || 'Nieprawidłowa data',
        });
      } else {
        results.push({
          raw: rawChunk,
          name,
          date: m.date,
          status: 'valid',
          error: null,
          tag: m.tag,
        });
      }
    }

    // Ewentualna końcówka po ostatniej dacie bez przypisanej daty
    if (cursor < segment.length) {
      const tailRaw = segment.slice(cursor).trim();
      const tailName = cleanProductName(tailRaw);
      if (tailName) {
        results.push({
          raw: tailRaw,
          name: tailName,
          date: null,
          status: 'missing-date',
          error: null,
        });
      }
    }
  }

  return results;
}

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
      freshnessPct: 0,
    };
  }

  const msPerDay = 86400000;
  const diffDays = Math.round((target.getTime() - today.getTime()) / msPerDay);
  const displayDate = formatDisplayDate(isoDate);
  // Pasek świeżości skalowany w oknie 0..14 dni
  const freshnessPct = Math.max(4, Math.min(100, Math.round((Math.max(0, diffDays) / 14) * 100)));

  if (diffDays < 0) {
    const ago = Math.abs(diffDays);
    const label = ago === 1 ? 'Po terminie (wczoraj)' : `Po terminie (${ago} dni temu)`;
    return { diffDays, level: 'urgent', label, shortLabel: `${diffDays}d`, displayDate, isExpired: true, freshnessPct: 4 };
  }
  if (diffDays === 0) {
    return { diffDays, level: 'urgent', label: 'Dziś!', shortLabel: 'Dziś', displayDate, isExpired: false, freshnessPct: 10 };
  }
  if (diffDays === 1) {
    return { diffDays, level: 'urgent', label: 'Jutro', shortLabel: 'Jutro', displayDate, isExpired: false, freshnessPct: 18 };
  }
  if (diffDays <= 3) {
    return { diffDays, level: 'warning', label: `Za ${diffDays} dni`, shortLabel: `+${diffDays}d`, displayDate, isExpired: false, freshnessPct };
  }
  return { diffDays, level: 'ok', label: `Za ${diffDays} dni`, shortLabel: `+${diffDays}d`, displayDate, isExpired: false, freshnessPct };
}

export function formatPolishTodayLong(now = new Date()) {
  const d = getLocalToday(now);
  return `${d.getDate()} ${POLISH_MONTH_SHORT[d.getMonth()]} ${d.getFullYear()}`;
}
