/**
 * @file app.js
 * Główny kontroler UI aplikacji podacie.pl.
 * Bezpieczeństwo: absolutny zakaz innerHTML / outerHTML / insertAdjacentHTML / eval.
 * Wszelkie elementy DOM tworzone są przez createElement + textContent.
 */

import {
  addDays,
  formatDisplayDate,
  formatPolishTodayLong,
  getLocalToday,
  getProductStatus,
  parseBatchInput,
  parseIsoDate,
  toIsoDate,
} from './parser.js';
import {
  MAX_NAME_LENGTH,
  MAX_PRODUCTS,
  createProductId,
  isStorageFallbackActive,
  isValidIsoDate,
  loadPrefs,
  loadProducts,
  sanitizeProductName,
  savePrefs,
  saveProducts,
} from './storage.js';
import { buildIcsCalendar } from './ics.js';
import { HASH_PREFIX, decodeShareHash, encodeShareHash } from './share.js';
import { renderListToPng } from './export-png.js';

// Stan aplikacji
let products = [];
let prefs = loadPrefs();
let lastDeleted = null; // { items: Array, timerId: number }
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
  addSubmitBtn: document.getElementById('add-submit-btn'),
  quickDateBtns: document.querySelectorAll('.quick-dates [data-offset]'),

  productList: document.getElementById('product-list'),
  emptyState: document.getElementById('empty-state'),
  filterBar: document.getElementById('filter-bar'),
  filterInput: document.getElementById('filter-input'),
  listSubtitle: document.getElementById('list-subtitle'),
  btnClearExpired: document.getElementById('btn-clear-expired'),
  btnDemoItems: document.getElementById('btn-demo-items'),

  countUrgent: document.getElementById('count-urgent'),
  countWarning: document.getElementById('count-warning'),
  countOk: document.getElementById('count-ok'),

  btnExportIcs: document.getElementById('btn-export-ics'),
  btnShareLink: document.getElementById('btn-share-link'),
  btnExportPng: document.getElementById('btn-export-png'),
  btnExportPdf: document.getElementById('btn-export-pdf'),
  btnPartnerInfo: document.getElementById('btn-partner-info'),

  themeToggleBtn: document.getElementById('theme-toggle-btn'),
  themeIcon: document.getElementById('theme-icon'),
  themeLabel: document.getElementById('theme-label'),

  installBanner: document.getElementById('install-banner'),
  installText: document.getElementById('install-text'),
  installActionBtn: document.getElementById('install-action-btn'),
  installDismissBtn: document.getElementById('install-dismiss-btn'),
  statusBanner: document.getElementById('status-banner'),
  printDate: document.getElementById('print-date'),

  toast: document.getElementById('undo-toast'),
  toastMessage: document.getElementById('toast-message'),
  toastUndoBtn: document.getElementById('toast-undo-btn'),

  editDialog: document.getElementById('edit-dialog'),
  editForm: document.getElementById('edit-form'),
  editNameInput: document.getElementById('edit-name-input'),
  editDateInput: document.getElementById('edit-date-input'),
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

/**
 * Bezpieczne otwieranie i zamykanie <dialog> z planem awaryjnym dla starszych przeglądarek.
 */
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
    if (dialog.open) dialog.close();
  } else {
    dialog.removeAttribute('open');
  }
}

/**
 * Sortuje produkty od najbardziej pilnych (najbliższa data / przeterminowane pierwsze).
 */
function getSortedProducts() {
  return [...products].sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return a.name.localeCompare(b.name, 'pl');
  });
}

/**
 * Aktualizuje baner trybu awaryjnego storage lub statusu offline.
 */
function updateStatusBanner() {
  const messages = [];
  if (isStorageFallbackActive()) {
    messages.push('Tryb tymczasowy: pamięć przeglądarki jest zablokowana — dane znikną po zamknięciu karty.');
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    messages.push('Pracujesz w trybie offline — wszystko działa lokalnie w telefonie.');
  }
  if (messages.length > 0) {
    els.statusBanner.textContent = messages.join(' ');
    els.statusBanner.hidden = false;
  } else {
    els.statusBanner.hidden = true;
    els.statusBanner.textContent = '';
  }
}

/**
 * Zapisuje listę i odświeża widok.
 */
function commitProducts() {
  saveProducts(products);
  updateStatusBanner();
  renderList();
}

/**
 * Pokazuje krótki pasek powiadomienia (opcjonalnie z przyciskiem Cofnij na 5s).
 */
