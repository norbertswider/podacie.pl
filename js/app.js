/**
 * @file app.js
 * Główny kontroler UI aplikacji podacie.pl ("Ciepła Kuchnia").
 * Bezpieczeństwo: zero innerHTML / outerHTML / insertAdjacentHTML / eval.
 */

import {
  addDays,
  formatDisplayDate,
  formatPolishTodayLong,
  getFoodIcon,
  getLocalToday,
  getProductStatus,
  parseBatchInput,
  parseIsoDate,
  toIsoDate,
} from './parser.js';
import {
  ESTIMATED_ITEM_VALUE_PLN,
  MAX_NAME_LENGTH,
  MAX_PRODUCTS,
  createProductId,
  isStorageFallbackActive,
  isValidIsoDate,
  loadPrefs,
  loadProducts,
  loadShoppingList,
  loadStats,
  sanitizeProductName,
  savePrefs,
  saveProducts,
  saveShoppingList,
  saveStats,
} from './storage.js';
import { buildIcsCalendar } from './ics.js';
import { HASH_PREFIX, decodeShareHash, encodeShareHash } from './share.js';
import { renderListToPng } from './export-png.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const LONG_NO_DATE_THRESHOLD = 40;
const NO_DATE_GUIDANCE_MSG =
  "Nie rozpoznałem daty — podaj np. 'Szynka 12 grudnia, Chleb jutro' albo kliknij datę poniżej";

// Stan aplikacji
let products = [];
let shoppingList = [];
let prefs = loadPrefs();
let stats = loadStats();
let activeMode = 'fridge'; // 'fridge' | 'shopping'
let activeFilter = 'all'; // 'all' | 'urgent' | 'warning' | 'ok'
let lastDeleted = null;
let toastTimerId = null;
let deferredInstallPrompt = null;
let pendingIcsItems = [];
let pendingImportItems = [];
let editingProductId = null;
let fallbackIcsBlobUrl = null;

// Referencje DOM
const els = {
  addForm: document.getElementById('add-form'),
  productInput: document.getElementById('product-input'),
  manualDateInput: document.getElementById('manual-date-input'),
  livePreview: document.getElementById('live-preview'),
  inputGuidance: document.getElementById('input-guidance'),
  addSubmitBtn: document.getElementById('add-submit-btn'),
  quickDateBtns: document.querySelectorAll('.quick-dates [data-offset]'),

  savedHeaderText: document.getElementById('saved-header-text'),
  scoreHeadline: document.getElementById('score-headline'),
  scoreSubline: document.getElementById('score-subline'),

  tabFridge: document.getElementById('tab-fridge'),
  tabShopping: document.getElementById('tab-shopping'),
  tabFridgeCount: document.getElementById('tab-fridge-count'),
  tabShoppingCount: document.getElementById('tab-shopping-count'),
  fridgeView: document.getElementById('fridge-view'),
  shoppingView: document.getElementById('shopping-view'),

  prioritySection: document.getElementById('priority-section'),
  priorityCountLabel: document.getElementById('priority-count-label'),
  priorityList: document.getElementById('priority-list'),
  regularSection: document.getElementById('regular-section'),
  regularBanner: document.getElementById('regular-banner'),
  productList: document.getElementById('product-list'),
  emptyState: document.getElementById('empty-state'),
  filterBar: document.getElementById('filter-bar'),
  filterInput: document.getElementById('filter-input'),
  filterPills: document.querySelectorAll('.filter-pill[data-filter]'),
  listSubtitle: document.getElementById('list-subtitle'),
  btnClearExpired: document.getElementById('btn-clear-expired'),
  btnDemoItems: document.getElementById('btn-demo-items'),

  shoppingForm: document.getElementById('shopping-form'),
  shoppingInput: document.getElementById('shopping-input'),
  shoppingList: document.getElementById('shopping-list'),
  shoppingEmpty: document.getElementById('shopping-empty'),
  shoppingFooterActions: document.getElementById('shopping-footer-actions'),
  btnClearBought: document.getElementById('btn-clear-bought'),

  countAll: document.getElementById('count-all'),
  countUrgent: document.getElementById('count-urgent'),
  countWarning: document.getElementById('count-warning'),
  countOk: document.getElementById('count-ok'),

  btnExportIcs: document.getElementById('btn-export-ics'),
  btnShareLink: document.getElementById('btn-share-link'),
  btnExportPng: document.getElementById('btn-export-png'),
  btnExportPdf: document.getElementById('btn-export-pdf'),
  btnPartnerInfo: document.getElementById('btn-partner-info'),

  themeToggleBtn: document.getElementById('theme-toggle-btn'),
  themeLabel: document.getElementById('theme-label'),
  themeMeta: document.querySelector('meta[name="color-scheme"]'),
  offlinePill: document.getElementById('offline-pill'),

  installBanner: document.getElementById('install-banner'),
  installText: document.getElementById('install-text'),
  installActionBtn: document.getElementById('install-action-btn'),
  installDismissBtn: document.getElementById('install-dismiss-btn'),
  statusBanner: document.getElementById('status-banner'),
  printDate: document.getElementById('print-date'),

  toast: document.getElementById('undo-toast'),
  toastMessage: document.getElementById('toast-message'),
  toastShopBtn: document.getElementById('toast-shop-btn'),
  toastUndoBtn: document.getElementById('toast-undo-btn'),

  editDialog: document.getElementById('edit-dialog'),
  editForm: document.getElementById('edit-form'),
  editNameInput: document.getElementById('edit-name-input'),
  editDateInput: document.getElementById('edit-date-input'),
  editFreezeBtn: document.getElementById('edit-freeze-btn'),
  editOpenBtn: document.getElementById('edit-open-btn'),
  editQuickBtns: document.querySelectorAll('[data-edit-offset]'),
  editError: document.getElementById('edit-error'),
  editCancelBtn: document.getElementById('edit-cancel-btn'),

  icsDialog: document.getElementById('ics-dialog'),
  icsDialogDesc: document.getElementById('ics-dialog-desc'),
  icsConfirmBtn: document.getElementById('ics-confirm-btn'),
  icsCancelBtn: document.getElementById('ics-cancel-btn'),
  icsFallbackBox: document.getElementById('ics-fallback-box'),
  icsFallbackLink: document.getElementById('ics-fallback-link'),

  importDialog: document.getElementById('import-dialog'),
  importSummary: document.getElementById('import-summary'),
  importPreviewList: document.getElementById('import-preview-list'),
  importMergeBtn: document.getElementById('import-merge-btn'),
  importReplaceBtn: document.getElementById('import-replace-btn'),
  importCancelBtn: document.getElementById('import-cancel-btn'),

  infoDialog: document.getElementById('info-dialog'),
  infoDialogTitle: document.getElementById('info-dialog-title'),
  infoDialogBody: document.getElementById('info-dialog-body'),
  infoShareBox: document.getElementById('info-share-box'),
  infoShareUrl: document.getElementById('info-share-url'),
  infoPngBox: document.getElementById('info-png-box'),
  infoPngPreview: document.getElementById('info-png-preview'),
  infoCopyBtn: document.getElementById('info-copy-btn'),
  infoCloseBtn: document.getElementById('info-close-btn'),
};

