# Flight Level — Wallpaper Engine web wallpaper

The instrument panel of an airliner. The user types an airport's ICAO code on the cockpit's keyboard and the aeroplane flies
there by itself: push-back, taxi, take-off, real airways, approach, landing; air traffic control writes into the log.
Reply to the user in Russian; code, docs and commits stay English. Sibling projects: `../Sleeper`, `../fishy`, `../pit-wall`.

## Decisions (user, 2026-12-23)
- A mixed cockpit of the 80s–90s: round dials, a map screen, a terminal with keys. The layout is the sketch in "Layout".
- Real 3D parts seen straight on; only the panel, no windscreen. Real time by default, faster by a setting.
- The autopilot's knobs really steer, and the route takes over again. AUTO NEXT chooses the next airport; it can be off.
- In: sun and night lighting, weather, rare events, a logbook. Sound last, in a browser only.
- **GPLv3**, so that the real airways of FlightGear's data (Robin A. Peel, GPL v2 or later, cycle 2013.10) may be used.
- **Taxiing is simulated** on invented taxiways round the real runways: seldom turns, the engines at work.

## Plan (stages) — the source of truth
**After each stage: screenshots and a report (what is done, what tests and measurements say, what is open), then STOP until
the user says go on.** A stage is committed when the user has accepted it. No remote yet (the user makes it); push only on
the user's word.
1. **The frame and a sample of the look** — done (accepted 2026-12-23: the warm grey-beige panel and the amber lighting stay): materials, altimeter, attitude ball, keys, day / night.
2. The whole panel: every instrument and screen, presses, layouts for 16:9, 21:9, 4:3.
3. Data and routes: `tools/build_nav.py`, search, the route builder, a sheet of routes.
4. Flight: physics, autopilot, push-back / engine start / taxi, every phase.
5. The map: modes, ranges, layers, terrain, the airfield close up.
6. Terminal and ATC: ICAO entry, log, frequencies, a new destination under way, AUTO NEXT, saving, time away.
7. Controls: autopilot knobs, pressure, VOR / ILS, units, minimums.
8. Light and weather: the sun by course and time, wind, turbulence, storms on the map and the way round them.
9. Events and logbook: go-around, holding, alternate, small failures; hours, airports, landings.
10. Release: optimisation on both PCs, Wallpaper Engine, README, cover.
11. Sound in a browser.

## Layout (the sketch the user approved)
Autopilot strip on top · left: speed, attitude, altitude over turn, compass, vertical speed · right: the map · below:
engines (N1, EGT) and gear on the left, the terminal's log in the middle, its keys on the right.

## Stack
- Plain JS, `'use strict'` classic scripts sharing **global** scope, no build step. three.js r187 (`js/three.min.js`,
  WebGPURenderer + TSL, WebGL 2 behind it). Order: `data/font → sun → core → kit → dials → panel → light → properties → settings → main`.
- 1 unit = 1 cm of the panel; +X right, +Y up, +Z to the pilot; the main panel's face is z = 0.

| File | Contents |
|---|---|
| `js/core.js` | helpers, `CFG`, `STORE` (prefix `flightlevel.`), the quality preset (`CFG.low`) |
| `js/sun.js` | **pure** `SUN.at(ms, lat, lon)` (Sleeper's) |
| `js/kit.js` | `KIT`: shapes (`plate`, `turn`, `dome`, `lens`), batches (`put`, `flush`), materials `M`, `soot` (soft shadows drawn once), `LETTER` (the lettering's atlas), `knob`, screws, `U.back` (integral lighting) |
| `js/dials.js` | `DIALS`: `casing`, `needle`, `drum`, `altimeter`, `attitude`; each returns `set(values)` |
| `js/panel.js` | `PANEL`: where things stand, `KEYS`, `LAMPS`, windows, the terminal, `at(x, y)` what a click finds |
| `js/light.js` | `LIGHT.set({ el, rel })`: the sun through side windows, the room metal and glass mirror, the night's flood |
| `js/main.js` | properties, renderer, `CAM`, `HAND` (pointer), `DEMO` (stage 1's movement), frame limit, `perfReport` |
| `js/properties.js` | **generated** from `project.json` by `tools/gen_properties.py` |
| `js/data/font.js` | **generated** by `tools/pack_font.py` |

## Rules
- **After changing any JS / CSS bump `?v=N`** in `index.html`. Current: `v=1`.
- Wallpaper Engine passes clicks and pointer movement only: no keys, no wheel. A knob turns by a click on its left / right half.
- No runtime file loads (`fetch`, images, fonts): data that must be a file is a classic script. `tests/boot.spec.js` opens the page from the disk.
- `soot()` in order from the bottom up: a raised part's soft shadow first, then what stands on it.
- `Object.assign` on a three material must not get `color: 0x…` (it replaces the Color object): use `colorNode`.
- New WE property: `project.json` → `PROP` in js/main.js → `python tools/gen_properties.py`. Dropdown labels ≤ 18 characters.
- Prettier: `tools/format.ps1`. A comment stands on its own line or at a line's end.

## Testing
- `tools/test.ps1` (Docker, volume `flightlevel-node-modules`, port 8785); sheets: `-c tools/preview.config.js [-g name]` → `review/`.
- Preview server: launch config `flight-level`, port 8783. Other sessions test on this PC too: no Docker run while anybody measures frames.
- Speed: `perfReport(60)` in the console. Targets: UHD 770 low 30 fps, RTX 5080 high a steady 60.
