/**
 * @file parser.js
 * W 100% deterministyczny polski parser dat ważności produktów (zero API / zero AI).
 * Zoptymalizowany pod dyktowanie głosowe bez interpunkcji, słowne daty polskie (1–31),
 * złożone daty wieloletnie ("do lutego za dwa lata", "w marcu przyszłego roku", "02.2028"),
 * potoczne zwroty kuchenne, współdzielony kontekst miesiąca ("i to wszystko w grudniu"),
 * czyszczenie słów-wypełniaczy, normalizację nazw (js/normalizer.js) oraz lokalną bazę produktów (js/products-db.js).
 */

import { foldPolish, normalizeProductName } from './normalizer.js';
import { lookupProductMeta } from './products-db.js';

export { foldPolish, normalizeProductName };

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

// Wyłącznie pełne nazwy miesięcy (bez skrótów jak "sie" = "się", "lis", "mar") do reguł bez dnia
const FULL_MONTH_MAP = new Map([
  ['styczen', 1], ['stycznia', 1], ['styczniu', 1], ['styczniowi', 1],
  ['luty', 2], ['lutego', 2], ['lutym', 2],
  ['marzec', 3], ['marca', 3], ['marcu', 3],
  ['kwiecien', 4], ['kwietnia', 4], ['kwietniu', 4],
  ['maj', 5], ['maja', 5], ['maju', 5],
  ['czerwiec', 6], ['czerwca', 6], ['czerwcu', 6],
  ['lipiec', 7], ['lipca', 7], ['lipcu', 7],
  ['sierpien', 8], ['sierpnia', 8], ['sierpniu', 8],
  ['wrzesien', 9], ['wrzesnia', 9], ['wrzesniu', 9],
  ['pazdziernik', 10], ['pazdziernika', 10], ['pazdzierniku', 10],
  ['listopad', 11], ['listopada', 11], ['listopadzie', 11],
  ['grudzien', 12], ['grudnia', 12], ['grudniu', 12],
]);

// Miesiące w miejscowniku dla wspólnego kontekstu ("i to wszystko jest w grudniu")
const LOCATIVE_MONTH_MAP = new Map([
  ['styczniu', 1], ['lutym', 2], ['marcu', 3], ['kwietniu', 4],
  ['maju', 5], ['czerwcu', 6], ['lipcu', 7], ['sierpniu', 8],
  ['wrzesniu', 9], ['pazdzierniku', 10], ['listopadzie', 11], ['grudniu', 12],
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
  ['jeden', 1], ['jedna', 1], ['jedno', 1], ['jednego', 1],
  ['dwa', 2], ['dwie', 2], ['dwoch', 2],
  ['trzy', 3], ['trzech', 3],
  ['cztery', 4], ['czterech', 4],
  ['piec', 5], ['pieciu', 5],
  ['szesc', 6], ['szesciu', 6],
  ['siedem', 7], ['siedmiu', 7],
  ['osiem', 8], ['osmiu', 8],
  ['dziewiec', 9], ['dziewieciu', 9],
  ['dziesiec', 10], ['dziesieciu', 10],
  ['jedenascie', 11], ['jedenastu', 11],
  ['dwanascie', 12], ['dwunastu', 12],
  ['trzynascie', 13], ['trzynastu', 13],
  ['czternascie', 14], ['czternastu', 14],
  ['pietnascie', 15], ['pietnastu', 15],
  ['szesnascie', 16], ['szesnastu', 16],
  ['siedemnascie', 17], ['siedemnastu', 17],
  ['osiemnascie', 18], ['osiemnastu', 18],
  ['dziewietnascie', 19], ['dziewietnastu', 19],
  ['dwadziescia', 20], ['dwudziestu', 20],
  ['trzydziesci', 30], ['trzydziestu', 30],
]);

// Polskie liczebniki porządkowe i główne dla dni miesiąca (1–31, w wersji złożonej ASCII z foldPolish)
const SPOKEN_DAY_UNITS = [
  { val: 1, forms: ['pierwszego', 'pierwszy', 'pierwsza', 'pierwszej', 'jeden', 'jednego'] },
  { val: 2, forms: ['drugiego', 'drugi', 'druga', 'drugiej', 'dwa', 'dwoch'] },
  { val: 3, forms: ['trzeciego', 'trzeci', 'trzecia', 'trzeciej', 'trzy', 'trzech'] },
  { val: 4, forms: ['czwartego', 'czwarty', 'czwarta', 'czwartej', 'cztery', 'czterech'] },
  { val: 5, forms: ['piatego', 'piaty', 'piata', 'piatej', 'piec', 'pieciu'] },
  { val: 6, forms: ['szostego', 'szosty', 'szosta', 'szostej', 'szesc', 'szesciu'] },
  { val: 7, forms: ['siodmego', 'siodmy', 'siodma', 'siodmej', 'siedem', 'siedmiu'] },
  { val: 8, forms: ['osmego', 'osmy', 'osma', 'osmej', 'osiem', 'osmiu'] },
  { val: 9, forms: ['dziewiatego', 'dziewiaty', 'dziewiata', 'dziewiatej', 'dziewiec', 'dziewieciu'] },
];

const SPOKEN_DAY_TEENS_TENS = [
  { val: 10, forms: ['dziesiatego', 'dziesiaty', 'dziesiata', 'dziesiatej', 'dziesiec', 'dziesieciu'] },
  { val: 11, forms: ['jedenastego', 'jedenasty', 'jedenasta', 'jedenastej', 'jedenascie', 'jedenastu'] },
  { val: 12, forms: ['dwunastego', 'dwunasty', 'dwunasta', 'dwunastej', 'dwanascie', 'dwunastu'] },
  { val: 13, forms: ['trzynastego', 'trzynasty', 'trzynasta', 'trzynastej', 'trzynascie', 'trzynastu'] },
  { val: 14, forms: ['czternastego', 'czternasty', 'czternasta', 'czternastej', 'czternascie', 'czternastu'] },
  { val: 15, forms: ['pietnastego', 'pietnasty', 'pietnasta', 'pietnastej', 'pietnascie', 'pietnastu'] },
  { val: 16, forms: ['szesnastego', 'szesnasty', 'szesnasta', 'szesnastej', 'szesnascie', 'szesnastu'] },
  { val: 17, forms: ['siedemnastego', 'siedemnasty', 'siedemnasta', 'siedemnastej', 'siedemnascie', 'siedemnastu'] },
  { val: 18, forms: ['osiemnastego', 'osiemnasty', 'osiemnasta', 'osiemnastej', 'osiemnascie', 'osiemnastu'] },
  { val: 19, forms: ['dziewietnastego', 'dziewietnasty', 'dziewietnasta', 'dziewietnastej', 'dziewietnascie', 'dziewietnastu'] },
  { val: 20, forms: ['dwudziestego', 'dwudziesty', 'dwudziesta', 'dwudziestej', 'dwadziescia', 'dwudziestu'] },
  { val: 30, forms: ['trzydziestego', 'trzydziesty', 'trzydziesta', 'trzydziestej', 'trzydziesci', 'trzydziestu'] },
];

const TWENTY_PREFIX = '(?:dwudziestego|dwudziesty|dwudziesta|dwudziestej|dwadziescia|dwudziestu)';
const THIRTY_PREFIX = '(?:trzydziestego|trzydziesty|trzydziesta|trzydziestej|trzydziesci|trzydziestu)';

const SPOKEN_DAY_LOOKUP = new Map();
const SPOKEN_DAY_PATTERNS = [];

