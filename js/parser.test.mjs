/**
 * @file parser.test.mjs
 * Kompleksowe testy jednostkowe dla Kompilatora Lodówkowego (parser.js + normalizer.js + products-db.js).
 * Uruchomienie: node --test tests/parser.test.mjs
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getFoodMeta,
  getTypicalShelfDays,
  parseBatchInput,
  parseSingleEntry,
} from '../js/parser.js';
import { setUserAliases } from '../js/normalizer.js';

// Stała data referencyjna: niedziela 29.11.2026
const NOW = new Date(2026, 10, 29, 12, 0, 0);

test('Główny przykład użytkownika: koniec grudnia + wieloletnie + ważna jeszcze tydzień + ikony', () => {
  const res = parseBatchInput(
    'chleb do końca grudnia, płatki na mleku do grudnia za dwa lata, szynka konserwowa ważna jeszcze tydzień',
    NOW
  );
  assert.equal(res.length, 3);
  assert.deepEqual(
    res.map((r) => [r.name, r.date, getFoodMeta(r.name).icon]),
    [
      ['Chleb', '2026-12-31', '🍞'],
      ['Płatki na mleku', '2028-12-01', '🥣'],
      ['Szynka konserwowa', '2026-12-06', '🥩'],
    ]
  );
});

test('Złożone daty wieloletnie i dowolny szyk wyrazów', () => {
  const cases = [
    ['szyneczka do lutego za dwa lata', 'Szynka', '2028-02-01'],
    ['szyneczka za dwa lata w lutym', 'Szynka', '2028-02-01'],
    ['szyneczka za dwa lata do końca lutego', 'Szynka', '2028-02-29'],
    ['makaron do 15 lutego za dwa lata', 'Makaron', '2028-02-15'],
    ['makaron w przyszłym roku 15 lutego', 'Makaron', '2027-02-15'],
    ['makaron 02.2028', 'Makaron', '2028-02-01'],
    ['miód do końca przyszłego roku', 'Miód', '2027-12-31'],
    ['miód do końca roku za dwa lata', 'Miód', '2028-12-31'],
  ];
  for (const [input, expName, expDate] of cases) {
    const [r] = parseBatchInput(input, NOW);
    assert.equal(r.status, 'valid', `Oczekiwano valid dla: ${input}`);
    assert.equal(r.name, expName, `Zła nazwa dla: ${input}`);
    assert.equal(r.date, expDate, `Zła data dla: ${input}`);
  }
});

test('Potoczne wyzwalacze i sumowane przedziały czasu (Slot-Filler)', () => {
  const cases = [
    ['szynka wytrzyma ze dwa tygodnie', 'Szynka', '2026-12-13'],
    ['jogurt zostały maks 3 dni', 'Jogurt', '2026-12-02'],
    ['mleko będzie dobre jeszcze półtora tygodnia', 'Mleko', '2026-12-09'],
    ['chleb za tydzień i trzy dni', 'Chleb', '2026-12-09'],
    ['kawa ważna jeszcze rok i dwa miesiące', 'Kawa', '2028-01-29'],
    ['kawa jeszcze rok i pół', 'Kawa', '2028-05-29'],
    ['mleko ważne jeszcze dzień', 'Mleko', '2026-11-30'],
    ['chleb na dniach', 'Chleb', '2026-12-02'],
  ];
  for (const [input, expName, expDate] of cases) {
    const [r] = parseBatchInput(input, NOW);
    assert.equal(r.status, 'valid', `Oczekiwano valid dla: ${input}`);
    assert.equal(r.name, expName, `Zła nazwa dla: ${input}`);
    assert.equal(r.date, expDate, `Zła data dla: ${input}`);
  }
});

test('Słowne daty 1–31 i mikro-fuzzy (literówki z dyktowania głosowego)', () => {
  const cases = [
    ['oprócz tego serek do dwunastego grudnia', 'Ser żółty', '2026-12-12'],
    ['oprócz tego serek do dwunastego gródnia', 'Ser żółty', '2026-12-12'],
    ['serek wiejski do ósmego grudnia', 'Serek wiejski', '2026-12-08'],
    ['śmietana do dwudziestego pierwszego stycznia', 'Śmietana', '2027-01-21'],
    ['mleko jutroo', 'Mleko', '2026-11-30'],
    ['ser czwratek', 'Ser', '2026-12-03'],
    ['jogurt w przyszłym tygodniu w piątek', 'Jogurt', '2026-12-11'],
  ];
  for (const [input, expName, expDate] of cases) {
    const [r] = parseBatchInput(input, NOW);
    assert.equal(r.status, 'valid', `Oczekiwano valid dla: ${input}`);
    assert.equal(r.name, expName, `Zła nazwa dla: ${input}`);
    assert.equal(r.date, expDate, `Zła data dla: ${input}`);
  }
});

test('Wspólny kontekst miesiąca + ciągłe dyktowanie bez przecinków', () => {
  const res = parseBatchInput(
    'Szynka mam do 12 serek wiejski do 8 i to wszystko jest w grudniu do tego chleb jutro',
    NOW
  );
  assert.deepEqual(
    res.map((r) => [r.name, r.date]),
    [
      ['Szynka', '2026-12-12'],
      ['Serek wiejski', '2026-12-08'],
      ['Chleb', '2026-11-30'],
    ]
  );
});

test('Ochrona przed pułapkami (3,2%, 500g, kończy się, Dzisiaj kupiłem, wołowa/Milka)', () => {
  const [m1] = parseBatchInput('Mleko 3,2% za 4 dni', NOW);
  assert.equal(m1.name, 'Mleko 3,2%');
  assert.equal(m1.date, '2026-12-03');

  const [m2] = parseBatchInput('Pierś z kurczaka 500g za 2 dni', NOW);
  assert.equal(m2.name, 'Pierś z kurczaka 500g');
  assert.equal(m2.date, '2026-12-01');

  const [m3] = parseBatchInput('Pierogi ruskie kończy się w piątek', NOW);
  assert.equal(m3.name, 'Pierogi ruskie');
  assert.equal(m3.date, '2026-12-04');

  const [m4] = parseBatchInput('Dzisiaj kupiłem mleko jutro', NOW);
  assert.equal(m4.name, 'Mleko');
  assert.equal(m4.date, '2026-11-30');

  // Słowa jedzenia nie mogą być zniekształcone przez mikro-fuzzy ("wołowa" != "połowa", "Milka" != "kilka")
  const [m5] = parseBatchInput('Kiełbasa wołowa 12.12', NOW);
  assert.equal(m5.name, 'Kiełbasa wołowa');
  assert.equal(m5.date, '2026-12-12');

  const [m6] = parseBatchInput('Czekolada Milka 15.12', NOW);
  assert.equal(m6.name, 'Czekolada Milka');
  assert.equal(m6.date, '2026-12-15');

  const bad = parseSingleEntry('Ser 31.02', NOW);
  assert.equal(bad.status, 'invalid');
});

test('Ikony przed przyimkiem + 5. kolumna typowej trwałości (products-db.js)', () => {
  assert.equal(getFoodMeta('Płatki na mleku').icon, '🥣');
  assert.equal(getFoodMeta('Chleb z masłem').icon, '🍞');
  assert.equal(getFoodMeta('Śledzie w śmietanie').icon, '🐟');
  assert.equal(getFoodMeta('Pierogi z mięsem').icon, '🥟');
  assert.equal(getFoodMeta('Pierś z kurczaka').icon, '🍗');
  assert.equal(getFoodMeta('Berlinki').icon, '🌭');
  assert.equal(getFoodMeta('Nutella').icon, '🍫');
  assert.equal(getFoodMeta('Peperoncino').icon, '🌶️');

  assert.equal(getTypicalShelfDays('Mięso mielone'), 2);
  assert.equal(getTypicalShelfDays('Chleb'), 3);
  assert.equal(getTypicalShelfDays('Mleko 3,2%'), 7);
  assert.equal(getTypicalShelfDays('Jogurt grecki'), 14);
});

test('Prywatny słownik skrótów użytkownika (samouczące się aliasy)', () => {
  setUserAliases({ 'kabanoski z biedry': 'Kabanosy' });
  const [r] = parseBatchInput('kabanoski z biedry za 5 dni', NOW);
  assert.equal(r.name, 'Kabanosy');
  assert.equal(r.date, '2026-12-04');
  setUserAliases({});
});
