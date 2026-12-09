# Choque de Chatarras — feature document

## Objective

A classroom game for the **last programming and robotics class of 2nd grade** (7-year-olds), about 40 minutes.

- **Setup:**
  - 2 or 3 kids share each computer; about 10 to 15 computers.
  - One single class room: no room codes.
  - The teacher projects `/proyector`, and the teacher controls live on that same screen, with no password.
- **Shape of the game:** in the spirit of CATS (build a machine, it fights on its own), but with an original name, art and parts.
- **Arc of the class:**
  1. Arrival: kids type their real first names.
  2. **Liga de robots:** fight pre-built bots and unlock parts from surprise boxes, ending up with a good machine.
  3. **Contra la clase:** challenge classmates' machines. Both computers see the same fight live ("¡estoy peleando contra vos!").
  4. **Torneo:** a bracket shown on the projector.
  5. **Premios:** an award for every team.
- **Deploy:** Coolify at `coolify.becode.com.ar`, served at `https://chatarras.becode.com.ar`.

## Problem / why

The teacher tested the artifact demo (`reference/artifact-demo.html`, tab "Choque de chatarras") and chose this game. They asked for:

- the most fun possible for 7-year-olds;
- a way for the 2 or 3 kids at one computer to all take part without fighting;
- an attractive look that keeps them hooked;
- a big **variety of parts**, so no two machines are alike and choices matter;
- a class flow: first bots (unlocking parts), then classmates, then a projected tournament.

## Scope

**In:**
- The whole game: student screen `/`, projector and teacher screen `/proyector`.
- A Node server with no dependencies.
- Tests.
- The Dockerfile.
- The Coolify deploy.

**Out:**
- Accounts and persistence beyond the class (an in-memory state with a JSON snapshot in `DATA_DIR` is enough).
- Multiple rooms.
- Authentication.

## Constraints

- Node 22 with **zero npm dependencies**.
  - One shared ES module for the catalog and the simulation, imported by the server and the browser.
  - Server-Sent Events for pushes; POST JSON for actions.
- The UI language is **Spanish (Argentina)**, for kids: very few words, big pictures, big buttons, voseo ("Elegí", "Apretá").
  - Every instruction also has a speaker button that reads it aloud (speechSynthesis `es-AR`).
- Target screens:
  - School laptops at **1366×768**: the build screen and the fight must fit without vertical scrolling when possible.
  - Projector at 1920×1080 and 1280×720.
  - It must work with mouse and keyboard.
- Visual base: keep and push further the hand-drawn look of the demo.
  - Squared notebook paper, ink `#2A2833`, Caveat Brush and Patrick Hand.
  - Marker-drawn SVG machines.
  - Kid colors: Rojo `#E5484D` ● / Azul `#3E7BFA` ▲ / Verde `#30A46C` ■.
  - Yellow highlighter `#FFE14D`.
  - No emojis anywhere: everything is drawn SVG.
- **Cloudflare caches JS and CSS for hours.** Every local asset URL must carry `?v=__V__`, including ES module import specifiers. The Dockerfile replaces `__V__` with the build timestamp, as in `~/projects/olimpiadas-robots/Dockerfile`.
- Original names and art only: do not copy CATS names, characters or graphics.
- The real names of the kids are only first names typed in class. Nothing is sent anywhere else.

## Game design

### People at one computer (anti-fight design)

- **Arrival:** each kid types their first name, in 1 to 3 rows. Each row gets a color and shape: ● Rojo, ▲ Azul, ■ Verde. The team name is the names joined: "Juli, Tomi y Cata".
- **Every part slot has an owner**, shown everywhere by the kid's color and shape and their name.
  - With 2 kids:
    - kid 1: cuerpo, frente-arriba, techo, pintura;
    - kid 2: ruedas, frente-abajo, atrás, calcomanía.
  - With 3 kids, 2 slots and 1 cosmetic each.
  - With 1 kid, they own everything.
  - The owner's name is printed on the slot ("elige Juli"). Only that slot's owner chooses it. This is social, not enforced: no login per kid.
- **Opening a box rotates by kid.** The banner reads "Le toca abrir a Tomi ▲", and that kid picks 1 of 3 parts.
- **Ready ritual before every fight:** each kid presses their own big "¡Listo!" button (or their key), so nobody launches a fight alone. With one kid, a single press.
- **SÚPER during fights, the core group mechanic:**
  - Each kid has a personal key and a big on-screen button: Rojo = `A`, Azul = `L`, Verde = `B`.
  - Pressing fills **their own** bar (about 8 presses).
  - When **every** kid of the team has a full bar, the machine fires a **¡SÚPER!**: about 2 s of double damage plus a ram and screen shake. The bars then reset.
  - At most 2 SÚPERs per fight.
  - Everyone must take part; mashing past full does nothing; separate keys mean nobody fights over the mouse.
  - Bots trigger theirs automatically at a scripted time.