// 21–29 i 31 MUSZĄ być przed pojedynczymi 1–20 i 30
for (const u of SPOKEN_DAY_UNITS) {
  const unitAlt = u.forms.join('|');
  SPOKEN_DAY_PATTERNS.push(`${TWENTY_PREFIX}\\s+(?:${unitAlt})`);
  for (const p of ['dwudziestego', 'dwudziesty', 'dwudziesta', 'dwudziestej', 'dwadziescia', 'dwudziestu']) {
    for (const f of u.forms) {
      SPOKEN_DAY_LOOKUP.set(`${p} ${f}`, 20 + u.val);
    }
  }
}
{
  const oneAlt = SPOKEN_DAY_UNITS[0].forms.join('|');
  SPOKEN_DAY_PATTERNS.push(`${THIRTY_PREFIX}\\s+(?:${oneAlt})`);
  for (const p of ['trzydziestego', 'trzydziesty', 'trzydziesta', 'trzydziestej', 'trzydziesci', 'trzydziestu']) {
    for (const f of SPOKEN_DAY_UNITS[0].forms) {
      SPOKEN_DAY_LOOKUP.set(`${p} ${f}`, 31);
    }
  }
}
for (const item of [...SPOKEN_DAY_TEENS_TENS, ...SPOKEN_DAY_UNITS]) {
  SPOKEN_DAY_PATTERNS.push(...item.forms);
  for (const f of item.forms) {
    SPOKEN_DAY_LOOKUP.set(f, item.val);
  }
}

const SPOKEN_DAY_ALT = SPOKEN_DAY_PATTERNS.join('|');

// Porządkowe (dopełniacz) dla dopasowań typu "dwunastego dwunastego" lub samodzielnego "do dwunastego"
const ORDINAL_DAY_ONLY_MAP = new Map([
  ['pierwszego', 1], ['drugiego', 2], ['trzeciego', 3], ['czwartego', 4], ['piatego', 5],
  ['szostego', 6], ['siodmego', 7], ['osmego', 8], ['dziewiatego', 9], ['dziesiatego', 10],
  ['jedenastego', 11], ['dwunastego', 12], ['trzynastego', 13], ['czternastego', 14], ['pietnastego', 15],
  ['szesnastego', 16], ['siedemnastego', 17], ['osiemnastego', 18], ['dziewietnastego', 19],
  ['dwudziestego', 20], ['trzydziestego', 30],
]);
const ORDINAL_MONTH_GENITIVE_MAP = new Map([
  ['pierwszego', 1], ['drugiego', 2], ['trzeciego', 3], ['czwartego', 4], ['piatego', 5],
  ['szostego', 6], ['siodmego', 7], ['osmego', 8], ['dziewiatego', 9], ['dziesiatego', 10],
  ['jedenastego', 11], ['dwunastego', 12],
]);
const ORDINAL_MONTH_GENITIVE_ALT = Array.from(ORDINAL_MONTH_GENITIVE_MAP.keys()).join('|');

const ORDINAL_BASE_KEYS = Array.from(ORDINAL_DAY_ONLY_MAP.keys());
const ORDINAL_DAY_PATTERNS = [];
for (const u of SPOKEN_DAY_UNITS) {
  ORDINAL_DAY_PATTERNS.push(`dwudziestego\\s+${u.forms[0]}`);
  ORDINAL_DAY_ONLY_MAP.set(`dwudziestego ${u.forms[0]}`, 20 + u.val);
}
ORDINAL_DAY_PATTERNS.push(`trzydziestego\\s+${SPOKEN_DAY_UNITS[0].forms[0]}`);
ORDINAL_DAY_ONLY_MAP.set(`trzydziestego ${SPOKEN_DAY_UNITS[0].forms[0]}`, 31);
for (const key of ORDINAL_BASE_KEYS) {
  ORDINAL_DAY_PATTERNS.push(key);
}
const ORDINAL_DAY_ALT = ORDINAL_DAY_PATTERNS.join('|');

function parseSpokenDay(rawFolded) {
  const normalized = rawFolded.trim().replace(/\s+/g, ' ');
  return SPOKEN_DAY_LOOKUP.get(normalized) ?? null;
}

const POLISH_MONTH_SHORT = [
  'sty', 'lut', 'mar', 'kwi', 'maj', 'cze',
  'lip', 'sie', 'wrz', 'paź', 'lis', 'gru',
];

const LEADING_FILLERS = [
  'najlepiej spozyc przed', 'najlepiej spozyc do', 'termin przydatnosci do',
  'termin waznosci do', 'data waznosci do', 'dodaj jeszcze', 'dodaj prosze',
  'prosze dodac', 'dopisz jeszcze', 'wpisz jeszcze', 'chce dodac', 'zapisz jeszcze',
  'a oprocz tego mam jeszcze', 'oprocz tego mam jeszcze', 'a poza tym mam jeszcze',
  'poza tym mam jeszcze', 'a do tego mam jeszcze', 'do tego mam jeszcze',
  'a oprocz tego mam', 'i oprocz tego mam', 'oprocz tego mam',
  'a poza tym mam', 'i poza tym mam', 'poza tym mam',
  'a do tego mam', 'i do tego mam', 'do tego mam',
  'a oprocz tego jeszcze', 'oprocz tego jeszcze', 'a poza tym jeszcze', 'poza tym jeszcze',
  'a oprocz tego', 'i oprocz tego', 'oprocz tego',
  'a poza tym', 'i poza tym', 'poza tym',
  'a do tego', 'i do tego', 'do tego jeszcze', 'do tego',
  'a takze mam', 'a takze', 'a jeszcze mam', 'i jeszcze mam', 'no i jeszcze mam',
  'no i jeszcze', 'jeszcze mam', 'i mam jeszcze', 'mam jeszcze', 'mamy jeszcze',
  'mam tez', 'mamy tez', 'tez mam', 'kupilem jeszcze', 'kupilam jeszcze',
  'kupilem tez', 'kupilam tez', 'wzialem jeszcze', 'wzielam jeszcze',
  'w lodowce mam', 'w lodowce jest', 'w lodowce sa', 'w lodowce jeszcze',
  'z zakupow mam', 'z zakupow', 'ze sklepu', 'do zjedzenia', 'do zuzycia',
  'wazne jest do', 'wazna jest do', 'wazny jest do',
  'przydatne do', 'przydatna do', 'przydatny do', 'waznego do', 'waznej do',
  'dodatkowo mam', 'dodatkowo', 'ponadto', 'jeszcze tylko', 'jeszcze',
  'kupilem', 'kupilam', 'wzialem', 'wzielam', 'mam', 'mamy',
  'jest jeszcze', 'jest', 'sa', 'zostal mi', 'zostala mi', 'zostalo mi', 'zostaly mi',
  'zostalo', 'zostala', 'zostal', 'zostaly',
  'dodaj', 'dopisz', 'wpisz', 'zapisz', 'wrzuc', 'dorzuc', 'wstaw',
  'wazne do', 'wazna do', 'wazny do', 'termin do', 'spozyc do', 'zuzyc do',
  'kolejny', 'kolejna', 'kolejne', 'nastepny', 'nastepna', 'nastepne',
  'to wszystko', 'to tyle', 'i tyle', 'dziekuje', 'dzieki',
  'wazne', 'wazna', 'wazny', 'termin', 'oraz', 'plus', 'tez', 'takze', 'rowniez', 'potem',
  'a jeszcze', 'i jeszcze', 'no i', 'a no i', 'a i', 'no', 'to', 'do', 'na', 'i', 'a',
].sort((a, b) => b.length - a.length);

