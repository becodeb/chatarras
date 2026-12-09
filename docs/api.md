# Choque de Chatarras: server protocol

Everything the student UI (`/`) and the projector/teacher UI (`/proyector`) need to talk to `server.mjs`.
One single class room, state in memory (optional JSON snapshot in `DATA_DIR`). Game rules live in the shared modules
`public/game/parts.js` (catalog, `BOTS`, `SLOT_UNLOCK_WINS`) and `public/game/sim.js`; this file only covers the wire.

- Transport: Server-Sent Events for pushes (`GET /events`), JSON `POST /api/<action>` for actions.
- All times are milliseconds since the epoch (`Date.now()` on the server) unless a name says `Ms` (a duration).
  Clients compute `offset = serverNow - Date.now()` from the `serverNow` of the latest `state` / `hello`.
- Sides: in a fight `a` is the left machine (it faces right) and `b` the right machine. In a classmate fight `a` is the challenger.
- User-facing strings coming from the server (`message`, `hint.text`, awards, feed) are Spanish (Argentina).
- Environment: `PORT` (default 3000), `DATA_DIR` (snapshot dir), `FAST=1` (tests: countdown 60 ms, tick 5 ms, pit stops 300/200 ms,
  protection 400 ms, revenge 4 s), `TICK_MS` (overrides the fight tick), `DEMO=1` (demo instance, see "Demo mode").

## Static files

| Path | Serves |
|---|---|
| `/` | `public/index.html` (student UI) |
| `/proyector`, `/proyector/` | `public/proyector.html` |
| `/health` | `ok` (text) |
| anything else | the file under `public/`, query string ignored (`/game/sim.js?v=123`) |

`Cache-Control: no-cache` on files. MIME: `.html`, `.js` and `.mjs` (`text/javascript`), `.css`, `.json`, `.svg`, images, fonts, audio.
Path traversal gives 404.

## Identity

- `join` returns `{teamId, token}`. Keep both in `localStorage`. The token authenticates every team action and the team SSE.
- The projector and the teacher have no authentication.
- If the server was reset or the team removed, team calls return `401 bad_token` and the team SSE gets a `removed` event: go back to the join screen.

### Kids

A team has 1 to 3 kids, in the order typed. Kid `index` 0, 1, 2 are always:

| index | color | shape | key | hex |
|---|---|---|---|---|
| 0 | `rojo` | `circulo` | `A` | `#E5484D` |
| 1 | `azul` | `triangulo` | `L` | `#3E7BFA` |
| 2 | `verde` | `cuadrado` | `B` | `#30A46C` |

A kid object is `{index, name, color, shape, key, hex}` (private state adds `bar`).

### Slot owners

`me.owners` maps every slot and cosmetic to the kid index that owns it (social rule: the server never enforces it).

- 1 kid: kid 0 owns everything.
- 2 kids: kid 0: `cuerpo, frenteArriba, techo, pintura, antena`; kid 1: `ruedas, frenteAbajo, atras, calcomania, piloto`.
- 3 kids: kid 0: `cuerpo, frenteArriba, pintura`; kid 1: `ruedas, frenteAbajo, calcomania`; kid 2: `techo, atras, antena, piloto`.

## Errors

Every failed `POST` answers a non-2xx status with

```json
{ "ok": false, "error": "part_locked", "message": "Todavía no tenés esa pieza." }
```

`error` is a stable code, `message` is Spanish for kids and safe to show. Success is `200` with `{"ok": true, ...}`.
Malformed JSON gives `400 bad_json`; bodies over 20 KB `413 too_big`; unknown action `404 bad_action`; non-POST `405 bad_method`.
Team actions with a missing or wrong token give `401 bad_token`.

## SSE: `GET /events`

- Team: `/events?team=<teamId>&token=<token>` (401 JSON `bad_token` if wrong).
- Projector: `/events?role=proyector`.
- Frames are `event: <name>\ndata: <json>\n\n`. A `: ka` comment every 15 s keeps the connection alive. `retry: 2000` is sent first.
- `EventSource` reconnects by itself. On every (re)connect the server sends `hello`, a full `state`, and a `fightStart` (with `resume: true`)
  for each fight in progress that the client may watch. Frames then continue.

