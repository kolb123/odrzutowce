# Kanion 900

Wyścigi odrzutowców przez kanion, dla 1–12 graczy, w przeglądarce.

## Uruchomienie

Kliknij dwukrotnie `Graj.bat` albo wpisz `python server.py` i otwórz http://localhost:8080.
Potrzebny jest Python 3.10+ i internet (silnik Three.js oraz czcionki wczytują się z sieci).

## Granie ze znajomymi

- Przez internet: kliknij dwukrotnie `Graj ze znajomymi.bat` (albo wpisz `python server.py --online`) i wyślij link, który się pokaże. Potrzebny jest cloudflared (`winget install Cloudflare.cloudflared`). Każdy, kto ma link, może dołączyć; link znika po zamknięciu okna.
- W tej samej sieci: `python server.py --lan`, a znajomi wpisują `http://ADRES-TWOJEGO-KOMPUTERA:8080`.

## Zasady

- Przelot między pylonami bramki dodaje paliwa do dopalacza. Lot tuż przy skale i w strumieniu za rywalem też.
- Cztery maszyny do wyboru w menu: Jastrząb, Husarz, Wicher i Grom. Różnią się lekko prędkością, zwrotnością i przyspieszeniem.
- Hamulec zacieśnia zakręt. Lekkie otarcie o skałę wybacza, mocne uderzenie rozbija maszynę; ujęcie katastrofy pominiesz spacją.
- Rzeka: lecąc tuż nad nią, ślizgasz się po tafli. Muśnięcie wody skrzydłem jest bezpieczne, ale całkowite zanurzenie rozbija maszynę. Kanistry paliwa pływają na powierzchni i zdradza je słup światła.
- Za trzema szerokimi wodospadami w prawej ścianie kryją się tajne tunele. Są krótsze od rzeki o 400–580 m i dolewają paliwa.
- Kto wyleci nad kanion, zostaje namierzony przez rakiety. Schowaj się z powrotem między ścianami, a stracą cel.
- `T` czat, `1`–`4` reakcje, `Tab` rekordy trasy. Rekordy zapisują się w pliku `rekordy.json` obok serwera.
- `Z` beczka, `F` kolorowy dym, `X` katapulta ze spadochronem.
- Popisy (ślizg, nurek, bramki, lot przy skałach, beczki) dają punkty stylu. Im więcej różnych w jednej serii, tym wyższy mnożnik i więcej paliwa.

## Pliki

- `server.py`: serwer, zasady wyścigu, przekazywanie pozycji
- `public/js/terrain.js`: tor, kolejność przeszkód (`PLAN`) i kształt kanionu; `world.js`: skały, niebo, woda, rośliny; `obstacles.js`: przeszkody
- `public/js/flight.js`: model lotu; `jet.js`: odrzutowce (lista `JETS`); `crash.js`: wraki i cząstki; `blast.js`: kula ognia i fala uderzeniowa; `death.js`: efekt rozbicia na ekranie; `flame.js`: dopalacz; `secret.js`, `secret-path.js`: tajne tunele; `sam.js`: rakiety; `water.js`: bryzgi i kanistry; `eject.js`: katapulta; `audio-extra.js`: dźwięki wody, nurkowania i pilota; `main.js`: gra, kamera, HUD; `post.js`: rozmycie ruchu i pył
- `public/js/extras.js`, `social.js`: miejsca na dodatkowe moduły, podział pracy jest w `PROMPTY.md`
- `tools/jets.py`, `jetkit.py`, `bake_jet.py`: skrypty Blendera, które modelują odrzutowce i malują tekstury; `prep_*.py`: skrypty, które z materiałów Poly Haven zrobiły lekkie pliki gry

Tekstury, niebo, rośliny i głazy: Poly Haven (polyhaven.com), licencja CC0.
