/**
 * @file parser.js
 * W 100% deterministyczny polski parser dat ważności produktów (zero API / zero AI).
 * Architektura 3-etapowa ("Kompilator Lodówkowy"):
 *   Etap A: Precyzyjne formaty cyfrowe i opakowaniowe (YYYY-MM-DD, DD.MM.YYYY, MM.YYYY, DD.MM, DD MM, +Xd).
 *   Etap B: Lekser semantyczny + mikro-fuzzy (Damerau-Levenshtein <= 1 z ochroną słów jedzenia)
 *           + budowanie "Wysp Czasowych" + Slot-Filler niezależny od szyku zdania
 *           (np. "ważna jeszcze tydzień", "wytrzyma ze dwa tygodnie", "do grudnia za dwa lata",
 *            "za dwa lata do końca lutego", "za tydzień i trzy dni", "jeszcze rok i dwa miesiące").
 *   Etap C: Wspólny kontekst miesiąca ("i to wszystko jest w grudniu").
 */

import { foldPolish, normalizeProductName } from './normalizer.js';
import {
  getTypicalShelfDaysFromFolded,
  isKnownProductWord,
  lookupProductMeta,
} from './products-db.js';

export { foldPolish, normalizeProductName };

// ============================================================================
// Słowniki ról Leksera Semantycznego
// ============================================================================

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

// Skróty miesięcy (aktywne WYŁĄCZNIE po liczbie dnia / porządkowym / modyfikatorze, nigdy samodzielnie!)
const SHORT_MONTH_MAP = new Map([
  ['sty', 1], ['lut', 2], ['mar', 3], ['kwi', 4],
  ['cze', 6], ['lip', 7], ['sie', 8], ['wrz', 9],
  ['paz', 10], ['lis', 11], ['gru', 12],
]);