### `hello`

```json
{ "role": "team", "teamId": "t3", "serverNow": 1796820000000 }
```
For the projector `role` is `"proyector"` and `teamId` is `null`.

### `state`

Pushed after any change, at most about 5 per second, and skipped when it would be identical to the previous push. Always a full snapshot.
Common fields (both roles):

```json
{
  "serverNow": 1796820000000,
  "role": "team",
  "phase": "liga",
  "phaseStartedAt": 1796819900000,
  "phaseEndsAt": 1796820680000,
  "phases": [ {"id":"llegada","name":"Llegada","seconds":240}, {"id":"liga","name":"Liga de robots","seconds":780},
              {"id":"clase","name":"Contra la clase","seconds":720}, {"id":"torneo","name":"Torneo","seconds":540},
              {"id":"premios","name":"Premios","seconds":120} ],
  "tournament": null,
  "awards": null,
  "podium": null,
  "teams": []
}
```

- `phase`: `llegada | liga | clase | torneo | premios`. `phaseEndsAt` is the suggested end (timer on the projector); nothing happens when it passes.
- `awards` and `podium` are non-null only in `premios` (see below).
- `tournament` is null until the `torneo` phase starts (see below).
- `teams` is the list of **public cards**. For a team it holds the other teams, for the projector all teams (projector cards are richer).

**Public card** (`teams[]` for a team):

```json
{
  "id": "t2", "name": "Juli y Tomi", "names": ["Juli", "Tomi"],
  "kids": [ {"index":0,"name":"Juli","color":"rojo","shape":"circulo","key":"A","hex":"#E5484D"}, {"index":1,"name":"Tomi","color":"azul","shape":"triangulo","key":"L","hex":"#3E7BFA"} ],
  "look": {"pintura":"rosa","calcomania":"rayo","antena":"antena","piloto":"contento"},
  "cfg": {"cuerpo":"caja","ruedas":"chicas","frenteArriba":"sierra","frenteAbajo":"escudo","techo":"nada","atras":"nada"},
  "copas": 1, "busy": false, "protected": false, "protectedUntil": 0, "botsBeaten": 2
}
```
`busy` is true while the team is in any fight. `protected` and `protectedUntil` (15 s after a classmate fight): the boolean may be stale
between pushes, so compare `protectedUntil` with the server clock when it matters (the server also pushes when protection ends).

**Projector card** = public card plus
`keys, boxes, unlockedCount, unlockedSlots {techo,atras}, connected, fightId, stats` (the counters listed under Awards).

**Projector state** adds `feed` and `fights`:

```json
"feed": [ {"id": 12, "at": 1796819990000, "kind": "bot", "text": "Juli y Tomi le ganaron a Pulpo", "teams": ["t2"]} ],
"fights": [ {"fightId": 7, "kind": "clase", "phase": "live", "a": {"teamId":"t2","bot":null,"name":"Juli y Tomi"}, "b": {"teamId":"t3","bot":null,"name":"Cata"}} ]
```
`feed` has the last 40 entries, oldest first. `kind`: `join | phase | bot | clase | torneo | unlock | box | info`. `fights[].phase`: `countdown | live`.

**Team state** adds `me` (private):

