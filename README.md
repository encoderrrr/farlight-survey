# farlight-survey

[![make.fun · best-space-exploration-game-20261204-1200](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/encoderrrr/farlight-survey/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/encoderrrr/farlight-survey/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)

Entry for the [make.fun "Make the best space exploration game" bounty](https://make.fun/bounty/best-space-exploration-game-20261204-1200).

## The game

**Farlight Survey** — you captain *Meridian*, a one-ship survey charter out
of Port Vesper, with thirty days to chart the twelve worlds of the Vesper
Reach. Thrust is Newtonian: you drift until you brake, every world's gravity
bends your route, and fuel is the price of curiosity. Scan unknown worlds to
chart them for credits, land the little rover to drill ore crystals against
the surface clock, salvage derelicts and fuel caches, shelter from solar
flares behind a planet, and sell it all back at port. The far worlds pay
best — if the tank gets you home.

- **A living chart**: 12 named worlds (verdant, desert, ocean, frozen,
  volcanic, crystal, gas giant, ruin) with rings, moons and gravity wells,
  plus derelict sites, asteroid belts and a home port, all on a minimap
- **Route decisions**: click any world to plot a course with its distance and
  fuel cost; the log warns you when the tank says no
- **Discoveries that reroute you**: scans reveal ore, hazard and a find worth
  logging; anomalies pay well and bite the hull; flares force shelter
- **A landing scene**: drive the rover over the regolith, drill glowing ore
  crystals, and lift off before the surface clock runs out
- **Full HUD**: fuel, hull, ore, credits, day clock, charted count, objective,
  minimap and a captain's log of everything found
- **Synthesized sound**: thrust rumble, scan pings, discovery chimes, landing
  thuds and a quiet star-pad, all WebAudio — no audio files

## Controls

| Key | Action |
| --- | --- |
| WASD / arrows | Thrust (Newtonian drift) |
| Shift | Boost |
| Space | Brake |
| E | Scan the nearest world |
| F | Land / salvage / dock at Port Vesper |
| Mouse click | Plot a course to a world, site or waypoint |
| A / D (surface) | Drive the rover; F lifts off at the ship |
| P / M | Pause / mute |
| Enter | Launch / new charter |

## Run it

The game is static files under `game/` with no build step and no network
requests. Serve it with any static server, or:

```sh
node serve.ts          # then open http://127.0.0.1:8935/
```

Hand-in (what the grader runs): `node main.ts` copies `game/` and
`screenshots/` to the output directory and writes `dossier.json`.
Locally: `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`.

## Layout

- `game/index.html`, `game/style.css` — page shell
- `game/src/world.js` — the seeded Vesper Reach: worlds, sites, belts
- `game/src/ship.js` — Newtonian flight, gravity, fuel, the survey clock
- `game/src/discoveries.js` — scanning, landing, salvage, port economy, log
- `game/src/surface.js` — the rover landing scene
- `game/src/render.js` — canvas drawing: worlds, ship, HUD, minimap, log
- `game/src/audio.js` — synthesized WebAudio sound
- `game/src/shots.js` — frozen screenshot scenes (`?shot=cover` etc.)
- `game/src/main.js` — boot, input, game loop
- `main.ts` — hand-in program; `vendor/makefun-game.ts` — kit library
- `screenshots/` — 1280×720 renders of the game's own code

Original idea, art, names and sounds. MIT licensed.
