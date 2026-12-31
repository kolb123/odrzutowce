# Prompty: podział pracy nad „Kanion 900”

Repozytorium: https://github.com/kolb123/odrzutowce
Punkt wyjścia: gałąź `modele-skrecanie-katastrofy` (są na niej miejsca, w które wpina się praca z promptów).

Jeden prompt = jedna sesja Claude'a. Można puścić wszystkie trzy naraz, bo każdy dotyczy innych plików.
Pierwszy Claude robi w tym czasie: modele i tekstury odrzutowców, wybór maszyny, skręcanie, rozpad samolotu i naprawę tekstur świata.

Zajęte klawisze: A D W S strzałki, Shift, Spacja, C, V, R, Q, E, M, Enter, Esc, Z (beczka), F (dym), X (katapulta). T, Tab i 1–4 są dla czatu, rekordów i reakcji.
Dźwięk z Promptu 2 jest już gotowy i scalony.

---

## Prompt 1: bramki i atrakcje (plik `public/js/extras.js`)

```
Pracujesz nad grą przeglądarkową „Kanion 900” (wyścigi odrzutowców przez kanion, Three.js 0.187, serwer w czystym Pythonie). Równolegle nad tą samą grą pracuje drugi Claude, więc trzymaj się swoich plików.

PRACA PRZEZ GITHUB: sklonuj https://github.com/kolb123/odrzutowce, przejdź na gałąź modele-skrecanie-katastrofy i odbij od niej własną gałąź `bramki-atrakcje`. Commituj tylko swoje pliki, wypchnij gałąź i otwórz pull request do modele-skrecanie-katastrofy. Nie pushuj do main ani na cudze gałęzie, nie używaj --force. Jeśli nie masz prawa zapisu, zrób fork.

TWOJE PLIKI: tylko public/js/extras.js oraz nowe pliki public/js/extras-*.js. NIE edytuj niczego innego (main.js, world.js, obstacles.js, jet.js, flight.js, post.js, terrain.js, server.py, index.html, style.css, tools/). Czytać możesz wszystko.

JAK TO SIĘ WPINA: main.js woła `create(ctx)` z extras.js po wczytaniu gry. Zwróć obiekt { update(dt, t), event(nazwa, dane) }. `t` to wspólny zegar serwera w sekundach, więc rzeczy ruchome licz jako funkcję t, żeby u wszystkich graczy wyglądały tak samo. ctx zawiera: THREE, scene, camera, renderer, world (height(x,z), patch(material) dodaje cień kanionu, rock), course (gates, pylons, items), T (tor: at(s), L, width(s), rim(s)), place(s, u, y) -> Vector3, SUN, snd, note(tekst), quality() 0/1/2, flying(), me {pos, vel, speed, ab, dead, gate, color}, others(). Zdarzenia: gate {i, ok, streak}, crash, lap, go, finish, mach.

ZADANIE 1, BRAMKI: obecne bramki to pary małych pylonów (course.pylons, dane w course.gates: s, u, half, top, c, L, R). Ukryj pylony i postaw duże, realistyczne bramki widoczne z 800 m: stalowa rama z kratownicy, pasy LED i numer. Następna bramka (me.gate) świeci mocno, zaliczona zapala się w kolorze gracza (me.color), ominięta na czerwono. Prześwit musi zgadzać się z half i top, bo według nich gra zalicza przelot. Nie zmieniaj logiki zaliczania.

ZADANIE 2, ATRAKCJE (wolna ręka, styl fotorealistyczny): na przykład wodospady ze ścian z mgiełką, pociąg jadący po mostach, balony nad krawędzią kanionu, stada ptaków uciekające przed maszyną, fajerwerki na mecie. Nic nie może wchodzić w tor lotu, bo dodatki nie mają kolizji.

WYDAJNOŚĆ: InstancedMesh, wspólne materiały, ukrywanie dalekich obiektów, mniej przy quality() 0. Razem najwyżej ok. 60 wywołań rysowania i 200 tys. trójkątów w kadrze. Geometrię z ruchem jasnych materiałów trzymaj w granicach, bo działa bloom.

TESTY: uruchamiaj własny serwer `python server.py --port 8131`, nigdy nie zatrzymuj ani nie zajmuj portu 8080 (tam gra użytkownik) i nie zamykaj cudzych procesów Blendera, Chrome ani Pythona. Na localhost w konsoli jest obiekt window.gra (G, T, course, flight, world); gra.G.ai = 1 włącza autopilota. Sprawdź konsolę, zrób zrzuty w kilku miejscach trasy i zmierz klatki przed i po. Teksty w grze po polsku. Na koniec krótko napisz, co dodałeś i co sprawdziłeś.
```

---

## Prompt 2: dźwięk (plik `public/js/audio.js`)

