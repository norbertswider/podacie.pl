/**
 * @file app.js
 * Główny kontroler UI aplikacji podacie.pl ("Pyszne/UberEats × Ciepła Kuchnia").
 * Bezpieczeństwo: zero innerHTML / outerHTML / insertAdjacentHTML / eval.
 */

import {
  addDays,
  formatDisplayDate,
  formatPolishTodayLong,
  getFoodMeta,
  getLocalToday,
  getProductStatus,
  getTypicalShelfDays,
  parseBatchInput,
  parseIsoDate,
  toIsoDate,
} from './parser.js';
import { setUserAliases } from './normalizer.js';
import {
  MAX_NAME_LENGTH,
  MAX_PRODUCTS,
  createProductId,
  getRescueSummary,
  isStorageFallbackActive,
  isValidIsoDate,
  learnCustomAlias,
  loadCustomAliases,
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
import {
  generateRescueCoachTip,
  generateRescueRecipes,
  isAiUnlocked,
  lockAi,
  parseWithAi,
  unlockAiWithPin,
} from './ai-client.js';
import { buildIcsCalendar } from './ics.js';
import { HASH_PREFIX, decodeShareHash, encodeShareHash } from './share.js';
import { renderListToPng } from './export-png.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const LONG_NO_DATE_THRESHOLD = 40;
const MAX_SHOPPING_ITEMS = 100;
const NO_DATE_GUIDANCE_MSG =
  "Nie rozpoznałem daty — podaj np. 'Szynka 12 grudnia, Chleb jutro' albo kliknij datę poniżej";

// Stan aplikacji
let products = [];
let shoppingList = [];
let prefs = loadPrefs();
let stats = loadStats();
let activeMode = 'fridge';
let activeFilter = 'all';
let lastDeleted = null;
let toastTimerId = null;
let deferredInstallPrompt = null;
let pendingIcsItems = [];
let pendingImportItems = [];
let editingProductId = null;
let fallbackIcsBlobUrl = null;
let pendingDefaultDateIso = null;
let pendingAiTags = new Map();
let aiBusy = false;
let lastAddedIds = new Set();
let fxParticles = [];
let fxRafId = null;

// Referencje DOM
const els = {
  fxCanvas: document.getElementById('fx-canvas'),
  brandMark: document.querySelector('.brand-mark'),

  addForm: document.getElementById('add-form'),
  productInput: document.getElementById('product-input'),
  manualDateInput: document.getElementById('manual-date-input'),
  manualDateLabel: document.getElementById('manual-date-label'),
  livePreview: document.getElementById('live-preview'),
  aiParseNote: document.getElementById('ai-parse-note'),
  inputGuidance: document.getElementById('input-guidance'),
  addSubmitBtn: document.getElementById('add-submit-btn'),
  btnAiParse: document.getElementById('btn-ai-parse'),
  quickDateBtns: document.querySelectorAll('.quick-dates [data-offset]'),

  savedHeaderText: document.getElementById('saved-header-text'),
  heroRankBadge: document.getElementById('hero-rank-badge'),
  heroHeadline: document.getElementById('hero-headline'),
  heroSubline: document.getElementById('hero-subline'),
  heroNextLevel: document.getElementById('hero-next-level'),
  heroNextLevelLabel: document.getElementById('hero-next-level-label'),
  heroUrgentCount: document.getElementById('hero-urgent-count'),
  scoreHeadline: document.getElementById('score-headline'),
  scoreSubline: document.getElementById('score-subline'),
  levelProgressFill: document.getElementById('level-progress-fill'),
  rescueRateVal: document.getElementById('rescue-rate-val'),
  rescueStreakVal: document.getElementById('rescue-streak-val'),
  rescueSavedPlnVal: document.getElementById('rescue-saved-pln-val'),
  rescueCo2Lbl: document.getElementById('rescue-co2-lbl'),
  aiCoachSection: document.getElementById('ai-coach-section'),
  btnAiCoach: document.getElementById('btn-ai-coach'),
  aiCoachBox: document.getElementById('ai-coach-box'),
  aiCoachSummary: document.getElementById('ai-coach-summary'),
  aiCoachTip: document.getElementById('ai-coach-tip'),
  aiCoachActionBtn: document.getElementById('ai-coach-action-btn'),

  btnAiCorner: document.getElementById('btn-ai-corner'),
  aiCornerLabel: document.getElementById('ai-corner-label'),
  aiUnlockDialog: document.getElementById('ai-unlock-dialog'),
  aiUnlockForm: document.getElementById('ai-unlock-form'),
  aiPinInput: document.getElementById('ai-pin-input'),
  aiUnlockError: document.getElementById('ai-unlock-error'),
  aiUnlockCancelBtn: document.getElementById('ai-unlock-cancel-btn'),
  aiUnlockSubmitBtn: document.getElementById('ai-unlock-submit-btn'),

  aiChefStrip: document.getElementById('ai-chef-strip'),
  btnAiChef: document.getElementById('btn-ai-chef'),
  aiChefDialog: document.getElementById('ai-chef-dialog'),
  aiChefModePill: document.getElementById('ai-chef-mode-pill'),
  aiChefHeadline: document.getElementById('ai-chef-headline'),
  aiChefLoading: document.getElementById('ai-chef-loading'),
  aiChefStorageTip: document.getElementById('ai-chef-storage-tip'),
  aiChefRecipes: document.getElementById('ai-chef-recipes'),
  aiChefRefreshBtn: document.getElementById('ai-chef-refresh-btn'),
  aiChefCloseBtn: document.getElementById('ai-chef-close-btn'),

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
  themeColorMetas: document.querySelectorAll('meta[name="theme-color"]'),
  offlinePill: document.getElementById('offline-pill'),

  installBanner: document.getElementById('install-banner'),
  installText: document.getElementById('install-text'),
  installActionBtn: document.getElementById('install-action-btn'),
  installDismissBtn: document.getElementById('install-dismiss-btn'),
  statusBanner: document.getElementById('status-banner'),
  printDate: document.getElementById('print-date'),
  printTitleLabel: document.getElementById('print-title-label'),

  toast: document.getElementById('undo-toast'),
  toastMessage: document.getElementById('toast-message'),
  toastShopBtn: document.getElementById('toast-shop-btn'),
  toastUndoBtn: document.getElementById('toast-undo-btn'),
  toastCloseBtn: document.getElementById('toast-close-btn'),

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

function formatPolishProducts(n) {
  const abs = Math.abs(n);
  const mod10 = abs % 10;
  const mod100 = abs % 100;
  if (abs === 1) return 'produkt';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'produkty';
  return 'produktów';
}

function formatSavedProductsHeadline(n) {
  const abs = Math.abs(n);
  const mod10 = abs % 10;
  const mod100 = abs % 100;
  if (abs === 1) return '1 uratowany produkt';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${n} uratowane produkty`;
  return `${n} uratowanych produktów`;
}

function renderStats(urgentCount = 0) {
  const rescue = getRescueSummary(stats);

  els.savedHeaderText.textContent = `Uratowano: ${rescue.savedCount} (${rescue.xp} XP)`;
  els.heroUrgentCount.textContent = String(urgentCount);
  els.heroRankBadge.textContent = `${rescue.badge} • Poz. ${rescue.level}`;

  if (rescue.nextTitle) {
    els.heroNextLevel.textContent = `${rescue.xpToNext} XP`;
    els.heroNextLevelLabel.textContent = `Do: ${rescue.nextTitle}`;
  } else {
    els.heroNextLevel.textContent = 'MAX';
    els.heroNextLevelLabel.textContent = 'Najwyższy poziom!';
  }

  if (products.length === 0) {
    els.heroHeadline.textContent = 'Zero wyrzuconego jedzenia';
    els.heroSubline.textContent = 'Wpisz lub podyktuj produkty ciągiem, a resztę ułożymy automatycznie.';
  } else if (urgentCount > 0) {
    els.heroHeadline.textContent =
      urgentCount === 1 ? 'Masz 1 pilny produkt do zjedzenia!' : `Masz ${urgentCount} pilne produkty na dziś/jutro!`;
    els.heroSubline.textContent = isAiUnlocked()
      ? 'Kliknij kółko po zjedzeniu (+25 XP) albo zapytaj AI co z tego ugotować.'
      : 'Kliknij kółko po zjedzeniu (+25 XP) albo zamroź na +30 dni jednym ruchem.';
  } else {
    els.heroHeadline.textContent = 'Twoja lodówka lśni świeżością!';
    els.heroSubline.textContent = 'Wszystkie produkty mają bezpieczny zapas czasu.';
  }

  els.scoreHeadline.textContent = `Poziom ${rescue.level} (${rescue.title}) • ${rescue.xp} XP`;
  els.scoreSubline.textContent =
    rescue.nextTitle
      ? `Jeszcze ${rescue.xpToNext} XP do poziomu: ${rescue.nextTitle} (${formatSavedProductsHeadline(rescue.savedCount)})`
      : `Osiągnięto najwyższy poziom! (${formatSavedProductsHeadline(rescue.savedCount)})`;

  els.levelProgressFill.className = `level-fill ${getFreshnessWidthClass(rescue.progressPct)}`;

  if (els.rescueRateVal) els.rescueRateVal.textContent = `${rescue.rescueRate}%`;
  if (els.rescueStreakVal) {
    const d = rescue.streakDays;
    els.rescueStreakVal.textContent = d === 1 ? '1 dzień' : `${d} dni`;
  }
  if (els.rescueSavedPlnVal) els.rescueSavedPlnVal.textContent = `${rescue.savedPln} zł`;
  if (els.rescueCo2Lbl) els.rescueCo2Lbl.textContent = `Ocalono • ${rescue.savedCo2Kg} kg CO₂`;
  if (els.btnAiCoach) els.btnAiCoach.disabled = products.length === 0;
}

function launchFireworks(originElement = null) {
  try {
    if (!els.fxCanvas) return;
    if (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
    const ctx = els.fxCanvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = window.innerWidth;
    const h = window.innerHeight;
    els.fxCanvas.width = Math.floor(w * dpr);
    els.fxCanvas.height = Math.floor(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    let cx = w * 0.5;
    let cy = h * 0.35;
    if (originElement && typeof originElement.getBoundingClientRect === 'function') {
      const rect = originElement.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        cx = rect.left + rect.width / 2;
        cy = rect.top + rect.height / 2;
      }
    }

    const palette = ['#3CC154', '#FF5A4E', '#F5A623', '#38BDF8', '#A855F7', '#FDE047'];
    for (let i = 0; i < 28; i += 1) {
      const angle = (Math.PI * 2 * i) / 28 + (Math.random() - 0.5) * 0.35;
      const speed = 2.4 + Math.random() * 4.8;
      fxParticles.push({
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 2.2,
        size: 4 + Math.random() * 4,
        color: palette[i % palette.length],
        alpha: 1,
        rotation: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 0.25,
      });
    }

    if (!fxRafId) {
      const step = () => {
        ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
        fxParticles = fxParticles.filter((p) => p.alpha > 0.04);
        for (const p of fxParticles) {
          p.x += p.vx;
          p.y += p.vy;
          p.vy += 0.16;
          p.vx *= 0.985;
          p.rotation += p.vr;
          p.alpha -= 0.02;

          ctx.save();
          ctx.globalAlpha = Math.max(0, p.alpha);
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rotation);
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.68);
          ctx.restore();
        }
        if (fxParticles.length > 0) {
          fxRafId = window.requestAnimationFrame(step);
        } else {
          ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
          fxRafId = null;
        }
      };
      fxRafId = window.requestAnimationFrame(step);
    }
  } catch {
    // Brak wsparcia animacji nie wpływa na działanie apki
  }
}

function pulseBrandMark() {
  if (!els.brandMark) return;
  els.brandMark.classList.add('is-pulsing');
  setTimeout(() => els.brandMark.classList.remove('is-pulsing'), 380);
}

function createSvgIcon(kind) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');

  if (kind === 'check') {
    svg.setAttribute('width', '15');
    svg.setAttribute('height', '15');
    svg.setAttribute('class', 'ui-icon ui-icon-sm');
    svg.setAttribute('stroke-width', '2.8');
    const poly = document.createElementNS(SVG_NS, 'polyline');
    poly.setAttribute('points', '20 6 9 17 4 12');
    svg.appendChild(poly);
    return svg;
  }

  svg.setAttribute('width', '18');
  svg.setAttribute('height', '18');
  svg.setAttribute('class', 'ui-icon ui-icon-row');
  svg.setAttribute('stroke-width', '1.9');

  if (kind === 'close') {
    const p = document.createElementNS(SVG_NS, 'path');
    p.setAttribute('d', 'M18 6 6 18M6 6l12 12');
    svg.appendChild(p);
    return svg;
  }

  if (kind === 'freeze') {
    const p1 = document.createElementNS(SVG_NS, 'path');
    p1.setAttribute('d', 'M12 2v20M2 12h20');
    const p2 = document.createElementNS(SVG_NS, 'path');
    p2.setAttribute('d', 'm17 7-5 5-5-5M7 17l5-5 5 5');
    svg.append(p1, p2);
    return svg;
  }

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

function commitProducts() {
  saveProducts(products);
  saveStats(stats);
  updateStatusBanner();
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
      const added = addShoppingItems(shopName, { silent: true });
      els.toastShopBtn.hidden = true;
      els.toastMessage.textContent = added > 0
        ? `Dodano „${shopName}” na zakupy`
        : `„${shopName}” już jest na zakupach`;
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

function syncQuickDateSelectionUi() {
  const today = getLocalToday();
  els.quickDateBtns.forEach((btn) => {
    const offset = Number(btn.dataset.offset);
    const btnIso = toIsoDate(addDays(today, offset));
    const selected = Boolean(pendingDefaultDateIso && pendingDefaultDateIso === btnIso);
    btn.classList.toggle('is-selected', selected);
    btn.setAttribute('aria-pressed', selected ? 'true' : 'false');
  });
}

function setPendingDefaultDate(isoDate) {
  if (!isValidIsoDate(isoDate)) return;
  pendingDefaultDateIso = pendingDefaultDateIso === isoDate ? null : isoDate;
  syncQuickDateSelectionUi();
  renderLivePreview();
  els.productInput.focus();
}

function renderLivePreview() {
  const raw = els.productInput.value;
  const trimmed = raw.trim();
  const entries = parseBatchInput(raw);

  if (els.btnAiParse) {
    els.btnAiParse.disabled = aiBusy || !trimmed;
  }

  els.livePreview.replaceChildren();
  els.inputGuidance.hidden = true;
  els.inputGuidance.textContent = '';

  const hasMissingDate = entries.some((e) => e.status === 'missing-date') && !pendingDefaultDateIso;
  els.quickDateBtns.forEach((btn) => {
    btn.classList.toggle('is-highlighted', hasMissingDate);
  });

  if (entries.length === 0) {
    if (pendingDefaultDateIso) {
      els.livePreview.hidden = false;
      const summary = document.createElement('div');
      summary.className = 'preview-summary';
      summary.textContent = `Wybrana data: ${formatDisplayDate(pendingDefaultDateIso)} — wpisz lub podyktuj produkty.`;
      els.livePreview.appendChild(summary);
      return;
    }
    els.livePreview.hidden = true;
    return;
  }

  const validEntries = entries.filter((e) => e.status === 'valid' && e.name && e.date);
  const invalidEntries = entries.filter((e) => e.status === 'invalid');

  if (
    trimmed.length > LONG_NO_DATE_THRESHOLD &&
    validEntries.length === 0 &&
    invalidEntries.length === 0 &&
    !pendingDefaultDateIso
  ) {
    els.inputGuidance.textContent = NO_DATE_GUIDANCE_MSG;
    els.inputGuidance.hidden = false;
  }

  els.livePreview.hidden = false;

  const summary = document.createElement('div');
  summary.className = 'preview-summary';
  const resolvedCount =
    validEntries.length +
    (pendingDefaultDateIso
      ? entries.filter((e) => e.status === 'missing-date' && e.name).length
      : 0);

  summary.textContent =
    resolvedCount > 0
      ? `Rozpoznano produktów z datą: ${resolvedCount}`
      : trimmed.length <= LONG_NO_DATE_THRESHOLD
        ? 'Podgląd wpisu (kliknij datę lub dodaj na Dziś):'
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
      const { icon } = getFoodMeta(labelName);
      chip.textContent = `${icon} ${labelName} → ${status.label} (${status.displayDate})`;
    } else if (entry.status === 'missing-date') {
      if (pendingDefaultDateIso) {
        chip.classList.add('is-valid');
        const status = getProductStatus(pendingDefaultDateIso);
        const { icon } = getFoodMeta(entry.name);
        chip.textContent = `${icon} ${entry.name} → ${status.label} (${status.displayDate})`;
      } else {
        chip.classList.add('is-missing');
        chip.textContent =
          trimmed.length <= LONG_NO_DATE_THRESHOLD
            ? `? ${entry.name} — domyślnie Dziś (lub wybierz datę)`
            : `? ${entry.name} — brak daty`;
      }
    } else {
      chip.classList.add('is-invalid');
      chip.textContent = `⚠ ${entry.error || 'Błędna data'}`;
    }

    chipsWrap.appendChild(chip);

    if (entry.status === 'missing-date' && !pendingDefaultDateIso && entry.name) {
      const typicalDays = getTypicalShelfDays(entry.name);
      if (typicalDays !== null) {
        const suggestedIso = toIsoDate(addDays(getLocalToday(), typicalDays));
        const suggestBtn = document.createElement('button');
        suggestBtn.type = 'button';
        suggestBtn.className = 'pill-chip';
        suggestBtn.title = `Ustaw typową świeżość dla ${entry.name}: +${typicalDays} dni (${formatDisplayDate(suggestedIso)})`;
        suggestBtn.textContent = `💡 ${entry.name}: +${typicalDays}d`;
        suggestBtn.addEventListener('click', () => applySuggestedDateForEntry(entry.raw, entry.name, suggestedIso));
        chipsWrap.appendChild(suggestBtn);
      }
    }
  }

  els.livePreview.append(summary, chipsWrap);
}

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
  const missingDateItems = entries.filter((e) => e.status === 'missing-date' && e.name);

  if (invalidItems.length > 0 && validItems.length === 0 && !pendingDefaultDateIso) {
    const errText = invalidItems[0].error || 'Popraw nieprawidłową datę.';
    els.inputGuidance.textContent = errText;
    els.inputGuidance.hidden = false;
    showToast(errText);
    return;
  }

  const canUseDefaultToday =
    validItems.length === 0 &&
    invalidItems.length === 0 &&
    missingDateItems.length > 0 &&
    raw.length <= LONG_NO_DATE_THRESHOLD;

  const fallbackDateIso = pendingDefaultDateIso || (canUseDefaultToday ? toIsoDate(getLocalToday()) : null);
  const resolvedMissing = fallbackDateIso
    ? missingDateItems.map((e) => ({ ...e, date: fallbackDateIso, status: 'valid' }))
    : [];
  const remainingMissing = fallbackDateIso ? [] : missingDateItems;

  const readyToAdd = [...validItems, ...resolvedMissing];

  if (readyToAdd.length === 0) {
    els.inputGuidance.textContent =
      raw.length > LONG_NO_DATE_THRESHOLD
        ? NO_DATE_GUIDANCE_MSG
        : 'Wpisz nazwę produktu (np. Szynka jutro lub Chleb).';
    els.inputGuidance.hidden = false;
    showToast('Wybierz datę poniżej lub dopisz ją przy produkcie.');
    els.inputGuidance.scrollIntoView({ behavior: 'auto', block: 'nearest' });
    return;
  }

  const remainingCapacity = MAX_PRODUCTS - products.length;
  if (remainingCapacity <= 0) {
    showToast(`Osiągnięto limit ${MAX_PRODUCTS} produktów na liście.`);
    return;
  }

  const toAdd = readyToAdd.slice(0, remainingCapacity).map((entry) => {
    const cleanName = sanitizeProductName(entry.name);
    const aiTag = pendingAiTags.get(`${cleanName.toLowerCase()}|${entry.date}`);
    const resolvedTag = entry.tag || aiTag;
    const base = {
      id: createProductId(),
      name: cleanName,
      date: entry.date,
      createdAt: Date.now(),
    };
    if (resolvedTag) base.tag = resolvedTag;
    return base;
  });

  products.push(...toAdd);
  pendingAiTags.clear();
  if (els.aiParseNote) {
    els.aiParseNote.hidden = true;
    els.aiParseNote.textContent = '';
  }
  lastAddedIds = new Set(toAdd.map((item) => item.id));
  setTimeout(() => {
    lastAddedIds.clear();
  }, 1800);

  if (activeMode !== 'fridge') {
    setActiveMode('fridge');
  }
  const activeQuery = els.filterInput.value.trim().toLowerCase();
  if (activeQuery && toAdd.some((item) => !item.name.toLowerCase().includes(activeQuery))) {
    els.filterInput.value = '';
  }
  if (activeFilter !== 'all') {
    const anyHiddenByFilter = toAdd.some((item) => getProductStatus(item.date).level !== activeFilter);
    if (anyHiddenByFilter) {
      setActiveFilter('all');
    }
  }

  const wasUsingPendingDate = Boolean(pendingDefaultDateIso);
  pendingDefaultDateIso = null;
  syncQuickDateSelectionUi();

  commitProducts();
  pulseBrandMark();
  launchFireworks(els.addSubmitBtn);

  const leftover = [...remainingMissing, ...invalidItems].map((e) => e.raw);
  els.productInput.value = leftover.join(', ');
  renderLivePreview();

  if (invalidItems.length > 0) {
    els.inputGuidance.textContent = invalidItems[0].error || 'Popraw nieprawidłową datę.';
    els.inputGuidance.hidden = false;
  }

  if (leftover.length > 0) {
    showToast(`Dodano ${toAdd.length}. Dokończ pozostałe wpisy.`);
  } else if (canUseDefaultToday && !wasUsingPendingDate) {
    showToast(
      toAdd.length === 1
        ? `Dodano: ${toAdd[0].name} (na Dziś)`
        : `Dodano ${toAdd.length} poz. (na Dziś)`
    );
  } else {
    showToast(toAdd.length === 1 ? `Dodano: ${toAdd[0].name}` : `Dodano produktów: ${toAdd.length}`);
  }

  if (typeof window !== 'undefined' && window.innerWidth < 920) {
    const firstNewEl = document.querySelector('.product-card.is-just-added');
    const targetEl = firstNewEl || (!els.prioritySection.hidden ? els.prioritySection : els.regularSection);
    if (targetEl && typeof targetEl.scrollIntoView === 'function') {
      const reduced =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      targetEl.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'nearest' });
    }
  }
}

function applySuggestedDateForEntry(rawChunk, cleanName, isoDate) {
  if (!isValidIsoDate(isoDate)) return;
  const displayDate = formatDisplayDate(isoDate);
  const currentEntries = parseBatchInput(els.productInput.value);
  let replaced = false;

  const rebuilt = currentEntries.map((e) => {
    if (!replaced && e.status === 'missing-date' && (e.raw === rawChunk || e.name === cleanName)) {
      replaced = true;
      return `${e.name} ${displayDate}`;
    }
    return e.raw;
  });

  if (!replaced) {
    applyQuickDateIso(isoDate);
    return;
  }

  pendingDefaultDateIso = null;
  syncQuickDateSelectionUi();
  els.productInput.value = rebuilt.join(', ');
  renderLivePreview();

  const check = parseBatchInput(els.productInput.value);
  if (check.length > 0 && check.every((e) => e.status === 'valid')) {
    els.addForm.requestSubmit();
  }
}

function applyQuickDateIso(isoDate) {
  if (!isValidIsoDate(isoDate)) return;
  const displayDate = formatDisplayDate(isoDate);
  const raw = els.productInput.value.trim();

  if (!raw) {
    setPendingDefaultDate(isoDate);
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
    pendingDefaultDateIso = null;
    syncQuickDateSelectionUi();
    els.productInput.value = rebuilt.join(', ');
    renderLivePreview();
    const check = parseBatchInput(els.productInput.value);
    if (check.length > 0 && check.every((e) => e.status === 'valid')) {
      els.addForm.requestSubmit();
    }
  } else if (entries.length === 1 && entries[0].name) {
    pendingDefaultDateIso = null;
    syncQuickDateSelectionUi();
    els.productInput.value = `${entries[0].name} ${displayDate}`;
    renderLivePreview();
  } else {
    setPendingDefaultDate(isoDate);
  }
}

function updateExportButtonsState() {
  const hasFridgeItems = products.length > 0;
  const hasActivePrintItems = activeMode === 'shopping' ? shoppingList.length > 0 : hasFridgeItems;
  els.btnExportIcs.disabled = !hasFridgeItems;
  els.btnShareLink.disabled = !hasFridgeItems;
  els.btnExportPng.disabled = !hasFridgeItems;
  els.btnExportPdf.disabled = !hasActivePrintItems;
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
  updateExportButtonsState();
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
  li.className = `product-card level-${status.level}${lastAddedIds.has(item.id) ? ' is-just-added' : ''}`;

  const doneBtn = document.createElement('button');
  doneBtn.type = 'button';
  doneBtn.className = 'check-btn';
  doneBtn.title = `Zjedzone / usuń: ${item.name}`;
  doneBtn.setAttribute('aria-label', `Zjedzone, usuń ${item.name}`);
  const ring = document.createElement('span');
  ring.className = 'check-ring';
  ring.appendChild(createSvgIcon('check'));
  doneBtn.appendChild(ring);
  doneBtn.addEventListener('click', (ev) => removeSingleProduct(item.id, ev.currentTarget));

  const foodMeta = getFoodMeta(item.name);
  const foodBadge = document.createElement('span');
  foodBadge.className = `food-badge cat-${item.tag === 'frozen' ? 'frozen' : foodMeta.category}`;
  foodBadge.setAttribute('aria-hidden', 'true');
  foodBadge.textContent = item.tag === 'frozen' ? '❄️' : foodMeta.icon;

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

  const track = document.createElement('div');
  track.className = 'fresh-track';
  track.setAttribute('aria-hidden', 'true');
  const fill = document.createElement('div');
  fill.className = `fresh-fill ${getFreshnessWidthClass(status.freshnessPct)}`;
  track.appendChild(fill);

  infoDiv.append(title, meta, track);

  const actions = document.createElement('div');
  actions.className = 'product-actions';

  if (item.tag !== 'frozen') {
    const freezeBtn = document.createElement('button');
    freezeBtn.type = 'button';
    freezeBtn.className = 'row-icon-btn row-icon-btn-frost';
    freezeBtn.title = `Zamroź ${item.name} (+30 dni)`;
    freezeBtn.setAttribute('aria-label', `Zamroź ${item.name} na 30 dni`);
    freezeBtn.appendChild(createSvgIcon('freeze'));
    freezeBtn.addEventListener('click', (ev) => quickFreezeProduct(item.id, ev.currentTarget));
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

  renderStats(urgentCount);

  els.tabFridgeCount.textContent = String(sorted.length);
  els.countAll.textContent = String(sorted.length);
  els.countUrgent.textContent = String(urgentCount);
  els.countWarning.textContent = String(warningCount);
  els.countOk.textContent = String(okCount);

  els.btnClearExpired.hidden = expiredCount === 0;
  els.filterBar.hidden = sorted.length < 4;
  if (els.aiChefStrip) {
    els.aiChefStrip.hidden = sorted.length === 0 || !isAiUnlocked();
  }
  updateExportButtonsState();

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

function getNextStreakDays(prevDateIso, prevStreak, todayIso) {
  if (!prevDateIso) return 1;
  if (prevDateIso === todayIso) return Math.max(1, prevStreak || 1);
  const yesterdayIso = toIsoDate(addDays(getLocalToday(), -1));
  if (prevDateIso === yesterdayIso) return Math.max(1, (prevStreak || 0) + 1);
  return 1;
}

function quickFreezeProduct(id, triggerEl = null) {
  const prev = products.find((p) => p.id === id);
  if (!prev) return;

  const today = getLocalToday();
  const current = parseIsoDate(prev.date) || today;
  const baseDate = current.getTime() > today.getTime() ? current : today;
  const nextIso = toIsoDate(addDays(baseDate, 30));
  const wasFrozen = prev.tag === 'frozen';
  const prevStatsSnapshot = { ...stats };

  products = products.map((p) => (p.id === id ? { ...p, date: nextIso, tag: 'frozen' } : p));
  if (!wasFrozen) {
    stats.frozenCount = (stats.frozenCount || 0) + 1;
    stats.xp = (stats.xp || 0) + 5;
  }
  commitProducts();
  launchFireworks(triggerEl);

  showToast(
    wasFrozen
      ? `Przedłużono mrożenie ${prev.name} do ${formatDisplayDate(nextIso)}`
      : `Zamrożono ${prev.name} do ${formatDisplayDate(nextIso)} (+5 XP)`,
    {
      undoHandler: () => {
        products = products.map((p) => (p.id === id ? prev : p));
        stats = { ...prevStatsSnapshot };
        commitProducts();
      },
    }
  );
}

function removeSingleProduct(id, triggerEl = null) {
  const target = products.find((p) => p.id === id);
  if (!target) return;

  const status = getProductStatus(target.date);
  const wasExpired = status.isExpired;
  const prevStatsSnapshot = { ...stats };
  products = products.filter((p) => p.id !== id);

  let gainedXp = 0;
  if (!wasExpired) {
    gainedXp = status.daysLeft <= 1 ? 25 : status.daysLeft <= 3 ? 15 : 10;
    const todayIso = toIsoDate(getLocalToday());
    stats.savedCount += 1;
    stats.xp = (stats.xp || 0) + gainedXp;
    stats.streakDays = getNextStreakDays(stats.lastSavedDate, stats.streakDays, todayIso);
    stats.lastSavedDate = todayIso;
    launchFireworks(triggerEl);
    pulseBrandMark();
  } else {
    stats.wastedCount += 1;
    stats.streakDays = 0;
  }
  commitProducts();

  lastDeleted = { items: [target], prevStats: prevStatsSnapshot };
  const msg = wasExpired
    ? `Usunięto przeterminowane: ${target.name}`
    : `Uratowano: ${target.name} (+${gainedXp} XP)`;

  showToast(msg, {
    shopName: target.name,
    undoHandler: () => {
      if (!lastDeleted) return;
      products.push(...lastDeleted.items);
      stats = { ...lastDeleted.prevStats };
      lastDeleted = null;
      commitProducts();
    },
  });
}

function clearExpiredProducts() {
  const expired = products.filter((p) => getProductStatus(p.date).isExpired);
  if (expired.length === 0) return;

  const prevStatsSnapshot = { ...stats };
  const expiredIds = new Set(expired.map((p) => p.id));
  products = products.filter((p) => !expiredIds.has(p.id));
  stats.wastedCount += expired.length;
  stats.streakDays = 0;
  commitProducts();

  lastDeleted = { items: expired, prevStats: prevStatsSnapshot };
  showToast(`Usunięto przeterminowane (${expired.length})`, {
    undoHandler: () => {
      if (!lastDeleted) return;
      products.push(...lastDeleted.items);
      stats = { ...lastDeleted.prevStats };
      lastDeleted = null;
      commitProducts();
    },
  });
}

function freezeUrgentProducts() {
  const today = getLocalToday();
  const targets = products.filter((p) => p.tag !== 'frozen' && getProductStatus(p.date).daysLeft <= 1);
  if (targets.length === 0) {
    showToast('Brak pilnych niezamrożonych produktów.');
    return;
  }
  const snapshot = [...products];
  const prevStatsSnapshot = { ...stats };
  const targetIds = new Set(targets.map((t) => t.id));
  const nextIso = toIsoDate(addDays(today, 30));

  products = products.map((p) => (targetIds.has(p.id) ? { ...p, date: nextIso, tag: 'frozen' } : p));
  stats.frozenCount = (stats.frozenCount || 0) + targets.length;
  stats.xp = (stats.xp || 0) + targets.length * 5;
  commitProducts();
  launchFireworks(els.aiCoachActionBtn || els.btnAiCoach);

  showToast(`Zamrożono pilne (${targets.length}) do ${formatDisplayDate(nextIso)} (+${targets.length * 5} XP)`, {
    undoHandler: () => {
      products = snapshot;
      stats = { ...prevStatsSnapshot };
      commitProducts();
    },
  });
}

async function handleAiParseClick() {
  const raw = els.productInput.value.trim();
  if (!raw || aiBusy) return;

  aiBusy = true;
  if (els.btnAiParse) els.btnAiParse.disabled = true;
  if (els.aiParseNote) {
    els.aiParseNote.textContent = '✨ Analizuję dyktowanie i daty…';
    els.aiParseNote.hidden = false;
  }

  try {
    const res = await parseWithAi(raw);
    const items = (res.data && res.data.items) || [];
    if (items.length === 0) {
      if (els.aiParseNote) {
        els.aiParseNote.textContent =
          (res.data && res.data.note) || 'Nie udało się rozpoznać produktów — dopisz nazwę i datę.';
        els.aiParseNote.hidden = false;
      }
      return;
    }

    pendingAiTags.clear();
    const rebuiltChunks = [];
    const tips = [];

    for (const item of items) {
      const cleanName = sanitizeProductName(item.name);
      if (!cleanName) continue;
      if (item.date && isValidIsoDate(item.date)) {
        if (item.tag === 'opened' || item.tag === 'frozen') {
          pendingAiTags.set(`${cleanName.toLowerCase()}|${item.date}`, item.tag);
        }
        rebuiltChunks.push(`${cleanName} ${formatDisplayDate(item.date)}`);
      } else {
        rebuiltChunks.push(cleanName);
      }
      if (item.tip) {
        tips.push(`${cleanName}: ${item.tip}`);
      }
    }

    if (rebuiltChunks.length > 0) {
      els.productInput.value = rebuiltChunks.join(', ');
    }

    if (els.aiParseNote) {
      const sourceLabel = res.source === 'cloud' ? '🤖 AI' : '⚡ Tryb lokalny';
      const tipSummary = tips.slice(0, 2).join(' · ');
      const noteText = tipSummary || (res.data && res.data.note) || 'Gotowe — sprawdź podgląd i kliknij Dodaj.';
      els.aiParseNote.textContent = `${sourceLabel}: ${noteText}`;
      els.aiParseNote.hidden = false;
    }
  } finally {
    aiBusy = false;
    renderLivePreview();
  }
}

async function handleAiCoachClick() {
  if (products.length === 0 || !els.aiCoachBox) return;
  els.btnAiCoach.disabled = true;
  els.aiCoachBox.hidden = false;
  els.aiCoachSummary.textContent = '✨ Układam plan ratunkowy na dziś…';
  els.aiCoachTip.textContent = '';
  els.aiCoachActionBtn.hidden = true;

  try {
    const rescue = getRescueSummary(stats);
    const res = await generateRescueCoachTip(products, rescue);
    const data = res.data || {};
    const prefix = res.source === 'cloud' ? '🤖 AI: ' : '⚡ Plan: ';
    els.aiCoachSummary.textContent = `${prefix}${data.summary || ''}`;
    els.aiCoachTip.textContent = data.priorityTip || '';

    if (data.suggestedAction === 'freeze_urgent') {
      els.aiCoachActionBtn.textContent = data.suggestedActionLabel || '❄️ Zamroź pilne teraz';
      els.aiCoachActionBtn.hidden = false;
      els.aiCoachActionBtn.onclick = () => freezeUrgentProducts();
    } else if (data.suggestedAction === 'open_chef' || data.suggestedAction === 'none') {
      els.aiCoachActionBtn.textContent = data.suggestedActionLabel || '🍳 Co ugotować?';
      els.aiCoachActionBtn.hidden = false;
      els.aiCoachActionBtn.onclick = () => openAiChefDialog();
    } else {
      els.aiCoachActionBtn.hidden = true;
      els.aiCoachActionBtn.onclick = null;
    }
  } finally {
    els.btnAiCoach.disabled = products.length === 0;
  }
}

async function openAiChefDialog() {
  if (products.length === 0) {
    showToast('Dodaj najpierw produkty do lodówki.');
    return;
  }
  openDialog(els.aiChefDialog);
  els.aiChefLoading.hidden = false;
  els.aiChefStorageTip.hidden = true;
  els.aiChefHeadline.textContent = '';
  els.aiChefRecipes.replaceChildren();
  els.aiChefModePill.textContent = 'Analiza…';
  els.aiChefRefreshBtn.disabled = true;

  try {
    const rescue = getRescueSummary(stats);
    const res = await generateRescueRecipes(products, rescue);
    const data = res.data || {};

    els.aiChefModePill.textContent = res.source === 'cloud' ? '🤖 AI w chmurze' : '⚡ Tryb lokalny';
    els.aiChefHeadline.textContent = data.headline || 'Pomysły na wykorzystanie zawartości lodówki:';

    if (data.storageTip) {
      els.aiChefStorageTip.textContent = data.storageTip;
      els.aiChefStorageTip.hidden = false;
    }

    const recipes = Array.isArray(data.recipes) ? data.recipes : [];
    const frag = document.createDocumentFragment();

    for (const recipe of recipes) {
      const card = document.createElement('article');
      card.className = 'ai-recipe-card';

      const head = document.createElement('div');
      head.className = 'ai-recipe-head';
      const title = document.createElement('h3');
      title.className = 'ai-recipe-title';
      title.textContent = `${recipe.emoji || '🍳'} ${recipe.title}`;
      const timeBadge = document.createElement('span');
      timeBadge.className = 'ai-recipe-time';
      timeBadge.textContent = `⏱ ${recipe.timeMinutes || 15} min`;
      head.append(title, timeBadge);
      card.appendChild(head);

      const chips = document.createElement('div');
      chips.className = 'ai-recipe-chips';
      for (const used of recipe.usedItems || []) {
        const chip = document.createElement('span');
        chip.className = 'ai-used-chip';
        chip.textContent = `✓ ${used}`;
        chips.appendChild(chip);
      }
      for (const missing of recipe.missingItems || []) {
        const addShopBtn = document.createElement('button');
        addShopBtn.type = 'button';
        addShopBtn.className = 'ai-missing-btn';
        addShopBtn.title = `Dodaj „${missing}” na listę zakupów`;
        addShopBtn.textContent = `+ ${missing} (na zakupy)`;
        addShopBtn.addEventListener('click', () => {
          const added = addShoppingItems(missing, { silent: true });
          addShopBtn.disabled = true;
          addShopBtn.textContent = added > 0 ? `✓ ${missing} na zakupach` : `✓ Już na zakupach`;
        });
        chips.appendChild(addShopBtn);
      }
      if (chips.childElementCount > 0) {
        card.appendChild(chips);
      }

      if (Array.isArray(recipe.steps) && recipe.steps.length > 0) {
        const ol = document.createElement('ol');
        ol.className = 'ai-recipe-steps';
        for (const stepText of recipe.steps) {
          const li = document.createElement('li');
          li.textContent = stepText;
          ol.appendChild(li);
        }
        card.appendChild(ol);
      }

      if (recipe.rescueNote) {
        const note = document.createElement('p');
        note.className = 'ai-recipe-note';
        note.textContent = recipe.rescueNote;
        card.appendChild(note);
      }

      frag.appendChild(card);
    }

    els.aiChefRecipes.appendChild(frag);
  } finally {
    els.aiChefLoading.hidden = true;
    els.aiChefRefreshBtn.disabled = false;
  }
}

function renderShoppingList() {
  els.tabShoppingCount.textContent = String(shoppingList.length);
  els.shoppingList.replaceChildren();
  updateExportButtonsState();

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
    li.className = `product-card shopping-card${item.checked ? ' shopping-item-done' : ''}`;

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
      updateStatusBanner();
      renderShoppingList();
    });

    const foodMeta = getFoodMeta(item.name);
    const foodBadge = document.createElement('span');
    foodBadge.className = `food-badge cat-${foodMeta.category}`;
    foodBadge.setAttribute('aria-hidden', 'true');
    foodBadge.textContent = foodMeta.icon;

    const infoDiv = document.createElement('div');
    infoDiv.className = 'product-info';
    const title = document.createElement('h3');
    title.className = 'product-name';
    title.textContent = item.name;
    infoDiv.appendChild(title);

    const actions = document.createElement('div');
    actions.className = 'product-actions';

    const typicalDays = getTypicalShelfDays(item.name) ?? 7;
    const toFridgeBtn = document.createElement('button');
    toFridgeBtn.type = 'button';
    toFridgeBtn.className = 'btn btn-secondary btn-sm';
    toFridgeBtn.title = `Kupione — wrzuć ${item.name} do lodówki (+${typicalDays} dni)`;
    toFridgeBtn.textContent = '→ Lodówka';
    toFridgeBtn.addEventListener('click', (ev) => {
      if (products.length >= MAX_PRODUCTS) {
        showToast(`Lodówka jest pełna (limit ${MAX_PRODUCTS} produktów).`);
        return;
      }
      products.push({
        id: createProductId(),
        name: item.name,
        date: toIsoDate(addDays(getLocalToday(), typicalDays)),
        createdAt: Date.now(),
      });
      commitProducts();
      launchFireworks(ev.currentTarget);
      shoppingList = shoppingList.filter((s) => s.id !== item.id);
      saveShoppingList(shoppingList);
      updateStatusBanner();
      renderShoppingList();
      const daysWord = typicalDays === 1 ? 'dzień' : 'dni';
      showToast(`Przeniesiono „${item.name}” do lodówki (+${typicalDays} ${daysWord})`);
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'row-icon-btn';
    delBtn.setAttribute('aria-label', `Usuń ${item.name} z zakupów`);
    delBtn.appendChild(createSvgIcon('close'));
    delBtn.addEventListener('click', () => {
      shoppingList = shoppingList.filter((s) => s.id !== item.id);
      saveShoppingList(shoppingList);
      updateStatusBanner();
      renderShoppingList();
    });

    actions.append(toFridgeBtn, delBtn);
    li.append(checkBtn, foodBadge, infoDiv, actions);
    frag.appendChild(li);
  }
  els.shoppingList.appendChild(frag);
}

function addShoppingItems(rawInput, { silent = false } = {}) {
  const parts = String(rawInput)
    .split(/\r?\n|;|,/)
    .map((p) => sanitizeProductName(p))
    .filter(Boolean);

  if (parts.length === 0) return 0;

  let added = 0;
  let duplicateHits = 0;
  let limitHit = false;

  for (const name of parts) {
    if (shoppingList.length >= MAX_SHOPPING_ITEMS) {
      limitHit = true;
      break;
    }
    const exists = shoppingList.some((s) => s.name.toLowerCase() === name.toLowerCase());
    if (exists) {
      duplicateHits += 1;
      continue;
    }
    shoppingList.unshift({ id: createProductId(), name, checked: false });
    added += 1;
  }

  if (added > 0) {
    saveShoppingList(shoppingList);
    updateStatusBanner();
    renderShoppingList();
  }

  if (!silent) {
    if (limitHit) {
      showToast(`Osiągnięto limit ${MAX_SHOPPING_ITEMS} pozycji na liście zakupów.`);
    } else if (added === 0 && duplicateHits > 0) {
      showToast('Ten produkt jest już na liście zakupów.');
    } else if (added > 1) {
      showToast(`Dodano na zakupy: ${added} poz.`);
    }
  }
  return added;
}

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

  const prevItem = products.find((item) => item.id === editingProductId);
  const nextTag = els.editDialog.dataset.pendingTag;
  products = products.map((item) => {
    if (item.id !== editingProductId) return item;
    const updated = { id: item.id, name: name.slice(0, MAX_NAME_LENGTH), date, createdAt: item.createdAt };
    if (nextTag === 'frozen' || nextTag === 'opened') updated.tag = nextTag;
    return updated;
  });
  let learnedAlias = false;
  if (prevItem && prevItem.name.toLowerCase() !== name.toLowerCase()) {
    const res = learnCustomAlias(prevItem.name, name);
    learnedAlias = res.learned;
    setUserAliases(res.aliases);
  }
  editingProductId = null;
  closeDialog(els.editDialog);
  commitProducts();
  showToast(learnedAlias ? `Zaktualizowano: ${name} (zapamiętano skrót)` : `Zaktualizowano: ${name}`);
}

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

  let canShareFile = false;
  try {
    canShareFile = Boolean(
      isTouchLike && file && navigator.share && navigator.canShare && navigator.canShare({ files: [file] })
    );
  } catch {
    canShareFile = false;
  }

  if (canShareFile) {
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

    let canSharePng = false;
    try {
      canSharePng = Boolean(
        isTouchLike && file && navigator.share && navigator.canShare && navigator.canShare({ files: [file] })
      );
    } catch {
      canSharePng = false;
    }

    if (canSharePng) {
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
    updateExportButtonsState();
  }
}

function handleExportPdf() {
  const isShopping = activeMode === 'shopping';
  if (isShopping && shoppingList.length === 0) return;
  if (!isShopping && products.length === 0) return;

  if (els.printTitleLabel) {
    els.printTitleLabel.textContent = isShopping ? 'Lista na zakupy' : 'Lista produktów w lodówce';
  }
  els.printDate.textContent = `Wygenerowano: ${formatPolishTodayLong()}`;
  window.print();
}

function checkIncomingShareHash() {
  if (!window.location.hash || !window.location.hash.startsWith(HASH_PREFIX)) return;

  const decoded = decodeShareHash(window.location.hash);
  try {
    if (window.history && typeof window.history.replaceState === 'function') {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
    }
  } catch {
    // W środowisku o ograniczonym history API ignorujemy błąd czyszczenia URL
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
    els.themeColorMetas.forEach((m) => {
      m.removeAttribute('media');
      m.setAttribute('content', theme === 'dark' ? '#101512' : '#1B8A3B');
    });
  } else {
    document.documentElement.removeAttribute('data-theme');
    if (els.themeMeta) els.themeMeta.setAttribute('content', 'light dark');
    if (els.themeColorMetas[0]) {
      els.themeColorMetas[0].setAttribute('media', '(prefers-color-scheme: light)');
      els.themeColorMetas[0].setAttribute('content', '#1B8A3B');
    }
    if (els.themeColorMetas[1]) {
      els.themeColorMetas[1].setAttribute('media', '(prefers-color-scheme: dark)');
      els.themeColorMetas[1].setAttribute('content', '#101512');
    }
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

function setupTablistKeyboard(containerSelector) {
  const container = document.querySelector(containerSelector);
  if (!container) return;
  container.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    const tabs = Array.from(container.querySelectorAll('[role="tab"]'));
    const idx = tabs.indexOf(document.activeElement);
    if (idx === -1) return;
    e.preventDefault();
    const nextIdx = e.key === 'ArrowRight' ? (idx + 1) % tabs.length : (idx - 1 + tabs.length) % tabs.length;
    tabs[nextIdx].focus();
    tabs[nextIdx].click();
  });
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

function syncAiAccessUi() {
  const unlocked = isAiUnlocked();

  if (els.btnAiParse) els.btnAiParse.hidden = !unlocked;
  if (els.aiCoachSection) els.aiCoachSection.hidden = !unlocked;
  if (!unlocked) {
    if (els.aiParseNote) {
      els.aiParseNote.hidden = true;
      els.aiParseNote.textContent = '';
    }
    if (els.aiCoachBox) els.aiCoachBox.hidden = true;
  }
  if (els.aiChefStrip) {
    els.aiChefStrip.hidden = !unlocked || products.length === 0;
  }
  if (els.btnAiCorner) {
    els.btnAiCorner.classList.toggle('is-unlocked', unlocked);
    els.btnAiCorner.title = unlocked ? 'AI aktywne (kliknij, aby wyłączyć)' : 'Włącz funkcje AI kodem PIN';
    els.btnAiCorner.setAttribute(
      'aria-label',
      unlocked ? 'AI aktywne — kliknij, aby wyłączyć' : 'Włącz funkcje AI kodem PIN'
    );
    const iconSpan = els.btnAiCorner.firstElementChild;
    if (iconSpan) iconSpan.textContent = unlocked ? '✨' : '🔒';
  }
  if (els.aiCornerLabel) {
    els.aiCornerLabel.textContent = unlocked ? 'AI ON' : 'Włącz AI';
  }
}

function handleCornerAiClick() {
  if (isAiUnlocked()) {
    lockAi();
    syncAiAccessUi();
    renderList();
    showToast('Funkcje AI zostały wyłączone.');
    return;
  }
  if (els.aiPinInput) els.aiPinInput.value = '';
  if (els.aiUnlockError) {
    els.aiUnlockError.hidden = true;
    els.aiUnlockError.textContent = '';
  }
  openDialog(els.aiUnlockDialog);
  if (els.aiPinInput) els.aiPinInput.focus();
}

async function handleAiUnlockSubmit(event) {
  event.preventDefault();
  if (!els.aiPinInput) return;
  const pin = els.aiPinInput.value.trim();
  if (!pin) {
    if (els.aiUnlockError) {
      els.aiUnlockError.textContent = 'Wpisz kod PIN.';
      els.aiUnlockError.hidden = false;
    }
    els.aiPinInput.focus();
    return;
  }

  if (els.aiUnlockSubmitBtn) els.aiUnlockSubmitBtn.disabled = true;
  if (els.aiUnlockError) {
    els.aiUnlockError.hidden = true;
    els.aiUnlockError.textContent = '';
  }

  try {
    const res = await unlockAiWithPin(pin);
    if (!res.ok) {
      if (els.aiUnlockError) {
        els.aiUnlockError.textContent = res.error || 'Nieprawidłowy kod PIN.';
        els.aiUnlockError.hidden = false;
      }
      els.aiPinInput.select();
      els.aiPinInput.focus();
      return;
    }
    els.aiPinInput.value = '';
    closeDialog(els.aiUnlockDialog);
    syncAiAccessUi();
    renderList();
    renderLivePreview();
    launchFireworks(els.btnAiCorner);
    showToast(res.mode === 'cloud' ? 'Odblokowano funkcje AI!' : 'Odblokowano AI (tryb lokalny).');
  } finally {
    if (els.aiUnlockSubmitBtn) els.aiUnlockSubmitBtn.disabled = false;
  }
}

function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    });
  }
}

function init() {
  setUserAliases(loadCustomAliases());
  products = loadProducts();
  shoppingList = loadShoppingList();
  applyTheme(prefs.theme);
  updateStatusBanner();
  syncAiAccessUi();
  renderList();
  renderShoppingList();
  renderLivePreview();
  initInstallBanner();
  setupDialogLightDismiss();
  setupTablistKeyboard('.mode-tabs');
  setupTablistKeyboard('.filter-pills');
  registerServiceWorker();
  checkIncomingShareHash();

  els.addForm.addEventListener('submit', handleAddSubmit);
  if (els.btnAiCorner) els.btnAiCorner.addEventListener('click', handleCornerAiClick);
  if (els.aiUnlockForm) els.aiUnlockForm.addEventListener('submit', handleAiUnlockSubmit);
  if (els.aiUnlockCancelBtn) {
    els.aiUnlockCancelBtn.addEventListener('click', () => closeDialog(els.aiUnlockDialog));
  }
  if (els.aiPinInput) {
    els.aiPinInput.addEventListener('input', () => {
      if (els.aiUnlockError) {
        els.aiUnlockError.hidden = true;
        els.aiUnlockError.textContent = '';
      }
    });
  }
  if (els.btnAiParse) els.btnAiParse.addEventListener('click', handleAiParseClick);
  if (els.btnAiCoach) els.btnAiCoach.addEventListener('click', handleAiCoachClick);
  if (els.btnAiChef) els.btnAiChef.addEventListener('click', openAiChefDialog);
  if (els.aiChefRefreshBtn) els.aiChefRefreshBtn.addEventListener('click', openAiChefDialog);
  if (els.aiChefCloseBtn) els.aiChefCloseBtn.addEventListener('click', () => closeDialog(els.aiChefDialog));
  els.productInput.addEventListener('input', () => {
    if (els.aiParseNote && !els.productInput.value.trim()) {
      els.aiParseNote.hidden = true;
      els.aiParseNote.textContent = '';
    }
    renderLivePreview();
  });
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

  if (els.manualDateLabel) {
    els.manualDateLabel.addEventListener('click', () => {
      try {
        if (typeof els.manualDateInput.showPicker === 'function') {
          els.manualDateInput.showPicker();
        }
      } catch {
        // Starsze przeglądarki otwierają natywnie przez etykietę
      }
    });
  }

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
  els.btnDemoItems.addEventListener('click', (ev) => {
    const today = getLocalToday();
    products = [
      { id: createProductId(), name: 'Szynka konserwowa', date: toIsoDate(addDays(today, 0)), createdAt: Date.now() },
      { id: createProductId(), name: 'Mleko 3,2%', date: toIsoDate(addDays(today, 2)), createdAt: Date.now() },
      { id: createProductId(), name: 'Jogurt grecki', date: toIsoDate(addDays(today, 7)), createdAt: Date.now() },
    ];
    commitProducts();
    launchFireworks(ev.currentTarget);
    showToast('Dodano 3 przykładowe produkty.');
  });

  els.shoppingForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const val = els.shoppingInput.value.trim();
    if (!val) {
      els.shoppingInput.focus();
      return;
    }
    const added = addShoppingItems(val);
    if (added > 0) els.shoppingInput.value = '';
  });
  els.btnClearBought.addEventListener('click', () => {
    shoppingList = shoppingList.filter((s) => !s.checked);
    saveShoppingList(shoppingList);
    updateStatusBanner();
    renderShoppingList();
  });

  els.btnExportIcs.addEventListener('click', () => openIcsDialog(getSortedProducts()));
  els.icsConfirmBtn.addEventListener('click', confirmIcsExport);
  els.icsCancelBtn.addEventListener('click', () => closeDialog(els.icsDialog));

  els.btnShareLink.addEventListener('click', handleShareLink);
  els.btnExportPng.addEventListener('click', handleExportPng);
  els.btnExportPdf.addEventListener('click', handleExportPdf);

  els.themeToggleBtn.addEventListener('click', cycleTheme);
  els.toastCloseBtn.addEventListener('click', hideToast);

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
  els.editNameInput.addEventListener('input', () => {
    els.editError.hidden = true;
    els.editError.textContent = '';
  });
  els.editDateInput.addEventListener('input', () => {
    els.editError.hidden = true;
    els.editError.textContent = '';
  });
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
    const existingKeys = new Set(products.map((p) => `${p.name.toLowerCase()}|${p.date}`));
    const uniqueIncoming = pendingImportItems.filter((item) => {
      const key = `${item.name.toLowerCase()}|${item.date}`;
      if (existingKeys.has(key)) return false;
      existingKeys.add(key);
      return true;
    });
    const space = Math.max(0, MAX_PRODUCTS - products.length);
    const added = uniqueIncoming.slice(0, space);
    products.push(...added);
    const skipped = pendingImportItems.length - uniqueIncoming.length;
    pendingImportItems = [];
    closeDialog(els.importDialog);
    commitProducts();
    if (added.length === 0 && skipped > 0) {
      showToast('Wszystkie produkty z linku są już w Twojej lodówce.');
    } else if (skipped > 0) {
      showToast(`Dopisano: ${added.length} (pominięto ${skipped} duplikatów)`);
    } else {
      showToast(`Dopisano produktów: ${added.length}`);
    }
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