function createSvgIcon(kind) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');

  if (kind === 'check') {
    svg.setAttribute('class', 'ui-icon ui-icon-sm');
    svg.setAttribute('stroke-width', '2.8');
    const poly = document.createElementNS(SVG_NS, 'polyline');
    poly.setAttribute('points', '20 6 9 17 4 12');
    svg.appendChild(poly);
    return svg;
  }

  svg.setAttribute('class', 'ui-icon');
  svg.setAttribute('stroke-width', '1.85');

  if (kind === 'calendar') {
    const rect = document.createElementNS(SVG_NS, 'rect');
    rect.setAttribute('x', '3');
    rect.setAttribute('y', '4');
    rect.setAttribute('width', '18');
    rect.setAttribute('height', '18');
    rect.setAttribute('rx', '2');
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', 'M16 2v4M8 2v4M3 10h18');
    svg.append(rect, path);
    return svg;
  }

  const path1 = document.createElementNS(SVG_NS, 'path');
  path1.setAttribute('d', 'M12 20h9');
  const path2 = document.createElementNS(SVG_NS, 'path');
  path2.setAttribute('d', 'M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z');
  svg.append(path1, path2);
  return svg;
}

function openDialog(dialog) {
  if (!dialog) return;
  if (typeof dialog.showModal === 'function') {
    if (!dialog.open) dialog.showModal();
  } else {
    dialog.setAttribute('open', '');
  }
}

function closeDialog(dialog) {
  if (!dialog) return;
  if (typeof dialog.close === 'function') {
    if (dialog.open) {
      dialog.close();
      dialog.returnValue = '';
    }
  } else {
    dialog.removeAttribute('open');
  }
}

function setupDialogLightDismiss() {
  if ('closedBy' in HTMLDialogElement.prototype) return;
  const outside = (e, dialog) => {
    const r = dialog.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };
  for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', (e) => {
      pressedOutside = outside(e, dialog);
    });
    dialog.addEventListener('pointerup', (e) => {
      if (pressedOutside && outside(e, dialog)) closeDialog(dialog);
    });
  }
}

function getSortedProducts() {
  return [...products].sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return a.name.localeCompare(b.name, 'pl');
  });
}

function updateStatusBanner() {
  const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
  els.offlinePill.hidden = !isOffline;

  if (isStorageFallbackActive()) {
    els.statusBanner.textContent =
      'Tryb tymczasowy: pamięć przeglądarki jest zablokowana — dane znikną po zamknięciu karty.';
    els.statusBanner.hidden = false;
  } else {
    els.statusBanner.hidden = true;
    els.statusBanner.textContent = '';
  }
}

function renderStats() {
  const count = stats.savedCount;
  const pln = count * ESTIMATED_ITEM_VALUE_PLN;
  els.savedHeaderText.textContent = count > 0 ? `Uratowano: ${count} (~${pln} zł)` : 'Uratowano: 0';
  if (count === 0) {
    els.scoreHeadline.textContent = '0 uratowanych produktów';
    els.scoreSubline.textContent = 'Każdy zjedzony produkt na czas to ~12 zł w kieszeni.';
  } else {
    const word = count === 1 ? 'uratowany produkt' : count >= 2 && count <= 4 ? 'uratowane produkty' : 'uratowanych produktów';
    els.scoreHeadline.textContent = `${count} ${word} (~${pln} zł)`;
    els.scoreSubline.textContent = 'Świetnie Ci idzie — zero marnowania w kuchni!';
  }
}

function commitProducts() {
  saveProducts(products);
  saveStats(stats);
  updateStatusBanner();
  renderStats();
  renderList();
}

function showToast(message, options = {}) {
  const { undoHandler = null, shopName = null } =
    typeof options === 'function' ? { undoHandler: options } : options;

  if (toastTimerId) {
    clearTimeout(toastTimerId);
    toastTimerId = null;
  }
  els.toastMessage.textContent = message;

  if (shopName) {
    els.toastShopBtn.hidden = false;
    els.toastShopBtn.onclick = () => {
      addShoppingItem(shopName);
      els.toastShopBtn.hidden = true;
      els.toastMessage.textContent = `Dodano „${shopName}” na zakupy`;
    };
  } else {
    els.toastShopBtn.hidden = true;
    els.toastShopBtn.onclick = null;
  }

  if (typeof undoHandler === 'function') {
    els.toastUndoBtn.hidden = false;
    els.toastUndoBtn.onclick = () => {
      undoHandler();
      hideToast();
    };
  } else {
    els.toastUndoBtn.hidden = true;
    els.toastUndoBtn.onclick = null;
  }

  els.toast.hidden = false;
  toastTimerId = setTimeout(hideToast, 5000);
}

function hideToast() {
  if (toastTimerId) {
    clearTimeout(toastTimerId);
    toastTimerId = null;
  }
  els.toast.hidden = true;
  els.toastShopBtn.onclick = null;
  els.toastUndoBtn.onclick = null;
}

/**
 * Podgląd na żywo z dokładną liczbą rozpoznanych produktów oraz ochroną przed długim tekstem bez daty (Bug 4).
 */
