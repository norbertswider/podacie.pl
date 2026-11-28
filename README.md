# podacie.pl

Publiczna, w 100% darmowa aplikacja webowa (PWA) typu **Local-First / Zero-Backend** do pilnowania terminów ważności jedzenia w lodówce.

> Projekt powstał jako lekkie, otwarte narzędzie codziennego użytku dla smartfonów (iOS Safari, Android Chrome) oraz komputerów PC — bez kont, bez bazy na serwerze, bez API kluczy AI i bez ciasteczek śledzących.

---

## Funkcje

- **Szybkie dodawanie po polsku (deterministyczny parser):**
  - Wpisy pojedyncze i zbiorcze rozdzielone przecinkiem lub nową linią (`Szynka 12.12, Mleko 3,2% za 4 dni, Jogurt jutro, Śledzie piątek, Ser 15 stycznia`).
  - Obsługa polskich odmian miesięcy i dni tygodnia, formatów względnych (`dziś`, `jutro`, `pojutrze`, `za X dni`, `+7d`, `za 2 tygodnie`) oraz liczb z jednostkami (`3,2%`, `1.5l`) bez fałszywych dopasowań.
  - Automatyczna obsługa przełomu roku (np. wpisanie `05.01` w grudniu ustawia styczeń kolejnego roku) i odrzucanie nieistniejących dat (`31.02`, `45.13`).
  - Podgląd rozpoznanych produktów na żywo przed zapisem oraz szybkie kafelki dat (`Dziś`, `Jutro`, `+3 dni`, `+7 dni`, `+14 dni`, kalendarz).
- **Sygnalizacja świetlna i szybka obsługa:**
  - Automatyczne sortowanie od najbardziej pilnych pozycji.
  - Kolory statusu: czerwony (po terminie / dziś / jutro), żółty (2–3 dni), zielony (4+ dni).
  - Usuwanie jednym tapnięciem `✓` z 5-sekundowym paskiem **Cofnij (Undo)** oraz bezpieczna edycja w modalu.
- **Eksport i udostępnianie bez serwera:**
  - **Kalendarz (`.ics`, RFC 5545):** pojedyncze lub zbiorcze przypomnienia o 17:00 czasu lokalnego (floating time bez `Z`, z `VALARM` i twardymi końcami linii `CRLF`).
  - **Grafika PNG:** generowana lokalnie przez HTML5 `<canvas>` (idealna na Messenger/WhatsApp).
  - **Wydruk / PDF:** dedykowany arkusz `@media print`.
  - **Link dla domowników (`#lista=...`):** kompaktowy JSON w Base64URL z bezpiecznym wyborem dla odbiorcy (*Dopisz / Zastąp / Anuluj*).
- **PWA & Tryb Offline:** Service Worker (`sw.js`) z timeoutem sieciowym i fallbackiem do cache, `manifest.json`, obsługa iOS `safe-area` oraz przełącznik motywu (`Auto / Jasny / Ciemny`).

---

## Architektura Local-First i Bezpieczeństwo

- **Zero zależności & No-Build:** czysty HTML5, CSS3 i moduły Vanilla JS (ES6+) bez `npm`, bundlerów i zewnętrznych skryptów UI.
- **Zero `innerHTML` / `eval`:** wszystkie dane użytkownika i importy z URL wstawiane wyłącznie przez `document.createElement` i `textContent`.
- **Walidacja wejścia i plany awaryjne:**
  - Parsowanie `localStorage` w `try/catch` z fallbackiem do pamięci RAM w razie blokady zapisu.
  - Limity importu `#lista=...`: maks. 16 KB payloadu, maks. 200 produktów, maks. 80 znaków nazwy, ścisła walidacja dat `YYYY-MM-DD`.
- **Nagłówki HTTP (`_headers`):** ścisły `Content-Security-Policy` (bez `unsafe-inline` w skryptach, z jawnym zezwoleniem na bezciasteczkową analitykę Cloudflare Web Analytics), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy` i `Permissions-Policy`.

---

## Struktura plików

```text
/
├── index.html          # Struktura semantyczna, meta tagi PWA/Apple/OG
├── manifest.json       # Konfiguracja PWA
├── sw.js               # Service Worker (offline + wersjonowanie cache)
├── _headers            # Nagłówki bezpieczeństwa Cloudflare Pages
├── _redirects          # Przekierowanie www -> apex (301)
├── robots.txt          # SEO
├── sitemap.xml         # SEO
├── css/style.css       # Mobile-first + desktop PC + dark mode + @media print
├── js/
│   ├── app.js          # Kontroler UI (zero innerHTML)
│   ├── parser.js       # Deterministyczny polski parser dat
│   ├── storage.js      # localStorage + fallback RAM
│   ├── ics.js          # Generator kalendarza RFC 5545
│   ├── share.js        # Kodowanie/dekodowanie #lista=...
│   └── export-png.js   # Renderer HTML5 <canvas> -> PNG
├── assets/             # logo.svg + ikony PNG (180/192/512) + og-image.png
└── tests/parser.test.mjs
```

---

## Uruchomienie lokalne i testy

1. **Podgląd lokalny** (dowolny prosty serwer statyczny, np. Python lub Node):
   ```bash
   python -m http.server 8080
   ```
   Następnie otwórz `http://localhost:8080`.
2. **Testy jednostkowe (wbudowany `node:test`, 0 zależności):**
   ```bash
   node --test tests/parser.test.mjs
   ```

---

## Licencja

Projekt udostępniony na licencji [MIT](LICENSE).