const TRAILING_FILLERS = [
  'najlepiej spozyc przed', 'najlepiej spozyc do', 'termin waznosci do', 'data waznosci do',
  'termin przydatnosci do', 'jest wazne do', 'jest wazna do', 'jest wazny do',
  'wazne jest do', 'wazna jest do', 'wazny jest do',
  'bedzie dobre do', 'bedzie dobra do', 'bedzie dobry do',
  'ma waznosc do', 'ma termin do', 'ma date do',
  'waznego do', 'waznej do', 'wazne do', 'wazna do', 'wazny do',
  'przydatne do', 'przydatna do', 'przydatny do', 'spozyc do', 'zuzyc do',
  'konczy sie do', 'koncza sie do', 'skonczy sie do',
  'konczy sie', 'koncza sie', 'skonczy sie', 'wytrzyma do', 'wytrzyma',
  'termin do', 'do dnia', 'do tego', 'mam do', 'mamy do', 'mam na', 'mamy na',
  'ktory jest', 'ktora jest', 'ktore jest', 'ktory ma', 'ktora ma', 'ktore ma',
  'co jest', 'co ma', 'ma termin', 'ma date', 'z terminem', 'z data',
  'wazne', 'wazna', 'wazny', 'termin', 'jeszcze', 'oraz', 'plus', 'tez', 'takze',
  'mam', 'mamy', 'jest', 'sa', 'bedzie', 'ma', 'maja', 'do', 'na', 'i', 'a',
].sort((a, b) => b.length - a.length);

const DISCOURSE_SPLIT_RX = /\s+(?=(?:(?:i|a)\s+(?:jeszcze\s+)?(?:mam|mamy|jest|sa|dodaj|wrzuc|kupil(?:em|am))|(?:a\s+|i\s+)?(?:takze|oprocz\s+tego|poza\s+tym|do\s+tego)\s+(?:mam|mamy|jest|sa)|dodatkowo\s+(?:mam|mamy|jest|sa))\b)/g;

// Zapasowa tabela kategorii (gdy produkt nie trafi w dokładną bazę js/products-db.js)
const FOOD_CATEGORIES = [
  {
    icon: '🍞',
    category: 'bakery',
    keywords: [
      'chleb', 'bulk', 'bagietk', 'tost', 'pieczyw', 'rogal', 'tortill', 'pita', 'kajzerk', 'grahamk',
      'ciasto', 'ciastk', 'drozdz', 'sernik', 'piernik', 'chalk', 'babeczk', 'czekolad', 'paczek', 'paczk', 'zakwas',
    ],
  },
  {
    icon: '🥛',
    category: 'dairy',
    keywords: ['mleko', 'mleczk', 'kefir', 'maslank', 'smietan', 'jogurt', 'twarog', 'twaroz', 'serek', 'skyr', 'ricott', 'mascarpon'],
  },
  {
    icon: '🧀',
    category: 'cheese',
    keywords: ['ser', 'mozzarell', 'parmezan', 'cheddar', 'feta', 'goud', 'camembert', 'maslo', 'margaryn', 'burrat', 'halloum', 'oscyp'],
  },
  { icon: '🥚', category: 'egg', keywords: ['jajk', 'jaja', 'jajo'] },
  {
    icon: '🥩',
    category: 'meat',
    keywords: [
      'szynk', 'mieso', 'kurczak', 'indyk', 'wolowin', 'wieprzow', 'kielbas', 'parowk', 'kabanos',
      'boczek', 'salami', 'pasztet', 'schab', 'poledwic', 'mielone', 'wedlin', 'karkowk', 'lopatk',
      'zeberk', 'watrobk', 'golonk', 'udk', 'skrzydelk', 'filet', 'krakowsk', 'podwawelsk', 'slask', 'kaszank', 'drob',
    ],
  },
  { icon: '🐟', category: 'fish', keywords: ['ryb', 'losos', 'sledz', 'tunczyk', 'dorsz', 'makrel', 'pstrag', 'krewet'] },
  {
    icon: '🥬',
    category: 'veg',
    keywords: [
      'salat', 'szpinak', 'rukol', 'roszponk', 'jarmuz', 'kapust', 'ogorek', 'ogork', 'korniszon',
      'pomidor', 'passat', 'przecier', 'koncentrat', 'papryk', 'marchew', 'brokul', 'cukini',
      'pieczark', 'grzyb', 'cebul', 'warzyw', 'wloszczyzn', 'awokad', 'rzodkiew', 'ziemniak', 'batat',
      'czosn', 'koper', 'szczypior', 'kalafior', 'fasol', 'groszek', 'kukurydz', 'burak', 'baklazan',
      'dyni', 'seler', 'pietruszk', 'oliwk', 'szparag', 'ciecierzyc', 'soczewic', 'imbir', 'bazyli', 'kolendr',
    ],
  },
  {
    icon: '🍎',
    category: 'fruit',
    keywords: [
      'jablk', 'banan', 'truskawk', 'malin', 'borowk', 'jagod', 'jezyn', 'pomarancz', 'mandarynk',
      'grejpfrut', 'cytryn', 'limonk', 'winogron', 'gruszk', 'sliwk', 'brzoskwini', 'nektarynk',
      'morel', 'wisni', 'czeresni', 'ananas', 'mango', 'kiwi', 'arbuz', 'melon', 'owoc',
    ],
  },
  { icon: '🧃', category: 'drink', keywords: ['sok', 'woda', 'napoj', 'lemoniad', 'koktajl', 'smoothie', 'kompot', 'piwo', 'wino', 'cola', 'herbat', 'kaw'] },
  {
    icon: '🍲',
    category: 'meal',
    keywords: [
      'zup', 'rosol', 'barszcz', 'zurek', 'bigos', 'leczo', 'gulasz', 'golabk', 'pierog', 'pyz', 'klusk',
      'kopytk', 'nalesnik', 'kotlet', 'pizz', 'zapiekank', 'hummus', 'pesto', 'sos', 'majonez', 'ketchup',
      'musztard', 'chrzan', 'cwikl', 'tofu', 'lody',
    ],
  },
];

const EXCLUDED_CATEGORY_TOKENS = ['szynkowar', 'chlebownik', 'maselniczk', 'mlecznik'];

function matchesCategoryKeyword(foldedText, kw) {
  if (kw === 'ser') {
    return /(?:^|\s)ser(?:a|em|ze|y|ow|ek|ka|ki|kiem)?(?=$|\s)/.test(foldedText);
  }
  if (kw === 'szynk') {
    return /(?:^|\s)szynk(?!owar)/.test(foldedText);
  }
  return new RegExp(`(?:^|\\s)${kw}`).test(foldedText);
}

/**
 * Zwraca ikonę emoji i kategorię kolorystyczną jedzenia na podstawie lokalnej bazy
 * produktów z polskich sklepów (js/products-db.js) oraz zapasowych reguł kategorii (zero AI).
 * @param {string} name
 * @returns {{ icon: string, category: string }}
 */
export function getFoodMeta(name) {
  if (typeof name !== 'string' || !name.trim()) return { icon: '🥗', category: 'veg' };
  const rawFolded = foldPolish(name);
  const normFolded = foldPolish(normalizeProductName(name) || name);

  if (EXCLUDED_CATEGORY_TOKENS.some((ex) => rawFolded.includes(ex) || normFolded.includes(ex))) {
    return { icon: '🥗', category: 'veg' };
  }

  // 1. Precyzyjna lokalna baza produktów (Biedronka/Lidl/Dino/Żabka — konkretne emotki)
  const dbHit = lookupProductMeta(rawFolded) || (normFolded !== rawFolded ? lookupProductMeta(normFolded) : null);
  if (dbHit) return dbHit;

  // 2. Fallback ogólnych kategorii
  for (const group of FOOD_CATEGORIES) {
    for (const kw of group.keywords) {
      if (matchesCategoryKeyword(normFolded, kw)) {
        return { icon: group.icon, category: group.category };
      }
    }
  }
  return { icon: '🥗', category: 'veg' };
}