```json
"me": {
  "id": "t2", "name": "Juli y Tomi", "names": ["Juli","Tomi"],
  "kids": [ {"index":0,"name":"Juli","color":"rojo","shape":"circulo","key":"A","hex":"#E5484D","bar":0}, {"index":1,"...":"...","bar":0} ],
  "owners": {"cuerpo":0,"frenteArriba":0,"techo":0,"pintura":0,"antena":0,"ruedas":1,"frenteAbajo":1,"atras":1,"calcomania":1,"piloto":1},
  "cfg": {"cuerpo":"caja","ruedas":"chicas","frenteArriba":"sierra","frenteAbajo":"escudo","techo":"nada","atras":"nada"},
  "look": {"pintura":"rosa","calcomania":"rayo","antena":"antena","piloto":"contento"},
  "unlocked": ["caja","bolido","chicas","sierra","guante","escudo","nada"],
  "unlockedSlots": {"techo": false, "atras": false},
  "botsBeaten": 0,
  "keys": 1,
  "boxes": 1,
  "offer": { "parts": ["taladro","pala","caja"], "turn": 0, "kid": {"index":0,"name":"Juli","color":"rojo","shape":"circulo","key":"A","hex":"#E5484D"} },
  "boxTurn": 0,
  "copas": 0,
  "revenge": { "target": "t3", "name": "Cata", "endsAt": 1796820020000 },
  "fightId": null,
  "busy": false,
  "protectedUntil": 0,
  "blocked": { "t3": "busy", "t4": "protected", "t5": "repeat" },
  "super": { "need": 8, "bars": [0, 0], "max": 2 },
  "stats": { "...": "counters" }
}
```

- `unlocked`: part ids the team owns (includes `nada`). Parts of a slot with `unlockedSlots[slot] === false` can be owned but not equipped.
  A slot opens when `botsBeaten >= SLOT_UNLOCK_WINS[slot]` (`techo` 2, `atras` 4).
- `botsBeaten` (0..7) is also the index of the next bot to unlock: bot `i` can be fought when `i <= botsBeaten` (and `i < 7`).
- `boxes`: pending boxes. `offer` is non-null whenever `boxes > 0`: 3 distinct part ids and the kid whose turn it is (`turn`, a kid index).
  The offer is stable until `openBox` (reconnects see the same offer). `boxTurn` is the kid index that will open the next box.
- `keys`: 0 or 1 (a second key becomes a box immediately).
- `revenge`: null or an offer valid until `endsAt`; the target may be challenged even while protected or repeated.
- `blocked`: for every other team that cannot be challenged right now, the reason: `busy | protected | repeat`. A team missing from the map can
  be challenged (when the phase is `clase`). The revenge target is never `protected` or `repeat`.
- `super.bars`: each kid's current bar (0..need), `need` is 8 (6 with `bateria` equipped when the fight started), `max` 2 SÚPERs per fight.

### `fightStart`

Sent when a fight is created (before the countdown) to: both teams, the projector, and in tournament fights every connected client.
Also sent on (re)connect with `resume: true` and the remaining `countdownMs`.

```json
{
  "fightId": 7,
  "kind": "clase",
  "countdownMs": 3000,
  "challengedBy": { "teamId": "t2", "name": "Juli y Tomi", "names": ["Juli","Tomi"] },
  "resume": false,
  "a": { "teamId": "t2", "bot": null, "name": "Juli y Tomi", "names": ["Juli","Tomi"],
         "kids": [ {"index":0,"name":"Juli","color":"rojo","shape":"circulo","key":"A","hex":"#E5484D"} ],
         "cfg": {"cuerpo":"caja","ruedas":"chicas","frenteArriba":"sierra","frenteAbajo":"escudo","techo":"nada","atras":"nada"},
         "look": {"pintura":"rosa","calcomania":"rayo","antena":"antena","piloto":"contento"},
         "superNeed": 8, "len": 22, "hpMax": 56 },
  "b": { "teamId": null, "bot": 0, "name": "Tostadora", "names": ["Tostadora"], "kids": [], "cfg": {"...":"..."},
         "look": {"...":"...", "big": false}, "big": false, "superNeed": 0, "len": 22, "hpMax": 34 }
}
```

- `kind`: `bot | clase | torneo`. For bots `b.bot` is the bot index and `teamId` is null (`kids: []`, `big` true for the boss).
  Indexes 0..6 are the fixed `BOTS`; index `7 + k` is the endless "Robot sorpresa k+1" (see `fightBot`); its `cfg` is generated by `generateBot(teamId, k+1)` in `parts.js`.