```
Pracujesz nad grą przeglądarkową „Kanion 900” (wyścigi odrzutowców przez kanion). Równolegle nad tą samą grą pracuje drugi Claude, więc edytuj WYŁĄCZNIE public/js/audio.js (możesz dodać public/js/audio-*.js). Reszta tylko do czytania.

PRACA PRZEZ GITHUB: sklonuj https://github.com/kolb123/odrzutowce, przejdź na gałąź modele-skrecanie-katastrofy i odbij od niej własną gałąź `dzwiek`. Commituj tylko swoje pliki, wypchnij gałąź i otwórz pull request do modele-skrecanie-katastrofy. Nie pushuj do main ani na cudze gałęzie, nie używaj --force. Jeśli nie masz prawa zapisu, zrób fork.

ZADANIE: zrób dźwięk na poziomie dużej gry, w całości syntezowany w Web Audio, bez pobierania plików:
- silnik odrzutowy z warstwami (huk, świst turbiny, szum spalin), płynnie zależny od prędkości i dopalacza, z wyraźnym „kopnięciem” przy włączeniu dopalacza,
- wiatr i drgania przy dużym przeciążeniu, pogłos kanionu, mocniejszy w tunelu i blisko ścian,
- przeloty rywali z efektem Dopplera i panoramą,
- świst mijanych przeszkód, uderzenie dźwiękowe przy przekroczeniu bariery dźwięku,
- katastrofa: wybuch, rozdzierany metal, odbijające się szczątki, dudnienie z echem,
- czytelne sygnały odliczania, bramki, okrążenia i mety,
- opcjonalnie dyskretna, dynamiczna muzyka w menu i podczas wyścigu, z możliwością wyłączenia.

ZACHOWAJ istniejący interfejs klasy Sound, bo używa go main.js: start(), mute(), update(st, others), tone(...), beep(go), gate(), miss(), lap(), boom(vol), whoosh(vol, v). st = { speed (m/s, zwykle 150–400), ab, n (przeciążenie), near (odległość od skał w m), alive }, others[i] = { d, vr, ab, pan }. DODAJ nowe metody: sonic(vol), crash(vol), debris(vol) (pojedyncze uderzenie szczątka), abOn(). Wszystkie muszą być bezpieczne przed start() i nie mogą rzucać wyjątków.

Uważaj na głośność: limiter na wyjściu, żadnych trzasków przy pętlach i zmianach parametrów, najwyżej ok. 60 aktywnych węzłów.

TESTY: `python server.py --port 8132`. Nie ruszaj portu 8080 ani cudzych procesów. Sprawdź brak błędów w konsoli i zmierz poziomy na OfflineAudioContext (szczyt poniżej 0 dBFS). Na końcu napisz, co dodałeś i czego nie da się ocenić bez odsłuchu.
```

---

## Prompt 3: czat, rekordy, pokój (pliki `server.py`, `public/js/social.js`)

```
Pracujesz nad grą przeglądarkową „Kanion 900” (wyścigi odrzutowców, serwer w czystym Pythonie bez pakietów, WebSocket). Równolegle nad tą samą grą pracuje drugi Claude. TWOJE PLIKI: server.py oraz public/js/social.js i nowe public/js/social-*.js. NIE edytuj niczego innego; style wstrzykuj z social.js elementem <style>.

PRACA PRZEZ GITHUB: sklonuj https://github.com/kolb123/odrzutowce, przejdź na gałąź modele-skrecanie-katastrofy i odbij od niej własną gałąź `czat-rekordy`. Commituj tylko swoje pliki, wypchnij gałąź i otwórz pull request do modele-skrecanie-katastrofy. Nie pushuj do main ani na cudze gałęzie, nie używaj --force. Jeśli nie masz prawa zapisu, zrób fork.

JAK TO SIĘ WPINA: main.js woła `create(ctx)` z social.js po wczytaniu gry; zwróć { update(dt, t), event(nazwa, dane) }. ctx.net to połączenie: net.send(obiekt), a na wiadomość typu X rejestrujesz się przez `ctx.net.on.X = m => ...` (nie nadpisuj: room, snap, bye, full, link). ctx.room() zwraca stan pokoju, ctx.hud to element HUD, ctx.note(tekst) pokazuje komunikat. Zdarzenia: gate, crash, lap, go, finish.

ZADANIA:
1. Czat: klawisz T otwiera pole, Enter wysyła, Esc zamyka; ostatnie wiadomości znikają po kilku sekundach. Podczas pisania klawisze nie mogą sterować samolotem (zatrzymuj propagację zdarzeń w polu).
2. Szybkie reakcje pod klawiszami 1–4 widoczne u wszystkich.
3. Rekordy trasy: 10 najlepszych okrążeń i wyścigów, zapisywane przez serwer w pliku rekordy.json obok server.py (zapis atomowy, odporny na uszkodzony plik), tabela pod klawiszem Tab.
4. Komunikaty „kto kogo wyprzedził” i „kto się rozbił”, z umiarem.

BEZPIECZEŃSTWO: serwer bywa wystawiony publicznym linkiem. Sprawdzaj typy i długości (czat do 120 znaków), usuwaj znaki sterujące, ogranicz częstotliwość wiadomości na gracza, w przeglądarce wstawiaj cudzy tekst tylko przez textContent. Nie zmieniaj istniejących wiadomości protokołu ani trybu --online; pole „jet” w hello i room zostaw.

TESTY: `python server.py --port 8133`, dwóch klientów naraz, złe dane, rozłączenie w trakcie. Nie ruszaj portu 8080 ani cudzych procesów. Teksty po polsku. Na końcu krótko napisz, co działa i co sprawdziłeś.
```