const LOCATIVE_MONTH_SET = new Set([
  'styczniu', 'lutym', 'marcu', 'kwietniu', 'maju', 'czerwcu',
  'lipcu', 'sierpniu', 'wrzesniu', 'pazdzierniku', 'listopadzie', 'grudniu',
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

const UNIT_MAP = new Map([
  ['dzien', 'D'], ['dni', 'D'], ['dnia', 'D'], ['dniach', 'D'],
  ['tydzien', 'W'], ['tygodnie', 'W'], ['tygodni', 'W'], ['tygodnia', 'W'], ['tygodniu', 'W'], ['tyg', 'W'],
  ['miesiac', 'M'], ['miesiace', 'M'], ['miesiecy', 'M'], ['miesiaca', 'M'], ['miesiacu', 'M'], ['msc', 'M'],
  ['rok', 'Y'], ['lata', 'Y'], ['lat', 'Y'], ['roku', 'Y'],
]);

const MOD_MAP = new Map([
  ['koniec', 'END'], ['konca', 'END'], ['koncem', 'END'], ['koncowka', 'END'], ['koncowke', 'END'], ['koncowki', 'END'],
  ['polowa', 'MID'], ['polowe', 'MID'], ['polowy', 'MID'], ['polowie', 'MID'],
  ['poczatek', 'START'], ['poczatku', 'START'], ['poczatkiem', 'START'],
  ['przyszly', 'NEXT'], ['przyszlego', 'NEXT'], ['przyszla', 'NEXT'], ['przyszlym', 'NEXT'],
  ['nastepny', 'NEXT'], ['nastepnego', 'NEXT'], ['nastepna', 'NEXT'], ['nastepnym', 'NEXT'],
  ['tego', 'CURR'], ['tym', 'CURR'], ['biezacego', 'CURR'], ['biezacym', 'CURR'],
  ['po', 'AFTER'],
]);

const NUM_WORD_MAP = new Map([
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
  ['pol', 0.5], ['poltora', 1.5], ['poltorej', 1.5],
]);

const APPROX_NUM_SET = new Set(['pare', 'kilka', 'kilku']);

const ORD_MAP = new Map([
  ['pierwszego', 1], ['pierwszy', 1], ['pierwsza', 1], ['pierwszej', 1],
  ['drugiego', 2], ['drugi', 2], ['druga', 2], ['drugiej', 2],
  ['trzeciego', 3], ['trzeci', 3], ['trzecia', 3], ['trzeciej', 3],
  ['czwartego', 4], ['czwarty', 4], ['czwarta', 4], ['czwartej', 4],
  ['piatego', 5], ['piaty', 5], ['piata', 5], ['piatej', 5],
  ['szostego', 6], ['szosty', 6], ['szosta', 6], ['szostej', 6],
  ['siodmego', 7], ['siodmy', 7], ['siodma', 7], ['siodmej', 7],
  ['osmego', 8], ['osmy', 8], ['osma', 8], ['osmej', 8],
  ['dziewiatego', 9], ['dziewiaty', 9], ['dziewiata', 9], ['dziewiatej', 9],
  ['dziesiatego', 10], ['dziesiaty', 10], ['dziesiata', 10], ['dziesiatej', 10],
  ['jedenastego', 11], ['jedenasty', 11], ['jedenasta', 11], ['jedenastej', 11],
  ['dwunastego', 12], ['dwunasty', 12], ['dwunasta', 12], ['dwunastej', 12],
  ['trzynastego', 13], ['trzynasty', 13], ['trzynasta', 13], ['trzynastej', 13],
  ['czternastego', 14], ['czternasty', 14], ['czternasta', 14], ['czternastej', 14],
  ['pietnastego', 15], ['pietnasty', 15], ['pietnasta', 15], ['pietnastej', 15],
  ['szesnastego', 16], ['szesnasty', 16], ['szesnasta', 16], ['szesnastej', 16],
  ['siedemnastego', 17], ['siedemnasty', 17], ['siedemnasta', 17], ['siedemnastej', 17],
  ['osiemnastego', 18], ['osiemnasty', 18], ['osiemnasta', 18], ['osiemnastej', 18],
  ['dziewietnastego', 19], ['dziewietnasty', 19], ['dziewietnasta', 19], ['dziewietnastej', 19],
  ['dwudziestego', 20], ['dwudziesty', 20], ['dwudziesta', 20], ['dwudziestej', 20],
  ['trzydziestego', 30], ['trzydziesty', 30], ['trzydziesta', 30], ['trzydziestej', 30],
]);

const ORD_GENITIVE_SET = new Set([
  'pierwszego', 'drugiego', 'trzeciego', 'czwartego', 'piatego', 'szostego', 'siodmego', 'osmego',
  'dziewiatego', 'dziesiatego', 'jedenastego', 'dwunastego', 'trzynastego', 'czternastego',
  'pietnastego', 'szesnastego', 'siedemnastego', 'osiemnastego', 'dziewietnastego',
  'dwudziestego', 'trzydziestego',
]);

const REL_DAY_MAP = new Map([
  ['dzis', { offset: 0, needsPrefix: false }],
  ['dzisiaj', { offset: 0, needsPrefix: false }],
  ['jutro', { offset: 1, needsPrefix: false }],
  ['jutra', { offset: 1, needsPrefix: true }],
  ['pojutrze', { offset: 2, needsPrefix: false }],
  ['pojutrza', { offset: 2, needsPrefix: true }],
]);

const TAG_DATE_MAP = new Map([
  ['zamrazarki', { days: 30, tag: 'frozen' }],
  ['zamrazarce', { days: 30, tag: 'frozen' }],
  ['zamrozone', { days: 30, tag: 'frozen' }],
  ['zamrozic', { days: 30, tag: 'frozen' }],
  ['otwarte', { days: 3, tag: 'opened' }],
  ['otworzylem', { days: 3, tag: 'opened' }],
  ['otworzylam', { days: 3, tag: 'opened' }],
  ['napoczete', { days: 3, tag: 'opened' }],
]);

const WEEKEND_SET = new Set(['weekend', 'weekendu', 'weekendzie']);

const TRIGGER_SET = new Set([
  'do', 'na', 'za', 'przez', 'w', 'we', 'pod', 'od', 'z', 'ze',
  'jeszcze', 'wazne', 'wazna', 'wazny', 'waznego', 'waznej', 'waznych',
  'przydatne', 'przydatna', 'przydatny', 'przydatnego', 'przydatnej',
  'zdatne', 'zdatna', 'zdatny', 'dobre', 'dobra', 'dobry',
  'termin', 'terminem', 'waznosci', 'przydatnosci', 'data', 'date',
  'spozyc', 'zuzyc', 'wytrzyma', 'wytrzymaja', 'zostal', 'zostala', 'zostalo', 'zostaly',
  'maks', 'max', 'maksymalnie', 'chyba', 'okolo', 'ok', 'jakies', 'jakis', 'jakichs',
  'bedzie', 'beda', 'jest', 'sa', 'ma', 'maja', 'mam', 'mamy',
  'konczy', 'koncza', 'skonczy', 'najlepiej', 'przed',
]);

const TIME_OF_DAY_SET = new Set(['rano', 'rana', 'wieczorem', 'wieczora', 'poludnia', 'poludnie']);
const MEASUREMENT_UNITS = new Set(['%', 'kg', 'g', 'ml', 'l', 'mg', 'szt', 'zl', 'pln', 'godz', 'min', 'osob', 'porcj', 'proc', 'procent']);
const LEADING_DAY_VERB_GUARD = new Set(['kupilem', 'kupilam', 'wzialem', 'wzielam', 'bylem', 'bylam', 'mam', 'mamy', 'zrobilem', 'zrobilam']);

const POLISH_MONTH_SHORT = [
  'sty', 'lut', 'mar', 'kwi', 'maj', 'cze',
  'lip', 'sie', 'wrz', 'paź', 'lis', 'gru',
];

// Indeks mikro-fuzzy (wyłącznie słowa czasowe >= 5 znaków)
const FUZZY_TIME_DICT = [];
for (const [w] of FULL_MONTH_MAP) if (w.length >= 5) FUZZY_TIME_DICT.push({ word: w, kind: 'MONTH' });
for (const [w] of WEEKDAY_MAP) if (w.length >= 5) FUZZY_TIME_DICT.push({ word: w, kind: 'WEEKDAY' });
for (const [w] of REL_DAY_MAP) if (w.length >= 5) FUZZY_TIME_DICT.push({ word: w, kind: 'REL_DAY' });
for (const [w] of UNIT_MAP) if (w.length >= 5) FUZZY_TIME_DICT.push({ word: w, kind: 'UNIT' });
for (const [w] of MOD_MAP) if (w.length >= 5 && w !== 'tego' && w !== 'biezacego') FUZZY_TIME_DICT.push({ word: w, kind: 'MOD' });
for (const [w] of ORD_MAP) if (w.length >= 5) FUZZY_TIME_DICT.push({ word: w, kind: 'ORD' });
for (const w of WEEKEND_SET) if (w.length >= 5) FUZZY_TIME_DICT.push({ word: w, kind: 'WEEKEND' });

/**
 * Odległość Damerau-Levenshteina <= 1 (1 podmiana, wstawienie, usunięcie lub zamiana sąsiednich liter).
 * Łapie literówki dyktowania ("gródnia", "jutroo", "tydzienn", "czwratek", "dwónastego") w O(n).
 * @param {string} a
 * @param {string} b
 * @returns {boolean}
 */
function isDamerauLevenshteinOne(a, b) {
  const lenDiff = Math.abs(a.length - b.length);
  if (lenDiff > 1) return false;
  if (a === b) return true;

  if (lenDiff === 0) {
    const diffs = [];
    for (let i = 0; i < a.length; i += 1) {
      if (a[i] !== b[i]) {
        diffs.push(i);
        if (diffs.length > 2) return false;
      }
    }
    if (diffs.length === 1) return true;
    if (diffs.length === 2 && diffs[1] === diffs[0] + 1) {
      return a[diffs[0]] === b[diffs[1]] && a[diffs[1]] === b[diffs[0]];
    }
    return false;
  }

  const longer = a.length > b.length ? a : b;
  const shorter = a.length > b.length ? b : a;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < longer.length && j < shorter.length) {
    if (longer[i] !== shorter[j]) {
      edits += 1;
      if (edits > 1) return false;
      i += 1;
    } else {
      i += 1;
      j += 1;
    }
  }
  return true;
}

function fuzzyLookupTimeWord(tok) {
  if (tok.length < 5 || /\d/.test(tok) || isKnownProductWord(tok)) return null;
  let best = null;
  for (const cand of FUZZY_TIME_DICT) {
    if (tok.length === 5 && tok[0] !== cand.word[0]) continue;
    if (isDamerauLevenshteinOne(tok, cand.word)) {
      const score = tok[0] === cand.word[0] ? 0 : 1;
      if (!best || score < best.score) {
        best = { score, word: cand.word, kind: cand.kind };
        if (score === 0) break;
      }
    }
  }
  return best;
}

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
  'dzisiaj kupilem', 'dzisiaj kupilam', 'dzis kupilem', 'dzis kupilam',
  'wczoraj kupilem', 'wczoraj kupilam', 'wlasnie kupilem', 'wlasnie kupilam',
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
      'ciasto', 'ciastk', 'drozdz', 'sernik', 'piernik', 'chalk', 'babeczk', 'czekolad', 'paczek', 'paczk', 'zakwas', 'platk',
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
 * produktów z polskich sklepów (js/products-db.js) z priorytetem głowy frazy przed przyimkiem.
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

  const dbHit = lookupProductMeta(rawFolded) || (normFolded !== rawFolded ? lookupProductMeta(normFolded) : null);
  if (dbHit) return dbHit;

  for (const group of FOOD_CATEGORIES) {
    for (const kw of group.keywords) {
      if (matchesCategoryKeyword(normFolded, kw)) {
        return { icon: group.icon, category: group.category };
      }
    }
  }
  return { icon: '🥗', category: 'veg' };
}