- Audience: a fight's own teams always; every team for `torneo` fights (spectator grid); the projector for `clase` and `torneo` fights
  (bot fights never reach the projector, only the feed).
- Several `torneo` fights run at the same time. Tell them apart by `fightId`; a client that is a side of one of them shows it full screen
  and shows all the others in a grid.
- `challengedBy` is non-null **only in the copy sent to the challenged team** (show "¡Juli y Tomi te desafían!"). It is null for everyone else.
- `cfg` and `look` are the snapshot used for this fight (later `config` calls do not change it).
- `len` (body length) and `hpMax` (body plus front parts) are constant and are not repeated in frames.
- The fight goes live `countdownMs` after the event arrives (3000 ms in production); frames start then. Show 3-2-1 locally.
  The initial positions are `x = 20` for `a` and `x = 80` for `b`.

### `frame`

10 per second while the fight is live. Same audience as `fightStart`; both teams of a classmate fight receive byte-identical frames.
Bandwidth: the fight's own teams get every frame (10 Hz). Everyone else (other teams, the projector when more than one fight is live) gets
every 2nd frame (5 Hz) plus the last one; with a single live fight the projector still gets all of them. `bars` and `crowd` ride in every frame.

```json
{
  "fightId": 7, "n": 31, "t": 3.1,
  "a": { "x": 34.2, "hp": 52.1, "body": 34, "broken": [], "parts": {"frenteArriba": 8, "frenteAbajo": 22},
         "flipped": false, "grabbed": false, "superOn": false, "supers": 0, "boost": false, "atWall": false },
  "b": { "x": 61.7, "hp": 40, "body": 28, "broken": ["frenteArriba"], "parts": {"frenteArriba": 0}, "flipped": false, "grabbed": false,
         "superOn": true, "supers": 1, "boost": false, "atWall": false },
  "events": [ {"type": "hit", "who": "a", "target": "b", "dmg": 2, "slot": "frenteArriba", "partId": "sierra", "part": "frenteArriba"} ],
  "bars": { "a": [3, 0], "b": null },
  "crowd": { "a": 4, "b": 9 }
}
```

- `n` is the tick number (`t = n / 10` seconds). Interpolate `x` between frames (100 ms apart).
- `hp` is the total health pool (body plus front parts) for the health bar, `hpMax` comes from `fightStart`. `body` is the body only.
  `parts` holds the remaining health of each front part; `broken` lists slots whose part fell off.
- `flipped` (upside down, stunned), `grabbed`, `superOn` (SÚPER active about 2 s), `supers` (SÚPERs used), `boost` (turbo/lunge), `atWall` (pressed on a spiked wall).
- `events` are the sim events of this tick (see `public/game/sim.js`): `hit {who,target,dmg,slot,partId,part,thorn?}`, `off {who,target,slot,partId}`
  (a part falls), `super {who,n}`, `flip`, `grab`, `hop` (Patas jumped the Pala), `miss` (Martillo vs Bólido), `bump` (Paragolpes), `pull` (Imán), `blow` (Soplador),
  `bounce`, `ram {who,target,dmg,kind}` (`turbo`, `super` or `spring`), `wall {target,dmg}`, `ko {who,target}`.
- `bars` holds each side's SÚPER bars per kid (0..need), null for a bot. Reset to 0 when a SÚPER fires.
- `crowd` appears only in tournament fights: cheers received so far by each side.
- The last frame has `a.hp <= 0` or `b.hp <= 0` for a KO, or `t >= 45` for a time-out; `fightEnd` follows immediately.

### `fightEnd`

