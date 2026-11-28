# podacie.pl

Publiczna, w 100% darmowa aplikacja webowa (PWA) typu **Local-First / Zero-Backend** do pilnowania terminów ważności jedzenia w lodówce i planowania zakupów.

> Projekt powstał jako lekkie, otwarte narzędzie codziennego użytku dla smartfonów (iOS Safari, Android Chrome) oraz komputerów PC — bez kont, bez bazy na serwerze, bez kluczy API i bez ciasteczek śledzących.

---

## Funkcje

- **Szybkie dyktowanie i wpisywanie po polsku (deterministyczny parser bez AI):**
  - Wpisy pojedyncze, rozdzielone przecinkiem oraz **ciągłe dyktowanie głosowe bez interpunkcji** (np. `Szynka do 12 grudnia serek wiejski 8 grudnia do tego chleb jutro`).
  - Automatyczne czyszczenie słów-wypełniaczy z mowy (`do tego`, `i`, `oraz`, `plus`, `a także`, `mam`, `jest`, `ważne do`) oraz ochrona jednostek typu `3,2%` / `1.5l`.
  - Potoczne zwroty kuchenne: `do końca tygodnia`, `na weekend`, `po weekendzie`, `za parę dni`, `do przyszłego piątku`, `do zamrażarki` (+30 dni), `otwarte` (+3 dni).
  - Obsługa przełomu roku (`grudzień -> 05.01` = kolejny rok), twarda walidacja błędnych dat (`31.02`, `45.13`), podgląd na żywo z liczbą rozpoznanych pozycji oraz blokada długiego tekstu bez daty.
- **Kolorowa sygnalizacja, motyw i gamifikacja:**
  - Automatyczne sortowanie, wyróżniona sekcja **Zjedz w pierwszej kolejności**, paski świeżości oraz kolorowe kategorie produktów (nabiał, pieczywo, mięso, ryby, warzywa, owoce).
  - Usuwanie jednym tapnięciem `✓` z 5-sekundowym paskiem **Cofnij**, cząsteczkowymi fajerwerkami `<canvas>`, licznikiem **Uratowano (~12 zł / produkt)** oraz rangami kuchni.
  - Szybkie akcje **❄️ Zamroź (+30 dni)** i **🥛 Otwarte (+3 dni)** oraz bezpieczna edycja w modalu / **Bottom Sheet** na telefonie.
  - Zakładka **Na zakupy** z szybkim przyciskiem `+ Na zakupy` po zjedzeniu oraz `→ Lodówka` w sklepie.
- **Eksport i udostępnianie bez serwera:**
  - **Kalendarz (`.ics`, RFC 5545):** przypomnienia o 17:00 czasu lokalnego (`CRLF`, `VALARM`, fallback pobierania).
  - **Grafika PNG:** lokalny renderer HTML5 `<canvas>` z fallbackiem dla starszych przeglądarek.
  - **Wydruk / PDF:** arkusz `@media print` dla lodówki lub listy zakupów.
  - **Link dla domowników (`#lista=...`):** kompaktowy JSON + Base64URL z wyborem *Dopisz / Zastąp / Anuluj*.
- **PWA & Tryb Offline:** Service Worker (`sw.js`) z timeoutem `2.5s` i fallbackiem do cache, `manifest.json`, obsługa iOS `safe-area` oraz przełącznik motywu (`Auto / Jasny / Ciemny`).

---

## Architektura Local-First i Bezpieczeństwo

- **Zero zależności & No-Build:** czysty HTML5, CSS3 i moduły Vanilla JS (ES6+) bez `npm`, bundlerów i zewnętrznych bibliotek UI.
- **Zero `innerHTML` / `eval`:** wszystkie elementy DOM i ikony SVG tworzone wyłącznie przez `createElement` / `createElementNS` i `textContent`.
- **Walidacja wejścia i plany awaryjne:**
  - `localStorage` w `try/catch` z fallbackiem do pamięci RAM i czytelnym komunikatem statusu.
  - Limity importu `#lista=...`: maks. 16 KB payloadu, maks. 200 produktów, maks. 80 znaków nazwy, walidacja `YYYY-MM-DD`.
- **Nagłówki HTTP (`_headers`):** ścisły `Content-Security-Policy` (bez `unsafe-inline` w skryptach, z bezciasteczkową analityką Cloudflare Web Analytics), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy` i `Permissions-Policy`.

---

## Uruchomienie lokalne i testy

1. **Podgląd lokalny:**
   ```bash
   python -m http.server 8080
   ```
   Otwórz `http://localhost:8080`.
2. **Testy jednostkowe (`node:test`, 0 zależności):**
   ```bash
   node --test tests/*.test.mjs
   ```

---

## Licencja

Projekt udostępniony na licencji [MIT](LICENSE).