export function getFoodIcon(name) {
  return getFoodMeta(name).icon;
}

/**
 * Zwraca orientacyjną liczbę dni świeżości produktu z lokalnej bazy (np. Mięso mielone -> 2, Mleko -> 7).
 * @param {string} name
 * @returns {number | null}
 */
export function getTypicalShelfDays(name) {
  if (typeof name !== 'string' || !name.trim()) return null;
  const rawFolded = foldPolish(name);
  const normFolded = foldPolish(normalizeProductName(name) || name);
  return (
    getTypicalShelfDaysFromFolded(rawFolded) ??
    (normFolded !== rawFolded ? getTypicalShelfDaysFromFolded(normFolded) : null)
  );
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
  const first = text[0];
  const second = text[1] || '';
  if (first === first.toLowerCase() && second === second.toLowerCase()) {
    text = first.toUpperCase() + text.slice(1);
  }
  return text.slice(0, 80);
}

// ============================================================================
// Lekser Semantyczny (tokenizacja + mikro-fuzzy + scalanie + dezambiguacja)
// ============================================================================

function lexTimeTokens(folded, isSpanLocked) {
  const rawToks = [];
  const wordRx = /[a-z0-9]+(?:-[a-z0-9]+)?/g;
  let tm;

  while ((tm = wordRx.exec(folded)) !== null) {
    const ts = tm.index;
    const te = tm.index + tm[0].length;
    const w = tm[0];

    if (isSpanLocked(ts, te)) {
      rawToks.push({ text: w, start: ts, end: te, type: 'LOCKED', val: null });
      continue;
    }

    // Ochrona liczb dziesiętnych i jednostek pomiarowych (3,2%, 1.5l, 500g)
    const chAfter = folded.slice(te, te + 1);
    const chBefore = ts > 0 ? folded.slice(ts - 1, ts) : '';
    if (
      chAfter === '%' ||
      ((chBefore === ',' || chBefore === '.') && /^\d+$/.test(w) && (chAfter === '%' || /\d/.test(folded.slice(Math.max(0, ts - 2), ts - 1)))) ||
      /^\d+(?:g|kg|ml|l|mg|szt)$/.test(w)
    ) {
      rawToks.push({ text: w, start: ts, end: te, type: 'WORD', val: null });
      continue;
    }

    const tok = { text: w, start: ts, end: te, type: 'WORD', val: null };
    const ordDig = w.match(/^(\d{1,2})-?go$/);

    if (REL_DAY_MAP.has(w)) {
      const info = REL_DAY_MAP.get(w);
      tok.type = 'REL_DAY';
      tok.val = info.offset;
      tok.needsPrefix = info.needsPrefix;
    } else if (TAG_DATE_MAP.has(w)) {
      const info = TAG_DATE_MAP.get(w);
      tok.type = 'TAG_DATE';
      tok.val = info.days;
      tok.tag = info.tag;
    } else if (WEEKEND_SET.has(w)) {
      tok.type = 'WEEKEND';
      tok.val = w;
    } else if (WEEKDAY_MAP.has(w)) {
      tok.type = 'WEEKDAY';
      tok.val = WEEKDAY_MAP.get(w);
    } else if (FULL_MONTH_MAP.has(w)) {
      tok.type = 'MONTH';
      tok.val = FULL_MONTH_MAP.get(w);
      tok.isFull = true;
      tok.isLoc = LOCATIVE_MONTH_SET.has(w);
    } else if (SHORT_MONTH_MAP.has(w)) {
      tok.type = 'SHORT_MONTH';
      tok.val = SHORT_MONTH_MAP.get(w);
      tok.isFull = false;
    } else if (UNIT_MAP.has(w)) {
      tok.type = 'UNIT';
      tok.val = UNIT_MAP.get(w);
    } else if (MOD_MAP.has(w)) {
      tok.type = 'MOD';
      tok.val = MOD_MAP.get(w);
    } else if (ORD_MAP.has(w)) {
      tok.type = 'ORD';
      tok.val = ORD_MAP.get(w);
      tok.isGenitive = ORD_GENITIVE_SET.has(w);
    } else if (ordDig && Number(ordDig[1]) >= 1 && Number(ordDig[1]) <= 31) {
      tok.type = 'ORD';
      tok.val = Number(ordDig[1]);
      tok.isGenitive = true;
    } else if (NUM_WORD_MAP.has(w)) {
      tok.type = 'NUM';
      tok.val = NUM_WORD_MAP.get(w);
      tok.isDigit = false;
    } else if (APPROX_NUM_SET.has(w)) {
      tok.type = 'NUM';
      tok.val = null;
      tok.approx = true;
      tok.isDigit = false;
    } else if (/^\d+$/.test(w)) {
      const n = Number(w);
      tok.type = 'NUM';
      tok.val = n;
      tok.isDigit = true;
      tok.isYear = n >= 1970 && n <= 2100;
    } else if (TRIGGER_SET.has(w)) {
      tok.type = 'TRIGGER';
      tok.val = w;
    } else if (TIME_OF_DAY_SET.has(w)) {
      tok.type = 'TIME_TAIL';
      tok.val = w;
    } else if (w === 'i') {
      tok.type = 'CONJ';
      tok.val = 'i';
    } else if (w === 'wszystko' || w === 'to') {
      tok.type = 'CTX_WORD';
      tok.val = w;
    } else {
      // Mikro-fuzzy (Damerau-Levenshtein <= 1) na literówki z dyktowania głosowego
      const fhit = fuzzyLookupTimeWord(w);
      if (fhit) {
        tok.fuzzy = fhit.word;
        if (fhit.kind === 'MONTH') {
          tok.type = 'MONTH';
          tok.val = FULL_MONTH_MAP.get(fhit.word);
          tok.isFull = true;
          tok.isLoc = LOCATIVE_MONTH_SET.has(fhit.word);
        } else if (fhit.kind === 'WEEKDAY') {
          tok.type = 'WEEKDAY';
          tok.val = WEEKDAY_MAP.get(fhit.word);
        } else if (fhit.kind === 'REL_DAY') {
          const info = REL_DAY_MAP.get(fhit.word);
          tok.type = 'REL_DAY';
          tok.val = info.offset;
          tok.needsPrefix = info.needsPrefix;
        } else if (fhit.kind === 'UNIT') {
          tok.type = 'UNIT';
          tok.val = UNIT_MAP.get(fhit.word);
        } else if (fhit.kind === 'MOD') {
          tok.type = 'MOD';
          tok.val = MOD_MAP.get(fhit.word);
        } else if (fhit.kind === 'ORD') {
          tok.type = 'ORD';
          tok.val = ORD_MAP.get(fhit.word);
          tok.isGenitive = ORD_GENITIVE_SET.has(fhit.word);
        } else if (fhit.kind === 'WEEKEND') {
          tok.type = 'WEEKEND';
          tok.val = fhit.word;
        }
      }
    }

    rawToks.push(tok);
  }

  // Scalanie złożonych liczebników porządkowych (21–29, 31) oraz zwrotu "kończy się"
  const toks = [];
  for (let i = 0; i < rawToks.length; i += 1) {
    const cur = rawToks[i];
    const nxt = i + 1 < rawToks.length ? rawToks[i + 1] : null;

    if (cur.type === 'TRIGGER' && (cur.val === 'konczy' || cur.val === 'koncza' || cur.val === 'skonczy') && nxt && nxt.text === 'sie') {
      toks.push({ text: `${cur.text} sie`, start: cur.start, end: nxt.end, type: 'TRIGGER', val: 'konczy sie' });
      i += 1;
      continue;
    }

    if (
      (cur.type === 'ORD' || cur.type === 'NUM') &&
      (cur.val === 20 || cur.val === 30) &&
      !cur.isDigit &&
      nxt &&
      (nxt.type === 'ORD' || nxt.type === 'NUM') &&
      !nxt.isDigit
    ) {
      const nv = nxt.val;
      if ((cur.val === 20 && Number.isInteger(nv) && nv >= 1 && nv <= 9) || (cur.val === 30 && nv === 1)) {
        toks.push({
          text: `${cur.text} ${nxt.text}`,
          start: cur.start,
          end: nxt.end,
          type: 'ORD',
          val: cur.val + nv,
          isGenitive: Boolean(cur.isGenitive || nxt.isGenitive),
        });
        i += 1;
        continue;
      }
    }

    toks.push(cur);
  }

  // Dezambiguacja kontekstowa
  for (let idx = 0; idx < toks.length; idx += 1) {
    const t = toks[idx];
    const prev = idx > 0 ? toks[idx - 1] : null;
    const nxt = idx + 1 < toks.length ? toks[idx + 1] : null;

    if (t.type === 'SHORT_MONTH') {
      const hasValidPrev =
        prev &&
        (((prev.type === 'NUM' || prev.type === 'ORD') && Number.isInteger(prev.val) && prev.val >= 1 && prev.val <= 31) ||
          (prev.type === 'MOD' && (prev.val === 'START' || prev.val === 'MID' || prev.val === 'END')));
      t.type = hasValidPrev ? 'MONTH' : 'WORD';
    }

    if (t.type === 'NUM') {
      if (nxt && MEASUREMENT_UNITS.has(nxt.text)) {
        t.type = 'WORD';
        continue;
      }
      if (t.isDigit && /^[,.]\d+%/.test(folded.slice(t.end))) {
        t.type = 'WORD';
        continue;
      }
      if (Number.isInteger(t.val) && t.val > 31 && !t.isYear) {
        if (!(nxt && nxt.type === 'UNIT')) {
          t.type = 'WORD';
        }
      }
    }

    // "tego"/"tym" to modyfikator czasu WYŁĄCZNIE przed miesiącem/rokiem/tygodniem (nie w "do tego", "poza tym")
    if (t.type === 'MOD' && t.val === 'CURR') {
      if (!(nxt && nxt.type === 'UNIT' && (nxt.val === 'M' || nxt.val === 'Y' || nxt.val === 'W'))) {
        t.type = 'WORD';
      }
    }

    // "po" to modyfikator czasu WYŁĄCZNIE przed "weekendzie"
    if (t.type === 'MOD' && t.val === 'AFTER') {
      if (!(nxt && nxt.type === 'WEEKEND')) {
        t.type = 'WORD';
      }
    }

    // "do dnia 12" / "na dzień 12" -> "dnia"/"dzien" jako TRIGGER, nie UNIT
    if (t.type === 'UNIT' && t.text === 'dnia') {
      if (prev && prev.type === 'TRIGGER' && (prev.val === 'do' || prev.val === 'na') && nxt && (nxt.type === 'NUM' || nxt.type === 'ORD')) {
        t.type = 'TRIGGER';
        t.val = 'dnia';
      }
    }
    if (t.type === 'UNIT' && t.text === 'dzien') {
      if (prev && prev.type === 'TRIGGER' && prev.val === 'na' && nxt && (nxt.type === 'NUM' || nxt.type === 'ORD')) {
        t.type = 'TRIGGER';
        t.val = 'dzien';
      }
    }
  }

  return toks;
}

