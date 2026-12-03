import test from 'node:test';
import assert from 'node:assert/strict';

import {
  isAllowedRequestOrigin,
  issueAiToken,
  onRequestGet,
  onRequestPost,
  sanitizeAiOutput,
  validateAiRequestPayload,
  verifyAccessPin,
} from '../functions/api/ai.js';
import { getRescueSummary } from '../js/storage.js';
import { buildLocalCoachTip, buildLocalRecipes } from '../js/ai-client.js';

test('AI security: blokuje obce domeny (Origin / Sec-Fetch-Site) i zezwala na podacie.pl', () => {
  const okProd = new Request('https://podacie.pl/api/ai', {
    method: 'POST',
    headers: { Origin: 'https://podacie.pl', 'Sec-Fetch-Site': 'same-origin' },
  });
  assert.equal(isAllowedRequestOrigin(okProd), true);

  const okPreview = new Request('https://abc123.podacie.pages.dev/api/ai', {
    method: 'POST',
    headers: { Origin: 'https://abc123.podacie.pages.dev' },
  });
  assert.equal(isAllowedRequestOrigin(okPreview), true);

  const evilOrigin = new Request('https://podacie.pl/api/ai', {
    method: 'POST',
    headers: { Origin: 'https://evil-phishing.example', 'Sec-Fetch-Site': 'cross-site' },
  });
  assert.equal(isAllowedRequestOrigin(evilOrigin), false);
});

test('AI payload validation: odrzuca złą akcję i czyści HTML/długość danych wejściowych', () => {
  const badAction = validateAiRequestPayload({ action: 'hack', text: 'chleb' });
  assert.equal(badAction.ok, false);

  const xssParse = validateAiRequestPayload({
    action: 'parse',
    todayIso: '2026-12-02',
    text: '<script>alert(1)</script> Chleb jutro',
  });
  assert.equal(xssParse.ok, true);
  assert.equal(xssParse.data.text.includes('<'), false);
  assert.equal(xssParse.data.text.includes('>'), false);
});

test('AI output sanitization: waliduje daty kalendarzowe i usuwa tagi HTML z odpowiedzi modelu', () => {
  const parsedClean = sanitizeAiOutput('parse', {
    items: [
      { name: '<b>Szynka</b>', date: '2026-12-12', tag: 'opened', tip: '<i>Zjedz szybko</i>' },
      { name: 'Błędna data', date: '2026-02-30', tag: 'invalid-enum', tip: '' },
    ],
    note: 'Gotowe <img src=x>',
  });
  assert.equal(parsedClean.items.length, 2);
  assert.equal(parsedClean.items[0].name, 'bSzynka/b');
  assert.equal(parsedClean.items[0].date, '2026-12-12');
  assert.equal(parsedClean.items[0].tag, 'opened');
  assert.equal(parsedClean.items[1].date, null);
  assert.equal(parsedClean.items[1].tag, null);
  assert.equal(parsedClean.note.includes('<'), false);
});

