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
- Sterowanie jak w symulatorach: `A`/`D` obraca maszynę bez ograniczeń (przytrzymaj, a zrobi beczkę), a po puszczeniu klawisza zostaje ona w tej pozycji, także do góry nogami. `W`/`S` działa względem kabiny: w przechyle w prawo `W` skręca ostro w prawo, a `S` tak samo ostro w lewo. Hamulec (spacja) zacieśnia zakręt prawie dwa razy. Kamera obraca się razem z maszyną. Myszą przechył zadaje się wprost.
- Okrążenie ma ok. 28 km i trwa ok. 2 minut.
- Hamulec zacieśnia zakręt. Lekkie otarcie o skałę wybacza, mocne uderzenie rozbija maszynę; ujęcie katastrofy pominiesz spacją.
- Rzeka: lecąc tuż nad nią, ślizgasz się po tafli. Muśnięcie wody skrzydłem jest bezpieczne, ale całkowite zanurzenie rozbija maszynę. Kanistry paliwa pływają na powierzchni i zdradza je słup światła.
- Za trzema szerokimi wodospadami w prawej ścianie kryją się tajne tunele. Są krótsze od rzeki o 460–680 m i dolewają paliwa.
- Kto wyleci nad kanion, zostaje namierzony przez rakiety. Schowaj się z powrotem między ścianami, a stracą cel.
- `T` czat, `1`–`4` reakcje, `Tab` rekordy trasy. Rekordy zapisują się w pliku `rekordy-2.json` obok serwera (`rekordy.json` to czasy z dawnego, krótszego toru).
- `F` kolorowy dym, `X` katapulta ze spadochronem.
- `C` zmienia widok: zza maszyny, z kabiny, z daleka. W kabinie prawy przycisk myszy (przy sterowaniu klawiaturą) pozwala się rozglądać, a `V` patrzy do tyłu. Wyświetlacz na szybie pokazuje prędkość, wysokość, następną bramkę i rywali.
- Popisy dają punkty stylu. Im więcej różnych w jednej serii, tym wyższy mnożnik i więcej paliwa. Przykłady: beczka (pełny obrót klawiszem `A` albo `D`) 150, podwójna 250, potrójna 500, bramka na żyletkę 250, slalom 300, wyprzedzenie 300, lot nad pociągiem 400, puszczanie kaczek po rzece 700, unik przed rakietą 800, czyste okrążenie 1000, rekord trasy 2000, komplet bramek 2500. Całą listę ma `tricks.js`.

## Własne klawisze i chmury

- **Key bindings** w menu: kliknij klawisz i naciśnij nowy. Działają też przyciski myszy. Każda czynność ma dwa miejsca, `Delete` czyści, a zajęty klawisz zamienia się miejscami. Klawisze opisane w tej instrukcji to ustawienia domyślne.
- Ustawienia zapisują się w przeglądarce, osobno dla każdej. `Ctrl`, `Esc`, `F5`, `F11` i `F12` są zajęte.
- **Clouds** w menu: `Automatic` (lekkie, ok. 1 ms na klatkę), `Light`, `Full` (ładniejsze, 2–5 ms) albo `Off`. Przy niskiej grafice automat wyłącza chmury.
- Pliki: `keys.js` zamienia naciśnięty klawisz na kod czynności, a `clouds.js` liczy chmury.

## Sterowanie „War Thunder”

W menu **Controls** wybierz **War Thunder**. Myszą pokazujesz kierunek (żółte kółko), a samolot sam się przechyla i tam leci. Działa na obu mapach.

- `W`/`S` przepustnica, a `W` przytrzymane przy 100% (albo `Shift`) włącza dopalacz. `A`/`D` przechył, `Q`/`E` ster kierunku, `Spacja` albo `H` hamulec.
- `C` przytrzymane: rozglądanie się, `V`: widok, `Z` przytrzymane: przybliżenie, `Alt`: pokazuje kursor (kliknięcie w grę chowa go znowu).
- Czułość myszy ustawia suwak pod wyborem sterowania.
- Przepustnica nie jest pod `Ctrl`, bo `Ctrl+W` zamyka kartę przeglądarki.

## Druga mapa: pola (walka w powietrzu)

- W menu wybierz **Green fields** albo otwórz adres z `?map=fields`. To osobny pokój: gracze z kanionu i z pól się nie widzą.
- Lewy przycisk myszy albo `J`: karabin bez limitu amunicji. Żółte kółko pokazuje, gdzie celować, żeby trafić lecącego przeciwnika.
- Prawy przycisk albo `K`: rakieta. Najpierw utrzymaj cel przed sobą, aż pojawi się LOCKED. Masz dwie, każda wraca po 30 s.
- `F`: flary, które mylą nadlatujące rakiety. Masz trzy wyrzuty, każdy wraca po 20 s. Kolorowy dym jest na tej mapie pod `G`.
- `R`: następny cel. Gdy leci w Ciebie rakieta, wyrzuć flary albo skręcaj jak najmocniej.
- Boty (0–7) ustawia się w prawym dolnym rogu. Po 10 s bez trafień samolot powoli się naprawia.

## Pliki

- `server.py`: serwer, zasady wyścigu, przekazywanie pozycji
- `public/js/terrain.js`: tor, kolejność przeszkód (`PLAN`) i kształt kanionu; `world.js`: skały, niebo, woda, rośliny; `obstacles.js`: przeszkody
- `public/js/flight.js`: model lotu; `jet.js`: odrzutowce (lista `JETS`); `crash.js`: wraki i cząstki; `blast.js`: kula ognia i fala uderzeniowa; `death.js`: efekt rozbicia na ekranie; `flame.js`: dopalacz; `secret.js`, `secret-path.js`: tajne tunele; `sam.js`: rakiety; `tricks.js`: punkty za popisy; `river.js`: rzeka; `cockpit.js`, `cockpit-displays.js`: kabina i jej ekrany; `fields.js`: mapa z polami; `arena.js`: broń i celownik (serwer: `class Arena`); `water.js`: bryzgi i kanistry; `eject.js`: katapulta; `audio-extra.js`: dźwięki wody, nurkowania i pilota; `main.js`: gra, kamera, HUD; `post.js`: rozmycie ruchu i pył
- `public/js/extras.js`, `social.js`: miejsca na dodatkowe moduły, podział pracy jest w `PROMPTY.md`
- `tools/jets.py`, `jetkit.py`, `bake_jet.py`: skrypty Blendera, które modelują odrzutowce i malują tekstury; `prep_*.py`: skrypty, które z materiałów Poly Haven zrobiły lekkie pliki gry

Tekstury, niebo, rośliny i głazy: Poly Haven (polyhaven.com), licencja CC0.