/**
 * Funkcja pomocnicza do podglądu tokenizacji w konsoli/testach.
 * @param {string} raw
 */
export function debugTimeTokens(raw) {
  const folded = foldPolish(String(raw || ''));
  return lexTimeTokens(folded, () => false);
}

// ============================================================================
// Główny silnik wyszukiwania dat: Etap A + Etap B (Wyspy + Slot-Filler) + Etap C
// ============================================================================

function findAllDateMatches(raw, today) {
  const folded = foldPolish(raw);
  const matches = [];

  const overlaps = (start, end) =>
    matches.some((m) => !(end <= m.start || start >= m.end));

  const addMatch = (start, end, payload) => {
    if (start >= end || overlaps(start, end)) return;
    matches.push({ start, end, ...payload });
  };

  const BOUNDARY_START = '(?:^|[\\s\\-–—:;,()])';
  const BOUNDARY_END = '(?=$|[\\s.,;!?\\n])';
  const STATUS_OPT =
    '(?:(?:(?:jest|sa|bedzie|ma|maja|mam|mamy)\\s+)?(?:wazn(?:e|a|y|ego|ej|ych)|przydatn(?:e|a|y|ego|ej)|zdatn(?:e|a|y)|dobr(?:e|a|y)|termin(?:\\s+(?:waznosci|przydatnosci))?|data(?:\\s+waznosci)?|spozyc|zuzyc|konczy\\s+sie|koncza\\s+sie|skonczy\\s+sie|wytrzyma)\\s+)?';
  const PREFIX_OPT = `(?:${STATUS_OPT}(?:(?:z\\s+data|(?:do|na)(?:\\s+(?:dat[ae]|dnia))?)\\s+)?)`;

  // --- ETAP A: Precyzyjne formaty cyfrowe i opakowaniowe ---

  // A1. ISO YYYY-MM-DD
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

  // A2. DD.MM.YYYY / DD-MM-YYYY / DD/MM/YYYY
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

  // A3. Opakowaniowy MM.YYYY / MM/YYYY / MM-YYYY (np. "02.2028" -> 01.02.2028)
  {
    const rx = new RegExp(`${BOUNDARY_START}${PREFIX_OPT}(0?[1-9]|1[0-2])[./-](20\\d{2}|2100)${BOUNDARY_END}`, 'g');
    let m;
    while ((m = rx.exec(folded)) !== null) {
      const leadLen = m[0].length - m[0].replace(/^[\s\-–—:;,()]+/, '').length;
      const start = m.index + leadLen;
      const end = m.index + m[0].length;
      const dt = buildValidatedDate(Number(m[2]), Number(m[1]), 1);
      if (dt) addMatch(start, end, { date: toIsoDate(dt), status: 'valid', error: null });
    }
  }

  // A4. DD.MM / DD-MM / DD/MM (z ochroną przed "3.2%" i "1.5l")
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

  // A5. Daty mówione ze spacją ("Chleb 12 12", "Serek do 8 12")
  {
    const rx = new RegExp(`${BOUNDARY_START}${PREFIX_OPT}(\\d{1,2})\\s+(\\d{1,2})(?![%\\d])${BOUNDARY_END}`, 'g');
    let m;
    while ((m = rx.exec(folded)) !== null) {
      const dNum = Number(m[1]);
      const mNum = Number(m[2]);
      if (dNum < 1 || dNum > 31 || mNum < 1 || mNum > 12) continue;
      const after = folded.slice(m.index + m[0].length).trimStart();
      if (/^(?:%|kg|g|ml|l|mg|szt|dni|dzien|tyg|mies|lat|rok|stycz|lut|mar|kwie|maj|czerw|lip|sierp|wrzes|pazdz|listop|grud)\b/i.test(after)) {
        continue;
      }
      const leadLen = m[0].length - m[0].replace(/^[\s\-–—:;,()]+/, '').length;
      const start = m.index + leadLen;
      const end = m.index + m[0].length;
      const res = resolveYearlessDate(mNum, dNum, today);
      if (res.date) {
        addMatch(start, end, { date: toIsoDate(res.date), status: 'valid', error: null });
      }
    }
  }

  // A6. Skrót "+Xd" / "+X dni"
  {
    const rx = new RegExp(`${BOUNDARY_START}${PREFIX_OPT}\\+(\\d+)\\s*(?:dzien|dni|dnia|d)?${BOUNDARY_END}`, 'g');
    let m;
    while ((m = rx.exec(folded)) !== null) {
      const count = Number(m[1]);
      if (count >= 0 && count <= 3650) {
        const leadLen = m[0].length - m[0].replace(/^[\s\-–—:;,()]+/, '').length;
        addMatch(m.index + leadLen, m.index + m[0].length, {
          date: toIsoDate(addDays(today, count)),
          status: 'valid',
          error: null,
        });
      }
    }
  }

  // --- ETAP B: Lekser Semantyczny + Wyspy Czasowe + Slot-Filler ---

  const toks = lexTimeTokens(folded, overlaps);
  const usedToks = new Set();

  // Wykryj wspólny kontekst miesiąca ("i to wszystko jest w grudniu [2026]") przed budową wysp
  for (let idx = 0; idx < toks.length; idx += 1) {
    const t = toks[idx];
    if (t.type === 'MONTH' && t.isLoc) {
      const prev = idx > 0 ? toks[idx - 1] : null;
      if (prev && prev.type === 'TRIGGER' && prev.val === 'w') {
        let j = idx - 2;
        let hasWszystko = false;
        let startIdx = idx - 1;
        while (
          j >= 0 &&
          (toks[j].type === 'TRIGGER' || toks[j].type === 'CTX_WORD' || toks[j].type === 'CONJ') &&
          ['jest', 'sa', 'bedzie', 'wszystko', 'to', 'i', 'a'].includes(toks[j].text)
        ) {
          if (toks[j].text === 'wszystko') hasWszystko = true;
          startIdx = j;
          j -= 1;
        }
        if (hasWszystko) {
          let endIdx = idx;
          let contextYear = null;
          if (idx + 1 < toks.length && toks[idx + 1].type === 'NUM' && toks[idx + 1].isYear) {
            contextYear = toks[idx + 1].val;
            endIdx = idx + 1;
          }
          for (let k = startIdx; k <= endIdx; k += 1) usedToks.add(k);
          addMatch(toks[startIdx].start, toks[endIdx].end, {
            date: null,
            status: 'month-context',
            error: null,
            contextMonth: t.val,
            contextYear,
          });
        }
      }
    }
  }

  const CORE_TYPES = new Set(['REL_DAY', 'TAG_DATE', 'WEEKDAY', 'WEEKEND', 'MONTH', 'UNIT', 'MOD', 'ORD']);
  const NUM_TRIGGER_PREFIXES = new Set([
    'do', 'na', 'za', 'przez', 'dnia', 'dzien', 'okolo', 'ok', 'jakies', 'maks', 'max', 'maksymalnie', 'ze', 'z',
  ]);

  const isIslandMember = (idx) => {
    if (usedToks.has(idx)) return false;
    const t = toks[idx];
    if (CORE_TYPES.has(t.type)) return true;
    if (t.type === 'NUM') {
      const prev = idx > 0 ? toks[idx - 1] : null;
      const nxt = idx + 1 < toks.length ? toks[idx + 1] : null;
      if (nxt && (nxt.type === 'UNIT' || nxt.type === 'MONTH')) return true;
      if (prev && (prev.type === 'MONTH' || prev.type === 'ORD' || prev.type === 'UNIT')) return true;
      if (t.isYear && prev && (prev.type === 'MONTH' || prev.type === 'TRIGGER' || prev.type === 'MOD')) return true;
      if (prev && prev.type === 'TRIGGER' && NUM_TRIGGER_PREFIXES.has(prev.val)) return true;
      return false;
    }
    return false;
  };

  // Grupowanie sąsiadujących tokenów czasowych w Wyspy Czasowe
  const islands = [];
  for (let idx = 0; idx < toks.length; idx += 1) {
    if (!isIslandMember(idx)) continue;
    const startI = idx;
    let endI = idx;
    let cur = idx + 1;

    while (cur < toks.length) {
      if (usedToks.has(cur) || toks[cur].type === 'LOCKED' || toks[cur].type === 'WORD' || toks[cur].type === 'CTX_WORD') {
        break;
      }
      if (isIslandMember(cur)) {
        endI = cur;
        cur += 1;
        continue;
      }
      if (toks[cur].type === 'TRIGGER') {
        let look = cur + 1;
        while (look < toks.length && toks[look].type === 'TRIGGER' && !usedToks.has(look)) {
          look += 1;
        }
        if (look < toks.length && isIslandMember(look)) {
          // Nie sklejaj dwóch osobnych wyrażeń samego dnia ("do 12 ... do 8")
          if (
            (toks[endI].type === 'NUM' || toks[endI].type === 'ORD') &&
            (toks[cur].val === 'do' || toks[cur].val === 'na') &&
            (toks[look].type === 'NUM' || toks[look].type === 'ORD')
          ) {
            break;
          }
          endI = look;
          cur = look + 1;
          continue;
        }
        break;
      }
      if (toks[cur].type === 'CONJ') {
        // 'i' łączy WYŁĄCZNIE złożone przedziały czasu ("za tydzień i trzy dni", "rok i dwa miesiące", "rok i pół")
        const nxt1 = cur + 1 < toks.length ? toks[cur + 1] : null;
        const nxt2 = cur + 2 < toks.length ? toks[cur + 2] : null;
        if (toks[endI].type === 'UNIT' && nxt1) {
          if (nxt1.type === 'UNIT') {
            endI = cur + 1;
            cur += 2;
            continue;
          }
          if (nxt1.type === 'NUM' && nxt1.val === 0.5) {
            endI = cur + 1;
            cur += 2;
            continue;
          }
          if (nxt1.type === 'NUM' && nxt2 && nxt2.type === 'UNIT') {
            endI = cur + 2;
            cur += 3;
            continue;
          }
        }
        break;
      }
      if (toks[cur].type === 'TIME_TAIL') {
        endI = cur;
        cur += 1;
        break;
      }
      break;
    }

    // Dołącz bezpośrednio poprzedzające słowa-wyzwalacze (np. "ważna jeszcze", "wytrzyma ze", "zostały maks")
    let leadI = startI;
    while (leadI > 0 && !usedToks.has(leadI - 1) && toks[leadI - 1].type === 'TRIGGER') {
      leadI -= 1;
    }

    islands.push({ leadI, coreStart: startI, endI });
    idx = endI;
  }

  // Slot-Filler: wylicza datę z każdej Wyspy Czasowej niezależnie od szyku wyrazów
  for (const { leadI, coreStart, endI } of islands) {
    const sub = toks.slice(leadI, endI + 1);
    const hasTrigger = leadI < coreStart || sub.some((t) => t.type === 'TRIGGER');
    const triggerVals = new Set(sub.filter((t) => t.type === 'TRIGGER').map((t) => t.val));
    const coreToks = sub.filter((t) => t.type !== 'TRIGGER' && t.type !== 'TIME_TAIL' && t.type !== 'CONJ');
    if (coreToks.length === 0) continue;

    const slot = {
      year: null,
      yearOffset: 0,
      month: null,
      day: null,
      part: null,
      nextMod: false,
      currMod: false,
      weekday: null,
      weekend: false,
      afterWeekend: false,
      relDay: null,
      relDayNeedsPrefix: false,
      tag: null,
      tagDays: null,
      durDays: 0,
      durWeeks: 0,
      durMonths: 0,
      durYears: 0,
      hasDuration: false,
    };

    // Specjalny przypadek: para porządkowych ("dwunastego dwunastego [2026]")
    if (
      (coreToks.length === 2 || coreToks.length === 3) &&
      coreToks[0].type === 'ORD' &&
      coreToks[1].type === 'ORD' &&
      coreToks[0].isGenitive &&
      coreToks[1].isGenitive &&
      coreToks[1].val >= 1 &&
      coreToks[1].val <= 12
    ) {
      slot.day = coreToks[0].val;
      slot.month = coreToks[1].val;
      if (coreToks.length === 3 && coreToks[2].type === 'NUM' && coreToks[2].isYear) {
        slot.year = coreToks[2].val;
      }
    } else {
      for (let k = 0; k < coreToks.length; k += 1) {
        const t = coreToks[k];
        const nxt = k + 1 < coreToks.length ? coreToks[k + 1] : null;

        if (t.type === 'REL_DAY') {
          slot.relDay = t.val;
          slot.relDayNeedsPrefix = Boolean(t.needsPrefix);
        } else if (t.type === 'TAG_DATE') {
          slot.tag = t.tag;
          slot.tagDays = t.val;
        } else if (t.type === 'WEEKEND') {
          slot.weekend = true;
        } else if (t.type === 'WEEKDAY') {
          slot.weekday = t.val;
        } else if (t.type === 'MONTH') {
          slot.month = t.val;
        } else if (t.type === 'MOD') {
          if (t.val === 'START' || t.val === 'MID' || t.val === 'END') {
            slot.part = t.val;
          } else if (t.val === 'NEXT') {
            slot.nextMod = true;
            if (nxt && nxt.type === 'UNIT' && nxt.val === 'Y') {
              slot.yearOffset += 1;
              k += 1;
              continue;
            }
            if (nxt && nxt.type === 'UNIT' && nxt.val === 'W') {
              if (!coreToks.some((x) => x.type === 'WEEKDAY')) {
                slot.durWeeks += 1;
                slot.hasDuration = true;
              }
              k += 1;
              continue;
            }
            if (nxt && nxt.type === 'UNIT' && nxt.val === 'M') {
              if (!slot.part && !coreToks.some((x) => x.type === 'MOD' && (x.val === 'START' || x.val === 'MID' || x.val === 'END'))) {
                slot.durMonths += 1;
                slot.hasDuration = true;
              }
              k += 1;
              continue;
            }
          } else if (t.val === 'CURR') {
            slot.currMod = true;
            if (nxt && nxt.type === 'UNIT' && nxt.val === 'Y') {
              slot.year = today.getFullYear();
              k += 1;
              continue;
            }
            if (nxt && nxt.type === 'UNIT' && nxt.val === 'M') {
              k += 1;
              continue;
            }
          } else if (t.val === 'AFTER' && nxt && nxt.type === 'WEEKEND') {
            slot.afterWeekend = true;
            k += 1;
            continue;
          }
        } else if (t.type === 'ORD') {
          slot.day = t.val;
        } else if (t.type === 'NUM') {
          if (nxt && nxt.type === 'UNIT') {
            const u = nxt.val;
            if (t.approx) {
              if (u === 'D') slot.durDays += 3;
              else if (u === 'W') slot.durWeeks += 2;
              else if (u === 'M') slot.durMonths += 2;
              else if (u === 'Y') slot.durYears += 2;
            } else {
              const v = t.val;
              if (u === 'D') slot.durDays += v;
              else if (u === 'W') {
                if (v === 1.5) slot.durDays += 10;
                else if (v === 0.5) slot.durDays += 3;
                else slot.durWeeks += v;
              } else if (u === 'M') {
                if (v === 1.5) slot.durDays += 45;
                else if (v === 0.5) slot.durDays += 15;
                else slot.durMonths += v;
              } else if (u === 'Y') {
                if (v === 0.5) slot.durMonths += 6;
                else if (v === 1.5) slot.durMonths += 18;
                else slot.durYears += v;
              }
            }
            slot.hasDuration = true;
            k += 1;
            continue;
          } else if (t.isYear) {
            slot.year = t.val;
          } else if (t.val === 0.5 && slot.hasDuration) {
            // "rok i pół" / "miesiąc i pół" / "tydzień i pół"
            if (slot.durYears > 0) slot.durMonths += 6;
            else if (slot.durMonths > 0) slot.durDays += 15;
            else if (slot.durWeeks > 0) slot.durDays += 3;
          } else if (Number.isInteger(t.val) && t.val >= 1 && t.val <= 31) {
            slot.day = t.val;
          }
        } else if (t.type === 'UNIT') {
          const u = t.val;
          if (u === 'D' && t.text === 'dniach' && triggerVals.has('na')) {
            slot.durDays += 3;
            slot.hasDuration = true;
          } else if (u === 'W') {
            if (slot.part !== 'END') {
              slot.durWeeks += 1;
              slot.hasDuration = true;
            }
          } else if (u === 'M') {
            if (!slot.part) {
              slot.durMonths += 1;
              slot.hasDuration = true;
            }
          } else if (u === 'Y') {
            if (!slot.part) {
              slot.durYears += 1;
              slot.hasDuration = true;
            }
          } else if (u === 'D' && hasTrigger) {
            slot.durDays += 1;
            slot.hasDuration = true;
          }
        }
      }
    }

    const spanStart = toks[leadI].start;
    const spanEnd = toks[endI].end;

    // 1. Nazwany miesiąc (+ opcjonalny dzień / część miesiąca / rok / rok względny w dowolnym szyku!)
    if (slot.month !== null) {
      const mNum = slot.month;
      let explicitYear = slot.year;
      if (explicitYear === null && (slot.yearOffset > 0 || slot.durYears > 0)) {
        explicitYear = today.getFullYear() + slot.yearOffset + Math.floor(slot.durYears);
      }
      const hasExplicitPreposition = triggerVals.has('do') || triggerVals.has('na');
      if (slot.day === null && slot.part === null && explicitYear === null && !hasExplicitPreposition) {
        continue;
      }

      if (slot.part === 'END') {
        const res = resolveMonthEndDate(mNum, explicitYear, today);
        addMatch(spanStart, spanEnd, res.date
          ? { date: toIsoDate(res.date), status: 'valid', error: null }
          : { date: null, status: 'invalid', error: res.error || 'Nieprawidłowa data' });
      } else {
        const dNum = slot.day !== null ? slot.day : slot.part === 'MID' ? 15 : 1;
        if (explicitYear !== null) {
          const dt = buildValidatedDate(explicitYear, mNum, dNum);
          addMatch(spanStart, spanEnd, dt
            ? { date: toIsoDate(dt), status: 'valid', error: null }
            : { date: null, status: 'invalid', error: `Nieprawidłowa data: ${dNum}.${mNum}.${explicitYear}` });
        } else {
          const res = resolveYearlessDate(mNum, dNum, today);
          addMatch(spanStart, spanEnd, res.date
            ? { date: toIsoDate(res.date), status: 'valid', error: null }
            : { date: null, status: 'invalid', error: res.error || 'Nieprawidłowa data' });
        }
      }
      continue;
    }

    const hasUnitM = coreToks.some((t) => t.type === 'UNIT' && t.val === 'M');
    const hasUnitY = coreToks.some((t) => t.type === 'UNIT' && t.val === 'Y');
    const hasUnitW = coreToks.some((t) => t.type === 'UNIT' && t.val === 'W');

    // 2a. Część miesiąca ("do końca miesiąca", "w połowie przyszłego miesiąca")
    if (slot.part !== null && hasUnitM) {
      let targetMonth = today.getMonth() + 1 + (slot.nextMod ? 1 : 0);
      let targetYear = today.getFullYear();
      if (targetMonth > 12) {
        targetMonth -= 12;
        targetYear += 1;
      }
      if (slot.part === 'END') {
        const lastDay = new Date(targetYear, targetMonth, 0).getDate();
        const dt = buildValidatedDate(targetYear, targetMonth, lastDay);
        if (dt) addMatch(spanStart, spanEnd, { date: toIsoDate(dt), status: 'valid', error: null });
      } else {
        const dNum = slot.part === 'MID' ? 15 : 1;
        let dt = buildValidatedDate(targetYear, targetMonth, dNum);
        if (!slot.nextMod && dt && dt.getTime() < today.getTime()) {
          const probe = addMonths(new Date(targetYear, targetMonth - 1, 1), 1);
          dt = buildValidatedDate(probe.getFullYear(), probe.getMonth() + 1, dNum);
        }
        if (dt) addMatch(spanStart, spanEnd, { date: toIsoDate(dt), status: 'valid', error: null });
      }
      continue;
    }

    // 2b. Część roku ("do końca roku", "do końca przyszłego roku", "do końca roku za dwa lata")
    if (slot.part !== null && hasUnitY) {
      const targetYear =
        slot.year !== null
          ? slot.year
          : today.getFullYear() + slot.yearOffset + Math.floor(slot.durYears);
      const dt =
        slot.part === 'END'
          ? buildValidatedDate(targetYear, 12, 31)
          : slot.part === 'MID'
            ? buildValidatedDate(targetYear, 6, 30)
            : buildValidatedDate(targetYear, 1, 1);
      if (dt) addMatch(spanStart, spanEnd, { date: toIsoDate(dt), status: 'valid', error: null });
      continue;
    }

    // 2c. Koniec tygodnia
    if (slot.part === 'END' && hasUnitW) {
      const dow = today.getDay();
      const diff = dow === 0 ? 0 : 7 - dow;
      addMatch(spanStart, spanEnd, { date: toIsoDate(addDays(today, diff)), status: 'valid', error: null });
      continue;
    }

    // 3. Dziś / jutro / pojutrze (z inteligentną ochroną przed "Dzisiaj kupiłem mleko jutro")
    if (slot.relDay !== null) {
      if (slot.relDayNeedsPrefix && !hasTrigger) continue;
      if (slot.relDay === 0 && !hasTrigger && !cleanProductName(raw.slice(0, spanStart))) {
        const nextTokAfter = endI + 1 < toks.length ? toks[endI + 1] : null;
        if (nextTokAfter && LEADING_DAY_VERB_GUARD.has(nextTokAfter.text)) {
          continue;
        }
        if (islands.length > 1) {
          continue;
        }
      }
      addMatch(spanStart, spanEnd, {
        date: toIsoDate(addDays(today, slot.relDay)),
        status: 'valid',
        error: null,
      });
      continue;
    }

    // 4. Weekend / po weekendzie
    if (slot.afterWeekend) {
      const dow = today.getDay();
      const diff = dow === 1 ? 7 : (8 - dow) % 7 || 7;
      addMatch(spanStart, spanEnd, { date: toIsoDate(addDays(today, diff)), status: 'valid', error: null });
      continue;
    }
    if (slot.weekend && hasTrigger) {
      const dow = today.getDay();
      const diff = dow === 6 ? 7 : (6 - dow + 7) % 7;
      addMatch(spanStart, spanEnd, { date: toIsoDate(addDays(today, diff)), status: 'valid', error: null });
      continue;
    }

    // 5. Dni tygodnia ("w piątek", "do piątku", "w przyszłym tygodniu w piątek")
    if (slot.weekday !== null) {
      let diff = (slot.weekday - today.getDay() + 7) % 7;
      if (diff === 0) diff = 7;
      if (slot.nextMod && diff < 7) diff += 7;
      addMatch(spanStart, spanEnd, { date: toIsoDate(addDays(today, diff)), status: 'valid', error: null });
      continue;
    }

    // 6. Zsumowane przedziały względne ("ważna jeszcze tydzień", "wytrzyma ze dwa tygodnie",
    //    "zostały maks 3 dni", "za tydzień i trzy dni", "jeszcze rok i dwa miesiące")
    if (slot.hasDuration) {
      const hasNum = coreToks.some((t) => t.type === 'NUM');
      if (!hasTrigger && !hasNum && !slot.nextMod) continue;
      let dt = today;
      const totalMonths = Math.floor(slot.durYears * 12 + slot.durMonths);
      const totalDays = Math.floor(slot.durWeeks * 7 + slot.durDays);
      if (totalMonths > 0 && totalMonths <= 120) dt = addMonths(dt, totalMonths);
      if (totalDays > 0 && totalDays <= 3650) dt = addDays(dt, totalDays);
      addMatch(spanStart, spanEnd, { date: toIsoDate(dt), status: 'valid', error: null });
      continue;
    }

    // 7. Sam przyszły rok ("do przyszłego roku", "przyszły rok")
    if (slot.yearOffset > 0) {
      const dt = buildValidatedDate(today.getFullYear() + slot.yearOffset, 1, 1);
      if (dt) addMatch(spanStart, spanEnd, { date: toIsoDate(dt), status: 'valid', error: null });
      continue;
    }

    // 8. Stany kuchenne ("do zamrażarki", "otwarte")
    if (slot.tag !== null) {
      addMatch(spanStart, spanEnd, {
        date: toIsoDate(addDays(today, slot.tagDays)),
        status: 'valid',
        error: null,
        tag: slot.tag,
      });
      continue;
    }

    // 9. Sam dzień miesiąca po wyraźnym "do"/"na" ("do 12", "do dwunastego", "na ósmego")
    if (
      slot.day !== null &&
      (triggerVals.has('do') || triggerVals.has('na') || triggerVals.has('dnia') || triggerVals.has('dzien'))
    ) {
      const res = resolveNextDayOfMonth(slot.day, today);
      if (res.date) {
        addMatch(spanStart, spanEnd, {
          date: toIsoDate(res.date),
          status: 'valid',
          error: null,
          dayOnly: slot.day,
        });
      }
    }
  }

  matches.sort((a, b) => a.start - b.start);

  // --- ETAP C: Zastosowanie wspólnego kontekstu miesiąca ("i to wszystko jest w grudniu") ---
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

export function parseBatchInput(input, now = new Date()) {
  if (typeof input !== 'string' || !input.trim()) return [];
  const today = getLocalToday(now);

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