```json
{
  "fightId": 7, "kind": "clase", "winner": "a", "reason": "ko", "seconds": 14.2,
  "a": {"teamId": "t2", "bot": null, "name": "Juli y Tomi"},
  "b": {"teamId": "t3", "bot": null, "name": "Cata"},
  "rewards": {
    "a": {"box": 0, "key": 1, "copa": 1, "botUnlocked": false, "newSlots": [], "keys": 1, "boxes": 0},
    "b": {"box": 1, "key": 1, "copa": 0, "botUnlocked": false, "newSlots": [], "keys": 0, "boxes": 1}
  },
  "hint": { "side": "b", "slot": "frenteAbajo", "partId": "escudo", "text": "Poné un Escudo abajo: frena los golpes.",
            "kid": {"index": 1, "name": "Tomi", "color": "azul", "shape": "triangulo", "key": "L", "hex": "#3E7BFA"} }
}
```

- `reason`: `ko` or `time` (higher health ratio wins at 45 s).
- `rewards[side]` is null for a bot or a removed team. `box` and `key` are what this fight added (`box` already includes a key pair turning into a box;
  beating a new bot gives 1 box; re-beating an old bot gives 1 key). `botUnlocked` is true when this win opened the next bot (`botsBeaten` grew). `newSlots` lists slots that just opened
  (`techo`, `atras`): celebrate. `keys`/`boxes` are the team totals after the fight. Tournament fights give all zeros.
- `hint` is for the loser (null when a bot lost, for the winner, and in tournament fights): `side` is the losing side, `slot` the counter part's slot,
  `kid` the owner of that slot (use it to write "Tomi puede ..."). The server prefers a counter the team can already use.
- Rewards and counters are applied before the event; the next `state` has the new totals. After `fightEnd` the teams are free.

### `cheer` (projector only)

```json
{ "fightId": 12, "side": "b", "teamId": "t4", "name": "Ana y Beto" }
```

### `removed` (team only)

`{ "reason": "removed" | "reset" }`. The server closes the stream right after: forget the token and show the join screen.

## Actions: `POST /api/<action>`

Body is a JSON object. Team actions need `"token"`. Every success reply starts with `"ok": true`.

### `join`

Request `{ "names": ["Juli", "Tomi"] }`. 1 to 3 strings; each is trimmed, control characters and `<>` removed, cut to 14 characters; empty ones are dropped.
Reply `{ "ok": true, "teamId": "t2", "token": "9f3a..." }`.
Errors: `400 bad_names` (not an array, more than 3 entries, or no usable name), `409 room_full` (60 teams).
Allowed in every phase. A team that joins during `clase` or `torneo` starts with 3 boxes. New teams get a random paint color and the starter build.

### `config`

Request `{ "token": "...", "cfg": {...}?, "look": {...}? }`. Both parts are optional and **partial**: slots/cosmetics you omit keep their value.
`cfg` keys: `cuerpo, ruedas, frenteArriba, frenteAbajo, techo, atras`. `look` keys: `pintura, calcomania, antena, piloto`.
Reply `{ "ok": true, "cfg": {...full...}, "look": {...full...} }`. Allowed any time (a running fight keeps its snapshot).
Errors: `400 bad_config` (unknown part or part in the wrong slot, `cuerpo`/`ruedas` cannot be `nada`), `403 part_locked` (not unlocked yet),
`403 slot_locked` (a locked slot, `techo`/`atras`, must be `nada`), `400 bad_look`.

### `fightBot`

Request `{ "token": "...", "bot": 0 }`. Only in phases `liga` and `clase`. Reply `{ "ok": true, "fightId": 7 }`; the team then receives `fightStart` (kind `bot`).
Errors: `409 wrong_phase`, `400 bad_bot` (not an integer 0..5000), `403 bot_locked` (`bot > botsBeaten`), `409 busy_self`.
The ladder never ends: after the 7 fixed bots (`botsBeaten` 7) the next bot is index 7, "Robot sorpresa 1", a build generated from the team id
and N (`generateBot`): valid parts only, more filled slots, a heavier body, extra HP and earlier scripted SÚPER as N grows. Beating it gives a box and
`botsBeaten + 1`, so `botsBeaten` is unbounded.
Rewards: beating bot `botsBeaten` for the first time gives a box and raises `botsBeaten`; re-beating an old bot gives a key. A loss gives a key (2 keys make a box) and a hint.