### Machine and parts

Side view. The machine faces right (the rival is mirrored).

Slots:
- **cuerpo** (body)
- **ruedas** (wheels)
- **frente-arriba** (front upper weapon)
- **frente-abajo** (front lower: wedge, shield and similar)
- **techo** (roof weapon), locked until the 2nd bot win
- **atrás** (back), locked until the 4th bot win

Cosmetics, all available from the start:
- **pintura** (8 colors)
- **calcomanía** (6 stickers)
- **antena o bandera** (6)
- **piloto** (the face in the glass dome, 5)

Target catalog (names in Spanish; stats indicative, tune with tests). **About 30 parts**:

| Slot | Part | Idea / counter |
|---|---|---|
| cuerpo | Caja | Balanced starter. |
| cuerpo | Bólido | Low and light, very fast, low HP. **The Martillo passes over it.** |
| cuerpo | Tanque | High HP, heavy, slow. |
| cuerpo | Torre | Tall; roof weapons get +50 % damage. |
| cuerpo | Huevo | Round: −30 % damage from front weapons. |
| ruedas | Chicas | Starter, fast, weak push. |
| ruedas | Grandes | More push; **high, so the Pala flips it**. |
| ruedas | Orugas | Strongest push, slow, **can't be flipped**. |
| ruedas | Patas | Medium; hop over the Pala at the first contact. |
| ruedas | Monociclo | Fastest, very weak push, can be flipped. |
| frente-arriba | Sierra | Starter, fast small hits. |
| frente-arriba | Guante | Starter, hits and knocks back. |
| frente-arriba | Taladro | Big hits, **double damage against an Escudo**. |
| frente-arriba | Lanza | Long reach: hits before contact. |
| frente-arriba | Pinza | Grabs: holds the rival still about 1.5 s, small damage. |
| frente-arriba | Soplador | Pushes the rival back at a distance, no damage; combo with the spike walls. |
| frente-abajo | Pala | Flips high or light rivals on contact: they are stunned about 1.5 s and take damage. |
| frente-abajo | Escudo | Absorbs front hits until broken. |
| frente-abajo | Pinchos | Hurt whoever rams or pushes into you. |
| frente-abajo | Imán | Pulls the rival in (counters Lanza and ranged builds). |
| frente-abajo | Paragolpes | A spring: bounces the rival away toward its wall. |
| techo | Martillo | Huge and slow; misses a Bólido. |
| techo | Cohete | Ranged damage. |
| techo | Cañón | Ranged knockback balls. |
| techo | Hélice | Small constant damage when close, and makes the machine lighter. |
| atrás | Turbo | Charge at the start: a ram. |
| atrás | Caja extra | +HP, heavier. |
| atrás | Cola de pinchos | The spike walls don't hurt you. |
| atrás | Resorte | When pressed against a wall, bounces forward with a big hit. |
| atrás | Batería | The SÚPER bars fill faster. |

Each slot also has **Nada** (empty).

**Weight matters:** speed = wheels' speed − total weight penalty. Heavy builds push more and are slower. Every choice changes the stat bars shown live: Ataque, Vida, Empuje, Rapidez, Peso.

**Starting unlocked:**
- Caja and Bólido;
- Chicas;
- Sierra and Guante;
- Escudo;
- Nada everywhere.

Everything else comes from boxes.

### Simulation (shared module, deterministic per seed)

- 1-D arena from 0 to 100 with **spiked walls** at both ends: pressing against them hurts every 0.5 s. Fixed tick of 0.1 s; at most 45 s, then the higher HP ratio wins.
- Machines drive toward each other. On contact, the push difference moves both. Weapons have cooldown, damage, reach, and effects: knockback, grab, flip and stun, pull, blow.
- Front damage hits the frente parts first: a part breaks off when its HP reaches 0, and it **visibly falls off**. Then the body.
- Every event is recorded (hit, part off, flip, grab, wall, ram, SÚPER, KO) so the client animates it: sparks, damage numbers, shake, pops like "¡Lo dio vuelta!", "¡Contra los pinchos!", "¡SÚPER!".
- **The server runs every fight live at 10 ticks/s and broadcasts frames.** That covers bots, classmates and the tournament. The SÚPER inputs come from the kids while the fight runs. Clients interpolate between frames so motion is smooth.