function renderLivePreview() {
  const raw = els.productInput.value;
  const trimmed = raw.trim();
  const entries = parseBatchInput(raw);

  els.livePreview.replaceChildren();
  els.inputGuidance.hidden = true;
  els.inputGuidance.textContent = '';

  const hasMissingDate = entries.some((e) => e.status === 'missing-date');
  els.quickDateBtns.forEach((btn) => {
    btn.classList.toggle('is-highlighted', hasMissingDate);
  });

  if (entries.length === 0) {
    els.livePreview.hidden = true;
    return;
  }

  const validEntries = entries.filter((e) => e.status === 'valid' && e.name && e.date);
  const invalidEntries = entries.filter((e) => e.status === 'invalid');

  // Bug 4: długi tekst (> 40 znaków) bez rozpoznanej daty -> wyraźna podpowiedź, zero cichego "Dziś"
  if (trimmed.length > LONG_NO_DATE_THRESHOLD && validEntries.length === 0 && invalidEntries.length === 0) {
    els.inputGuidance.textContent = NO_DATE_GUIDANCE_MSG;
    els.inputGuidance.hidden = false;
  }

  els.livePreview.hidden = false;

  const summary = document.createElement('div');
  summary.className = 'preview-summary';
  summary.textContent =
    validEntries.length > 0
      ? `Rozpoznano produktów z datą: ${validEntries.length}`
      : 'Podgląd wpisu (wybierz lub dopisz datę):';

  const chipsWrap = document.createElement('div');
  chipsWrap.className = 'preview-chips';

  for (const entry of entries) {
    const chip = document.createElement('span');
    chip.className = 'preview-chip';

    if (entry.status === 'valid') {
      chip.classList.add('is-valid');
      const status = getProductStatus(entry.date);
      const labelName = entry.name || 'Produkt';
      const icon = getFoodIcon(labelName);
      chip.textContent = `${icon} ${labelName} → ${status.label} (${status.displayDate})`;
    } else if (entry.status === 'missing-date') {
      chip.classList.add('is-missing');
      chip.textContent = `? ${entry.name} — brak daty`;
    } else {
      chip.classList.add('is-invalid');
      chip.textContent = `⚠ ${entry.error || 'Błędna data'}`;
    }

    chipsWrap.appendChild(chip);
  }

  els.livePreview.append(summary, chipsWrap);
}

/**
 * Dodaje przetworzone wpisy do listy produktów (z twardą blokadą przy długim tekście bez daty).
 */
function handleAddSubmit(event) {
  event.preventDefault();
  const raw = els.productInput.value.trim();
  if (!raw) {
    els.productInput.focus();
    return;
  }

  const entries = parseBatchInput(raw);
  const validItems = entries.filter((e) => e.status === 'valid' && e.name && e.date);
  const invalidItems = entries.filter((e) => e.status === 'invalid');
  const missingDateItems = entries.filter((e) => e.status === 'missing-date');

  if (invalidItems.length > 0 && validItems.length === 0) {
    els.inputGuidance.textContent = invalidItems[0].error || 'Popraw nieprawidłową datę.';
    els.inputGuidance.hidden = false;
    return;
  }

  if (validItems.length === 0) {
    els.inputGuidance.textContent =
      raw.length > LONG_NO_DATE_THRESHOLD
        ? NO_DATE_GUIDANCE_MSG
        : 'Nie rozpoznałem daty — kliknij przycisk daty poniżej (np. Dziś, Jutro, +3 dni).';
    els.inputGuidance.hidden = false;
    return;
  }

  const remainingCapacity = MAX_PRODUCTS - products.length;
  if (remainingCapacity <= 0) {
    showToast(`Osiągnięto limit ${MAX_PRODUCTS} produktów na liście.`);
    return;
  }

  const toAdd = validItems.slice(0, remainingCapacity).map((entry) => {
    const base = {
      id: createProductId(),
      name: sanitizeProductName(entry.name),
      date: entry.date,
      createdAt: Date.now(),
    };
    if (entry.tag) base.tag = entry.tag;
    return base;
  });

  products.push(...toAdd);
  commitProducts();

  const leftover = [...missingDateItems, ...invalidItems].map((e) => e.raw);
  els.productInput.value = leftover.join(', ');
  renderLivePreview();

  if (leftover.length > 0) {
    showToast(`Dodano ${toAdd.length}. Dokończ pozostałe wpisy.`);
  } else {
    showToast(toAdd.length === 1 ? `Dodano: ${toAdd[0].name}` : `Dodano produktów: ${toAdd.length}`);
  }
}

/**
 * Dopina datę klikniętą z przycisku do pozycji bez daty i od razu dodaje.
 */
function applyQuickDateIso(isoDate) {
  if (!isValidIsoDate(isoDate)) return;
  const displayDate = formatDisplayDate(isoDate);
  const raw = els.productInput.value.trim();

  if (!raw) {
    showToast('Najpierw wpisz nazwę produktu (np. Szynka).');
    els.productInput.focus();
    return;
  }

  const entries = parseBatchInput(raw);
  let updatedAny = false;
  const rebuilt = entries.map((entry) => {
    if (entry.status === 'missing-date' && entry.name) {
      updatedAny = true;
      return `${entry.name} ${displayDate}`;
    }
    return entry.raw;
  });

  if (updatedAny) {
    els.productInput.value = rebuilt.join(', ');
    renderLivePreview();
    const check = parseBatchInput(els.productInput.value);
    if (check.length > 0 && check.every((e) => e.status === 'valid')) {
      els.addForm.requestSubmit();
    }
  } else {
    els.productInput.value = `${raw} ${displayDate}`;
    renderLivePreview();
  }
}

function setActiveMode(mode) {
  activeMode = mode === 'shopping' ? 'shopping' : 'fridge';
  const isFridge = activeMode === 'fridge';
  els.tabFridge.classList.toggle('is-active', isFridge);
  els.tabFridge.setAttribute('aria-selected', isFridge ? 'true' : 'false');
  els.tabShopping.classList.toggle('is-active', !isFridge);
  els.tabShopping.setAttribute('aria-selected', !isFridge ? 'true' : 'false');
  els.fridgeView.hidden = !isFridge;
  els.shoppingView.hidden = isFridge;
}

