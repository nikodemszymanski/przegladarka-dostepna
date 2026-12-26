# Przeglądarka dostępna

[English version](README.en.md)

Przeglądarka na Electronie (silnik Chromium), która przerabia strony pod różne potrzeby.
Interfejs po polsku i angielsku (przełącznik w panelu).

## Demo: ta sama strona przed i po

![Widok standardowy i widok z wysokim kontrastem oraz powiększeniem 150%](media/przed-po.jpg)

[Zobacz 22-sekundowe demo (MP4)](media/demo-przegladarka-dostepna.mp4)

Nagranie pokazuje działającą aplikację na fikcyjnej stronie biblioteki: widok standardowy, wysoki kontrast z powiększeniem 150%, linijkę do czytania i tryb skupienia. Funkcje AI są w tym pokazie wyłączone.

## Uruchomienie

- Windows z folderem `runtime`: kliknij dwukrotnie `Uruchom.bat`.
- Po pobraniu z repozytorium: `npm install`, `npx install-electron`, potem `npm start`.

## Profile

| Profil | Co robi |
|---|---|
| Słaby wzrok | powiększenie 150%, wysoki kontrast |
| Daltonizm | korekcja barw z regulacją siły, podkreślone linki |
| Dysleksja | czytelny krój, większe odstępy, linijka do czytania |
| Motoryka | duże przyciski, pola i kursor, wyraźny fokus |
| Skupienie | tryb czytania, bez ruchu |
| Bez ruchu | zatrzymuje animacje, GIF-y i autoodtwarzanie |
| Czytnik ekranu | uzupełnia brakujące opisy, dodaje „Przejdź do treści” |

Czytanie na głos korzysta z głosów zainstalowanych w systemie.
Klawisz F6 przełącza fokus między stroną a paskiem i panelem.

Korekcję barw dobrano na komputerowym modelu widzenia (`node test/kolory.js`), nie testowali jej
jeszcze użytkownicy z zaburzeniami widzenia barw. Część kolorów po filtrze trudniej odróżnić,
dlatego warto ustawić siłę pod siebie albo wyłączyć filtr.

## AI (opcjonalnie)

Domyślnie wyłączone. Streszcza stronę, przepisuje ją prostszym językiem i opisuje obrazki
(do 8 na raz). Żaden dostawca nie jest ustawiony z góry: w panelu wybiera się dostawcę i model:

- Claude (domyślny model `claude-opus-5-5`; Sonnet i Haiku są tańsze),
- OpenAI, Google Gemini, OpenRouter, Mistral,
- Ollama na własnym komputerze (bez klucza i bez wysyłania danych na zewnątrz),
- dowolny serwer zgodny z API OpenAI (np. LM Studio).

Klucze zapisywane są w postaci zaszyfrowanej, osobno dla każdego dostawcy, poza folderem projektu.
Tekst i obrazki są wysyłane dopiero po kliknięciu przycisku. Opisywanie obrazków wymaga
modelu, który rozumie obrazy. Dostawcy w chmurze zwykle pobierają opłaty.

## Ograniczenia

- Poprawia dostępność, ale **nie gwarantuje zgodności z WCAG**.
- Przeróbki obejmują główny dokument strony, bez osadzonych ramek (iframe).
- Aplikacje rysujące na canvasie pozostają bez zmian.
- Brak napisów do filmów, zakładek, historii i automatycznych aktualizacji.
- Electron nie aktualizuje się sam: warto robić to regularnie ze względu na poprawki bezpieczeństwa.

## Open source

Przed publikacją: wybierz licencję (np. MIT) i dodaj plik `LICENSE`. Do paczki z programem
dołącz pliki `LICENSE` i `LICENSES.chromium.html` z folderu `runtime`. Nie używaj nazwy
ani logo Chrome.

## Testy

`npm test`, a bez npm: `node test/unit.js` i `runtime\electron.exe test\app-smoke.js`.