### Bots: Liga de robots

7 opponents of increasing difficulty. Each one shows off a different strategy, and after a loss the hint names the counter:

1. Tostadora: Caja, Chicas, Sierra. Winnable with the starter build.
2. Gelatina: Escudo plus Guante.
3. Pulpo: Lanza.
4. Señora Tornillo: Orugas pusher.
5. Capitán Repollo: Pala flipper.
6. Volcán: Tanque, Martillo, Cohete.
7. Jefe **Chatarrón**: drawn bigger and hard.

Rewards:
- **Win:** a surprise box. Opening it is a big moment: the box shakes, then rays, then **3 parts to choose from**, picked by the kid whose turn it is. It also unlocks the next bot.
- **Loss:** 1 key; 2 keys give a box. The hint names a counter part and whose slot it is ("Tomi ▲ puede poner un Escudo abajo").
- Random box contents make teams end up different. Weight the offers toward parts the team doesn't have yet, so a box always has at least one new item.
- The techo slot unlocks after win 2 and atrás after win 4, each with a celebration.

### Contra la clase

- The screen lists all other teams. Each card shows a machine thumbnail, the names, the cups, and "peleando…" when busy.
- Tap → "¡Desafiar!" → both teams' ready ritual is skipped: the challenger is ready by pressing.
- The defender gets a full-screen banner, "¡Juli y Tomi te desafían!", and a 3-2-1 countdown.
- The fight plays **on both computers at once** (and in a feed on the projector). Both teams can use SÚPER.
- The defender fights with whatever build it has at that moment; the server always holds the latest config.
- Rules:
  - A team in a fight is busy.
  - After a fight, both teams are protected from new challenges for 15 s.
  - You can't challenge the same team twice in a row unless it's a **¡Revancha!**, offered to the loser for 20 s.
- Rewards: the winner gets +1 **copa**; both get +1 key toward boxes. Unlocking continues in this phase.
- Bots stay available at the bottom as "practicar".

### Torneo

- The teacher starts it from the projector: 60 s of **boxes** (pit stop) for final changes, then a single-elimination bracket of all connected teams, with byes as needed and a random seed.
- One fight at a time: big on the projector, and on every computer.
  - The two fighting teams get their SÚPER buttons.
  - Every other team sees it as spectators, with **¡Vamos!** buttons for either side. The cheers fly across the projector as drawn hearts and stars, and a cheer meter shows each side's crowd.
- Between rounds, 40 s of boxes for the teams still in. The teacher can also skip it or advance.
- The final ends with a champion celebration (confetti and the trophy).

### Premios

- A podium for the top 3 by tournament result.
- **Every team** gets a fun award computed from its stats or build, unique per team: "La más rápida", "La más pesada", "La más pinchuda", "Rey del SÚPER", "Más copas", "La que más piezas abrió", "La más elegante" and so on.

### Phases and teacher controls (`/proyector`, no password)

Phases: Llegada → Liga de robots → Contra la clase → Torneo → Premios.

- **Projector content by phase:**
  - **Llegada:** the big title, a URL hint and joined teams popping in.
  - **Liga:** a team grid with bot progress, parts unlocked and a live feed ("Juli y Tomi le ganaron a Pulpo").
  - **Contra la clase:** live fights as small thumbnails, the cups ranking and a feed.
  - **Torneo:** the bracket and the current fight huge.
  - **Premios:** the podium and the awards.
- **A small teacher toolbar on the same screen:**
  - previous and next phase;
  - a phase timer with a suggested length (Llegada 4 min, Liga 13, Clase 12, Torneo 9, Premios 2);
  - start and skip boxes;
  - remove a team;
  - **"Nueva clase"**, which resets everything after a confirm.
- Student computers follow the phase automatically.
  - A team joining late can still join in any phase.
  - In Contra la clase and the Torneo, a late team gets a few boxes to catch up.

### Sound and feel

- Web Audio synth effects: hits, saws, the box shake, the reveal, cheers, the countdown, the SÚPER, the win jingle. There is a mute toggle.
- Screen shake on big hits; sparks; parts flying off with rotation; a flipped machine shown upside down while stunned.
- `prefers-reduced-motion` is respected.

## Tasks