function setActiveFilter(filterName) {
  activeFilter = ['all', 'urgent', 'warning', 'ok'].includes(filterName) ? filterName : 'all';
  els.filterPills.forEach((pill) => {
    const isMatch = pill.dataset.filter === activeFilter;
    pill.classList.toggle('is-active', isMatch);
    pill.setAttribute('aria-selected', isMatch ? 'true' : 'false');
  });
  renderList();
}

function getFreshnessWidthClass(pct) {
  if (pct <= 15) return 'fresh-w-1';
  if (pct <= 32) return 'fresh-w-2';
  if (pct <= 58) return 'fresh-w-3';
  if (pct <= 82) return 'fresh-w-4';
  return 'fresh-w-5';
}

function buildProductRow(item, status) {
  const li = document.createElement('li');
  li.className = `product-card level-${status.level}`;

  // Okrągły checkbox po lewej (1 klik ✓ -> Zjedzone)
  const doneBtn = document.createElement('button');
  doneBtn.type = 'button';
  doneBtn.className = 'check-btn';
  doneBtn.title = `Zjedzone / usuń: ${item.name}`;
  doneBtn.setAttribute('aria-label', `Zjedzone, usuń ${item.name}`);
  const ring = document.createElement('span');
  ring.className = 'check-ring';
  ring.appendChild(createSvgIcon('check'));
  doneBtn.appendChild(ring);
  doneBtn.addEventListener('click', () => removeSingleProduct(item.id));

  // Ikonka kategorii jedzenia
  const foodBadge = document.createElement('span');
  foodBadge.className = 'food-badge';
  foodBadge.setAttribute('aria-hidden', 'true');
  foodBadge.textContent = item.tag === 'frozen' ? '❄️' : getFoodIcon(item.name);

  const infoDiv = document.createElement('div');
  infoDiv.className = 'product-info';

  const title = document.createElement('h3');
  title.className = 'product-name';
  title.textContent = item.name;

  const meta = document.createElement('div');
  meta.className = 'product-meta';

  const badge = document.createElement('span');
  badge.className = 'status-badge';
  badge.textContent = status.label;

  const dateSpan = document.createElement('span');
  dateSpan.className = 'product-date';
  dateSpan.textContent = status.displayDate;

  meta.append(badge);
  if (item.tag === 'frozen') {
    const tagPill = document.createElement('span');
    tagPill.className = 'tag-pill tag-frozen';
    tagPill.textContent = 'Zamrożone';
    meta.append(tagPill);
  } else if (item.tag === 'opened') {
    const tagPill = document.createElement('span');
    tagPill.className = 'tag-pill tag-opened';
    tagPill.textContent = 'Otwarte';
    meta.append(tagPill);
  }
  meta.append(dateSpan);

  // Pasek świeżości
  const track = document.createElement('div');
  track.className = 'fresh-track';
  track.setAttribute('aria-hidden', 'true');
  const fill = document.createElement('div');
  fill.className = `fresh-fill ${getFreshnessWidthClass(status.freshnessPct)}`;
  track.appendChild(fill);

  infoDiv.append(title, meta, track);

  const actions = document.createElement('div');
  actions.className = 'product-actions';

  // Szybkie zamrożenie 1-klik (+30 dni) dla jeszcze nie zamrożonych
  if (item.tag !== 'frozen') {
    const freezeBtn = document.createElement('button');
    freezeBtn.type = 'button';
    freezeBtn.className = 'row-icon-btn';
    freezeBtn.title = `Zamroź ${item.name} (+30 dni)`;
    freezeBtn.setAttribute('aria-label', `Zamroź ${item.name} na 30 dni`);
    freezeBtn.textContent = '❄️';
    freezeBtn.addEventListener('click', () => quickFreezeProduct(item.id));
    actions.appendChild(freezeBtn);
  }

  const calBtn = document.createElement('button');
  calBtn.type = 'button';
  calBtn.className = 'row-icon-btn';
  calBtn.title = `Dodaj ${item.name} do kalendarza`;
  calBtn.setAttribute('aria-label', `Dodaj ${item.name} do kalendarza`);
  calBtn.appendChild(createSvgIcon('calendar'));
  calBtn.addEventListener('click', () => openIcsDialog([item]));

  const editBtn = document.createElement('button');
  editBtn.type = 'button';
  editBtn.className = 'row-icon-btn';
  editBtn.title = `Edytuj ${item.name}`;
  editBtn.setAttribute('aria-label', `Edytuj ${item.name}`);
  editBtn.appendChild(createSvgIcon('edit'));
  editBtn.addEventListener('click', () => openEditDialog(item));

  actions.append(calBtn, editBtn);
  li.append(doneBtn, foodBadge, infoDiv, actions);
  return li;
}

/**
 * Renderuje listę lodówki (z sekcją "Priorytet na dziś" + "Spokojnie w lodówce").
 */