/**
 * Dopasowuje estetyczną ikonkę jedzenia na podstawie lokalnej bazy (zero AI).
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

/**
 * Wyznacza najbliższą przyszłą (lub dzisiejszą) datę dla samego numeru dnia miesiąca (np. "do 12" / "do dwunastego").
 * @param {number} day
 * @param {Date} today
 */
function resolveNextDayOfMonth(day, today) {
  if (!Number.isInteger(day) || day < 1 || day > 31) {
    return { date: null, error: `Nieprawidłowy dzień miesiąca: ${day}` };
  }
  let year = today.getFullYear();
  let month = today.getMonth() + 1;

  for (let offset = 0; offset <= 12; offset += 1) {
    const candidate = buildValidatedDate(year, month, day);
    if (candidate && candidate.getTime() >= today.getTime()) {
      return { date: candidate };
    }
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return { date: null, error: `Nieprawidłowy dzień miesiąca: ${day}` };
}

function parseCountToken(raw) {
  if (!raw) return null;
  if (/^\d+$/.test(raw)) {
    const num = Number(raw);
    return num >= 0 && num <= 3650 ? num : null;
  }
  const folded = foldPolish(raw);
  return NUMBER_WORDS.has(folded) ? NUMBER_WORDS.get(folded) : null;
}

/**
 * Rozwiązuje frazę roku względnego lub jawnego (np. "2028", "za dwa lata", "przyszłego roku", "w przyszłym roku").
 * @param {string | undefined} rawYearPhrase
 * @param {Date} today
 * @returns {number | null}
 */
function resolveYearSpec(rawYearPhrase, today) {
  if (!rawYearPhrase) return null;
  const s = rawYearPhrase.trim().replace(/\s+/g, ' ');
  if (/^\d{4}$/.test(s)) {
    const y = Number(s);
    return y >= 1970 && y <= 2100 ? y : null;
  }
  if (/^(?:w\s+tym|tego|biezacego)\s+roku$/.test(s)) {
    return today.getFullYear();
  }
  if (/^(?:(?:w\s+)?(?:przyszlym|nastepnym)|przyszlego|nastepnego)\s+roku$/.test(s)) {
    return today.getFullYear() + 1;
  }
  const relMatch = s.match(/^za\s+(?:(\d+|[a-z]+)\s+)?(?:rok|lata|lat)$/);
  if (relMatch) {
    const count = relMatch[1] ? parseCountToken(relMatch[1]) : 1;
    if (count !== null && count >= 1 && count <= 10) {
      return today.getFullYear() + count;
    }
  }
  return null;
}

function resolveMonthEndDate(month, explicitYear, today) {
  if (month < 1 || month > 12) {
    return { date: null, error: `Nieprawidłowy miesiąc: ${month}` };
  }
  if (explicitYear !== null) {
    const lastDay = new Date(explicitYear, month, 0).getDate();
    const dt = buildValidatedDate(explicitYear, month, lastDay);
    return dt ? { date: dt } : { date: null, error: `Nieprawidłowa data: koniec ${month}.${explicitYear}` };
  }
  const y = today.getFullYear();
  let candidate = buildValidatedDate(y, month, new Date(y, month, 0).getDate());
  if (candidate && candidate.getTime() < today.getTime()) {
    candidate = buildValidatedDate(y + 1, month, new Date(y + 1, month, 0).getDate());
  }
  return { date: candidate };
}

/**
 * Usuwa z początku i końca nazwy słowa-wypełniacze z dyktowania głosowego,
 * normalizuje zdrobnienia i przypadki polskim silnikiem Zero-AI,
 * a limit 80 znaków nakłada dopiero na pojedynczy produkt.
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
  text = normalizeProductName(text);
  if (!text) return '';
  // Kapitalizacja pierwszej litery (chroniąc krótkie akronimy typu "UHT")
  const first = text[0];
  const second = text[1] || '';
  if (first === first.toLowerCase() && second === second.toLowerCase()) {
    text = first.toUpperCase() + text.slice(1);
  }
  return text.slice(0, 80);
}

/**
 * Wyszukuje wszystkie niepokrywające się wzorce dat w tekście (pod dyktowanie bez przecinków).
 * Obsługuje daty cyfrowe, słowne po polsku (1–31 + miesiąc), złożone daty z rokiem względnym
 * ("do lutego za dwa lata", "w przyszłym roku w marcu", "15 lutego za 2 lata"), format MM.YYYY,
 * zwroty względne, dni tygodnia, same dni po "do" ("do 12", "do dwunastego") oraz wspólny kontekst miesiąca.
 * @param {string} raw
 * @param {Date} today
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

  const numAlt = Array.from(NUMBER_WORDS.keys()).join('|');
  const monthAlt = Array.from(MONTH_MAP.keys()).join('|');
  const fullMonthAlt = Array.from(FULL_MONTH_MAP.keys()).join('|');

  const BOUNDARY_START = '(?:^|[\\s\\-–—:;,()])';
  const BOUNDARY_END = '(?=$|[\\s.,;!?\\n])';
  const STATUS_OPT =
    '(?:(?:(?:jest|sa|bedzie|ma|maja|mam|mamy)\\s+)?(?:wazn(?:e|a|y|ego|ej|ych)|przydatn(?:e|a|y|ego|ej)|zdatn(?:e|a|y)|dobr(?:e|a|y)|termin(?:\\s+(?:waznosci|przydatnosci))?|data(?:\\s+waznosci)?|spozyc|zuzyc|konczy\\s+sie|koncza\\s+sie|skonczy\\s+sie|wytrzyma)\\s+)?';
  const PREFIX_OPT = `(?:${STATUS_OPT}(?:(?:z\\s+data|(?:do|na)(?:\\s+(?:dat[ae]|dnia))?)\\s+)?)`;
  const MONTH_PART_PREFIX = `(?:${STATUS_OPT}(?:(?:do|na|w|we|pod|od|ok\\.?|okolo|z)\\s+)?)`;
  const DAY_TIME_TAIL = '(?:\\s+(?:rano|rana|wieczorem|wieczora|poludnia|poludnie))?';

  const REL_YEAR_PHRASE =
    `(?:za\\s+(?:(?:\\d+|${numAlt})\\s+)?(?:rok|lata|lat)|(?:w\\s+)?(?:przyszlym|nastepnym)\\s+roku|(?:przyszlego|nastepnego)\\s+roku|(?:w\\s+tym|tego|biezacego)\\s+roku)`;
  const YEAR_TAIL_OPT = `(?:\\s+(?:w\\s+)?(\\d{4}|${REL_YEAR_PHRASE}))?`;
  const YEAR_TAIL_REQ = `(?:\\s+(?:w\\s+)?(\\d{4}|${REL_YEAR_PHRASE}))`;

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

  // 3a. Części nazwanego miesiąca (+ opcjonalny rok lub rok względny):
  //     np. "do połowy stycznia", "do końca lutego za dwa lata", "pod koniec marca przyszłego roku"
  {
    const rx = new RegExp(
      `${BOUNDARY_START}${MONTH_PART_PREFIX}(polow[aeiy]|poczat(?:ek|ku|kiem)|kon(?:iec|ca|cem|cowk[aei]))\\s+(${monthAlt})${YEAR_TAIL_OPT}${BOUNDARY_END}`,
      'g'
    );
    let m;
    while ((m = rx.exec(folded)) !== null) {
      const leadLen = m[0].length - m[0].replace(/^[\s\-–—:;,()]+/, '').length;
      const start = m.index + leadLen;
      const end = m.index + m[0].length;
      const partWord = m[1];
      const mNum = MONTH_MAP.get(m[2]);
      const yNum = resolveYearSpec(m[3], today);

      if (partWord.startsWith('kon')) {
        const res = resolveMonthEndDate(mNum, yNum, today);
        addMatch(start, end, res.date
          ? { date: toIsoDate(res.date), status: 'valid', error: null }
          : { date: null, status: 'invalid', error: res.error || 'Nieprawidłowa data' });
      } else {
        const day = partWord.startsWith('polow') ? 15 : 1;
        if (yNum !== null) {
          const dt = buildValidatedDate(yNum, mNum, day);
          addMatch(start, end, dt
            ? { date: toIsoDate(dt), status: 'valid', error: null }
            : { date: null, status: 'invalid', error: `Nieprawidłowa data: ${partWord} ${m[2]} ${yNum}` });
        } else {
          const res = resolveYearlessDate(mNum, day, today);
          addMatch(start, end, res.date
            ? { date: toIsoDate(res.date), status: 'valid', error: null }
            : { date: null, status: 'invalid', error: res.error || 'Nieprawidłowa data' });
        }
      }
    }
  }

  // 3b. Relatywne części miesiąca: "do końca miesiąca", "w połowie przyszłego miesiąca"
  {
    const rx = new RegExp(
      `${BOUNDARY_START}${MONTH_PART_PREFIX}(polow[aeiy]|poczat(?:ek|ku|kiem)|kon(?:iec|ca|cem))\\s+(?:(tego|biezacego|przyszlego|nastepnego)\\s+)?miesiaca${BOUNDARY_END}`,
      'g'
    );
    let m;
    while ((m = rx.exec(folded)) !== null) {
      const leadLen = m[0].length - m[0].replace(/^[\s\-–—:;,()]+/, '').length;
      const start = m.index + leadLen;
      const end = m.index + m[0].length;
      const partWord = m[1];
      const nextMonthFlag = m[2] === 'przyszlego' || m[2] === 'nastepnego';
      let targetMonth = today.getMonth() + 1 + (nextMonthFlag ? 1 : 0);
      let targetYear = today.getFullYear();
      if (targetMonth > 12) {
        targetMonth -= 12;
        targetYear += 1;
      }

      if (partWord.startsWith('kon')) {
        const lastDay = new Date(targetYear, targetMonth, 0).getDate();
        const dt = buildValidatedDate(targetYear, targetMonth, lastDay);
        if (dt) addMatch(start, end, { date: toIsoDate(dt), status: 'valid', error: null });
      } else {
        const day = partWord.startsWith('polow') ? 15 : 1;
        let dt = buildValidatedDate(targetYear, targetMonth, day);
        if (!nextMonthFlag && dt && dt.getTime() < today.getTime()) {
          const probe = addMonths(new Date(targetYear, targetMonth - 1, 1), 1);
          dt = buildValidatedDate(probe.getFullYear(), probe.getMonth() + 1, day);
        }
        if (dt) addMatch(start, end, { date: toIsoDate(dt), status: 'valid', error: null });
      }
    }
  }

  // 3c. Nazwy miesięcy po polsku z cyfrą (+ opcjonalny rok lub rok względny):
  //     np. "do 12 grudnia", "15 lutego za dwa lata", "12 marca przyszłego roku", "5 sty 2027"
  {
    const rx = new RegExp(
      `${BOUNDARY_START}${PREFIX_OPT}(\\d{1,2})(?:\\.|(?:-?go))?\\s+(${monthAlt})${YEAR_TAIL_OPT}${BOUNDARY_END}`,
      'g'
    );
    let m;
    while ((m = rx.exec(folded)) !== null) {
      const leadLen = m[0].length - m[0].replace(/^[\s\-–—:;,()]+/, '').length;
      const start = m.index + leadLen;
      const end = m.index + m[0].length;
      const dNum = Number(m[1]);
      const mNum = MONTH_MAP.get(m[2]);
      const yNum = resolveYearSpec(m[3], today);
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

  // 3d. Słowne daty polskie (1–31) + nazwa miesiąca (+ opcjonalny rok lub rok względny):
  //     np. "do dwunastego grudnia", "do piętnastego lutego za dwa lata", "dwudziestego pierwszego stycznia przyszłego roku"
  {
    const rx = new RegExp(
      `${BOUNDARY_START}${PREFIX_OPT}(${SPOKEN_DAY_ALT})\\s+(${monthAlt})${YEAR_TAIL_OPT}${BOUNDARY_END}`,
      'g'
    );
    let m;
    while ((m = rx.exec(folded)) !== null) {
      const dNum = parseSpokenDay(m[1]);
      const mNum = MONTH_MAP.get(m[2]);
      if (dNum === null || !mNum) continue;
      const leadLen = m[0].length - m[0].replace(/^[\s\-–—:;,()]+/, '').length;
      const start = m.index + leadLen;
      const end = m.index + m[0].length;
      const yNum = resolveYearSpec(m[3], today);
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

  // 3e. Słowne pary porządkowe DD MM: np. "dwunastego dwunastego", "ósmego dwunastego"
  {
    const rx = new RegExp(
      `${BOUNDARY_START}${PREFIX_OPT}(${ORDINAL_DAY_ALT})\\s+(${ORDINAL_MONTH_GENITIVE_ALT})(?:\\s+(\\d{4}))?${BOUNDARY_END}`,
      'g'
    );
    let m;
    while ((m = rx.exec(folded)) !== null) {
      const dNum = ORDINAL_DAY_ONLY_MAP.get(m[1].trim().replace(/\s+/g, ' '));
      const mNum = ORDINAL_MONTH_GENITIVE_MAP.get(m[2]);
      if (!dNum || !mNum) continue;
      const leadLen = m[0].length - m[0].replace(/^[\s\-–—:;,()]+/, '').length;
      const start = m.index + leadLen;
      const end = m.index + m[0].length;
      const yNum = m[3] ? Number(m[3]) : null;
      if (yNum !== null) {
        const dt = buildValidatedDate(yNum, mNum, dNum);
        addMatch(start, end, dt
          ? { date: toIsoDate(dt), status: 'valid', error: null }
          : { date: null, status: 'invalid', error: `Nieprawidłowa data: ${dNum}.${mNum}.${yNum}` });
      } else {
        const res = resolveYearlessDate(mNum, dNum, today);
        addMatch(start, end, res.date
          ? { date: toIsoDate(res.date), status: 'valid', error: null }
          : { date: null, status: 'invalid', error: res.error || 'Nieprawidłowa data' });
      }
    }
  }

  // 3f. Miesiąc + rok względny lub jawny (bez podanego dnia -> 1. dzień miesiąca):
  //     np. "szyneczka do lutego za dwa lata" -> 01.02.2028, "makaron do marca przyszłego roku", "kawa luty 2028"
  {
    const rx = new RegExp(
      `${BOUNDARY_START}${MONTH_PART_PREFIX}(${fullMonthAlt})${YEAR_TAIL_REQ}${BOUNDARY_END}`,
      'g'
    );
    let m;
    while ((m = rx.exec(folded)) !== null) {
      const leadLen = m[0].length - m[0].replace(/^[\s\-–—:;,()]+/, '').length;
      const start = m.index + leadLen;
      const end = m.index + m[0].length;
      // Ochrona wspólnego kontekstu miesiąca ("i to wszystko jest w grudniu 2026") dla Reguły 10
      const beforeChunk = folded.slice(0, start).trimEnd();
      if (/(?:wszystko(?:\s+(?:jest|sa|bedzie))?)$/.test(beforeChunk)) {
        continue;
      }
      const mNum = FULL_MONTH_MAP.get(m[1]);
      const yNum = resolveYearSpec(m[2], today);
      if (!mNum || yNum === null) continue;
      const dt = buildValidatedDate(yNum, mNum, 1);
      addMatch(start, end, dt
        ? { date: toIsoDate(dt), status: 'valid', error: null }
        : { date: null, status: 'invalid', error: `Nieprawidłowa data: ${m[1]} ${yNum}` });
    }
  }

  // 3g. Odwrócona kolejność: rok względny + (opcjonalna część/dzień) + miesiąc:
  //     np. "szyneczka za dwa lata w lutym", "makaron w przyszłym roku 15 lutego", "miód za rok do końca marca"
  {
    const rx = new RegExp(
      `${BOUNDARY_START}${PREFIX_OPT}(${REL_YEAR_PHRASE})\\s+(?:(?:do|na|w|we|pod)\\s+)?(?:(polow[aeiy]|poczat(?:ek|ku|kiem)|kon(?:iec|ca|cem))\\s+|(\\d{1,2})(?:\\.|(?:-?go))?\\s+|(${SPOKEN_DAY_ALT})\\s+)?(${fullMonthAlt})${BOUNDARY_END}`,
      'g'
    );
    let m;
    while ((m = rx.exec(folded)) !== null) {
      const yNum = resolveYearSpec(m[1], today);
      const mNum = FULL_MONTH_MAP.get(m[5]);
      if (yNum === null || !mNum) continue;
      const leadLen = m[0].length - m[0].replace(/^[\s\-–—:;,()]+/, '').length;
      const start = m.index + leadLen;
      const end = m.index + m[0].length;

      const partWord = m[2];
      const digitDay = m[3] ? Number(m[3]) : null;
      const spokenDay = m[4] ? parseSpokenDay(m[4]) : null;

      if (partWord && partWord.startsWith('kon')) {
        const res = resolveMonthEndDate(mNum, yNum, today);
        addMatch(start, end, res.date
          ? { date: toIsoDate(res.date), status: 'valid', error: null }
          : { date: null, status: 'invalid', error: res.error || 'Nieprawidłowa data' });
      } else {
        const day = digitDay ?? spokenDay ?? (partWord && partWord.startsWith('polow') ? 15 : 1);
        const dt = buildValidatedDate(yNum, mNum, day);
        addMatch(start, end, dt
          ? { date: toIsoDate(dt), status: 'valid', error: null }
          : { date: null, status: 'invalid', error: `Nieprawidłowa data: ${day}.${mNum}.${yNum}` });
      }
    }
  }

  // 3h. Części roku względnego: "do końca przyszłego roku", "do końca roku za dwa lata", "w połowie przyszłego roku"
  {
    const rx = new RegExp(
      `${BOUNDARY_START}${MONTH_PART_PREFIX}(polow[aeiy]|poczat(?:ek|ku|kiem)|kon(?:iec|ca|cem))\\s+(?:(przyszlego|nastepnego)\\s+roku|roku\\s+(${REL_YEAR_PHRASE}))${BOUNDARY_END}`,
      'g'
    );
    let m;
    while ((m = rx.exec(folded)) !== null) {
      const leadLen = m[0].length - m[0].replace(/^[\s\-–—:;,()]+/, '').length;
      const start = m.index + leadLen;
      const end = m.index + m[0].length;
      const partWord = m[1];
      const yNum = m[2] ? today.getFullYear() + 1 : resolveYearSpec(m[3], today);
      if (yNum === null) continue;
      const dt = partWord.startsWith('kon')
        ? buildValidatedDate(yNum, 12, 31)
        : partWord.startsWith('polow')
          ? buildValidatedDate(yNum, 6, 30)
          : buildValidatedDate(yNum, 1, 1);
      if (dt) addMatch(start, end, { date: toIsoDate(dt), status: 'valid', error: null });
    }
  }

  // 4a. Format opakowaniowy MM.YYYY / MM/YYYY / MM-YYYY (np. "02.2028", "12/2027" -> 01.MM.YYYY)
  {
    const rx = new RegExp(`${BOUNDARY_START}${PREFIX_OPT}(0?[1-9]|1[0-2])[./-](20\\d{2}|2100)${BOUNDARY_END}`, 'g');
    let m;
    while ((m = rx.exec(folded)) !== null) {
      const leadLen = m[0].length - m[0].replace(/^[\s\-–—:;,()]+/, '').length;
      const start = m.index + leadLen;
      const end = m.index + m[0].length;
      const dt = buildValidatedDate(Number(m[2]), Number(m[1]), 1);
      if (dt) {
        addMatch(start, end, { date: toIsoDate(dt), status: 'valid', error: null });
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

  // 4b. Daty mówione ze spacją z rozpoznawania mowy: "Chleb 12 12", "Serek do 8 12"
  {
    const rx = new RegExp(`${BOUNDARY_START}${PREFIX_OPT}(\\d{1,2})\\s+(\\d{1,2})(?![%\\d])${BOUNDARY_END}`, 'g');
    let m;
    while ((m = rx.exec(folded)) !== null) {
      const dNum = Number(m[1]);
      const mNum = Number(m[2]);
      if (dNum < 1 || dNum > 31 || mNum < 1 || mNum > 12) continue;
      const after = folded.slice(m.index + m[0].length).trimStart();
      if (/^(?:%|kg|g|ml|l|mg|szt|dni|dzien|tyg|mies)\b/i.test(after)) continue;

      const leadLen = m[0].length - m[0].replace(/^[\s\-–—:;,()]+/, '').length;
      const start = m.index + leadLen;
      const end = m.index + m[0].length;
      const res = resolveYearlessDate(mNum, dNum, today);
      if (res.date) {
        addMatch(start, end, { date: toIsoDate(res.date), status: 'valid', error: null });
      }
    }
  }

  // 5. Potoczne zwroty wielowyrazowe (kuchenne i potoczne bez AI)
  {
    const colloquialRules = [
      {
        pattern: `${BOUNDARY_START}${MONTH_PART_PREFIX}(?:koniec|konca|koncem)\\s+roku${BOUNDARY_END}`,
        resolve: () => {
          const dt = buildValidatedDate(today.getFullYear(), 12, 31);
          return { date: toIsoDate(dt), status: 'valid', error: null };
        },
      },
      {
        pattern: `${BOUNDARY_START}${PREFIX_OPT}(?:koniec|do konca|pod koniec)\\s+tygodnia${BOUNDARY_END}`,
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
        pattern: `${BOUNDARY_START}za\\s+poltor(?:a|ej)\\s+tygodnia${BOUNDARY_END}`,
        resolve: () => ({ date: toIsoDate(addDays(today, 10)), status: 'valid', error: null }),
      },
      {
        pattern: `${BOUNDARY_START}za\\s+pol\\s+miesiaca${BOUNDARY_END}`,
        resolve: () => ({ date: toIsoDate(addDays(today, 15)), status: 'valid', error: null }),
      },
      {
        pattern: `${BOUNDARY_START}za\\s+poltor(?:a|ej)\\s+miesiaca${BOUNDARY_END}`,
        resolve: () => ({ date: toIsoDate(addDays(today, 45)), status: 'valid', error: null }),
      },
      {
        pattern: `${BOUNDARY_START}(?:za\\s+(?:pare|kilka)\\s+dni|na\\s+dniach)${BOUNDARY_END}`,
        resolve: () => ({ date: toIsoDate(addDays(today, 3)), status: 'valid', error: null }),
      },
      {
        pattern: `${BOUNDARY_START}za\\s+(?:pare|kilka)\\s+tygodni${BOUNDARY_END}`,
        resolve: () => ({ date: toIsoDate(addDays(today, 14)), status: 'valid', error: null }),
      },
      {
        pattern: `${BOUNDARY_START}za\\s+(?:pare|kilka)\\s+miesiecy${BOUNDARY_END}`,
        resolve: () => ({ date: toIsoDate(addMonths(today, 2)), status: 'valid', error: null }),
      },
      {
        pattern: `${BOUNDARY_START}(?:w\\s+przyszlym\\s+tygodniu|przyszly\\s+tydzien)${BOUNDARY_END}`,
        resolve: () => ({ date: toIsoDate(addDays(today, 7)), status: 'valid', error: null }),
      },
      {
        pattern: `${BOUNDARY_START}(?:w\\s+przyszlym\\s+miesiacu|przyszly\\s+miesiac)${BOUNDARY_END}`,
        resolve: () => ({ date: toIsoDate(addMonths(today, 1)), status: 'valid', error: null }),
      },
      {
        pattern: `${BOUNDARY_START}${STATUS_OPT}(?:do\\s+przyszlego\\s+roku|w\\s+przyszlym\\s+roku|przyszly\\s+rok)${BOUNDARY_END}`,
        resolve: () => ({ date: toIsoDate(buildValidatedDate(today.getFullYear() + 1, 1, 1)), status: 'valid', error: null }),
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

  // 6. Wyrażenia względne ("za X dni", "na X dni", "3 dni", "+Xd", "za tydzień", "za X miesięcy", "za X lat")
  {
    const APPROX_OPT = '(?:(?:okolo|ok\\.?|jakies)\\s+)?';

    const rxDays = new RegExp(
      `${BOUNDARY_START}${PREFIX_OPT}(?:(?:za|przez|na)\\s+${APPROX_OPT}(\\d+|${numAlt})\\s*(?:dzien|dni|dnia|d)|\\+(\\d+)\\s*(?:dzien|dni|dnia|d)?|(\\d+|${numAlt})\\s+(?:dni|dzien))${BOUNDARY_END}`,
      'g'
    );
    let m;
    while ((m = rxDays.exec(folded)) !== null) {
      const count = parseCountToken(m[1] || m[2] || m[3]);
      if (count !== null && count <= 3650) {
        const leadLen = m[0].length - m[0].replace(/^[\s\-–—:;,()]+/, '').length;
        addMatch(m.index + leadLen, m.index + m[0].length, {
          date: toIsoDate(addDays(today, count)),
          status: 'valid',
          error: null,
        });
      }
    }

    const rxWeeks = new RegExp(
      `${BOUNDARY_START}${PREFIX_OPT}(?:za|przez|na)\\s+${APPROX_OPT}(?:(\\d+|${numAlt})\\s+)?(?:tydzien|tygodnie|tygodni|tyg)${BOUNDARY_END}`,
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
      `${BOUNDARY_START}${PREFIX_OPT}(?:za|przez|na)\\s+${APPROX_OPT}(?:(\\d+|${numAlt})\\s+)?(?:miesiac|miesiace|miesiecy|msc)${BOUNDARY_END}`,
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

    const rxYears = new RegExp(
      `${BOUNDARY_START}${PREFIX_OPT}za\\s+${APPROX_OPT}(?:(\\d+|${numAlt})\\s+)?(?:rok|lata|lat)${BOUNDARY_END}`,
      'g'
    );
    while ((m = rxYears.exec(folded)) !== null) {
      const count = m[1] ? parseCountToken(m[1]) : 1;
      if (count !== null && count <= 10) {
        const leadLen = m[0].length - m[0].replace(/^[\s\-–—:;,()]+/, '').length;
        addMatch(m.index + leadLen, m.index + m[0].length, {
          date: toIsoDate(addMonths(today, count * 12)),
          status: 'valid',
          error: null,
        });
      }
    }
  }

  // 7. Dziś / jutro / do jutra / pojutrze / do pojutrza (z ochroną przed "Dzisiaj kupiłem..." na początku zdania)
  {
    const rx = new RegExp(`${BOUNDARY_START}(${PREFIX_OPT})(dzisiaj|dzis|jutro|jutra|pojutrze|pojutrza)${DAY_TIME_TAIL}${BOUNDARY_END}`, 'g');
    let m;
    while ((m = rx.exec(folded)) !== null) {
      const hasPrefix = Boolean(m[1] && m[1].trim());
      const word = m[2];
      if ((word === 'jutra' || word === 'pojutrza') && !hasPrefix) continue;
      const leadLen = m[0].length - m[0].replace(/^[\s\-–—:;,()]+/, '').length;
      const start = m.index + leadLen;
      const end = m.index + m[0].length;
      if ((word === 'dzis' || word === 'dzisiaj') && !hasPrefix && !cleanProductName(raw.slice(0, start)) && folded.slice(end).trim().length > 0) {
        continue;
      }
      const offset =
        word === 'pojutrze' || word === 'pojutrza' ? 2 :
        word === 'jutro' || word === 'jutra' ? 1 : 0;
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
      `${BOUNDARY_START}(?:${STATUS_OPT}(?:w|we|na|do)\\s+)?((?:przyszly|przyszlego|przyszla|nastepny|nastepnego|nastepna)\\s+)?(${wdAlt})${DAY_TIME_TAIL}${BOUNDARY_END}`,
      'g'
    );
    let m;
    while ((m = rx.exec(folded)) !== null) {
      const targetDow = WEEKDAY_MAP.get(m[2]);
      if (typeof targetDow === 'number') {
        let diff = (targetDow - today.getDay() + 7) % 7;
        if (diff === 0) diff = 7;
        if (m[1] && diff < 7) {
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

  // 9a. Sam dzień miesiąca słownie (porządkowo) po "do"/"na": np. "serek do dwunastego", "mleko na ósmego"
  {
    const rx = new RegExp(
      `${BOUNDARY_START}${STATUS_OPT}(?:do|na)(?:\\s+dnia)?\\s+(${ORDINAL_DAY_ALT})${BOUNDARY_END}`,
      'g'
    );
    let m;
    while ((m = rx.exec(folded)) !== null) {
      const dNum = ORDINAL_DAY_ONLY_MAP.get(m[1].trim().replace(/\s+/g, ' '));
      if (!dNum) continue;
      const leadLen = m[0].length - m[0].replace(/^[\s\-–—:;,()]+/, '').length;
      const start = m.index + leadLen;
      const end = m.index + m[0].length;
      const res = resolveNextDayOfMonth(dNum, today);
      if (res.date) {
        addMatch(start, end, {
          date: toIsoDate(res.date),
          status: 'valid',
          error: null,
          dayOnly: dNum,
        });
      }
    }
  }

  // 9b. Sam dzień miesiąca cyfrowo po wyraźnym "do": np. "szynka do 12", "serek wiejski do 8", "mleko do 15-go"
  {
    const rx = new RegExp(
      `${BOUNDARY_START}${STATUS_OPT}(?:do(?:\\s+dnia)?|na\\s+dzien)\\s+(\\d{1,2})(?:\\.|(?:-?go))?(?![%\\d])${BOUNDARY_END}`,
      'g'
    );
    let m;
    while ((m = rx.exec(folded)) !== null) {
      const dNum = Number(m[1]);
      if (dNum < 1 || dNum > 31) continue;
      const after = folded.slice(m.index + m[0].length).trimStart();
      if (/^(?:%|kg|g|ml|l|mg|szt|zl|pln|dni|dzien|tyg|mies|lat|rok|godz|min|osob|porcj)\b/i.test(after)) {
        continue;
      }
      const leadLen = m[0].length - m[0].replace(/^[\s\-–—:;,()]+/, '').length;
      const start = m.index + leadLen;
      const end = m.index + m[0].length;
      const res = resolveNextDayOfMonth(dNum, today);
      if (res.date) {
        addMatch(start, end, {
          date: toIsoDate(res.date),
          status: 'valid',
          error: null,
          dayOnly: dNum,
        });
      }
    }
  }

  // 9c. Sam pełny miesiąc po wyraźnym "do"/"na" (bez dnia i roku -> najbliższy 1. dzień tego miesiąca):
  //     np. "szyneczka do lutego" -> 01.02.2027, "jogurt do grudnia" -> 01.12.2026
  {
    const rx = new RegExp(
      `${BOUNDARY_START}${STATUS_OPT}(?:do|na)\\s+(${fullMonthAlt})${BOUNDARY_END}`,
      'g'
    );
    let m;
    while ((m = rx.exec(folded)) !== null) {
      const mNum = FULL_MONTH_MAP.get(m[1]);
      if (!mNum) continue;
      const leadLen = m[0].length - m[0].replace(/^[\s\-–—:;,()]+/, '').length;
      const start = m.index + leadLen;
      const end = m.index + m[0].length;
      const res = resolveYearlessDate(mNum, 1, today);
      if (res.date) {
        addMatch(start, end, { date: toIsoDate(res.date), status: 'valid', error: null });
      }
    }
  }

  // 10. Wspólny kontekst miesiąca dla wcześniejszych wpisów bez miesiąca:
  //     np. "Szynka mam do 12 serek wiejski do 8 i to wszystko jest w grudniu do tego chleb jutro"
  {
    const locMonthAlt = Array.from(LOCATIVE_MONTH_MAP.keys()).join('|');
    const rx = new RegExp(
      `${BOUNDARY_START}(?:(?:i|a)\\s+)?(?:(?:to\\s+)?wszystko(?:\\s+(?:jest|sa|bedzie))?\\s+|(?:jest|sa)\\s+)?w\\s+(${locMonthAlt})(?:\\s+(\\d{4}))?${BOUNDARY_END}`,
      'g'
    );
    let m;
    while ((m = rx.exec(folded)) !== null) {
      const leadLen = m[0].length - m[0].replace(/^[\s\-–—:;,()]+/, '').length;
      const start = m.index + leadLen;
      const end = m.index + m[0].length;
      const mNum = LOCATIVE_MONTH_MAP.get(m[1]);
      const yNum = m[2] ? Number(m[2]) : null;
      const hasPrecedingDayOnly = matches.some((prev) => prev.end <= start && typeof prev.dayOnly === 'number');
      if (mNum && hasPrecedingDayOnly) {
        addMatch(start, end, {
          date: null,
          status: 'month-context',
          error: null,
          contextMonth: mNum,
          contextYear: yNum,
        });
      }
    }
  }

  matches.sort((a, b) => a.start - b.start);

  // Zastosuj wspólny kontekst miesiąca do poprzedzających go wpisów dayOnly
  for (let i = 0; i < matches.length; i += 1) {
    const ctx = matches[i];
    if (ctx.status !== 'month-context') continue;
    for (let j = i - 1; j >= 0; j -= 1) {
      const prev = matches[j];
      if (prev.status === 'month-context') break;
      if (typeof prev.dayOnly !== 'number') continue;
      if (ctx.contextYear !== null) {
        const dt = buildValidatedDate(ctx.contextYear, ctx.contextMonth, prev.dayOnly);
        if (dt) {
          prev.date = toIsoDate(dt);
          prev.status = 'valid';
          prev.error = null;
        } else {
          prev.date = null;
          prev.status = 'invalid';
          prev.error = `Nieprawidłowa data: ${prev.dayOnly}.${ctx.contextMonth}.${ctx.contextYear}`;
        }
      } else {
        const res = resolveYearlessDate(ctx.contextMonth, prev.dayOnly, today);
        if (res.date) {
          prev.date = toIsoDate(res.date);
          prev.status = 'valid';
          prev.error = null;
        } else {
          prev.date = null;
          prev.status = 'invalid';
          prev.error = res.error || 'Nieprawidłowa data';
        }
      }
    }
  }

  return matches;
}

/**
 * Dzieli segment dodatkowo na granicach zwrotów dyktowania ("i jeszcze mam", "a także mam"),
 * zachowując dokładne znaki oryginału poprzez 1:1 indeksowanie foldPolish.
 * @param {string} rawSegment
 * @returns {string[]}
 */
function splitByDiscourseMarkers(rawSegment) {
  const folded = foldPolish(rawSegment);
  const parts = [];
  let cursor = 0;
  DISCOURSE_SPLIT_RX.lastIndex = 0;
  let m;
  while ((m = DISCOURSE_SPLIT_RX.exec(folded)) !== null) {
    if (m.index > cursor) {
      const chunk = rawSegment.slice(cursor, m.index).trim();
      if (chunk) parts.push(chunk);
    }
    cursor = m.index + m[0].length;
  }
  const tail = rawSegment.slice(cursor).trim();
  if (tail) parts.push(tail);
  return parts;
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
  const matches = findAllDateMatches(raw, today).filter((m) => m.status !== 'month-context');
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
 * używając wykrytych wzorców dat oraz zwrotów przejścia jako separatorów produktów.
 * @param {string} input
 * @param {Date} [now]
 */
export function parseBatchInput(input, now = new Date()) {
  if (typeof input !== 'string' || !input.trim()) return [];
  const today = getLocalToday(now);

  // Dzielenie po jawnych separatorach linii / średnika / przecinka (z zachowaniem 3,2%)
  // oraz po frazach przejścia z dyktowania głosowego
  const baseSegments = input
    .split(/\r?\n|;|,(?!\d)/)
    .map((part) => part.trim())
    .filter(Boolean);

  const segments = [];
  for (const seg of baseSegments) {
    segments.push(...splitByDiscourseMarkers(seg));
  }

  const results = [];

  for (const segment of segments) {
    const matches = findAllDateMatches(segment, today);
    const dateMatchesCount = matches.filter((m) => m.status !== 'month-context').length;
    if (dateMatchesCount === 0) {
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
      if (m.status === 'month-context') {
        cursor = m.end;
        continue;
      }

      const nameSlice = segment.slice(cursor, m.start);
      let name = cleanProductName(nameSlice);
      const rawChunk = segment.slice(cursor, m.end).trim();

      // Jeśli data stała na samym początku przed nazwą (np. "12.12 Szynka") i to jedyna data w segmencie
      if (!name && idx === 0 && dateMatchesCount === 1) {
        const afterEnd = matches.length > 1 ? matches[1].start : segment.length;
        name = cleanProductName(segment.slice(m.end, afterEnd));
        cursor = afterEnd;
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