TDD: **off** (no project configuration). Each task runs functional checks: `node --test` and Playwright smoke scripts with `NODE_PATH=/tmp/pw/node_modules` and `executablePath:'/usr/bin/chromium'`, `--disable-gpu`. Route: delegated direct (writer trigger: many non-trivial files).

- [x] **T01 Catalog, simulation, drawing.** (done 2026-12-09; evidence in Progress)
  - Files: `public/game/parts.js` (catalog), `public/game/sim.js` (deterministic sim with live inputs) and `public/game/draw.js` (machine SVG for every part, cosmetics, mirrored, bots).
  - Tests:
    - determinism;
    - every counter in the table works;
    - the starter build beats bot 1;
    - each bot is beatable by some build reachable with ≤ the boxes expected by then;
    - the bot ladder is monotonic;
    - no fight hits the 45 s cap with the starter build vs bot 1.
  - Plus a contact-sheet HTML at `tools/sheet.html` showing every part, for visual review.
- [x] **T02 Server.** (done 2026-12-09; evidence in Progress)
  - `server.mjs`: static files, the single room state, SSE, the actions API, live fights at 10 Hz, challenges and protection, boxes and keys, phases, the tournament bracket, the awards, a JSON snapshot in `DATA_DIR`, and `GET /health`.
  - Tests with `node --test` over HTTP.
- [x] **T03 Student UI.**
  - Arrival (names), the garage, boxes, the bot ladder, the class list and challenges, the shared fight view with SÚPER, tournament spectator and cheers, awards.
  - It fits at 1366×768.
- [x] **T04 Projector and teacher UI.** All phases, the bracket and live fight view, cheers, teacher toolbar.
- [ ] **T05 E2E and polish.**
  - A Playwright script: 3 teams plus the projector through all phases, with screenshots at 1366×768 and 1920×1080, and no console errors.
  - Sound and reduced-motion pass.
- [x] **T06 Deploy.**
  - A public repo `becodeb/chatarras`, a Coolify app on `https://chatarras.becode.com.ar`, a health check, and an e2e run against production.
- [x] **T07 Demo mode.** (done 2026-12-09; evidence in Progress)
  - `DEMO=1` instance at `chatarras-demo.becode.com.ar`: `/demo` control panel (`public/demo.html`), `POST /api/demo` (`demo.mjs`, loaded lazily), fake classmates driven by a timer, `/?tab=1` per-tab identity. Without `DEMO`: `/demo` redirects, `/api/demo` is 404.
  - Route: single writer, inline.

## Acceptance

- One class room works end to end with 3+ computers and the projector. Every phase is driven from `/proyector`.
- A challenge shows the same fight live on both computers.
- At least 25 distinct parts are drawn and behave differently. The counters are verified by tests.
- The starter build beats bot 1, and losing always gives a hint and progress (keys).
- No console errors. Screens fit 1366×768 for build and fight.

## Progress

- 2026-12-09: design agreed (the teacher chose Chatarras over Carrera de fantasmas). The repo is initialized locally.
- 2026-12-09: **T01 done.**
  - Commits: `b029612` parts catalog, `0ebc5c1` sim + tests + `tools/balance.mjs`, `81e68a8` draw, `193a717` contact sheet.
  - Check: `node --test test/*.test.mjs` gives 41 tests, 41 pass, 0 fail (`test/sim.test.mjs` and `test/draw.test.mjs`).
  - Parts: 30 parts plus `nada`, 4 cosmetic slots (8, 6, 6 and 5 options), 7 bots (the boss Chatarrón is `big:true`).
  - Balance, measured with `tools/balance.mjs`:
    - Starter (`defaultConfig()`) beats bot 1 in 11.6 s and loses to bots 2 to 7.
    - The ladder is monotonic on both sides of the arena, with durations of 11.9 to 23.4 s.
    - Every bot is beatable by builds made of starter parts plus at most i+1 extra unlocked parts (techo opens at 2 wins, atrás at 4). The test finds at least 5 winning builds per bot; the full search found between 41 and 2227 per bot.
    - On 3000 random matchups the median is 12.9 s, p10 is 7.6 s, p90 is 26.2 s, and 2.7 % end at the 45 s cap (stalls decided by the HP ratio). No NaN and no machine outside the arena.
  - Contact sheet: `tools/sheet.html`; screenshots in `shots/` (git-ignored), rendered with Playwright and viewed. Fonts load from Google Fonts.
  - Notes for the next tasks: the shared modules import each other as `./parts.js?v=__V__`. The sim is fully deterministic, so the seed only jitters the first cooldowns. `MACHINE_CSS` (exported by `draw.js`) must be shipped with the page.
