/**
 * @file ai-client.js
 * Klient warstwy AI (Cloudflare Pages Function `/api/ai`) z automatycznym
 * i bezpiecznym trybem lokalnym (offline / brak konfiguracji po stronie serwera).
 */

import { foldPolish } from './normalizer.js';
import { addDays, getLocalToday, getProductStatus, parseBatchInput, toIsoDate } from './parser.js';

const AI_SESSION_KEY = 'podacie_ai_session_v1';
const PIN_PBKDF2_SALT = 'podacie-pl-pin-salt-2026-v1';
const PIN_PBKDF2_ITERATIONS = 100000;
const PIN_PBKDF2_HEX = 'a40082202ad9cfc90bf392191abeb9494a8e64c9ba092a4e48b51eb1e0c22c22';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

let memoryAiSession = null;

function readAiSession() {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return memoryAiSession;
    }
    const raw = window.localStorage.getItem(AI_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.unlocked !== true || Number(parsed.expiresAt) <= Date.now()) {
      window.localStorage.removeItem(AI_SESSION_KEY);
      return null;
    }
    const clean = {
      unlocked: true,
      token: typeof parsed.token === 'string' ? parsed.token : '',
      expiresAt: Number(parsed.expiresAt),
    };
    memoryAiSession = clean;
    return clean;
  } catch {
    return memoryAiSession;
  }
}

function writeAiSession(session) {
  memoryAiSession = session;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      if (session) {
        window.localStorage.setItem(AI_SESSION_KEY, JSON.stringify(session));
      } else {
        window.localStorage.removeItem(AI_SESSION_KEY);
      }
    }
  } catch {
    // Tryb pamięci RAM
  }
}

export function isAiUnlocked() {
  const s = readAiSession();
  return Boolean(s && s.unlocked && s.expiresAt > Date.now());
}

export function getAiToken() {
  const s = readAiSession();
  return s && s.token ? s.token : '';
}

export function lockAi() {
  writeAiSession(null);
}

async function verifyPinLocallyPbkdf2(pin) {
  if (typeof crypto === 'undefined' || !crypto.subtle) return false;
  try {
    const enc = new TextEncoder();
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      enc.encode(pin.trim()),
      { name: 'PBKDF2' },
      false,
      ['deriveBits']
    );
    const bits = await crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt: enc.encode(PIN_PBKDF2_SALT),
        iterations: PIN_PBKDF2_ITERATIONS,
        hash: 'SHA-256',
      },
      keyMaterial,
      256
    );
    const hex = Array.from(new Uint8Array(bits), (b) => b.toString(16).padStart(2, '0')).join('');
    if (hex.length !== PIN_PBKDF2_HEX.length) return false;
    let diff = 0;
    for (let i = 0; i < hex.length; i += 1) {
      diff |= hex.charCodeAt(i) ^ PIN_PBKDF2_HEX.charCodeAt(i);
    }
    return diff === 0;
  } catch {
    return false;
  }
}

/**
 * Odblokowuje funkcje AI kodem PIN (weryfikacja na `/api/ai` + zaszyfrowany PBKDF2 fallback offline).
 * @param {string} rawPin
 * @returns {Promise<{ ok: boolean, mode?: string, error?: string }>}
 */
export async function unlockAiWithPin(rawPin) {
  const pin = typeof rawPin === 'string' ? rawPin.trim() : '';
  if (!pin) {
    return { ok: false, error: 'Wpisz kod PIN.' };
  }

  const canTryServer = typeof navigator === 'undefined' || navigator.onLine !== false;
  if (canTryServer) {
    try {
      const res = await fetch('/api/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'unlock', pin }),
      });
      const body = await res.json().catch(() => null);
      if (res.ok && body && body.ok && body.token) {
        writeAiSession({
          unlocked: true,
          token: body.token,
          expiresAt: Number(body.expiresAt) || Date.now() + SESSION_TTL_MS,
        });
        return { ok: true, mode: 'cloud' };
      }
      if (res.status === 401 || res.status === 429) {
        return {
          ok: false,
          error: (body && body.error) || 'Nieprawidłowy kod PIN.',
        };
      }
    } catch {
      // Brak endpointu serwerowego / tryb statyczny — przechodzimy do weryfikacji lokalnej PBKDF2
    }
  }

  const localValid = await verifyPinLocallyPbkdf2(pin);
  if (!localValid) {
    return { ok: false, error: 'Nieprawidłowy kod PIN.' };
  }
  writeAiSession({
    unlocked: true,
    token: '',
    expiresAt: Date.now() + SESSION_TTL_MS,
  });
  return { ok: true, mode: 'local' };
}

