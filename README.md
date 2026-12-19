# Skyhaven Ring Run

[![make.fun](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/jmjuve/best-flight-game-20261219-1200/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/jmjuve/best-flight-game-20261219-1200/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200)

A complete, original flight game that plays offline in a desktop
browser from its own static files — no network, no build step, no
libraries. Pure canvas, hand-rolled 3D projection, synthesised sound.

You are the Skyhaven Flying Club's newest pilot. Throttle up on
runway 36, tour the valley through **ten golden rings** — over the
patchwork fields, past the market town, around the lake, under the
snow-capped peaks — then come home and **grease the landing**
before the clock runs out.

## How to play

Open `game/index.html` in Chrome (or serve `game/` with any static
server) and press **Enter**.

1. **Take off** — hold `Shift` to spool up, keep her straight, and
   rotate with `↑` at 65 knots.
2. **Thread the rings** — the next gate glows gold with a light
   beam and an edge arrow; dead-centre passes earn up to double.
3. **Land** — after ring 10, return northbound to runway 36. A
   gentle touchdown on the centreline with time in hand is worth a
   fortune. A hard arrival, a field, the lake, or a mountainside
   ends the run early.

### Controls

| Action | Keys |
| --- | --- |
| Bank / pitch | `←` `→` `↑` `↓` or `A` `D` `W` `S` — mouse steers too |
| Throttle | `Shift` up / `Ctrl` down (or `+` / `−`) |
| Boost / airbrake | `Space` / `B` |
| Rudder | `Q` / `E` |
| Pause · mute · restart | `P` · `M` · `R` |
| Difficulty (title) | `1` Cadet · `2` Pilot · `3` Ace, or click |

## Features

- **A whole valley, drawn in code** — patchwork fields with
  hedgerows and plough lines, a meandering river, a glittering
  lake, a market town with a church spire and lit windows, pine
  woods, a ring of snow-capped mountains, drifting cumulus, a
  sightseeing balloon, swallows over the shore, and a windsock that
  actually waves.
- **Chase view with a living aircraft** — banking wings with
  deflecting ailerons and flex, a lit bubble canopy (pilot, helmet
  and glowing panel inside), sunburst tail, spatted gear, blinking
  nav lights, prop-disc shimmer, exhaust haze, and her shadow
  racing over the fields below.
- **Lit glass-cockpit HUD** — compass tape, airspeed and altitude
  tapes, attitude ball with pitch ladder and bank pointer, throttle
  bar, vertical-speed readout, score with ring pips, clock, a
  north-up valley minimap with the course plotted, and a target
  arrow that always knows where the next gate (or home) is.
- **Arcade-honest flight model** — thrust against drag, speed
  bleeding in climbs, banked turns, stall with nose-drop and horn,
  ground effect on the rollout, and (on Ace) real wind gusts.
- **Complete loop** — animated title over the valley, three
  difficulties, takeoff, timed ring course with centre bonuses,
  final approach with PAPI lights and chasing runway edge lights,
  win screen with medal, rank and full score breakdown, loss
  screens for crash / field / timeout, persistent club record.
- **Synthesised sound** — puttering engine pitched by throttle,
  wind rising with airspeed, ring chimes that climb with your
  streak, touchdown thump, crash crunch, and a small fanfare.
  No audio files; `M` mutes.

## Tech notes

- `game/` is plain static files: `index.html`, `styles.css`, and
  ES modules under `game/src/` (`util`, `world`, `plane`, `render`,
  `hud`, `audio`, `main`). Nothing loads over the network.
- The renderer is a small hand-written 3D projector: camera-space
  transform, near-plane polygon clipping, painter's-algorithm
  depth sorting, distance fog. The world is seeded, so the valley
  is identical on every visit — `?seed=` reshuffles it.
- `?shot=cover|title|landing|win&seed=1` renders deterministic
  staged scenes; `shots.json` lists the four screenshots in
  `screenshots/` (first by name is the cover).
- `main.ts` (Node 22, standard library only) copies `game/` and
  `screenshots/` to `/output` (or `MAKEFUN_OUTPUT_DIR`) and writes
  `dossier.json` via `buildDossier` from the vendored
  `vendor/makefun-game.ts`, unchanged from the kit.

## License

MIT — see `LICENSE`.
