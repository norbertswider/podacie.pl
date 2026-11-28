import test from 'node:test';
import assert from 'node:assert/strict';

import {
  cleanProductName,
  foldPolish,
  getFoodIcon,
  getFoodMeta,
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
// Stała data referencyjna: Środa, 2 grudnia 2026
const REF_WED = new Date(2026, 11, 2, 12, 0, 0);

test('Parser: polskie daty względne, liczebniki słowne i skróty', () => {
  assert.deepEqual(
    { name: parseSingleEntry('Jogurt dziś', REF_NOV).name, date: parseSingleEntry('Jogurt dziś', REF_NOV).date },
    { name: 'Jogurt', date: '2026-11-28' }
  );
  assert.equal(parseSingleEntry('Kefir jutro', REF_NOV).date, '2026-11-29');
  assert.equal(parseSingleEntry('Masło pojutrze', REF_NOV).date, '2026-11-30');
  assert.equal(parseSingleEntry('Mleko za 4 dni', REF_NOV).date, '2026-12-02');
  assert.equal(parseSingleEntry('Twaróg za pięć dni', REF_NOV).date, '2026-12-03');
  assert.equal(parseSingleEntry('Ser +7d', REF_NOV).date, '2026-12-05');
  assert.equal(parseSingleEntry('Chleb za tydzień', REF_NOV).date, '2026-12-05');
  assert.equal(parseSingleEntry('Szynka za dwa tygodnie', REF_NOV).date, '2026-12-12');
  assert.equal(parseSingleEntry('Konserwa za pół roku', REF_NOV).date, '2027-05-28');
});

test('Parser: dni tygodnia po polsku z odmianami i "przyszłego"', () => {
  assert.equal(parseSingleEntry('Rosół w niedzielę', REF_NOV).date, '2026-11-29');
  assert.equal(parseSingleEntry('Twaróg poniedziałek', REF_NOV).date, '2026-11-30');
  assert.equal(parseSingleEntry('Śledzie do piątku', REF_NOV).date, '2026-12-04');
  assert.equal(parseSingleEntry('Ciasto w sobotę', REF_NOV).date, '2026-12-05');
  assert.equal(parseSingleEntry('Mięso do przyszłego piątku', REF_NOV).date, '2026-12-11');
});

test('Parser: dyktowanie głosowe ciągiem bez przecinków i czyszczenie wypełniaczy (Bug 2 & 3)', () => {
  const spoken = 'Szynka do 12 grudnia serek wiejski 8 grudnia do tego chleb jutro';
  const parsed = parseBatchInput(spoken, REF_NOV);
  assert.equal(parsed.length, 3);
  assert.deepEqual(
    parsed.map((p) => ({ name: p.name, date: p.date, status: p.status })),
    [
      { name: 'Szynka', date: '2026-12-12', status: 'valid' },
      { name: 'Serek wiejski', date: '2026-12-08', status: 'valid' },
      { name: 'Chleb', date: '2026-11-29', status: 'valid' },
    ]
  );

  const spokenFillers =
    'Mam jeszcze mleko 3,2% ważne do poniedziałku oraz jogurt naturalny ważna do 10 grudnia a także ser żółty na weekend';
  const parsedFillers = parseBatchInput(spokenFillers, REF_WED);
  assert.equal(parsedFillers.length, 3);
  assert.equal(parsedFillers[0].name, 'Mleko 3,2%');
  assert.equal(parsedFillers[0].date, '2026-12-07');
  assert.equal(parsedFillers[1].name, 'Jogurt naturalny');
  assert.equal(parsedFillers[1].date, '2026-12-10');
  assert.equal(parsedFillers[2].name, 'Ser żółty');
  assert.equal(parsedFillers[2].date, '2026-12-05');
});

test('Parser: potoczne zwroty kuchenne bez AI i ochrona "Dzisiaj kupiłem..."', () => {
  assert.equal(parseSingleEntry('Parówki do końca tygodnia', REF_WED).date, '2026-12-06');
  assert.equal(parseSingleEntry('Pomidory po weekendzie', REF_WED).date, '2026-12-07');
  assert.equal(parseSingleEntry('Sałata za parę dni', REF_WED).date, '2026-12-05');

  const frozen = parseSingleEntry('Kurczak do zamrażarki', REF_WED);
  assert.equal(frozen.name, 'Kurczak');
  assert.equal(frozen.tag, 'frozen');
  assert.equal(frozen.date, '2027-01-01');

  const opened = parseSingleEntry('Mleko otwarte', REF_WED);
  assert.equal(opened.name, 'Mleko');
  assert.equal(opened.tag, 'opened');
  assert.equal(opened.date, '2026-12-05');

  const spokenIntro = parseBatchInput('Dzisiaj kupiłem dużo zakupów w sklepie i nie podałem żadnej daty', REF_NOV);
  assert.equal(spokenIntro[0].status, 'missing-date');
});

test('Parser: długi tekst > 80 znaków przy dyktowaniu, data przed nazwą i DD/MM', () => {
  const longText =
    'Kupiłem dziś naprawdę bardzo dużo różnych rzeczy na cały tydzień do mojej wielkiej lodówki w kuchni i nic nie wpisałem jako termin';
  assert.ok(longText.length > 80);
  const res = parseBatchInput(longText, REF_NOV);
  assert.equal(res[0].status, 'missing-date');
  assert.ok(cleanProductName('do tego oraz ważne do bardzo długa nazwa '.repeat(3)).length <= 80);

  const dateFirst = parseBatchInput('12.12 Szynka', REF_NOV);
  assert.equal(dateFirst[0].name, 'Szynka');
  assert.equal(dateFirst[0].date, '2026-12-12');

  const slashDate = parseSingleEntry('Serek 14/12', REF_NOV);
  assert.equal(slashDate.date, '2026-12-14');
});

test('Parser: nazwy miesięcy po polsku, przełom roku i odrzucanie błędnych dat', () => {
  assert.equal(parseSingleEntry('Szynka 12.12', REF_NOV).date, '2026-12-12');
  assert.equal(parseSingleEntry('Pasztet 15-12-2026', REF_NOV).date, '2026-12-15');
  assert.equal(parseSingleEntry('Sok 2026-12-24', REF_NOV).date, '2026-12-24');

  const numeric = parseSingleEntry('Mleko 05.01', REF_DEC);
  assert.equal(numeric.status, 'valid');
  assert.equal(numeric.date, '2027-01-05');

  const verbal = parseSingleEntry('Ser 15 stycznia', REF_DEC);
  assert.equal(verbal.status, 'valid');
  assert.equal(verbal.date, '2027-01-15');

  assert.equal(parseSingleEntry('Masło 31.02', REF_NOV).status, 'invalid');
  assert.equal(parseSingleEntry('Ser 45.13', REF_NOV).status, 'invalid');

  const batch = parseBatchInput('Mleko 3,2% za 3 dni, Woda 1.5l 12.12', REF_NOV);
  assert.equal(batch[0].name, 'Mleko 3,2%');
  assert.equal(batch[1].name, 'Woda 1.5l');
});

test('Ikony/kategorie jedzenia, foldPolish oraz status sygnalizacji świetlnej', () => {
  assert.equal(foldPolish('Zażółć gęślą jaźń'), 'zazolc gesla jazn');
  assert.equal(getFoodIcon('Mleko 3,2%'), '🥛');
  assert.deepEqual(getFoodMeta('Szynka parmeńska'), { icon: '🥩', category: 'meat' });
  assert.deepEqual(getFoodMeta('Chleb żytni'), { icon: '🍞', category: 'bakery' });
  assert.equal(getProductStatus('2026-11-27', REF_NOV).isExpired, true);
  assert.equal(getProductStatus('2026-11-28', REF_NOV).label, 'Dziś!');
  assert.equal(getProductStatus('2026-11-30', REF_NOV).level, 'warning');
  assert.equal(getProductStatus('2026-12-02', REF_NOV).level, 'ok');
});

test('ICS: poprawność RFC 5545 (CRLF, brak Z, VALARM, escapowanie)', () => {
  const ics = buildIcsCalendar(
    [{ name: 'Ser, szynka; zioła\\pieprz', date: '2026-12-12' }],
    { reminderDays: 1, now: new Date(Date.UTC(2026, 10, 28, 10, 0, 0)) }
  );
  assert.ok(ics.includes('\r\n'));
  assert.equal(ics.replace(/\r\n/g, '').includes('\n'), false);
  assert.ok(ics.includes('DTSTART:20261211T170000\r\n'));
  assert.ok(ics.includes('BEGIN:VALARM\r\n'));
  assert.ok(ics.includes('TRIGGER:-PT0M\r\n'));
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
  assert.equal(decoded.items[0].name, '<script>alert(1)</script> Mleko');

  assert.equal(decodeShareHash('#lista=!!!niepoprawny-base64!!!').ok, false);
  assert.equal(decodeShareHash(`${HASH_PREFIX}${'A'.repeat(MAX_HASH_PAYLOAD_LENGTH + 10)}`).ok, false);

  const badPayload = Buffer.from(
    JSON.stringify({ v: 1, i: [['Produkt', '2026-02-31'], ['OK', '2026-12-10']] }),
    'utf8'
  ).toString('base64url');
  const filtered = decodeShareHash(`${HASH_PREFIX}${badPayload}`);
  assert.equal(filtered.ok, true);
  assert.equal(filtered.items.length, 1);
  assert.equal(filtered.items[0].name, 'OK');
});

test('Silnik polskich słów Zero-AI: zdrobnienia, wypełniacze i "polowy stycznia"', () => {
  const spoken =
    'dodaj szyneczke ważną do 12 grudnia i jeszcze mam serek zolty wazny do polowy stycznia';
  const parsed = parseBatchInput(spoken, REF_NOV);
  assert.deepEqual(
    parsed.map((p) => ({ name: p.name, date: p.date, status: p.status })),
    [
      { name: 'Szynka', date: '2026-12-12', status: 'valid' },
      { name: 'Ser żółty', date: '2027-01-15', status: 'valid' },
    ]
  );

  assert.equal(cleanProductName('chlebek'), 'Chleb');
  assert.equal(cleanProductName('bułeczka'), 'Bułka');
  assert.equal(cleanProductName('bułeczkę'), 'Bułka');
  assert.equal(cleanProductName('szyneczka'), 'Szynka');
  assert.equal(cleanProductName('masełko'), 'Masło');
  assert.equal(cleanProductName('mleczko'), 'Mleko');
  assert.equal(cleanProductName('jajeczko'), 'Jajko');
  assert.equal(cleanProductName('jajeczka'), 'Jajka');
  assert.equal(cleanProductName('twarożek'), 'Twaróg');
  assert.equal(cleanProductName('bagietke'), 'Bagietka');
  assert.equal(cleanProductName('cukinię'), 'Cukinia');
  assert.equal(cleanProductName('kapustę kiszoną'), 'Kapusta kiszona');
  assert.equal(cleanProductName('dodaj chlebek z masłem'), 'Chleb z masłem');
  assert.equal(cleanProductName('pierś z kurczaka'), 'Pierś z kurczaka');
});

test('Silnik polskich słów: ochrona przed fałszywymi trafieniami i kategorie ikon', () => {
  assert.equal(cleanProductName('serek wiejski'), 'Serek wiejski');
  assert.equal(cleanProductName('ogórek'), 'Ogórek');
  assert.equal(cleanProductName('sernik'), 'Sernik');
  assert.equal(cleanProductName('maślanka'), 'Maślanka');
  assert.equal(cleanProductName('szynkowar'), 'Szynkowar');
  assert.equal(cleanProductName('wódka'), 'Wódka');
  assert.equal(cleanProductName('mleko UHT 3,2%'), 'Mleko UHT 3,2%');

  assert.deepEqual(getFoodMeta('szyneczke'), { icon: '🥩', category: 'meat' });
  assert.deepEqual(getFoodMeta('Sernik'), { icon: '🍞', category: 'bakery' });
  assert.notEqual(getFoodMeta('Szynkowar').category, 'meat');
  assert.deepEqual(getFoodMeta('Serek wiejski'), { icon: '🥛', category: 'dairy' });
});

test('Parser dat: części miesiąca, rok przestępny i mowa bez kropek z telefonu', () => {
  assert.equal(parseSingleEntry('Ser do połowy stycznia', REF_NOV).date, '2027-01-15');
  assert.equal(parseSingleEntry('Masło na początku marca', REF_NOV).date, '2027-03-01');
  assert.equal(parseSingleEntry('Szynka do końca listopada', REF_NOV).date, '2026-11-30');
  assert.equal(parseSingleEntry('Mleko pod koniec lutego', REF_NOV).date, '2027-02-28');
  assert.equal(parseSingleEntry('Mleko pod koniec lutego', new Date(2027, 11, 20, 12)).date, '2028-02-29');

  assert.equal(parseSingleEntry('Chleb ważny do jutra', REF_NOV).date, '2026-11-29');
  assert.equal(parseSingleEntry('Mleko 3 dni', REF_NOV).date, '2026-12-01');
  assert.equal(parseSingleEntry('Chleb 12 12', REF_NOV).date, '2026-12-12');
  assert.equal(parseSingleEntry('Serek wiejski do 8 12', REF_NOV).date, '2026-12-08');
  assert.equal(parseSingleEntry('Masło z datą 12 grudnia', REF_NOV).name, 'Masło');
  assert.equal(parseSingleEntry('Masło z datą 12 grudnia', REF_NOV).date, '2026-12-12');
});