### `challenge`

Request `{ "token": "...", "target": "t3" }`. Only in phases `liga` and `clase` (same rules in both). Reply `{ "ok": true, "fightId": 7, "revenge": false }`.
Both teams start the fight at once (no ready step on the server); the target gets `fightStart` with `challengedBy`.
Errors: `409 wrong_phase`, `404 no_team`, `400 self`, `409 busy_self`, `409 busy_target`, `409 protected` (the target fought less than 15 s ago),
`409 repeat` (you fought this team last; not allowed twice in a row).
A revenge (see `me.revenge`) skips `protected` and `repeat`. A fight that was a revenge never offers another revenge.
Rewards: the winner gets +1 copa; both teams get +1 key. The loser gets a hint and a 20 s revenge offer. Both are then protected for 15 s.

### `super`

Request `{ "token": "...", "kid": 0 }`: one key or button press of kid `kid` (0 to 2). Reply:

```json
{ "ok": true, "counted": true, "ignored": null, "bar": 5, "need": 8, "fired": false }
```

- A press counts only while the team's fight is live. Otherwise `counted: false` and `ignored` is `no_fight`, `countdown`, `max` (2 SÚPERs already used) or
  `rate` (more than about 15 presses per second per kid). These are not errors, just drop them.
- `bar` is the kid's bar after the press (0..need); pressing past full does nothing.
- `fired: true` means every kid's bar is full: the machine fires a SÚPER on the next tick (a `super` event in the frames) and all bars reset.
  If the machine is stunned or already in a SÚPER, the bars stay full until it can fire.
- Error: `400 bad_kid`.

### `openBox`

Request `{ "token": "...", "partId": "taladro" }`: the kid whose turn it is picks one of the 3 offered parts.
Reply `{ "ok": true, "partId": "taladro", "isNew": true, "boxes": 0, "offer": null }` (`offer` is the next offer when more boxes are pending).
Errors: `409 no_box`, `400 bad_part` (not one of the 3). The part is added to `unlocked`; `boxTurn` moves to the next kid.
Offers always include at least one part the team does not have yet while any is left, and favor parts of already open slots.

### `cheer`

Request `{ "token": "...", "side": "a", "fightId": 12 }` (`a` or `b`). Only while the tournament fight `fightId` is in countdown or live, from a team that is not fighting.
`fightId` may be omitted only when exactly one tournament fight is live; otherwise the reply is `409 no_fight`.
Reply `{ "ok": true, "counted": true }` (`counted: false` when over the rate limit of about 8 per second). The projector gets a `cheer` event
and the frames carry the `crowd` meter. Errors: `400 bad_side`, `409 no_fight`, `409 in_fight`.

### `teacher` (no authentication)

Request `{ "action": "...", ... }`. Reply `{ "ok": true, "phase": "liga" }`.

| action | extra fields | effect |
|---|---|---|
| `phase` | `phase` | go to `llegada, liga, clase, torneo` or `premios`. Error `400 bad_phase`. |
| `next`, `prev` | | neighbour phase (no-op at the ends) |
| `startBoxes` | | tournament only: start a pit stop now (resets the timer; between fights; not while a fight runs: `409 fight_running`) |
| `skipBoxes` | | tournament only: end the current pit stop now |
| `remove` | `teamId` | removes a team (its stream gets `removed`). `404 no_team` |
| `autoOn`, `autoOff` | | turn the clock schedule on or off (default on; persisted) |
| `reset` | | new class: every team, fight, bracket and the feed are cleared and the phase goes back to `llegada` |

Other errors: `400 bad_action`, `409 wrong_phase` (`startBoxes` / `skipBoxes` outside `torneo`).
Changing phase never stops a running fight. Going back from `torneo` before it ends discards the bracket.

### `GET /api/state?team=<id>&token=<token>` or `?role=proyector`

Returns the same object as the `state` event (plus `serverNow`), for debugging and first paint. 401 on a bad token.