function renderList() {
  const sorted = getSortedProducts();
  const query = els.filterInput.value.trim().toLowerCase();

  let urgentCount = 0;
  let warningCount = 0;
  let okCount = 0;
  let expiredCount = 0;

  const enriched = sorted.map((item) => {
    const status = getProductStatus(item.date);
    if (status.level === 'urgent') urgentCount += 1;
    else if (status.level === 'warning') warningCount += 1;
    else okCount += 1;
    if (status.isExpired) expiredCount += 1;
    return { item, status };
  });

  els.tabFridgeCount.textContent = String(sorted.length);
  els.countAll.textContent = String(sorted.length);
  els.countUrgent.textContent = String(urgentCount);
  els.countWarning.textContent = String(warningCount);
  els.countOk.textContent = String(okCount);

  els.btnClearExpired.hidden = expiredCount === 0;
  els.filterBar.hidden = sorted.length < 4;

  const hasItems = sorted.length > 0;
  els.btnExportIcs.disabled = !hasItems;
  els.btnShareLink.disabled = !hasItems;
  els.btnExportPng.disabled = !hasItems;
  els.btnExportPdf.disabled = !hasItems;

  const visible = enriched.filter(({ item, status }) => {
    if (activeFilter !== 'all' && status.level !== activeFilter) return false;
    if (query && !item.name.toLowerCase().includes(query)) return false;
    return true;
  });

  els.priorityList.replaceChildren();
  els.productList.replaceChildren();

  if (sorted.length === 0) {
    els.prioritySection.hidden = true;
    els.regularSection.hidden = true;
    els.emptyState.hidden = false;
    els.listSubtitle.textContent = 'Posortowane od najbardziej pilnych';
    return;
  }

  els.emptyState.hidden = true;
  els.listSubtitle.textContent =
    visible.length !== sorted.length
      ? `Widoczne ${visible.length} z ${sorted.length} produktów`
      : `Łącznie w lodówce: ${sorted.length}`;

  if (visible.length === 0) {
    els.prioritySection.hidden = true;
    els.regularSection.hidden = false;
    els.regularBanner.hidden = true;
    const noMatch = document.createElement('li');
    noMatch.className = 'empty-row';
    noMatch.textContent = query
      ? `Brak produktów pasujących do „${els.filterInput.value.trim()}”.`
      : 'Brak produktów w tym filtrze.';
    els.productList.appendChild(noMatch);
    return;
  }

  const showSplitSections = activeFilter === 'all' && !query;
  const urgentRows = showSplitSections ? visible.filter((v) => v.status.level === 'urgent') : [];
  const regularRows = showSplitSections ? visible.filter((v) => v.status.level !== 'urgent') : visible;

  if (urgentRows.length > 0) {
    els.prioritySection.hidden = false;
    els.priorityCountLabel.textContent = `${urgentRows.length} pilne`;
    const fragUrgent = document.createDocumentFragment();
    for (const { item, status } of urgentRows) {
      fragUrgent.appendChild(buildProductRow(item, status));
    }
    els.priorityList.appendChild(fragUrgent);
  } else {
    els.prioritySection.hidden = true;
  }

  if (regularRows.length > 0) {
    els.regularSection.hidden = false;
    els.regularBanner.hidden = urgentRows.length === 0;
    const fragReg = document.createDocumentFragment();
    for (const { item, status } of regularRows) {
      fragReg.appendChild(buildProductRow(item, status));
    }
    els.productList.appendChild(fragReg);
  } else {
    els.regularSection.hidden = true;
  }
}

/**
 * Szybkie zamrożenie produktu (+30 dni od dziś lub obecnej daty).
 */
function quickFreezeProduct(id) {
  const prev = products.find((p) => p.id === id);
  if (!prev) return;

  const today = getLocalToday();
  const current = parseIsoDate(prev.date) || today;
  const baseDate = current.getTime() > today.getTime() ? current : today;
  const nextIso = toIsoDate(addDays(baseDate, 30));

  products = products.map((p) => (p.id === id ? { ...p, date: nextIso, tag: 'frozen' } : p));
  commitProducts();

  showToast(`Zamrożono ${prev.name} do ${formatDisplayDate(nextIso)}`, {
    undoHandler: () => {
      products = products.map((p) => (p.id === id ? prev : p));
      commitProducts();
    },
  });
}

/**
 * Usuwa pojedynczy produkt (z naliczeniem statystyki "Uratowano", "+ Na zakupy" i "Cofnij").
 */
function removeSingleProduct(id) {
  const target = products.find((p) => p.id === id);
  if (!target) return;

  const wasExpired = getProductStatus(target.date).isExpired;
  products = products.filter((p) => p.id !== id);
  if (!wasExpired) {
    stats.savedCount += 1;
  } else {
    stats.wastedCount += 1;
  }
  commitProducts();

  lastDeleted = { items: [target], savedDelta: wasExpired ? 0 : 1, wastedDelta: wasExpired ? 1 : 0 };
  const msg = wasExpired
    ? `Usunięto przeterminowane: ${target.name}`
    : `Zjedzono: ${target.name} (+${ESTIMATED_ITEM_VALUE_PLN} zł)`;

  showToast(msg, {
    shopName: target.name,
    undoHandler: () => {
      if (!lastDeleted) return;
      products.push(...lastDeleted.items);
      stats.savedCount = Math.max(0, stats.savedCount - lastDeleted.savedDelta);
      stats.wastedCount = Math.max(0, stats.wastedCount - lastDeleted.wastedDelta);
      lastDeleted = null;
      commitProducts();
    },
  });
}

function clearExpiredProducts() {
  const expired = products.filter((p) => getProductStatus(p.date).isExpired);
  if (expired.length === 0) return;

  const expiredIds = new Set(expired.map((p) => p.id));
  products = products.filter((p) => !expiredIds.has(p.id));
  stats.wastedCount += expired.length;
  commitProducts();

  lastDeleted = { items: expired, savedDelta: 0, wastedDelta: expired.length };
  showToast(`Usunięto przeterminowane (${expired.length})`, {
    undoHandler: () => {
      if (!lastDeleted) return;
      products.push(...lastDeleted.items);
      stats.wastedCount = Math.max(0, stats.wastedCount - lastDeleted.wastedDelta);
      lastDeleted = null;
      commitProducts();
    },
  });
}

/**
 * Mini-lista zakupów ("Na zakupy").
 */
