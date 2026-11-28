import test from 'node:test';
import assert from 'node:assert/strict';

import {
  MAX_NAME_LENGTH,
  MAX_PRODUCTS,
  isStorageFallbackActive,
  isValidIsoDate,
  loadProducts,
  sanitizeProductList,
  sanitizeProductName,
  saveProducts,
  saveShoppingList,
} from '../js/storage.js';

test('Storage: walidacja dat ISO i sanityzacja nazw', () => {
  assert.equal(isValidIsoDate('2026-12-12'), true);
  assert.equal(isValidIsoDate('2026-02-29'), false);
  assert.equal(isValidIsoDate('2024-02-29'), true);
  assert.equal(isValidIsoDate('2026-13-01'), false);
  assert.equal(isValidIsoDate('12.12.2026'), false);

  const longName = 'A'.repeat(MAX_NAME_LENGTH + 30);
  assert.equal(sanitizeProductName(`   ${longName}   `).length, MAX_NAME_LENGTH);
});

test('Storage: filtrowanie uszkodzonych rekordów i limit MAX_PRODUCTS', () => {
  const input = [
    { name: 'Mleko', date: '2026-12-12', tag: 'opened' },
    { name: 'Błąd daty', date: '2026-02-31' },
    { name: '   ', date: '2026-12-12' },
    null,
    'śmieć',
  ];
  const clean = sanitizeProductList(input);
  assert.equal(clean.length, 1);
  assert.equal(clean[0].name, 'Mleko');
  assert.equal(clean[0].tag, 'opened');

  const huge = Array.from({ length: MAX_PRODUCTS + 25 }, (_, i) => ({
    name: `Produkt ${i}`,
    date: '2026-12-20',
  }));
  assert.equal(sanitizeProductList(huge).length, MAX_PRODUCTS);
});

test('Storage: tryb awaryjny RAM bez obiektu window', () => {
  const saved = saveProducts([{ name: 'Kefir', date: '2026-12-10' }]);
  assert.equal(saved.fallback, true);
  assert.equal(isStorageFallbackActive(), true);
  const loaded = loadProducts();
  assert.equal(loaded.length, 1);
  assert.equal(loaded[0].name, 'Kefir');

  const shopping = saveShoppingList([{ name: 'Chleb', checked: false }, { name: '' }]);
  assert.equal(shopping.length, 1);
  assert.equal(shopping[0].name, 'Chleb');
});