## Class schedule

State carries `schedule: { auto, next: { phase, at } | null, start, startLabel }`. Wall clock is America/Argentina/Buenos_Aires
(fixed UTC-3). `CLASS_START` (default `13:30`, `HH:MM[:SS]`) anchors the plan: -10 min automatic reset (only if no reset happened
since), 0 `llegada`, +12 `liga`, +27 `clase`, +35 `torneo`; `premios` follows the tournament end. Boundaries are edge-triggered
and fire once: a manual phase change sticks until the next boundary, a running tournament is never cut, applied boundaries are
persisted (a restart never re-fires them) and a server started mid-class does not jump or reset. While `auto`, `phaseEndsAt`
is the next boundary. Test hooks: `CLASS_SCALE` (shrinks offsets), `NOW_OFFSET_MS`, `CLASS_AUTO=0` (starts with auto off).

## Phases

`llegada` (join, build), `liga` (bots, boxes), `clase` (challenges, bots as practice), `torneo`, `premios`.
Bot fights work in `liga` and `clase`. Boxes can be opened and builds changed in every phase.
The suggested lengths in `state.phases` only feed `phaseEndsAt`.

## Tournament

Entering `torneo` creates the tournament and each team gets 1 box for the first pit stop (60 s). When it ends (or `skipBoxes`)
the bracket is built from the teams that are connected (or were seen in the last 2 minutes), shuffled; byes go to the first seeds.
All the fights of a round run **at the same time** (up to 16 in round 0 with 32 slots). The round ends when every match has a winner; then a pit stop with 1 more box for each team still in, then the next round.
After the final the state is `done`, and about 8 s later the server moves to `premios`.
A match whose team was removed is won by the other team. A team busy in a classmate fight delays its match until it is free.

```json
"tournament": {
  "id": 1,
  "state": "fighting",
  "round": 0,
  "rounds": [ [ {"a": "t1", "b": null, "winner": "t1", "bye": true, "fightId": null},
                {"a": "t2", "b": "t3", "winner": null, "bye": false, "fightId": 12} ], [ "..." ] ],
  "pitEndsAt": 1796820000000,
  "current": [ { "round": 0, "idx": 1, "fightId": 12 }, { "round": 0, "idx": 2, "fightId": 13 } ],
  "champion": null, "finalist": null, "semifinalists": [],
  "labels": { "t1": "Ana", "t2": "Juli y Tomi", "t3": "Cata" }
}
```

- `state`: `pit` (boxes, `pitEndsAt` is when it ends), `fighting` (`current` lists every running match), `gap` (no fight running, e.g. waiting for a busy team), `done`.
- `rounds[r][i]`: `a`/`b` team ids (`b` null for a bye), `winner` (null until played), `bye`, `forfeit?`, `fightId`.
  Round `r+1` match `i` is fed by the winners of matches `2i` and `2i+1` of round `r`. `round` is the index of the round being played.
- `labels` has the team names at the time the bracket was built (valid even if a team is later removed).
- `champion`, `finalist` and `semifinalists` (losers of the semifinals, byes excluded) are set when `state` is `done`.

## Awards and podium (phase `premios`)

```json
"awards": [ {"teamId": "t1", "title": "Los más rápidos", "reason": "Su máquina corre más que todas."}, "..." ],
"podium": { "source": "torneo", "champion": "t4", "finalist": "t2", "semifinalists": ["t1", "t3"] }
```

One entry per team, titles are unique. They are computed from the counters and the build when `premios` starts. `podium.source` is `copas` when
the tournament did not finish (ranked by copas, then wins; only `champion`, `finalist` and one semifinalist).

Counters in `stats` (private state and projector cards): `fights, wins, losses, botWins, claseWins, torneoWins, supers, boxesOpened,
partsUnlocked, challengesSent, cheers, lookChanges, dealt, taken, flips, grabs`.

## Gameplay numbers decided on the server