function showToast(message, undoHandler = null) {
  if (toastTimerId) {
    clearTimeout(toastTimerId);
    toastTimerId = null;
  }
  els.toastMessage.textContent = message;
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
  els.toastUndoBtn.onclick = null;
}

/**
 * Tworzy i renderuje podgląd rozpoznanych wpisów podczas pisania w formularzu.
 */
function renderLivePreview() {
  const raw = els.productInput.value;
  const entries = parseBatchInput(raw);

  els.livePreview.replaceChildren();

  const hasMissingDate = entries.some((e) => e.status === 'missing-date');
  els.quickDateBtns.forEach((btn) => {
    btn.classList.toggle('is-highlighted', hasMissingDate);
  });

  if (entries.length === 0) {
    els.livePreview.hidden = true;
    return;
  }

  els.livePreview.hidden = false;
  for (const entry of entries) {
    const chip = document.createElement('span');
    chip.className = 'preview-chip';

    if (entry.status === 'valid') {
      chip.classList.add('is-valid');
      const status = getProductStatus(entry.date);
      const labelName = entry.name || 'Produkt';
      chip.textContent = `✓ ${labelName} → ${status.label} (${status.displayDate})`;
    } else if (entry.status === 'missing-date') {
      chip.classList.add('is-missing');
      chip.textContent = `? ${entry.name} — kliknij datę powyżej`;
    } else {
      chip.classList.add('is-invalid');
      chip.textContent = `⚠ ${entry.error || 'Błędna data'}`;
    }

    els.livePreview.appendChild(chip);
  }
}

/**
 * Dodaje przetworzone wpisy do listy produktów.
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
    showToast(invalidItems[0].error || 'Popraw nieprawidłową datę.');
    return;
  }

  if (missingDateItems.length > 0 && validItems.length === 0) {
    showToast('Wybierz datę z przycisków powyżej (Dziś, Jutro, +3 dni…).');
    return;
  }

  if (validItems.length === 0) {
    showToast('Podaj nazwę produktu oraz termin ważności.');
    return;
  }

  const remainingCapacity = MAX_PRODUCTS - products.length;
  if (remainingCapacity <= 0) {
    showToast(`Osiągnięto limit ${MAX_PRODUCTS} produktów na liście.`);
    return;
  }

  const toAdd = validItems.slice(0, remainingCapacity).map((entry) => ({
    id: createProductId(),
    name: sanitizeProductName(entry.name),
    date: entry.date,
    createdAt: Date.now(),
  }));

  products.push(...toAdd);
  commitProducts();

  // Jeśli zostały pozycje bez daty lub błędne, zostaw je w polu do poprawy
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
 * Obsługuje kliknięcie kafelka szybkiej daty lub wybór daty z kalendarza.
 * Jeśli w polu wpisano samą nazwę (lub ostatni element nie ma daty), dopina datę i dodaje!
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
  // Jeśli wszystkie lub część wpisów nie ma daty — dopisz tę datę tym wpisom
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
    // Jeśli wszystkie pozycje są teraz poprawne, dodaj od razu 1-klikowo!
    const check = parseBatchInput(els.productInput.value);
    if (check.length > 0 && check.every((e) => e.status === 'valid')) {
      els.addForm.requestSubmit();
    }
  } else {
    // Dopisz do końca tekstu jeśli brakowało
    els.productInput.value = `${raw} ${displayDate}`;
    renderLivePreview();
  }
}

/**
 * Renderuje listę produktów, liczniki sygnalizacji oraz przyciski narzędziowe.
 */