const LOCAL_RECIPE_TEMPLATES = [
  {
    title: 'Szybkie tosty / zapiekanki z patelni',
    emoji: '🥪',
    timeMinutes: 10,
    keywords: ['chleb', 'bulka', 'bułki', 'tost', 'bagietka', 'ser', 'szynka', 'wedlina', 'poledwica', 'boczek', 'kielbasa', 'maslo'],
    missingBase: ['chleb lub bułka', 'ser żółty'],
    steps: [
      'Pokrój pieczywo oraz pilne wędliny i ser z lodówki.',
      'Posmaruj cienko masłem lub sosem i zapiecz 5–7 minut na suchej patelni pod przykryciem lub w piekarniku.',
      'Podawaj na ciepło z resztą świeżych warzyw obok.',
    ],
    rescueNote: 'Idealne do zużycia wczorajszego pieczywa i otwartej wędliny.',
  },
  {
    title: 'Omlet lub jajecznica ratunkowa',
    emoji: '🍳',
    timeMinutes: 12,
    keywords: ['jajk', 'jajo', 'szynka', 'boczek', 'ser', 'pomidor', 'papryka', 'szczypiorek', 'cebula', 'pieczark', 'szpinak'],
    missingBase: ['2–3 jajka'],
    steps: [
      'Podsmaż na patelni pokrojone pilne dodatki (wędlinę, warzywa lub pieczarki) przez 3 minuty.',
      'Wbij jajka lub wlej roztrzepaną masę jajeczną i dodaj pokruszony ser.',
      'Smaż na małym ogniu do ścięcia — gotowe w 10 minut.',
    ],
    rescueNote: 'Jedno z najszybszych dań czyszczących lodówkę z końcówek.',
  },
  {
    title: 'Kremowa patelnia / makaron z kurczakiem',
    emoji: '🍝',
    timeMinutes: 20,
    keywords: ['kurczak', 'indyk', 'mieso', 'smietan', 'jogurt', 'ser', 'makaron', 'ryz', 'czosnek', 'cukinia', 'brokul', 'papryka'],
    missingBase: ['makaron lub ryż'],
    steps: [
      'Pokrój mięso lub warzywa w kostkę i podsmaż przez 6–8 minut z przyprawami.',
      'Zmniejsz ogień, dodaj końcówkę śmietany lub jogurtu oraz starty ser, mieszając do uzyskania sosu.',
      'Wymieszaj z ugotowanym makaronem albo podaj z pieczywem.',
    ],
    rescueNote: 'Zużywa pilne mięso i otwarty nabiał zanim stracą świeżość.',
  },
  {
    title: 'Szybka pasta / twarożek kanapkowy',
    emoji: '🥣',
    timeMinutes: 7,
    keywords: ['twarog', 'serek', 'wiejski', 'jogurt', 'smietan', 'rzodkiewk', 'ogorek', 'szczypiorek', 'losos', 'tunczyk', 'makrela', 'jajk'],
    missingBase: ['pieczywo'],
    steps: [
      'Przełóż twaróg, serek wiejski lub rybę do miseczki i rozdrobnij widelcem.',
      'Dodaj łyżkę jogurtu lub śmietany oraz drobno posiekane chrupiące warzywa.',
      'Dopraw solą i pieprzem — idealne na kolację i śniadanie do pracy.',
    ],
    rescueNote: 'Ratuje otwarty nabiał w 7 minut bez gotowania.',
  },
  {
    title: 'Koktajl / owsianka zero-waste',
    emoji: '🥤',
    timeMinutes: 5,
    keywords: ['mleko', 'kefir', 'maslanka', 'jogurt', 'skyr', 'banan', 'jablk', 'borowk', 'truskawk', 'malin', 'kiwi', 'gruszk'],
    missingBase: ['płatki owsiane lub banan'],
    steps: [
      'Wrzuć miękkie owoce do blendera lub pokrój w plastry do miski.',
      'Zalej pilnym kefirem, jogurtem, maślanką lub mlekiem.',
      'Zmiksuj na koktajl albo wymieszaj z płatkami owsianymi na szybkie śniadanie.',
    ],
    rescueNote: 'Najlepszy sposób na bardzo dojrzałe owoce i otwarty nabiał.',
  },
  {
    title: 'Rozgrzewająca zupa krem z resztek warzyw',
    emoji: '🍲',
    timeMinutes: 25,
    keywords: ['marchew', 'ziemniak', 'pomidor', 'papryka', 'cukinia', 'dynia', 'brokul', 'kalafior', 'cebula', 'por', 'seler', 'bulion', 'smietan'],
    missingBase: ['woda lub bulion'],
    steps: [
      'Pokrój zwiędnięte lub kończące termin warzywa na równe kawałki i wrzuć do garnka.',
      'Zalej wodą lub bulionem do przykrycia i gotuj 18 minut do miękkości.',
      'Zblenduj na gładki krem i zabiel resztką śmietany lub jogurtu.',
    ],
    rescueNote: 'Zupa krem wybacza lekko pomarszczone warzywa i oszczędza porcję na 2 dni.',
  },
];