- SÚPER bar: 8 presses (6 with Batería), at most 2 SÚPERs per fight, rate limit about 15 presses per second per kid.
- Bot SÚPER times in seconds of fight time: Tostadora, Gelatina, Pulpo none; Señora Tornillo 12; Capitán Repollo 10; Volcán 8 and 20; Chatarrón 6 and 16.
- Late join (during `clase` or `torneo`): 3 boxes. Tournament pit stops: 1 box per team.
- Protection after a classmate fight: 15 s. Revenge: 20 s. Cheers: about 8 per second per team.
- Persistence: with `DATA_DIR`, `state.json` is written (atomically) at most once a second after changes, every 5 s while dirty, and on SIGTERM.
  Teams, phase, tournament, awards and feed are restored on boot; running fights are not (an interrupted tournament match is replayed).

## Countdown before the torneo

Clients show a countdown in the last 3 minutes before the `torneo`: it ends at `schedule.next.at` when `schedule.next.phase` is `torneo`,
otherwise at `phaseEndsAt` while the phase is `clase`. Students see a banner "¡El torneo empieza en 2:59! Terminen su máquina"; the projector
shows the same number big. When the phase becomes `torneo` students get "¡Empieza el torneo! Miren su pantalla".

## Demo mode

A second deploy (`https://chatarras-demo.becode.com.ar`) runs the same binary with `DEMO=1` and `CLASS_AUTO=0` so the teacher can try every
mechanic quickly. Everything is gated behind `DEMO=1`; the real class never loads `demo.mjs`.

- `GET /demo`: with `DEMO=1` serves `public/demo.html` (control panel); without it answers `302` to `https://chatarras-demo.becode.com.ar/demo`
  (`/demo/` and `/demo.html` too).
- Student page `/?tab=1` keeps its session in `sessionStorage` instead of `localStorage`, so every such tab is a different team.
- Without `DEMO`, `/api/demo` answers `404 bad_action` for any method and no fake team can exist.

### `POST /api/demo` `{ "op": "...", ... }` (also `GET /api/demo` for `status`)

Every reply is `{ ok: true, demo: true, phase, real, fakes, cap: 25, fights: [{id, kind, phase}], tournament, next, teams: [{id, name, fake, lastSeen}] }`
plus op-specific `added`, `removed` or `team`. Unknown op: `400 bad_op`.

| op | fields | effect |
|---|---|---|
| `status` | | the summary only |
| `fakes` | `n` (1..24) | adds up to `n` fake teams while the room holds fewer than 25 teams (`409 room_full` when already full) |
| `clearFakes` | | removes every fake team |
| `boxes`, `keys` | `teamId?`, `n` | adds boxes (default 5, max 20) or keys (default 10) to the team, default the most recently active real team (`404 no_team` if none) |
| `unlockAll` | `teamId?` | every part unlocked and `botsBeaten >= 7`, so "Robot sorpresa" shows |
| `phase` | `phase` | same as the teacher `phase` action |
| `torneoIn` | `seconds` (default 180) | goes to `clase` and sets `schedule.next = {phase:'torneo', at}` and `phaseEndsAt` so the countdown shows; the torneo starts at `at` unless the phase is changed first |
| `torneoNow` | | starts the torneo and skips its first pit stop (restarts it from `clase` if it was done) |
| `reset` | | like the teacher `reset` (clears real and fake teams) |

### Fake teams

Team objects with `fake: true` (persisted in the snapshot; the timer resumes on boot when any exist). They have 1 to 3 Argentine first names,
a random look, 0 to 4 bots beaten and some extra unlocked parts, and a random valid config. They count as connected, so the tournament includes them.
A server-side timer (every 2.5 to 5.5 s, jittered) drives them through the normal actions: open pending boxes, and in `liga` / `clase` re-arm their config,
fight bots (`fightBot`) or challenge a free real or fake team (`challenge`, so busy / protection / repeat rules apply). While any of their fights is live they press every kid's
SÚPER key at a random moment (through the `super` action, so the 8-press bars and the 2-SÚPER limit apply).
