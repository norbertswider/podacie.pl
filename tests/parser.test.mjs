import test from 'node:test';
import assert from 'node:assert/strict';

import {
  getProductStatus,
  parseBatchInput,
  parseSingleEntry,
} from '../js/parser.js';
import { buildIcsCalendar } from '../js/ics.js';
import { decodeShareHash, encodeShareHash, HASH_PREFIX, MAX_HASH_PAYLOAD_LENGTH } from '../js/share.js';

// Stała data referencyjna: Sobota, 28 listopada 2026
const REF_NOV = new Date(2026, 10, 28, 12, 0, 0);
// Stała data referencyjna: Niedziela, 20 grudnia 2026 (test przełomu roku)
const REF_DEC = new Date(2026, 11, 20, 12, 0, 0);

test('Parser: polskie daty względne i skróty', () => {
  assert.deepEqual(
    { name: parseSingleEntry('Jogurt dziś', REF_NOV).name, date: parseSingleEntry('Jogurt dziś', REF_NOV).date },
    { name: 'Jogurt', date: '2026-11-28' }
  );
  assert.equal(parseSingleEntry('Kefir jutro', REF_NOV).date, '2026-11-29');
  assert.equal(parseSingleEntry('Masło pojutrze', REF_NOV).date, '2026-11-30');
  assert.equal(parseSingleEntry('Mleko za 4 dni', REF_NOV).date, '2026-12-02');
  assert.equal(parseSingleEntry('Ser +7d', REF_NOV).date, '2026-12-05');
  assert.equal(parseSingleEntry('Chleb za tydzień', REF_NOV).date, '2026-12-05');
  assert.equal(parseSingleEntry('Szynka za dwa tygodnie', REF_NOV).date, '2026-12-12');
});

test('Parser: dni tygodnia po polsku z odmianami', () => {
  // 28.11.2026 to sobota -> niedziela = 29.11, poniedziałek = 30.11, piątek = 04.12
  assert.equal(parseSingleEntry('Rosół w niedzielę', REF_NOV).date, '2026-11-29');
  assert.equal(parseSingleEntry('Twaróg poniedziałek', REF_NOV).date, '2026-11-30');
  assert.equal(parseSingleEntry('Śledzie do piątku', REF_NOV).date, '2026-12-04');
  // Sobota w sobotę -> najbliższa kolejna sobota (+7 dni)
  assert.equal(parseSingleEntry('Ciasto w sobotę', REF_NOV).date, '2026-12-05');
});

test('Parser: nazwy miesięcy po polsku i formaty numeryczne', () => {
  assert.equal(parseSingleEntry('Szynka 12.12', REF_NOV).date, '2026-12-12');
  assert.equal(parseSingleEntry('Pasztet 15-12-2026', REF_NOV).date, '2026-12-15');
  assert.equal(parseSingleEntry('Sok 2026-12-24', REF_NOV).date, '2026-12-24');
  assert.equal(parseSingleEntry('Ryba 18 grudnia', REF_NOV).date, '2026-12-18');
  assert.equal(parseSingleEntry('Pierogi 5 sty', REF_DEC).date, '2027-01-05');
});

test('Parser: krytyczny przełom roku (grudzień -> styczeń bez roku)', () => {
  const numeric = parseSingleEntry('Mleko 05.01', REF_DEC);
  assert.equal(numeric.status, 'valid');
  assert.equal(numeric.date, '2027-01-05');

  const verbal = parseSingleEntry('Ser 15 stycznia', REF_DEC);
  assert.equal(verbal.status, 'valid');
  assert.equal(verbal.date, '2027-01-15');
});