test('AI endpoint: wymaga PIN/tokenu HMAC (401), zwraca 403/503 bez sekretów i obsługuje Gemini', async () => {
  const forbiddenRes = await onRequestPost({
    request: new Request('https://podacie.pl/api/ai', {
      method: 'POST',
      headers: { Origin: 'https://attacker.com', 'Sec-Fetch-Site': 'cross-site' },
      body: JSON.stringify({ action: 'parse', text: 'chleb' }),
    }),
    env: {},
  });
  assert.equal(forbiddenRes.status, 403);

  const healthRes = await onRequestGet({
    request: new Request('https://podacie.pl/api/ai?health=1'),
    env: {},
  });
  assert.equal(healthRes.status, 200);
  const healthJson = await healthRes.json();
  assert.equal(healthJson.configured, false);
  assert.equal(healthJson.requiresPin, true);

  // Bez tokenu lub PIN-u endpoint zwraca 401 AI_LOCKED
  const lockedRes = await onRequestPost({
    request: new Request('https://podacie.pl/api/ai', {
      method: 'POST',
      headers: { Origin: 'https://podacie.pl' },
      body: JSON.stringify({ action: 'parse', todayIso: '2026-12-02', text: 'chleb jutro' }),
    }),
    env: { GEMINI_API_KEY: 'dummy-test-key' },
  });
  assert.equal(lockedRes.status, 401);

  // Błędny PIN odrzucony (401)
  assert.equal(await verifyAccessPin('0000', {}), false);
  const badUnlockRes = await onRequestPost({
    request: new Request('https://podacie.pl/api/ai', {
      method: 'POST',
      headers: { Origin: 'https://podacie.pl' },
      body: JSON.stringify({ action: 'unlock', pin: '0000' }),
    }),
    env: { AI_ACCESS_PIN: 'test-pin-42' },
  });
  assert.equal(badUnlockRes.status, 401);

  // Poprawny PIN wydaje podpisany token HMAC
  const okUnlockRes = await onRequestPost({
    request: new Request('https://podacie.pl/api/ai', {
      method: 'POST',
      headers: { Origin: 'https://podacie.pl' },
      body: JSON.stringify({ action: 'unlock', pin: 'test-pin-42' }),
    }),
    env: { AI_ACCESS_PIN: 'test-pin-42', GEMINI_API_KEY: 'dummy-test-key' },
  });
  assert.equal(okUnlockRes.status, 200);
  const unlockJson = await okUnlockRes.json();
  assert.ok(typeof unlockJson.token === 'string' && unlockJson.token.includes('.'));

  // Brak sekretu sesji nie pozwala wystawić tokenu (fail-closed)
  await assert.rejects(() => issueAiToken({}));

  // Nagłówek X-AI-Pin nie omija bramki tokenu (401)
  const pinHeaderRes = await onRequestPost({
    request: new Request('https://podacie.pl/api/ai', {
      method: 'POST',
      headers: { Origin: 'https://podacie.pl', 'X-AI-Pin': 'test-pin-42' },
      body: JSON.stringify({ action: 'parse', todayIso: '2026-12-02', text: 'chleb jutro' }),
    }),
    env: { AI_ACCESS_PIN: 'test-pin-42', GEMINI_API_KEY: 'dummy-test-key' },
  });
  assert.equal(pinHeaderRes.status, 401);

  // Z poprawnym tokenem, ale bez klucza AI -> 503
  const sessionEnv = { AI_SESSION_SECRET: 'test-session-secret-0123456789abcdef' };
  const { token: noKeyToken } = await issueAiToken(sessionEnv);
  const unconfiguredRes = await onRequestPost({
    request: new Request('https://podacie.pl/api/ai', {
      method: 'POST',
      headers: { Origin: 'https://podacie.pl', 'X-AI-Token': noKeyToken },
      body: JSON.stringify({ action: 'parse', todayIso: '2026-12-02', text: 'chleb jutro' }),
    }),
    env: sessionEnv,
  });
  assert.equal(unconfiguredRes.status, 503);

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response(
      JSON.stringify({
        steps: [
          {
            type: 'model_output',
            content: [
              {
                type: 'text',
                text: JSON.stringify({
                  items: [{ name: 'Chleb', date: '2026-12-03', tag: null, tip: 'Przechowuj w chlebaku' }],
                  note: 'Rozpoznano 1 produkt',
                }),
              },
            ],
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );

  try {
    const okRes = await onRequestPost({
      request: new Request('https://podacie.pl/api/ai', {
        method: 'POST',
        headers: { Origin: 'https://podacie.pl', 'X-AI-Token': unlockJson.token },
        body: JSON.stringify({ action: 'parse', todayIso: '2026-12-02', text: 'chlebek na jutro' }),
      }),
      env: { AI_ACCESS_PIN: 'test-pin-42', GEMINI_API_KEY: 'dummy-test-key' },
    });
    assert.equal(okRes.status, 200);
    const body = await okRes.json();
    assert.equal(body.ok, true);
    assert.equal(body.provider, 'gemini');
    assert.equal(body.data.items[0].name, 'Chleb');
    assert.equal(body.data.items[0].date, '2026-12-03');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Level Ratowania Żywności: XP, rangi, wsteczna kompatybilność i obliczenia PLN/CO2', () => {
  const legacySummary = getRescueSummary({ savedCount: 4, wastedCount: 1 });
  assert.equal(legacySummary.xp, 60);
  assert.equal(legacySummary.level, 2);
  assert.equal(legacySummary.title, 'Łowca Okazji');
  assert.equal(legacySummary.rescueRate, 80);
  assert.equal(legacySummary.savedPln, 48);
  assert.equal(legacySummary.savedCo2Kg, 3.2);

  const maxSummary = getRescueSummary({ savedCount: 80, wastedCount: 0, xp: 1200, streakDays: 14 });
  assert.equal(maxSummary.level, 6);
  assert.equal(maxSummary.nextTitle, null);
  assert.equal(maxSummary.progressPct, 100);
});

test('Lokalny fallback Szefa Kuchni i Planu Ratunkowego działa bez połączenia z chmurą', () => {
  const sample = [
    { name: 'Jajka', date: '2026-12-02', daysLeft: 0 },
    { name: 'Szynka', date: '2026-12-03', daysLeft: 1 },
    { name: 'Ser żółty', date: '2026-12-05', daysLeft: 3 },
  ];
  const recipesRes = buildLocalRecipes(sample);
  assert.ok(recipesRes.recipes.length >= 1);
  assert.ok(recipesRes.recipes[0].usedItems.length >= 1);
  assert.ok(recipesRes.storageTip.includes('Szynka'));

  const coach = buildLocalCoachTip(sample, getRescueSummary({ savedCount: 2, xp: 35 }));
  assert.equal(coach.suggestedAction, 'freeze_urgent');
});