function renderList() {
  const sorted = getSortedProducts();
  const query = els.filterInput.value.trim().toLowerCase();

  let urgentCount = 0;
  let warningCount = 0;
  let okCount = 0;
  let expiredCount = 0;

  for (const item of sorted) {
    const status = getProductStatus(item.date);
    if (status.level === 'urgent') urgentCount += 1;
    else if (status.level === 'warning') warningCount += 1;
    else okCount += 1;
    if (status.isExpired) expiredCount += 1;
  }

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

  const visible = query
    ? sorted.filter((item) => item.name.toLowerCase().includes(query))
    : sorted;

  els.productList.replaceChildren();

  if (sorted.length === 0) {
    els.emptyState.hidden = false;
    els.listSubtitle.textContent = 'Posortowane od najbardziej pilnych';
    return;
  }

  els.emptyState.hidden = true;
  els.listSubtitle.textContent =
    query && visible.length !== sorted.length
      ? `Widoczne ${visible.length} z ${sorted.length} produktów`
      : `Łącznie na liście: ${sorted.length}`;

  if (visible.length === 0) {
    const noMatch = document.createElement('li');
    noMatch.className = 'empty-state';
    noMatch.textContent = `Brak produktów pasujących do „${els.filterInput.value.trim()}”.`;
    els.productList.appendChild(noMatch);
    return;
  }

  const fragment = document.createDocumentFragment();
  for (const item of visible) {
    const status = getProductStatus(item.date);
    const li = document.createElement('li');
    li.className = `product-card level-${status.level}`;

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

    meta.append(badge, dateSpan);
    infoDiv.append(title, meta);

    const actions = document.createElement('div');
    actions.className = 'product-actions';

    // Pojedyncze przypomnienie .ics
    const calBtn = document.createElement('button');
    calBtn.type = 'button';
    calBtn.className = 'card-btn';
    calBtn.title = `Dodaj ${item.name} do kalendarza`;
    calBtn.setAttribute('aria-label', `Dodaj ${item.name} do kalendarza`);
    calBtn.textContent = '📅';
    calBtn.addEventListener('click', () => openIcsDialog([item]));

    // Bezpieczna edycja przez modal
    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'card-btn';
    editBtn.title = `Edytuj ${item.name}`;
    editBtn.setAttribute('aria-label', `Edytuj ${item.name}`);
    editBtn.textContent = '✎';
    editBtn.addEventListener('click', () => openEditDialog(item));

    // Jeden klik ✓ (Zjedzone / Usuń + Undo Toast 5s)
    const doneBtn = document.createElement('button');
    doneBtn.type = 'button';
    doneBtn.className = 'card-btn card-btn-done';
    doneBtn.title = `Zjedzone / usuń: ${item.name}`;
    doneBtn.setAttribute('aria-label', `Zjedzone, usuń ${item.name}`);
    doneBtn.textContent = '✓';
    doneBtn.addEventListener('click', () => removeSingleProduct(item.id));

    actions.append(calBtn, editBtn, doneBtn);
    li.append(infoDiv, actions);
    fragment.appendChild(li);
  }

  els.productList.appendChild(fragment);
}

/**
 * Usuwa pojedynczy produkt jednym kliknięciem z opcją Cofnij (5s).
 */
function removeSingleProduct(id) {
  const target = products.find((p) => p.id === id);
  if (!target) return;
  products = products.filter((p) => p.id !== id);
  commitProducts();

  lastDeleted = { items: [target] };
  showToast(`Usunięto: ${target.name}`, () => {
    if (!lastDeleted) return;
    products.push(...lastDeleted.items);
    lastDeleted = null;
    commitProducts();
  });
}

/**
 * Usuwa wszystkie przeterminowane produkty jednym kliknięciem (z opcją Cofnij 5s).
 */
function clearExpiredProducts() {
  const expired = products.filter((p) => getProductStatus(p.date).isExpired);
  if (expired.length === 0) return;

  const expiredIds = new Set(expired.map((p) => p.id));
  products = products.filter((p) => !expiredIds.has(p.id));
  commitProducts();

  lastDeleted = { items: expired };
  showToast(`Usunięto przeterminowane (${expired.length})`, () => {
    if (!lastDeleted) return;
    products.push(...lastDeleted.items);
    lastDeleted = null;
    commitProducts();
  });
}

/**
 * Edycja produktu w bezpiecznym modalu.
 */
function openEditDialog(item) {
  editingProductId = item.id;
  els.editNameInput.value = item.name;
  els.editDateInput.value = item.date;
  els.editError.hidden = true;
  els.editError.textContent = '';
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

  products = products.map((item) =>
    item.id === editingProductId ? { ...item, name: name.slice(0, MAX_NAME_LENGTH), date } : item
  );
  editingProductId = null;
  closeDialog(els.editDialog);
  commitProducts();
  showToast(`Zaktualizowano: ${name}`);
}

/**
 * Eksport .ics z wyborem wyprzedzenia i planami awaryjnymi dla iOS / Android / PC.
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

  // Plan 1 (najlepszy dla iOS/Android): natywny arkusz Udostępnij z plikiem .ics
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
      if (err && err.name === 'AbortError') {
        return; // Użytkownik anulował arkusz
      }
      // W innym przypadku spadamy do Planu 2 (Blob download)
    }
  }

  // Plan 2: Pobieranie pliku Blob + przygotowany Plan 3 (link awaryjny w modalu)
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

/**
 * Udostępnianie listy linkiem #lista=... (z fallbackiem schowka i modala).
 */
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

  // Plan 2: schowek Clipboard API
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

  // Plan 3 (awaryjny): modal z polem tekstowym do skopiowania
  openInfoDialog(
    'Wyślij listę domownikom',
    'Skopiuj poniższy link i wyślij go przez Messenger, WhatsApp lub SMS:',
    { shareUrl }
  );
}