function renderShoppingList() {
  els.tabShoppingCount.textContent = String(shoppingList.length);
  els.shoppingList.replaceChildren();

  if (shoppingList.length === 0) {
    els.shoppingEmpty.hidden = false;
    els.shoppingFooterActions.hidden = true;
    return;
  }

  els.shoppingEmpty.hidden = true;
  const hasBought = shoppingList.some((item) => item.checked);
  els.shoppingFooterActions.hidden = !hasBought;

  const frag = document.createDocumentFragment();
  for (const item of shoppingList) {
    const li = document.createElement('li');
    li.className = `product-card${item.checked ? ' shopping-item-done' : ''}`;

    const checkBtn = document.createElement('button');
    checkBtn.type = 'button';
    checkBtn.className = 'check-btn';
    checkBtn.setAttribute('aria-label', item.checked ? `Odznacz ${item.name}` : `Kupiono ${item.name}`);
    const ring = document.createElement('span');
    ring.className = 'check-ring';
    ring.appendChild(createSvgIcon('check'));
    checkBtn.appendChild(ring);
    checkBtn.addEventListener('click', () => {
      shoppingList = shoppingList.map((s) => (s.id === item.id ? { ...s, checked: !s.checked } : s));
      saveShoppingList(shoppingList);
      renderShoppingList();
    });

    const foodBadge = document.createElement('span');
    foodBadge.className = 'food-badge';
    foodBadge.setAttribute('aria-hidden', 'true');
    foodBadge.textContent = getFoodIcon(item.name);

    const infoDiv = document.createElement('div');
    infoDiv.className = 'product-info';
    const title = document.createElement('h3');
    title.className = 'product-name';
    title.textContent = item.name;
    infoDiv.appendChild(title);

    const actions = document.createElement('div');
    actions.className = 'product-actions';

    const toFridgeBtn = document.createElement('button');
    toFridgeBtn.type = 'button';
    toFridgeBtn.className = 'btn btn-secondary btn-sm';
    toFridgeBtn.title = `Kupione — wrzuć ${item.name} do lodówki (+7 dni)`;
    toFridgeBtn.textContent = '→ Lodówka';
    toFridgeBtn.addEventListener('click', () => {
      if (products.length < MAX_PRODUCTS) {
        products.push({
          id: createProductId(),
          name: item.name,
          date: toIsoDate(addDays(getLocalToday(), 7)),
          createdAt: Date.now(),
        });
        commitProducts();
      }
      shoppingList = shoppingList.filter((s) => s.id !== item.id);
      saveShoppingList(shoppingList);
      renderShoppingList();
      showToast(`Przeniesiono „${item.name}” do lodówki (+7 dni)`);
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'row-icon-btn';
    delBtn.setAttribute('aria-label', `Usuń ${item.name} z zakupów`);
    delBtn.textContent = '✕';
    delBtn.addEventListener('click', () => {
      shoppingList = shoppingList.filter((s) => s.id !== item.id);
      saveShoppingList(shoppingList);
      renderShoppingList();
    });

    actions.append(toFridgeBtn, delBtn);
    li.append(checkBtn, foodBadge, infoDiv, actions);
    frag.appendChild(li);
  }
  els.shoppingList.appendChild(frag);
}

function addShoppingItem(rawName) {
  const name = sanitizeProductName(rawName);
  if (!name) return;
  const exists = shoppingList.some((s) => s.name.toLowerCase() === name.toLowerCase());
  if (exists) return;
  shoppingList.unshift({ id: createProductId(), name, checked: false });
  saveShoppingList(shoppingList);
  renderShoppingList();
}

/**
 * Edycja produktu w bezpiecznym modalu + Zamroź / Otwarte.
 */
function openEditDialog(item) {
  editingProductId = item.id;
  els.editNameInput.value = item.name;
  els.editDateInput.value = item.date;
  els.editError.hidden = true;
  els.editError.textContent = '';
  els.editDialog.dataset.pendingTag = item.tag || '';
  openDialog(els.editDialog);
  els.editNameInput.focus();
}

function handleEditSubmit(event) {
  event.preventDefault();
  if (!editingProductId) return;

  const name = sanitizeProductName(els.editNameInput.value);
  const date = els.editDateInput.value.trim();

  if (!name) {
    els.editError.textContent = 'Nazwa produktu nie może być pusta.';
    els.editError.hidden = false;
    return;
  }
  if (!isValidIsoDate(date)) {
    els.editError.textContent = 'Wybierz poprawną datę ważności.';
    els.editError.hidden = false;
    return;
  }

  const nextTag = els.editDialog.dataset.pendingTag;
  products = products.map((item) => {
    if (item.id !== editingProductId) return item;
    const updated = { id: item.id, name: name.slice(0, MAX_NAME_LENGTH), date, createdAt: item.createdAt };
    if (nextTag === 'frozen' || nextTag === 'opened') updated.tag = nextTag;
    return updated;
  });
  editingProductId = null;
  closeDialog(els.editDialog);
  commitProducts();
  showToast(`Zaktualizowano: ${name}`);
}

/**
 * Eksport .ics z planami awaryjnymi.
 */
function openIcsDialog(items) {
  if (!items || items.length === 0) return;
  pendingIcsItems = items;
  els.icsFallbackBox.hidden = true;
  if (fallbackIcsBlobUrl) {
    URL.revokeObjectURL(fallbackIcsBlobUrl);
    fallbackIcsBlobUrl = null;
  }

  els.icsDialogDesc.textContent =
    items.length === 1
      ? `Produkt: ${items[0].name} (ważne do ${formatDisplayDate(items[0].date)}).`
      : `Eksportujesz ${items.length} produktów do kalendarza.`;

  const radio = els.icsDialog.querySelector(`input[name="ics-reminder"][value="${prefs.icsReminderDays}"]`);
  if (radio) radio.checked = true;

  openDialog(els.icsDialog);
}

async function confirmIcsExport() {
  const checked = els.icsDialog.querySelector('input[name="ics-reminder"]:checked');
  const reminderDays = checked ? Number(checked.value) : 1;
  prefs = savePrefs({ icsReminderDays: reminderDays });

  const icsContent = buildIcsCalendar(pendingIcsItems, { reminderDays });
  const fileName =
    pendingIcsItems.length === 1
      ? `podacie-${pendingIcsItems[0].date}.ics`
      : `podacie-lista-${toIsoDate(getLocalToday())}.ics`;

  const file =
    typeof File === 'function' ? new File([icsContent], fileName, { type: 'text/calendar;charset=utf-8' }) : null;

  const isTouchLike =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;

  if (isTouchLike && file && navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({
        files: [file],
        title: 'Przypomnienie z podacie.pl',
      });
      closeDialog(els.icsDialog);
      showToast('Otwarto kalendarz / udostępnianie.');
      return;
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
  }

  const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
  fallbackIcsBlobUrl = URL.createObjectURL(blob);
  els.icsFallbackLink.href = fallbackIcsBlobUrl;
  els.icsFallbackLink.download = fileName;
  els.icsFallbackBox.hidden = false;

  const anchor = document.createElement('a');
  anchor.href = fallbackIcsBlobUrl;
  anchor.download = fileName;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();

  showToast('Wygenerowano plik kalendarza (.ics).');
}

async function handleShareLink() {
  const sorted = getSortedProducts();
  const encoded = encodeShareHash(sorted);
  if (!encoded.ok) {
    showToast('Nie udało się spakować listy do linku.');
    return;
  }

  const baseUrl = `${window.location.origin}${window.location.pathname}`;
  const shareUrl = `${baseUrl}${encoded.hash}`;

  if (navigator.share) {
    try {
      await navigator.share({
        title: 'Lista z lodówki — podacie.pl',
        text: `Przesyłam listę ${encoded.count} produktów z lodówki:`,
        url: shareUrl,
      });
      if (encoded.truncated) {
        showToast(`Udostępniono pierwszych ${encoded.count} produktów (limit 16 KB).`);
      }
      return;
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
  }

  let copied = false;
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(shareUrl);
      copied = true;
    } catch {
      copied = false;
    }
  }

  if (copied) {
    showToast(
      encoded.truncated
        ? `Skopiowano link (pierwsze ${encoded.count} pozycji — limit 16 KB).`
        : 'Skopiowano link z listą do schowka!'
    );
    return;
  }

  openInfoDialog(
    'Wyślij listę domownikom',
    'Skopiuj poniższy link i wyślij go przez Messenger, WhatsApp lub SMS:',
    { shareUrl }
  );
}

async function handleExportPng() {
  const sorted = getSortedProducts();
  if (sorted.length === 0) return;

  els.btnExportPng.disabled = true;
  try {
    const { blob, dataUrl } = await renderListToPng(sorted);
    const fileName = `podacie-lista-${toIsoDate(getLocalToday())}.png`;
    const file = typeof File === 'function' ? new File([blob], fileName, { type: 'image/png' }) : null;

    const isTouchLike =
      typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;

    if (isTouchLike && file && navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({
          files: [file],
          title: 'Moja lodówka — podacie.pl',
        });
        showToast('Udostępniono kartę PNG.');
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }

    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);

    showToast('Pobrano grafikę PNG.');

    const isStandaloneIos =
      window.navigator.standalone === true ||
      (/iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream);
    if (isStandaloneIos) {
      openInfoDialog(
        'Twoja karta PNG jest gotowa',
        'Przytrzymaj obrazek palcem i wybierz „Zachowaj obraz” (na wypadek gdy przeglądarka zablokuje automatyczne pobieranie).',
        { pngDataUrl: dataUrl }
      );
    }
  } catch (err) {
    showToast(err && err.message ? err.message : 'Nie udało się wygenerować obrazu PNG.');
  } finally {
    els.btnExportPng.disabled = products.length === 0;
  }
}