test('Parser: odrzucanie błędnych dat i ochrona jednostek (np. 3.2%, 1,5l)', () => {
  const feb31 = parseSingleEntry('Masło 31.02', REF_NOV);
  assert.equal(feb31.status, 'invalid');
  assert.equal(feb31.date, null);

  const month13 = parseSingleEntry('Ser 45.13', REF_NOV);
  assert.equal(month13.status, 'invalid');
  assert.equal(month13.date, null);

  const batch = parseBatchInput('Mleko 3,2% za 3 dni, Woda 1.5l 12.12', REF_NOV);
  assert.equal(batch.length, 2);
  assert.equal(batch[0].name, 'Mleko 3,2%');
  assert.equal(batch[0].date, '2026-12-01');
  assert.equal(batch[1].name, 'Woda 1.5l');
  assert.equal(batch[1].date, '2026-12-12');
});

test('Status sygnalizacji świetlnej: urgent / warning / ok', () => {
  assert.equal(getProductStatus('2026-11-27', REF_NOV).level, 'urgent');
  assert.equal(getProductStatus('2026-11-27', REF_NOV).isExpired, true);
  assert.equal(getProductStatus('2026-11-28', REF_NOV).label, 'Dziś!');
  assert.equal(getProductStatus('2026-11-29', REF_NOV).level, 'urgent');
  assert.equal(getProductStatus('2026-11-30', REF_NOV).level, 'warning');
  assert.equal(getProductStatus('2026-12-01', REF_NOV).level, 'warning');
  assert.equal(getProductStatus('2026-12-02', REF_NOV).level, 'ok');
});

test('ICS: poprawność RFC 5545 (CRLF, brak Z, VALARM, escapowanie)', () => {
  const ics = buildIcsCalendar(
    [{ name: 'Ser, szynka; zioła\\pieprz', date: '2026-12-12' }],
    { reminderDays: 1, now: new Date(Date.UTC(2026, 10, 28, 10, 0, 0)) }
  );

  // Twarde CRLF bez gołych LF
  assert.ok(ics.includes('\r\n'));
  assert.equal(ics.replace(/\r\n/g, '').includes('\n'), false);

  // Floating local time na dzień przed (11.12.2026 o 17:00) bez sufiksu Z
  assert.ok(ics.includes('DTSTART:20261211T170000\r\n'));
  assert.ok(ics.includes('BEGIN:VALARM\r\n'));
  assert.ok(ics.includes('TRIGGER:-PT0M\r\n'));

  // Escapowanie przecinków, średników i backslasha (uwaga na ewentualny line folding)
  const unfolded = ics.replace(/\r\n /g, '');
  assert.ok(unfolded.includes('Ser\\, szynka\\; zioła\\\\pieprz'));
});

test('Share (#lista=...): kodowanie, dekodowanie oraz odporność na XSS i uszkodzenia', () => {
  const source = [
    { name: '<script>alert(1)</script> Mleko', date: '2026-12-05' },
    { name: 'Jogurt naturalny', date: '2026-12-08' },
  ];
  const encoded = encodeShareHash(source);
  assert.equal(encoded.ok, true);
  assert.ok(encoded.hash.startsWith(HASH_PREFIX));

  const decoded = decodeShareHash(encoded.hash);
  assert.equal(decoded.ok, true);
  assert.equal(decoded.items.length, 2);
  assert.equal(decoded.items[0].name, '<script>alert(1)</script> Mleko');
  assert.equal(decoded.items[0].date, '2026-12-05');

  // Uszkodzony Base64
  const badB64 = decodeShareHash('#lista=!!!niepoprawny-base64!!!');
  assert.equal(badB64.ok, false);

  // Przepełnienie limitu > 16 KB
  const oversized = decodeShareHash(`${HASH_PREFIX}${'A'.repeat(MAX_HASH_PAYLOAD_LENGTH + 10)}`);
  assert.equal(oversized.ok, false);

  // Payload z niepoprawną datą i zbyt długą nazwą
  const badPayload = Buffer.from(
    JSON.stringify({ v: 1, i: [['Produkt', '2026-02-31'], ['OK', '2026-12-10']] }),
    'utf8'
  ).toString('base64url');
  const filtered = decodeShareHash(`${HASH_PREFIX}${badPayload}`);
  assert.equal(filtered.ok, true);
  assert.equal(filtered.items.length, 1);
  assert.equal(filtered.items[0].name, 'OK');
});
