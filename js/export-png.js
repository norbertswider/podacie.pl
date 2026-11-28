/**
 * @file export-png.js
 * Natywny generator obrazu PNG z listy produktów przy użyciu HTML5 <canvas> (0 bibliotek).
 */

import { formatPolishTodayLong, getProductStatus } from './parser.js';

const STATUS_COLORS = {
  urgent: { bg: '#FFF1F0', border: '#FF5A4E', badge: '#FF5A4E', text: '#B91C1C' },
  warning: { bg: '#FFFBEB', border: '#F5A623', badge: '#F5A623', text: '#92400E' },
  ok: { bg: '#F0FDF4', border: '#3CC154', badge: '#3CC154', text: '#166534' },
};

/**
 * Rysuje zaokrąglony prostokąt w kontekście 2D z fallbackiem dla starszych przeglądarek.
 */
function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, r);
    return;
  }
  const radius = Math.min(r, w / 2, h / 2);
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/**
 * Rysuje sygnet zegar-jabłuszko bezpośrednio na Canvasie (brak CORS / tainted canvas).
 */
function drawBrandMark(ctx, cx, cy, scale) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);

  // Listek
  ctx.fillStyle = '#49BF65';
  ctx.beginPath();
  ctx.moveTo(-2, -49);
  ctx.bezierCurveTo(-4, -59, 5, -66, 16, -65);
  ctx.bezierCurveTo(17, -55, 9, -48, -2, -49);
  ctx.closePath();
  ctx.fill();

  // Tarcza biała + zielony pierścień
  ctx.beginPath();
  ctx.arc(0, 0, 42, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 8.5;
  ctx.strokeStyle = '#49BF65';
  ctx.stroke();

  // Koralowy wycinek 11:00 - 12:00
  ctx.fillStyle = '#FF5A4E';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, 35, (-120 * Math.PI) / 180, (-90 * Math.PI) / 180);
  ctx.closePath();
  ctx.fill();

  // 12 znaczników godzin
  ctx.strokeStyle = '#49BF65';
  ctx.lineWidth = 2.6;
  ctx.lineCap = 'round';
  for (let i = 0; i < 12; i += 1) {
    const angle = ((i * 30 - 90) * Math.PI) / 180;
    ctx.beginPath();
    ctx.moveTo(Math.cos(angle) * 30.5, Math.sin(angle) * 30.5);
    ctx.lineTo(Math.cos(angle) * 35.5, Math.sin(angle) * 35.5);
    ctx.stroke();
  }

  // Wskazówki
  ctx.strokeStyle = '#132238';
  ctx.lineWidth = 5.8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-13.5, -23.38);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, -22);
  ctx.stroke();

  ctx.fillStyle = '#132238';
  ctx.beginPath();
  ctx.arc(0, 0, 4.6, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

/**
 * Przycina tekst z wielokropkiem, aby nie wyszedł poza szerokość karty.
 */
function fitText(ctx, text, maxWidth) {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let trimmed = text;
  while (trimmed.length > 1 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed}…`;
}

/**
 * Renderuje listę produktów na <canvas> i zwraca Blob PNG oraz dataURL.
 * @param {Array<{name: string, date: string}>} products
 * @param {Date} [now]
 * @returns {Promise<{ blob: Blob, dataUrl: string }>}
 */
export async function renderListToPng(products, now = new Date()) {
  const width = 1080;
  const paddingX = 64;
  const headerHeight = 200;
  const footerHeight = 96;
  const rowHeight = 96;
  const rowGap = 16;

  // Limit wizualny wierszy na jednej karcie, żeby Canvas nigdy nie przekroczył limitu iOS Safari
  const maxVisibleRows = 32;
  const visible = products.slice(0, maxVisibleRows);
  const hiddenCount = Math.max(0, products.length - visible.length);

  const listHeight =
    visible.length > 0
      ? visible.length * rowHeight + (visible.length - 1) * rowGap + (hiddenCount > 0 ? 64 : 0)
      : 160;
  const height = headerHeight + listHeight + footerHeight;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Twoja przeglądarka nie obsługuje eksportu grafiki Canvas 2D.');
  }

  // Tło główne
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(0, 0, width, height);

  // Karta nagłówka
  ctx.fillStyle = '#FFFFFF';
  drawRoundedRect(ctx, 32, 28, width - 64, height - 56, 36);
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#E2E8F0';
  ctx.stroke();

  // Logo + logotyp
  drawBrandMark(ctx, paddingX + 42, 108, 0.72);

  ctx.font = '500 44px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#FF5A4E';
  const poText = 'po';
  const poWidth = ctx.measureText(poText).width;
  ctx.fillText(poText, paddingX + 98, 102);

  ctx.font = '800 44px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillStyle = '#132238';
  ctx.fillText('dacie.pl', paddingX + 98 + poWidth, 102);

  // Podtytuł + data
  ctx.font = '600 22px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillStyle = '#64748B';
  ctx.fillText('Stan lodówki', paddingX + 98, 146);

  ctx.textAlign = 'right';
  ctx.font = '700 24px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillStyle = '#132238';
  ctx.fillText(formatPolishTodayLong(now), width - paddingX, 100);

  ctx.font = '600 20px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillStyle = '#64748B';
  const countLabel =
    products.length === 1
      ? '1 produkt'
      : products.length >= 2 && products.length <= 4
      ? `${products.length} produkty`
      : `${products.length} produktów`;
  ctx.fillText(countLabel, width - paddingX, 136);
  ctx.textAlign = 'left';

  // Linia oddzielająca
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(paddingX, 184);
  ctx.lineTo(width - paddingX, 184);
  ctx.stroke();

  // Wiersze produktów
  let currentY = headerHeight + 12;
  if (visible.length === 0) {
    ctx.font = '600 28px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.fillStyle = '#64748B';
    ctx.textAlign = 'center';
    ctx.fillText('Lodówka jest pusta — brak produktów na liście.', width / 2, currentY + 60);
    ctx.textAlign = 'left';
  } else {
    for (const item of visible) {
      const status = getProductStatus(item.date, now);
      const palette = STATUS_COLORS[status.level];
      const cardW = width - paddingX * 2;

      // Tło wiersza
      ctx.fillStyle = palette.bg;
      drawRoundedRect(ctx, paddingX, currentY, cardW, rowHeight, 20);
      ctx.fill();

      // Lewy pasek statusu
      ctx.fillStyle = palette.badge;
      drawRoundedRect(ctx, paddingX, currentY, 12, rowHeight, 12);
      ctx.fill();

      // Nazwa produktu
      ctx.font = '700 30px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.fillStyle = '#132238';
      const maxNameW = cardW - 360;
      ctx.fillText(fitText(ctx, item.name, maxNameW), paddingX + 34, currentY + 34);

      // Dokładna data pod spodem
      ctx.font = '600 21px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.fillStyle = '#475569';
      ctx.fillText(`Ważne do: ${status.displayDate}`, paddingX + 34, currentY + 69);

      // Badge statusu po prawej
      ctx.font = '700 23px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      const badgeText = status.label;
      const badgeW = Math.min(300, ctx.measureText(badgeText).width + 36);
      const badgeH = 48;
      const badgeX = width - paddingX - 20 - badgeW;
      const badgeY = currentY + (rowHeight - badgeH) / 2;

      ctx.fillStyle = '#FFFFFF';
      drawRoundedRect(ctx, badgeX, badgeY, badgeW, badgeH, 24);
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = palette.border;
      ctx.stroke();

      ctx.fillStyle = palette.text;
      ctx.textAlign = 'center';
      ctx.fillText(fitText(ctx, badgeText, badgeW - 20), badgeX + badgeW / 2, badgeY + badgeH / 2 + 1);
      ctx.textAlign = 'left';

      currentY += rowHeight + rowGap;
    }

    if (hiddenCount > 0) {
      ctx.font = '600 22px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.fillStyle = '#64748B';
      ctx.textAlign = 'center';
      ctx.fillText(`+ jeszcze ${hiddenCount} pozycji na pełnej liście w podacie.pl`, width / 2, currentY + 26);
      ctx.textAlign = 'left';
    }
  }

  // Stopka karty
  ctx.font = '600 20px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillStyle = '#94A3B8';
  ctx.textAlign = 'center';
  ctx.fillText('Wygenerowano lokalnie w podacie.pl — bez konta, bez chmury', width / 2, height - 56);
  ctx.textAlign = 'left';

  const dataUrl = canvas.toDataURL('image/png');
  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob((result) => {
      if (result) resolve(result);
      else reject(new Error('Nie udało się utworzyć pliku PNG.'));
    }, 'image/png');
  });

  return { blob, dataUrl };
}