function handleExportPdf() {
  if (products.length === 0) return;
  els.printDate.textContent = `Wygenerowano: ${formatPolishTodayLong()}`;
  window.print();
}

function checkIncomingShareHash() {
  if (!window.location.hash || !window.location.hash.startsWith(HASH_PREFIX)) return;

  const decoded = decodeShareHash(window.location.hash);
  if (window.history && typeof window.history.replaceState === 'function') {
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
  }

  if (!decoded.ok) {
    if (decoded.error) showToast(decoded.error);
    return;
  }

  if (products.length === 0) {
    products = decoded.items;
    commitProducts();
    showToast(`Zaimportowano listę (${decoded.items.length} poz.).`);
    return;
  }

  pendingImportItems = decoded.items;
  els.importSummary.textContent = `Ktoś przesłał Ci ${decoded.items.length} produktów. Masz już ${products.length} na swojej liście — wybierz co zrobić:`;
  els.importPreviewList.replaceChildren();
  for (const item of decoded.items.slice(0, 25)) {
    const li = document.createElement('li');
    li.textContent = `${item.name} — ${formatDisplayDate(item.date)}`;
    els.importPreviewList.appendChild(li);
  }
  if (decoded.items.length > 25) {
    const more = document.createElement('li');
    more.textContent = `…i jeszcze ${decoded.items.length - 25} produktów`;
    els.importPreviewList.appendChild(more);
  }

  openDialog(els.importDialog);
}

function openInfoDialog(title, body, options = {}) {
  els.infoDialogTitle.textContent = title;
  els.infoDialogBody.textContent = body;

  if (options.shareUrl) {
    els.infoShareBox.hidden = false;
    els.infoShareUrl.value = options.shareUrl;
    els.infoCopyBtn.hidden = false;
  } else {
    els.infoShareBox.hidden = true;
    els.infoShareUrl.value = '';
    els.infoCopyBtn.hidden = true;
  }

  if (options.pngDataUrl) {
    els.infoPngBox.hidden = false;
    els.infoPngPreview.src = options.pngDataUrl;
  } else {
    els.infoPngBox.hidden = true;
    els.infoPngPreview.removeAttribute('src');
  }

  openDialog(els.infoDialog);
}

function applyTheme(theme) {
  if (theme === 'light' || theme === 'dark') {
    document.documentElement.setAttribute('data-theme', theme);
    if (els.themeMeta) els.themeMeta.setAttribute('content', theme);
  } else {
    document.documentElement.removeAttribute('data-theme');
    if (els.themeMeta) els.themeMeta.setAttribute('content', 'light dark');
  }
  const labels = { auto: 'Auto', light: 'Jasny', dark: 'Ciemny' };
  els.themeLabel.textContent = labels[theme] || 'Auto';
}

function cycleTheme() {
  const order = ['auto', 'light', 'dark'];
  const next = order[(order.indexOf(prefs.theme) + 1) % order.length];
  prefs = savePrefs({ theme: next });
  applyTheme(next);
}

function initInstallBanner() {
  if (prefs.installBannerDismissed) return;
  const isStandalone =
    (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches) ||
    window.navigator.standalone === true;
  if (isStandalone) return;

  const isIos = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
  if (isIos) {
    els.installText.textContent =
      'Dodaj do ekranu głównego: Udostępnij → Do ekranu początkowego (dane zostaną na stałe).';
    els.installActionBtn.hidden = true;
    els.installBanner.hidden = false;
  }

  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredInstallPrompt = event;
    if (prefs.installBannerDismissed) return;
    els.installText.textContent = 'Zainstaluj podacie.pl jako szybką aplikację offline na telefonie lub PC.';
    els.installActionBtn.hidden = false;
    els.installBanner.hidden = false;
  });

  window.addEventListener('appinstalled', () => {
    els.installBanner.hidden = true;
    deferredInstallPrompt = null;
    prefs = savePrefs({ installBannerDismissed: true });
  });
}