/**
 * Eksport listy jako PNG (Canvas -> navigator.share / download / modal fallback).
 */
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

    // Plan 2: pobranie PNG + podgląd awaryjny gdyby WebView zablokowało download
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);

    showToast('Pobrano grafikę PNG.');

    // Jeśli iOS standalone w starszej wersji nie obsługuje <a download>, pokaż podgląd obrazka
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

/**
 * Eksport do PDF przez @media print.
 */
function handleExportPdf() {
  if (products.length === 0) return;
  els.printDate.textContent = `Wygenerowano: ${formatPolishTodayLong()}`;
  window.print();
}

/**
 * Obsługuje link przychodzący #lista=... bez cichego nadpisywania danych odbiorcy.
 */
function checkIncomingShareHash() {
  if (!window.location.hash || !window.location.hash.startsWith(HASH_PREFIX)) return;

  const decoded = decodeShareHash(window.location.hash);
  // Natychmiast czyścimy hash, żeby F5 nie powtarzało importu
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

/**
 * Pokazuje uniwersalny modal informacyjny / awaryjny.
 */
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

/**
 * Zarządzanie motywem (Auto -> Jasny -> Ciemny).
 */
function applyTheme(theme) {
  if (theme === 'light' || theme === 'dark') {
    document.documentElement.setAttribute('data-theme', theme);
  } else {
    document.documentElement.removeAttribute('data-theme');
  }
  const map = {
    auto: { icon: '◐', label: 'Auto' },
    light: { icon: '☀', label: 'Jasny' },
    dark: { icon: '☾', label: 'Ciemny' },
  };
  const cfg = map[theme] || map.auto;
  els.themeIcon.textContent = cfg.icon;
  els.themeLabel.textContent = cfg.label;
}

function cycleTheme() {
  const order = ['auto', 'light', 'dark'];
  const next = order[(order.indexOf(prefs.theme) + 1) % order.length];
  prefs = savePrefs({ theme: next });
  applyTheme(next);
}

/**
 * Baner instalacji PWA (Android beforeinstallprompt + iOS Safari podpowiedź).
 */
function initInstallBanner() {
  if (prefs.installBannerDismissed) return;
  const isStandalone =
    (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches) ||
    window.navigator.standalone === true;
  if (isStandalone) return;

  const isIos = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
  if (isIos) {
    els.installText.textContent =
      'Dodaj do ekranu głównego: Udostępnij ⬆ → Do ekranu początkowego (dane zostaną na stałe).';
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

/**
 * Rejestracja Service Workera.
 */
function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => {
        // Błąd rejestracji SW nie może blokować aplikacji
      });
    });
  }
}

/**
 * Inicjalizacja aplikacji i podpięcie zdarzeń.
 */
function init() {
  products = loadProducts();
  applyTheme(prefs.theme);
  updateStatusBanner();
  renderList();
  initInstallBanner();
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

  els.filterInput.addEventListener('input', renderList);
  els.btnClearExpired.addEventListener('click', clearExpiredProducts);
  els.btnDemoItems.addEventListener('click', () => {
    const today = getLocalToday();
    products = [
      { id: createProductId(), name: 'Szynka konserwowa', date: toIsoDate(addDays(today, 1)), createdAt: Date.now() },
      { id: createProductId(), name: 'Mleko 3,2%', date: toIsoDate(addDays(today, 3)), createdAt: Date.now() },
      { id: createProductId(), name: 'Jogurt grecki', date: toIsoDate(addDays(today, 7)), createdAt: Date.now() },
    ];
    commitProducts();
    showToast('Dodano 3 przykładowe produkty.');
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

  // Edycja
  els.editForm.addEventListener('submit', handleEditSubmit);
  els.editCancelBtn.addEventListener('click', () => closeDialog(els.editDialog));
  els.editQuickBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const offset = Number(btn.dataset.editOffset);
      const current = parseIsoDate(els.editDateInput.value) || getLocalToday();
      els.editDateInput.value = toIsoDate(addDays(current, offset));
    });
  });

  // Import z linku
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

  // Info / Partner / Schowek fallback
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