- 2026-12-09: **T02 done.**
  - Commits: `d76170f` server + tests + placeholder pages, then the Dockerfile and `docs/api.md`.
  - Check: `node --test test/*.test.mjs` gives 53 tests, 53 pass, 0 fail (41 from T01, 12 in `test/server.test.mjs`), twice in a row, about 44 s.
  - Server tests run the server as a child process with `FAST=1 TICK_MS=10` and cover: static MIME and traversal, join, config validation (locked part, locked slot), a bot fight with box, offer and `openBox`, loss with key and hint, SÚPER only with all bars full, a challenge where both teams get byte-identical frames, busy, protection, repeat and revenge, a full 5-team tournament ending in premios with unique awards, teacher phases, remove and reset, SSE auth, push coalescing, snapshot restart.
  - `docker build` works and `__V__` is replaced in `public/game/*.js`; the container answers `/health` and `join`.
  - Protocol: `docs/api.md`. Numbers decided: SÚPER bar 8 (6 with Batería), bot SÚPER times in the doc, late join 3 boxes, 1 box per team at each tournament pit stop, protection 15 s, revenge 20 s.
  - Risks: the tournament includes teams connected or seen in the last 2 minutes; bots can be fought again for a box in `liga` and `clase` (as the design says), so boxes can be farmed.
- 2026-12-09 15:30 UTC: automatic clock schedule (reset 13:20, llegada 13:30, liga 13:42, clase 13:57, torneo 14:05 ART; `CLASS_START`, `autoOn/autoOff`), tournament pits 45 s / 20 s, persistence test and fight-overlay watchdog, llegada tutorial carousel with schedule in the top bar. `node --test test/*.test.mjs`: 59/59; both smokes pass.
- 2026-12-09 ~13:00 ART (branch torneo-vivo): live parallel tournament (a whole round fights at once, own fight at 10 Hz, others at 5 Hz; students out of a fight see a grid of live fights, projector shows 1 / 2x2 / 3x3 / 4x4 tiles plus the bracket), challenges also in liga (Robots / Compañeros tabs), endless "Robot sorpresa N" bots after the 7th (`generateBot` in parts.js), and a 3-minute countdown to the torneo on students and projector. Tests, docs/api.md and both smokes updated.
- 2026-12-09: **T07 demo mode.** Check: `node --test test/*.test.mjs` 71/71 (8 new in `test/demo.test.mjs`: 404 and redirect with DEMO off; with DEMO on the panel, shortcuts, countdown, fakes fighting bots and classmates, SÚPER from fakes, and a 6-fake tournament ending in a champion and premios). `tools/smoke-alumno.mjs` and `tools/smoke-proyector.mjs --fast --teams=3` pass. `/demo` checked at 1280x720 with Playwright (0 console errors, two `/?tab=1` tabs get different teams, nothing in `localStorage`). Not deployed.

## Next step

T03 (student UI) and T04 (projector UI), both reading `docs/api.md` and the shared modules.

- 2026-12-09 ~11:45 ART: T03 (branch ui-alumno, smoke `tools/smoke-alumno.mjs` passing, 0 console errors) and T04 (branch ui-proyector, smoke `tools/smoke-proyector.mjs` passing for 5 and 16 teams) were built in parallel worktrees and merged to main (838071d). `node --test test/*.test.mjs`: 53/53 pass.
- 2026-12-09 ~11:50 ART: the becode VPS (coolify.becode.com.ar, 45.7.228.105) stopped answering HTTP and SSH right after the second deploy was requested, so every becode app was down. The first deploy of the placeholder had worked. Backup: the same repo is deployed on the Pi's own Coolify (app `spsidurjsns7hnwlpg9yudmk`, project EZE) at https://chatarras-pi.becode.com.ar, with a DNS-only CNAME to mastro.becode.com.ar.
- 2026-12-09 12:10 ART: https://chatarras.becode.com.ar is served from the Pi (DNS-only CNAME to mastro.becode.com.ar), because the becode VPS is still down. The production e2e (`~/.cache/chatarras-e2e/prod2.js`: projector plus 2 teams, a bot fight, a box, a class challenge seen on both screens) passed with 0 console errors, and the room was reset afterwards. T05 is partial: the local smokes cover all phases, but only that subset ran against production, and sound and real classroom devices were not checked.

## Next step

Real class at 13:30 ART. Afterwards, collect the teacher's feedback. When the VPS is back, decide whether to move the DNS back to it (see memory chatarras-project).