function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    });
  }
}

function init() {
  products = loadProducts();
  shoppingList = loadShoppingList();
  applyTheme(prefs.theme);
  updateStatusBanner();
  renderStats();
  renderList();
  renderShoppingList();
  initInstallBanner();
  setupDialogLightDismiss();
  registerServiceWorker();
  checkIncomingShareHash();

  els.addForm.addEventListener('submit', handleAddSubmit);
  els.productInput.addEventListener('input', renderLivePreview);
  els.productInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      els.addForm.requestSubmit();
    }
  });

  els.quickDateBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const offset = Number(btn.dataset.offset);
      const target = toIsoDate(addDays(getLocalToday(), offset));
      applyQuickDateIso(target);
    });
  });

  els.manualDateInput.addEventListener('change', () => {
    if (els.manualDateInput.value) {
      applyQuickDateIso(els.manualDateInput.value);
      els.manualDateInput.value = '';
    }
  });

  els.tabFridge.addEventListener('click', () => setActiveMode('fridge'));
  els.tabShopping.addEventListener('click', () => setActiveMode('shopping'));

  els.filterPills.forEach((pill) => {
    pill.addEventListener('click', () => setActiveFilter(pill.dataset.filter));
  });

  els.filterInput.addEventListener('input', renderList);
  els.btnClearExpired.addEventListener('click', clearExpiredProducts);
  els.btnDemoItems.addEventListener('click', () => {
    const today = getLocalToday();
    products = [
      { id: createProductId(), name: 'Szynka konserwowa', date: toIsoDate(addDays(today, 0)), createdAt: Date.now() },
      { id: createProductId(), name: 'Mleko 3,2%', date: toIsoDate(addDays(today, 2)), createdAt: Date.now() },
      { id: createProductId(), name: 'Jogurt grecki', date: toIsoDate(addDays(today, 7)), createdAt: Date.now() },
    ];
    commitProducts();
    showToast('Dodano 3 przykładowe produkty.');
  });

  // Zakupy
  els.shoppingForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const val = els.shoppingInput.value.trim();
    if (!val) return;
    addShoppingItem(val);
    els.shoppingInput.value = '';
  });
  els.btnClearBought.addEventListener('click', () => {
    shoppingList = shoppingList.filter((s) => !s.checked);
    saveShoppingList(shoppingList);
    renderShoppingList();
  });

  els.btnExportIcs.addEventListener('click', () => openIcsDialog(getSortedProducts()));
  els.icsConfirmBtn.addEventListener('click', confirmIcsExport);
  els.icsCancelBtn.addEventListener('click', () => closeDialog(els.icsDialog));

  els.btnShareLink.addEventListener('click', handleShareLink);
  els.btnExportPng.addEventListener('click', handleExportPng);
  els.btnExportPdf.addEventListener('click', handleExportPdf);

  els.themeToggleBtn.addEventListener('click', cycleTheme);

  els.installActionBtn.addEventListener('click', async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    try {
      await deferredInstallPrompt.userChoice;
    } catch {
      // Ignorujemy
    }
    deferredInstallPrompt = null;
    els.installBanner.hidden = true;
  });

  els.installDismissBtn.addEventListener('click', () => {
    els.installBanner.hidden = true;
    prefs = savePrefs({ installBannerDismissed: true });
  });

  els.editForm.addEventListener('submit', handleEditSubmit);
  els.editCancelBtn.addEventListener('click', () => closeDialog(els.editDialog));
  els.editFreezeBtn.addEventListener('click', () => {
    const today = getLocalToday();
    const cur = parseIsoDate(els.editDateInput.value) || today;
    const base = cur.getTime() > today.getTime() ? cur : today;
    els.editDateInput.value = toIsoDate(addDays(base, 30));
    els.editDialog.dataset.pendingTag = 'frozen';
  });
  els.editOpenBtn.addEventListener('click', () => {
    els.editDateInput.value = toIsoDate(addDays(getLocalToday(), 3));
    els.editDialog.dataset.pendingTag = 'opened';
  });
  els.editQuickBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const offset = Number(btn.dataset.editOffset);
      const current = parseIsoDate(els.editDateInput.value) || getLocalToday();
      els.editDateInput.value = toIsoDate(addDays(current, offset));
    });
  });

  els.importMergeBtn.addEventListener('click', () => {
    const space = Math.max(0, MAX_PRODUCTS - products.length);
    const added = pendingImportItems.slice(0, space);
    products.push(...added);
    pendingImportItems = [];
    closeDialog(els.importDialog);
    commitProducts();
    showToast(`Dopisano produktów: ${added.length}`);
  });

  els.importReplaceBtn.addEventListener('click', () => {
    products = pendingImportItems.slice(0, MAX_PRODUCTS);
    pendingImportItems = [];
    closeDialog(els.importDialog);
    commitProducts();
    showToast(`Zastąpiono listę (${products.length} poz.).`);
  });

  els.importCancelBtn.addEventListener('click', () => {
    pendingImportItems = [];
    closeDialog(els.importDialog);
  });

  els.btnPartnerInfo.addEventListener('click', () => {
    openInfoDialog(
      'Współpraca / Partner',
      'podacie.pl to otwarty, w 100% darmowy projekt bez reklam i śledzenia. Jeśli chcesz wesprzeć rozwój lub zaproponować współpracę (np. sklep / zero-waste), napisz przez profil GitHub: github.com/norbertswider.'
    );
  });

  els.infoCopyBtn.addEventListener('click', () => {
    els.infoShareUrl.focus();
    els.infoShareUrl.select();
    try {
      document.execCommand('copy');
      showToast('Skopiowano link!');
    } catch {
      showToast('Zaznaczono link — skopiuj skrótem Ctrl+C / Przytrzymaj.');
    }
  });

  els.infoCloseBtn.addEventListener('click', () => closeDialog(els.infoDialog));

  window.addEventListener('online', updateStatusBanner);
  window.addEventListener('offline', updateStatusBanner);
  window.addEventListener('hashchange', checkIncomingShareHash);
}

init();