function serializeFridgeContext(products) {
  return [...products]
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 40)
    .map((item) => {
      const status = getProductStatus(item.date);
      return {
        name: item.name,
        date: item.date,
        daysLeft: status.daysLeft,
        tag: item.tag,
      };
    });
}

/**
 * Wysyła żądanie do `/api/ai`. Zwraca `{ ok, source: 'cloud' | 'local', code?, data?, error? }`.
 */
async function callCloudAi(payload) {
  if (!isAiUnlocked()) {
    return { ok: false, code: 'AI_LOCKED', error: 'Funkcje AI są wyłączone.' };
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { ok: false, code: 'OFFLINE', error: 'Jesteś offline — włączam szybki tryb lokalny.' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 14500);

  try {
    const headers = { 'Content-Type': 'application/json' };
    const token = getAiToken();
    if (token) headers['X-AI-Token'] = token;

    const response = await fetch('/api/ai', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    const body = await response.json().catch(() => null);
    if (!response.ok || !body || !body.ok) {
      if (response.status === 401 && body && body.code === 'AI_LOCKED') {
        lockAi();
      }
      return {
        ok: false,
        code: (body && body.code) || `HTTP_${response.status}`,
        error: (body && body.error) || 'AI chwilowo niedostępne — przełączono na tryb lokalny.',
      };
    }

    return {
      ok: true,
      source: 'cloud',
      provider: body.provider || 'cloud',
      data: body.data,
    };
  } catch (err) {
    const isAbort = err && err.name === 'AbortError';
    return {
      ok: false,
      code: isAbort ? 'TIMEOUT' : 'NETWORK_ERROR',
      error: isAbort
        ? 'Przekroczono czas odpowiedzi AI — używam trybu lokalnego.'
        : 'Brak połączenia z AI — używam trybu lokalnego.',
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Parsuje dyktowanie / potoczny tekst z pomocą chmury AI lub lokalnego parsera jako fallback.
 * @param {string} rawText
 */
export async function parseWithAi(rawText) {
  const todayIso = toIsoDate(getLocalToday());
  const cloud = await callCloudAi({
    action: 'parse',
    todayIso,
    text: rawText,
  });

  if (cloud.ok && cloud.data && Array.isArray(cloud.data.items) && cloud.data.items.length > 0) {
    return cloud;
  }

  // Fallback na lokalny silnik parser.js + normalizer.js
  const localEntries = parseBatchInput(rawText);
  const items = localEntries
    .filter((e) => e.status !== 'invalid' && e.name)
    .map((e) => ({
      name: e.name,
      date: e.status === 'valid' ? e.date : null,
      tag: e.tag || null,
      tip: e.status === 'missing-date' ? 'Brak daty — wybierz dzień poniżej' : '',
    }));

  return {
    ok: true,
    source: 'local',
    fallbackReason: cloud.error || '',
    data: {
      items,
      note:
        items.length > 0
          ? 'Rozpoznano lokalnym silnikiem podacie.pl (tryb bez chmury).'
          : 'Nie udało się wydzielić produktów.',
    },
  };
}

/**
 * Generuje przepisy ratujące pilne produkty z lodówki (chmura AI + lokalny generator Zero Waste).
 * @param {Array} products
 * @param {object} rescueSummary
 */
export async function generateRescueRecipes(products, rescueSummary) {
  const contextProducts = serializeFridgeContext(products);
  const todayIso = toIsoDate(getLocalToday());

  const cloud = await callCloudAi({
    action: 'recipes',
    todayIso,
    products: contextProducts,
    stats: {
      savedCount: rescueSummary.savedCount,
      wastedCount: rescueSummary.wastedCount,
      levelName: rescueSummary.title,
    },
  });

  if (cloud.ok && cloud.data && Array.isArray(cloud.data.recipes) && cloud.data.recipes.length > 0) {
    return cloud;
  }

  return {
    ok: true,
    source: 'local',
    fallbackReason: cloud.error || '',
    data: buildLocalRecipes(contextProducts),
  };
}

/**
 * Generuje krótki "Plan ratunkowy na dziś" dopasowany do zawartości lodówki i XP.
 * @param {Array} products
 * @param {object} rescueSummary
 */
export async function generateRescueCoachTip(products, rescueSummary) {
  const contextProducts = serializeFridgeContext(products);
  const todayIso = toIsoDate(getLocalToday());

  const cloud = await callCloudAi({
    action: 'coach',
    todayIso,
    products: contextProducts,
    stats: {
      savedCount: rescueSummary.savedCount,
      wastedCount: rescueSummary.wastedCount,
      levelName: rescueSummary.title,
    },
  });

  if (cloud.ok && cloud.data && cloud.data.summary) {
    return cloud;
  }

  return {
    ok: true,
    source: 'local',
    fallbackReason: cloud.error || '',
    data: buildLocalCoachTip(contextProducts, rescueSummary),
  };
}

/**
 * Lokalny, w 100% deterministyczny generator dań ratujących jedzenie (offline fallback).
 * @param {Array<{name: string, date: string, daysLeft: number, tag?: string}>} contextProducts
 */
export function buildLocalRecipes(contextProducts) {
  const urgent = contextProducts.filter((p) => p.daysLeft <= 2);
  const pool = urgent.length > 0 ? urgent : contextProducts.slice(0, 8);
  const scored = [];

  for (const tpl of LOCAL_RECIPE_TEMPLATES) {
    const matched = [];
    let score = 0;

    for (const prod of contextProducts) {
      const folded = foldPolish(prod.name).toLowerCase();
      if (tpl.keywords.some((kw) => folded.includes(kw))) {
        matched.push(prod.name);
        score += prod.daysLeft <= 1 ? 4 : prod.daysLeft <= 3 ? 2 : 1;
      }
    }

    if (matched.length > 0) {
      const uniqueUsed = [...new Set(matched)].slice(0, 6);
      const missingItems = uniqueUsed.length >= 2 ? [] : tpl.missingBase.slice(0, 2);
      scored.push({
        score,
        recipe: {
          title: tpl.title,
          emoji: tpl.emoji,
          timeMinutes: tpl.timeMinutes,
          usedItems: uniqueUsed,
          missingItems,
          steps: tpl.steps,
          rescueNote: tpl.rescueNote,
        },
      });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  const recipes = scored.slice(0, 3).map((s) => s.recipe);

  if (recipes.length === 0 && pool.length > 0) {
    const topNames = pool.slice(0, 4).map((p) => p.name);
    recipes.push({
      title: `Szybka miska / zapiekanka z ${topNames[0]}`,
      emoji: '🥗',
      timeMinutes: 15,
      usedItems: topNames,
      missingItems: ['ulubione przyprawy lub sos'],
      steps: [
        `Połącz w misce lub na patelni: ${topNames.join(', ')}.`,
        'Dopraw ulubionymi ziołami, odrobiną oliwy lub podpiecz 10 minut.',
        'Zjedz w pierwszej kolejności najpilniejszy składnik, żeby nic nie wyrzucić.',
      ],
      rescueNote: `Ratujesz ${topNames.length} produkty z lodówki jednym posiłkiem.`,
    });
  }

  const freezeCandidate = contextProducts.find(
    (p) => p.daysLeft <= 2 && p.tag !== 'frozen' && /(mies|kurczak|indyk|szynk|chleb|bulk|ryb|kielbas)/i.test(foldPolish(p.name))
  );

  return {
    headline:
      urgent.length > 0
        ? `Masz ${urgent.length} pilne produkty — oto szybkie pomysły:`
        : 'Pomysły na szybkie wykorzystanie Twojej lodówki:',
    storageTip: freezeCandidate
      ? `Wskazówka: jeśli nie zdążysz dziś zjeść „${freezeCandidate.name}”, kliknij ❄️ przy produkcie — zyskasz +30 dni i +5 XP!`
      : 'Wskazówka: otwarte produkty oznaczaj w edycji jako „Otwarte (+3 dni)”, aby uniknąć zepsucia.',
    recipes,
  };
}

/**
 * Lokalny Plan Ratunkowy dnia (offline fallback).
 */
export function buildLocalCoachTip(contextProducts, rescueSummary) {
  const urgent = contextProducts.filter((p) => p.daysLeft <= 1);
  const freezable = urgent.find(
    (p) => p.tag !== 'frozen' && /(mies|kurczak|indyk|szynk|chleb|bulk|ryb|kielbas|masl|ser)/i.test(foldPolish(p.name))
  );

  if (urgent.length > 0) {
    const names = urgent.slice(0, 3).map((p) => p.name).join(', ');
    const potentialPln = urgent.length * 12;
    return {
      summary: `Priorytet na dziś: ${names}. Zjedz albo zamroź zanim stracą termin — ocalisz ok. ${potentialPln} zł i zgarniesz po +25 XP za sztukę!`,
      priorityTip: freezable
        ? `Jeśli nie zjesz „${freezable.name}” dzisiaj, wrzuć do zamrażarki przyciskiem ❄️.`
        : 'Użyj „Co ugotować z lodówki?”, aby w 15 minut połączyć pilne produkty w jeden posiłek.',
      suggestedAction: freezable ? 'freeze_urgent' : 'open_chef',
      suggestedActionLabel: freezable ? '❄️ Zamroź pilne teraz' : '🍳 Pokaż przepisy ratunkowe',
    };
  }

  const nextWarning = contextProducts.find((p) => p.daysLeft <= 3);
  if (nextWarning) {
    return {
      summary: `Dziś bez pożarów! Twój poziom to ${rescueSummary.title} (${rescueSummary.xp} XP). Najbliższy termin ma ${nextWarning.name} (za ${nextWarning.daysLeft} dni).`,
      priorityTip: 'Zaplanuj z wyprzedzeniem kolację lub lunch, żeby utrzymać serię bez marnowania.',
      suggestedAction: 'open_chef',
      suggestedActionLabel: '🍳 Zobacz pomysły z lodówki',
    };
  }

  return {
    summary: `Świetna forma — ${rescueSummary.rescueRate}% skuteczności ratowania! Wszystko w Twojej lodówce ma bezpieczny zapas czasu.`,
    priorityTip: 'Dodawaj daty na bieżąco po zakupach, aby utrzymać zieloną passę.',
    suggestedAction: 'none',
    suggestedActionLabel: '🍳 Inspiracje na posiłek',
  };
}

/**
 * Sprawdza cicho czy serwer /api/ai ma podpięty klucz lub Workers AI.
 */
export async function checkAiAvailability() {
  try {
    const res = await fetch('/api/ai?health=1', { method: 'GET' });
    if (!res.ok) return { configured: false };
    const data = await res.json();
    return {
      configured: Boolean(data && data.configured),
      providers: (data && data.providers) || {},
    };
  } catch {
    return { configured: false };
  }
}

export { LOCAL_RECIPE_TEMPLATES, addDays };
