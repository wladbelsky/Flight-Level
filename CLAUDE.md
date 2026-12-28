# Flight Level — Wallpaper Engine web wallpaper

The instrument panel of an airliner. The user types an airport's ICAO code on the cockpit's keyboard and the aeroplane flies
there by itself: push-back, taxi, take-off, real airways, approach, landing; air traffic control writes into the log.
Reply to the user in Russian; code, docs and commits stay English. Sibling projects: `../Sleeper`, `../fishy`, `../pit-wall`.

## Decisions (user, 2026-12-23)
- A mixed cockpit of the 80s–90s: round dials, a map screen, a terminal with keys. The layout is the sketch in "Layout".
- Real 3D parts seen straight on; only the panel, no windscreen. Real time, and nothing goes faster (the user, 2026-12-26: the shortened cruise of 2026-12-24 is taken out again).
- The autopilot's knobs really steer, and the route takes over again. AUTO NEXT chooses the next airport; it can be off.
- In: sun and night lighting, weather, rare events, a logbook. Sound last, in a browser only.
- **GPLv3**, so that the real airways of FlightGear's data (Robin A. Peel, GPL v2 or later, cycle 2013.10) may be used.
- **Taxiing is simulated** on invented taxiways round the real runways: seldom turns, the engines at work.

## Plan (stages) — the source of truth
**After each stage: screenshots and a report (what is done, what tests and measurements say, what is open), then STOP until
the user says go on.** A stage is committed when the user has accepted it. Remote: github.com/wladbelsky/Flight-Level;
push only on the user's word.
1. **The frame and a sample of the look** — done (accepted 2026-12-23: the warm grey-beige panel and the amber lighting stay): materials, altimeter, attitude ball, keys, day / night.
2. **The whole panel** — done (accepted 2026-12-23): every instrument and screen, presses, layouts for 16:9, 21:9, 4:3, the still layer kept as a picture.
3. **Data and routes** — done (accepted 2026-12-23): `tools/build_nav.py`, search, the route builder, a sheet of routes.
4. **Flight** — done (accepted 2026-12-23): physics, autopilot, push-back / engine start / taxi, every phase; the instruments, the map's route and the log follow it.
5. **The map** — done (accepted 2026-12-23): modes, ranges, layers (ARPT STA WPT AWY TERR; WXR with stage 8), terrain, the airfield close up, T/C and T/D, the turn's trend.
6. **Terminal and ATC** — done (accepted 2026-12-23): the terminal's pages, the controllers' speech with real frequencies, a new destination / a direct / another runway under way, AUTO NEXT, saving, time away.
7. **Controls** — done (accepted 2026-12-24): the autopilot's knobs and buttons steer (and are taken back), VOR / ILS receiver, pressure, feet or metres, minimums, the gear lever; the callsign first on SETUP (the user, 2026-12-23: configurable).
8. **Light and weather** — done (accepted 2026-12-24): `js/weather.js`, the radar on the map, the way round storms, clouds and lightning on the panel, rough air, a runway changed with the wind. The user's wishes of 2026-12-24 in it: fuelling to be seen, a longer pause before AUTO NEXT chooses (10 min, a setting) and told, WebGL 2 where WebGPU fails (a telephone).
9. **Events and logbook** — done (accepted 2026-12-24): `js/events.js`, holds, go-arounds, other airports, faults; `js/logbook.js` and its pages; how often: a setting. The user, 2026-12-24: the very first flight waits the ten minutes too; the way at cruise shorter instead of the time faster; a little natural swaying of the instruments at cruise.
10. **Release** — done (accepted 2026-12-24): no more pauses (below, "What made it stand still"), the save code, README with pictures, cover, tests of steadiness. Left to the user: Wallpaper Engine itself, the RTX 5080, a telephone, publishing.
11. **Sound in a browser** — done (accepted 2026-12-24, by ear): `js/sound.js`, a real 737 under what is synthesised. The user, 2026-12-24: open recordings, creaks and blows, the heights called out.

Second plan (the user, 2026-12-24, out of eight ideas; the rest — a map of all flights, goals in the logbook, outside light at night, another
aeroplane — are not chosen):

12. **A flight as a timer** — done (accepted 2026-12-24): so many minutes typed instead of an airport, it lands in that minute. With it a start screen
    like a radar's (the user: seen from near, its middle in the lower right corner; `#splash`, CSS alone: only transforms and opacity move, the page is busy meanwhile).
13. **Other aeroplanes** — done (accepted 2026-12-24): `js/traffic.js`; on the map as TCAS shows them (button TFC), their talk with the controllers in the log; a setting.
14. **Breakers that work** — done (accepted 2026-12-24): `js/breakers.js`: pressed, one springs out and its system is dead; now and then one trips by itself; the
    terminal's page CB (SETUP, 4th leaf) for screens on which those beside the panel are not seen.
15. **Checklists** — done (accepted 2026-12-24): `js/checks.js`: gone through by the crew before start, take-off and landing, on the terminal's
    page CHECK.
16. **Breakers the flight feels** — done (accepted 2026-12-24): no start without them on the ground, a spare way for everything in the air; the crew
    finds them, the sooner the more are out; MASTER WARNING and MASTER CAUTION.

Third plan (the user, 2026-12-24, out of nine ideas):

17. **Lists for when something is wrong** — done (accepted 2026-12-24); with it the next flight queued on RTE (type, the key beside NEXT FLIGHT): `js/trouble.js`: what to look at when a caution comes on; whoever finds the cause before the crew has it in the logbook.
18. **Music on the ADF** — done (accepted 2026-12-24) (Wallpaper Engine tells the track and the loudness): artist and title in the map's lower right corner, a line in the log, a level needle that
    swings with it; the breaker ADF 1 silences it. The needles trembling with the bass: a setting, off. (Not wanted so far: a spectrum on the map, light that breathes.)
19. **The technical log** — done (accepted 2026-12-24): BOOK → TECH LOG: what broke, on which flight, deferred or mended; mended on demand on the stand; breakdowns can be switched off in the settings.
    A paper sticker INOP on what does not work (seen and wanted by the user, 2026-12-24): matt paper by a shader, fibres, a little crumpled, no gleam; the trial that was
    accepted: `data_src/tmp/sticker/sticker.spec.js`. It must be drawn in **both** layers: LIVE hides the hands, STILL takes the glass's gleam away.

20. **Installed as an app** (the user, 2026-12-25; a browser only) — done (accepted 2026-12-25): `js/app.js`, `sw.js`, `manifest.webmanifest`, `favicon.svg` → `icons/`
    (`-g icons`); the button in the drawer; opens without a network after one visit. Not on localhost nor in tests unless `?app`.

## Layout (the sketch the user approved)
Autopilot strip on top · left: speed, attitude, altitude over turn, compass, vertical speed · right: the map · below:
engines (N1, EGT) and gear on the left, the terminal's log in the middle, its keys on the right.

## Stack
- Plain JS, `'use strict'` classic scripts sharing **global** scope, no build step. three.js r187 (`js/three.min.js`,
  WebGPURenderer + TSL, WebGL 2 behind it). Order: `data/font → data/nav → data/land → data/terrain → data/climate → sun → core → watch → navdb → route → chart → weather → air → plane → taxi → events → logbook → flight → traffic → atc → radio → kit → controls → dials → dials-fly → dials-sys → mcp → nd → cdu → panel → light → voice → sound → breakers → alarm → checks → trouble → music → techlog → desk → pages → save → transfer → properties → settings → app → main`.
- 1 unit = 1 cm of the panel; +X right, +Y up, +Z to the pilot; the main panel's face is z = 0.

| File | Contents |
|---|---|
| `js/core.js` | helpers, `CFG`, `STORE` (prefix `flightlevel.`), the quality preset (`CFG.low`) |
| `js/sun.js` | **pure** `SUN.at(ms, lat, lon)` (Sleeper's) |
| `js/data/nav.js` | **generated** by `tools/build_nav.py`: `DATA_APT`, `DATA_NAVAID`, `DATA_AWY` (2013, GPL), `DATA_VAR` |
| `js/data/land.js` | **generated** by `tools/build_land.py`: `DATA_LAND` { coast, lakes, border }: blobs of lines, thousandths of a degree |
| `js/data/terrain.js` | **generated** by `tools/build_terrain.ps1` (Docker): `DATA_TERRAIN`: the highest ground of every 0.1 degree, hundreds of feet, a grey PNG. Sharp peaks come out low (Everest 23 600 ft): for the picture, not for judging a flight |
| `js/navdb.js` | **pure** `NAV`: the globe (`dist` nm, `bearing`, `onward`, `offWay`, `turn`), `variation`, `magnetic`, `airports` (runways' `ends`), `find(code)`, `beacons`, `net` (points and segments), `nearPoints / nearAirports / nearBeacons(lat, lon, nm)` |
| `js/route.js` | **pure** `ROUTE`: `build(from, to, { windFrom, windTo, depEnd, arrEnd, level, away })`, `runway`, `level`, `approach`, `across` (A*), `pickNext` |
| `js/watch.js` | `WATCH` (Fishy's): a start that fails, a refused shader, a black picture, a lost device → the page starts again with WebGL 2 (`flightlevel.gl`, three days or till the next version) |
| `js/data/climate.js` | **generated** by `tools/build_climate.ps1` (Docker): `DATA_CLIMATE`, Köppen's class of every half degree, 0: sea |
| `js/weather.js` | **pure** `WEATHER`: `wind`, `qnh`, `sky` (rain, cloud, fog), `storms(lat, lon, nm, ms)`, `here(...)` (what the aeroplane feels), `report(airport, ms)`, `mood` |
| `js/air.js` | **pure** `AIR`: the standard atmosphere, `mach` / `ias` / `tas`; `wind` and `qnh` are the weather's |
| `js/plane.js` | **pure** `PLANE`: masses, lift, drag, thrust, N1, fuel flow, `speeds(kg)`, `fuelFor(nm, tail)` |
| `js/taxi.js` | **pure** `TAXI`: `field(apt)` (invented taxiways, always the same for an airport), `departure`, `arrival`, `along`, `lines` (for the map) |
| `js/events.js` | **pure** `EVENTS`: the dice of a flight (`plan(rnd, often, nm)`), the words and lamps of faults, `sight(sky)`: how high the runway comes into sight in fog |
| `js/logbook.js` | **pure** `LOGBOOK.create(kept)`: `add(flight)`, `airports()`, `st` (`flightlevel.book`: sums of all flights, the last 300 one by one); `mark(landing)` 0 … 100 |
| `js/flight.js` | **pure** `FLIGHT.create(o)`: `st` (plain data, all that need be kept), `S` (what is shown), `step(dt)`, `go(code)`, `events` |
| `js/chart.js` | `CHART`: `lines(kind, lat, lon, nm, draw)`, `height` / `smooth(lat, lon)` feet; `load()` before the start |
| `js/traffic.js` | **pure** `TRAFFIC.create()` → `near(lat, lon, ms, o)`: the other aeroplanes there are now, from place and time alone |
| `js/atc.js` | **pure** `ATC.create({ call, st })`: `hear(event, flight)`, `tick(flight)` → lines { ms, who, text }; stations, frequencies (the airport's own, else always the same made-up one), handovers by place |
| `js/radio.js` | **pure** `RADIO.read(mhz, course, lat, lon, ft)`: the VOR / DME / ILS heard; `ils(end)`, `best(...)` what a crew would tune |
| `js/kit.js` | `KIT`: shapes (`plate`, `turn`, `dome`, `lens`), batches (`put`, `flush`), materials `M`, the layers `STILL` / `LIVE`, `soot` (soft shadows drawn once), `LETTER` (the lettering's atlas), `knob`, screws, `U.back` (integral lighting) |
| `js/controls.js` | `DECK` (root, holes, `hits`, `find`, `still`), `KEYS`, `LAMPS`, `KNOBS` (free or with `stops`), `WINDOW` (frames, seven-segment numbers, counters, captions) |
| `js/dials.js` | `DIALS`: `casing`, `needle`, `drum`, altimeter, attitude; `dials-fly.js`: airspeed, turn, compass, vertical speed, radio altimeter, clock; `dials-sys.js`: engines, flaps, gear. Each returns `set(values)` |
| `js/mcp.js` | `MCP`: the autopilot's strip, wide and narrow |
| `js/nd.js` | `ND`: the map's module and drawing: `draw(S, D)` 5 times a second; the ground under it (`paint`: terrain, coasts, airways) a picture north up, drawn in slices (`work(ms)`) when the aeroplane has moved 60 px on, at once when a range or layer changes; `field` an airport's runways and taxiways; `room` keeps names off one another |
| `js/cdu.js` | `SCREEN.tube`, `CDU`: the terminal's screen and keyboard |
| `js/panel.js` | `PANEL`: `LAYOUT` (`wide`, `tall` under 1.52 : 1), `build` / `clear`, `show(S, D)`: S what the aeroplane does, D what is set; the breakers at the sides, lettered by systems (`BREAKERS.SYSTEMS`; the user, 2026-12-24: numbers alone said nothing) |
| `js/pages.js` | `PAGES.ALL`: the terminal's pages (`show()`, `key(side, i)`): LOG RTE DEPARR LEGS DIR PROG BOOK SETUP |
| `js/save.js` | `SAVE`: the flight kept every 10 s and on leaving (`flightlevel.flight`), taken up again checked, flown on for the time away (≤ `CFG.maxAway` h) |
| `js/transfer.js` | `CARRY`: the book and the flight as a code (`FLIGHT1-…`): copied on SETUP, put in by the drawer or the property `savecode` (loaded once) |
| `js/sound.js` | `SOUND`: what is heard in the cockpit, in a browser only: `follow` (what goes on), `watch` (what happens), `key` / `knob` / `radio` … called from js/main.js |
| `js/breakers.js` | `CB`: `press(id)` / `push(id)` ('SYSTEM\|NAME'), `dead(k)`, `apply(S)`: the state as a panel without that current shows it; `trip`, `tick` (the crew puts back) |
| `js/alarm.js` | `ALARM`: `is(S)` what is wrong now, `step`, `press`; the lamps FUEL PRESS, CABIN ALT, PITOT HEAT, ENG START |
| `js/checks.js` | `CHECKS` (pure): `LISTS`, `create(over)` → `step(dt, x)`, `hand(list, i, x)`: what happened; `CHECK`: the crew opens the page over the log and closes it |
| `js/trouble.js` | `TROUBLE`: `LISTS` (what to look at and do when something is wrong), `wrong()`, `step`, `tick(i, by)`; shown on the page CHECK before the usual lists |
| `js/music.js` | `MUSIC`: what Wallpaper Engine tells of the PC's music: `on`, `level`, `bass`; `step`, `shake(S)` |
| `js/techlog.js` | `TECH`: the technical log (in `BOOK.st.tech`): `fail(k)`, `placard(k)`, `mend(entry)`, `hear`, `tick`; `PLACARD`: the paper stickers INOP |
| `js/desk.js` | `DESK`: everything set by hand: `turn(id, d)`, `press(id)`, `type(c)` |
| `js/light.js` | `LIGHT.set({ el, rel, roll, pitch, veil })`, `flash(k, side)`: the sun through side windows, the room metal and glass mirror, the night's flood |
| `js/app.js`, `sw.js` | `APP`: the page installed as an app, on the web only; the worker keeps `?v=N` files for good, takes everything else from the network first |
| `js/main.js` | properties, renderer, `CAM`, `HAND` (pointer), `PIPE` (the two layers), `FLY` (the flight), `ATIS` (its controllers), `LOG`, `OWNER` / `choose`, `follow` (crew's settings, lamps), `shake` / `sway`, frame limit, `perfReport` |
| `js/properties.js` | **generated** from `project.json` by `tools/gen_properties.py` |
| `js/data/font.js` | **generated** by `tools/pack_font.py` |
| `assets/` | the recordings, apart from the code (the user, 2026-12-27: to tell them apart in the Workshop): `cabin.js`, `calls.js`, `voices.js`, `cities/<n>.js`; all **generated**, asked for by `SOUND.fetch` in a browser only, so **not copied into Wallpaper Engine** (README, Install, lists what is) |

## Rules
- **After changing any JS / CSS bump `?v=N`** in `index.html`. Current: `v=78`.
- Wallpaper Engine passes clicks and pointer movement only: no keys, no wheel. A knob turns by a click on its left / right half. What only goes on, off or back is a button, no knob (the clock's CHR).
- No runtime file loads (`fetch`, images, fonts): data that must be a file is a classic script. `tests/boot.spec.js` opens the page from the disk.
- **Two layers.** STILL (plates, keys, knobs, glass) is drawn into a picture kept till `DECK.still`, the light or the view
  changes; LIVE (faces, hands, lamps, screens) every frame over it. What of the still layer stands before something live needs
  a `mask` (never seen, writes depth in the live layer): `casing` and `WINDOW.frame` / `mask` bring theirs. Glass is still:
  it sets that picture's alpha to 0 and is added over what moves. Anything still that moves must set `DECK.still = true`.
  Measured 2026-12-23 on the UHD 770, low, 1920 × 1080, frames one after another, each waited for: 14.5 ms in the middle,
  18.3 at 95 %; with both layers drawn every frame 28 and 32. (Not yet as frames a second on a visible page, nor on the RTX 5080.)
  With the weather, 2026-12-24, the same way: 14.1 and 24.9; in a storm with heavy rain 13.6 and 24.1; the still layer drawn
  anew every frame 25.2 and 37.9 (hence the sun's steps on the low preset). With stage 9, the same day: 8.9 and 14.3 at cruise, the way 20 times shorter 9.0 and 14.1.
- **What made it stand still** (2026-12-24; `tests/long.spec.js`): (1) a new PMREM picture for `scene.environment` makes three.js build
  every material anew, 0.35 s: always the same target (`renderTarget`); (2) a light's `visible` changed does the same, 2 – 3 s: the sun
  only goes dark (`intensity` 0); (3) shadows drawn for the first time in a flight: drawn once in `warm`; (4) the map's ground on another
  range, 60 ms and more: the old picture made larger or smaller serves till the new one is done (`ND.under`), the first is drawn on the
  stand (`ND.ahead`), the coasts are unpacked at the start. A whole flight then had one frame of 28 ms of reckoning, none longer.
  (5) Nothing is compiled after the start (counted 2026-12-26 on both backends): `warm` draws what is hidden once as well. Only a window that
  changes to the other arrangement builds the panel anew.
- **Measuring in the app's browser pane**: covered by another window it gets one frame a second, and frames drawn back to back then show a
  spike of 40 – 90 ms once a second that is the browser's, not ours.
- **Fingers** (the user, 2026-12-24; a browser only): a pinch or the wheel makes a part larger (`CAM.k / u / v`, a crop of the picture:
  `setViewOffset`), one finger or the mouse on an empty place drags it, two taps on nothing go near and back. A finger presses
  when it is lifted, so that a drag presses nothing. Touch screens get the low preset at pixel ratio 2.
- On the low preset the view does not lean after the pointer (it would draw both layers every frame).
- **The paint's grain and large screens** (the user, 2026-12-26: at 2560 x 1440 on 32 inches it was hardly seen): over the fine crinkle a coarser one, on the
  beige paint alone (`KIT.U.coarse`, set by `CAM.resize`): none at 1920 x 1080 and on telephones, whole at 2560 x 1440, `KIT.COARSE` how strong.
- `soot()` in order from the bottom up: a raised part's soft shadow first, then what stands on it.
- `Object.assign` on a three material must not get `color: 0x…` (it replaces the Color object): use `colorNode`.
- In the Workshop since 2026-12-28: https://steamcommunity.com/sharedfiles/filedetails/?id=3865161491 (`workshopid` in project.json: keep it, or an update becomes a new item).
- New WE property: `project.json` → `PROP` in js/main.js → `python tools/gen_properties.py`. Dropdown labels ≤ 18 characters.
- **Words on the screen** (the user, 2026-12-27: SETUP explained too much and sounded odd): short, the usual aviation or settings term, a small hint at the right only where the row is
  unclear without it; the same names on SETUP, in project.json and in the README. What the controllers, we and the others say is recorded: do not reword it.
- Prettier: `tools/format.ps1`. A comment stands on its own line or at a line's end.

## Data and routes
- Bakes: `python -I tools/build_nav.py`, `python -I tools/build_land.py` (standard library; sources once into `data_src/`).
  Airports: large and medium ones with an ICAO code and a hard runway of 5900 ft or more: 3580. Airway points 30 130,
  segments 70 291, 7345 airways. The variation agrees with the model's published values; the beacons' table is older by years.
- Airways and airports come from different years: they meet by position, never by name.
- A route: A* over the network by miles, dearer where an airway is not open at the level, on a change of airway, in a
  turn; off the airways only as points of whole degrees along the great circle (`chain`), dear where there are airways on
  every side (`LAND`). 620 random pairs in tests/nav.spec.js: ×1.19 of the great circle under 300 nm, ×1.07 to 1600, ×1.04 beyond.
- Reckoned in the page on the basic PC: Almaty – Astana 5 ms, London – New York 11, Frankfurt – Singapore 21 (in Docker beside
  other tests the longest took 370).
- Pure files are tested in Node without a page: `tests/support/pure.js`.

## The flight
- A point with a mass: thrust, drag and climb share its energy (`fly`); it looks at a place ahead on the line to steer
  (`steer`); down a `profile` of heights by the miles to go. On the ground it follows a drawn way at the speed `pace` gives.
- Phases: PARK PUSH TAXI HOLD LINEUP TAKEOFF CLIMB CRUISE DESCENT APPROACH FLARE ROLLOUT TAXIIN SHUTDOWN PARK.
- `tests/flight.spec.js` flies 90 random flights (200 hours) from stand to stand and looks at 8866 runway ends' taxi ways.
  After a change of js/flight.js, plane.js, taxi.js, route.js run it on a few seeds (`$env:SEED = 7`).
- `go(code)`: on the stand and while taxiing the flight is planned anew, in the air the way goes on from here
  (`reroute`), later it is the next flight (`st.then`). `direct(i)`, `land(id)`, `legs()` serve the terminal's pages.
- Typed + EXEC flies; a page's key puts something in `DESK.pend`, EXEC does it, CLR forgets it.
- **One owner for a setting** (the user, 2026-12-24; js/main.js `OWNER`): what is on SETUP has `"condition": "here.value == true"` in project.json. `here` off: the
  panel's (STORE 'panel'), hidden in Wallpaper Engine and passed over though it sends them; on: Wallpaper Engine's, SETUP is read only. A new setting on SETUP: the
  condition, a row in `PAGES.ALL.SETUP.BOTH`. In a browser the drawer and SETUP are one.
- An address with `from` or `to` neither reads nor keeps the saved flight (tests, sheets).
- **By hand** (`hand(what, v)`, `give(what)`, state `st.ap`): heading, height (FL CH, V/S, ALT hold), speed; what is null in
  `st.ap` is flown as planned. `guard` takes them back: ground within 1500 ft ahead (`o.ground`, the page gives
  `CHART.smooth`), 33 miles before landing, fuel, `st.limit` s untouched (`CFG.handBack`). Back on the route: `rejoin`
  (a point ahead, the approach anew, or a longer way round: `stretch`), `level` (climb, cruise or descent, by the profile).
- **No knob breaks a flight** (the user, 2026-12-27; tests/hand.spec.js, 17 ways to misuse them over four flights each): `scarce()`, no more fuel than it takes to get there with the wind there is:
  every hand is taken off and refused (LOW FUEL), the wheels come in, FL CH goes round only with 4.5 t. Before, a speed held by hand, wheels hanging out or endless rounds flew on for hours with
  empty tanks. Slower than its least speed it climbs no higher and sinks to where it can (`ceil`, HEAVY "TOO HEAVY FOR FL 430", told once, 3 s after the last click); not within 1500 ft of the ground: off La Paz or Lhasa it leaves slower than that. An empty tank itself does nothing: it must not come to that.
- NAV 1 only shows (compass, map, IDENT, the landing list). Its knob holds ten minutes, two near the runway (`DESK.TUNED`), and till the runway's beam comes within reach; then the crew tunes again.
  The setting `navBy` is changed on SETUP alone (the user, 2026-12-27); changed there, what the knob was turned to is forgotten at once.
- The panel: a knob sets a window (`DESK.mine`, 45 s), its button lets it steer (`DESK.mode`), then the knob steers at once.
- `S.src` says what the compass shows (js/main.js `receive`): LNAV; VOR with the map at VOR; ILS near the runway or at APP.
  Localizers' channels are made up (`RADIO.ils`): the tables have none.
- Address: `?from=UAAA&to=UACC&seed=3&ahead=1500` (seconds flown before the first picture), `?hour=`, `?rel=`.
- Terrain is not known to the flight: beside mountains it comes down the usual profile.

## The weather
- Not a report but what is likely there on that day: a function of place and time only, the same for the flight, the map
  and the controllers; nothing of it is kept. Pressure wanders (`eddy`), the wind blows round it (`round`), rain comes where it
  is low as often as the climate says, storms are born in squares of a degree, drift, live ≤ 2.5 h.
- `S.rough`, `S.veil`, `S.wet`, `S.ice`, `S.storm` every 4 s. **Rough air shakes only what is shown** (js/main.js `shake`):
  the flown state stays smooth, so that steps of any length end alike.
- `around()` in js/flight.js, every 30 s in the air: a storm within 110 miles on the way is flown round by a point `DEVL` /
  `DEVR` (kind `round`); not under 7000 ft, not within 75 miles of landing, not while a hand steers. `runway()`: once, 60 – 120 miles out.
- Lightning borrows the night's flood lamp (`LIGHT.flash`): one light more would cost every frame.
- The radar sweeps ray by ray (`ND.radar`); rain shows only from below FL 260.
- On the low preset the sun moves in steps of a tenth of a second: each step draws the still layer.
- On the stand: `st.load` is what the tanks are filled to; `st.rest` how long before the next flight is chosen (`CFG.rest`).

## How long it takes
- Everything is in real time from the first mile to the last (the user, 2026-12-26). There was a setting that made the cruise 5, 20 or 60 times shorter: gone, do not bring it back.
- `lasts(nm)`: how long the way ahead takes (climb, cruise, way down): all arrival times come from it. It reckons with the winds of the places at the hour
  it comes there (`winds`, anew every minute; the user, 2026-12-26), with the climb its mass allows (`rising`), with the speed the cruise is made for, and with the real speeds of the way down (`falling`, `LAST`).
  Measured, 96 flights: told at the start of the cruise wrong by half a minute as a rule, 5 minutes at worst (with the wind as it is now: 27 on long ways, 113 at worst).
- **At cruise nothing stands quite still** (the user, 2026-12-24): js/main.js `sway`, only shown, each hand's movement following from another's;
  the light does not follow it on the low preset (it would draw the still layer).

## A flight as a timer (stage 12)
- `FLY.timer(min)`: chooses an airport by reckoning (`least`, `takes`), so that there is something to give and to take; `st.due` the minute. The airport
  is as far as the time takes in truth. `aim()` every 3 s: `st.trim`, what is still amiss: the ground goes by 0.8 … 1.6 times as fast in climb and descent till 13 nm out (`FINE`),
  0.87 … 1.15 at cruise (`trimmed`; on no other flight). As a rule 1.0 from an hour on; flights of 25 – 40 minutes need more. Too early: it waits on the stand.
  Nothing happens on such a flight (`st.fate`). A go-around, another airport end it (`late`, TIMEOFF).
- Measured, 125 flights of 25 – 180 minutes: half within 10 s, nine of ten within 32 s, worst 2:17; of 25 minutes ten of 24 refused with "AT LEAST … MINUTES FROM HERE", from an hour on none.
- `lasts` has truer speeds on the way down since: all arrival times gained by it.

## The other aeroplanes (stage 13)
- `TRAFFIC` like the weather: a function of place and time, nothing kept but the levels of who has been seen (`kept`). Streams along the high airways,
  thinned to what the region (big airports within 260 nm) and the hour are like; at airports one lands every 4.5 or 15 minutes on the runway
  in use, one leaves between. Our runway is left to us (`ends[].at`), whoever would come within 2.6 nm and 850 ft of us is not there.
- `TFC` in js/main.js asks once a second, for the map (`ND.others`) and for the controllers (`ATC.others`: lines `oth`, `otr`, dim). They say what that one is
  really doing, never into our own talk; `sighted` / `tell`: traffic information for us. Airlines are made up (`LINES`). `CFG.traffic` none | map | all.
- Names, amperes, systems: `PANEL.BREAKERS.SYSTEMS`. Two kinds of effect: `CB.DOES` is only shown, heard and said (`CB.dead(key)` where it shows, words in `WORDS`; tested:
  the same flight without them); `CB.CUTS` is felt by the flight: `FLY.st.cut` → `cut(key)` in js/flight.js (words in `FELT`). A key is cut when all of one of its groups are out.
- **As on a real one, and it always lands** (tests/cuts.spec.js; 107 random flights with random cuts all did): on the ground no starter, spark, fuel or flaps → it waits (`stuck`);
  in the air the engines run on; flaps by the spare drive to 15, wheels by their weight, a longer roll-out (`soft`), no cabin air → 10 000 ft or as low as the ground lets it,
  no tank pumps → 24 000 ft (`lid`: with too little fuel for that to an airport nearer by, and up again when all is well).
- The crew puts them back (`CB.search`): one alone after 8 min, n of them n² times as fast (the user: or one could pull them all); what the flight stands still for after 90 s.
- Not kept over a reload: all are in again. Terminal and keyboard are put back after a minute, all of them on the stand after a flight.
- js/alarm.js `ALARM`: what is new lights MASTER WARNING or CAUTION till it is pressed, or `HOLD` s.

## The checklists (stage 15)
- Three lists of five (a leaf of the terminal), one thing every `PACE` s. **Every answer is read off the panel** (`x()`), so what a hand has set wrong or a pulled
  breaker is said in the log and stands amber; nothing is put right, and the flight never waits. A thing not done yet (wheels, flaps, doors, fuel) is waited for.
- The page comes over the log only if nobody touched the panel for `QUIET` s and nothing is being typed; a page the crew opened is never kept (`DESK.keep`).
- After a landing broken off the landing list is gone through again (`miss`). Setting `checks`: screen | log | none.

## When something is wrong (stage 17)
- `TROUBLE.now` is the list for the worst thing there is; MASTER CAUTION pressed opens it. A step looks at a breaker (`cb`) or does a thing (`act`, the last one with
  `mend`: `FLY.mend(fault)` ends it soon). The crew starts on it after `GRACE` s. Found by a hand before that: SOLVED in the flight's `had` and the book's `solved`.
- What a hand has pulled (`CB.mine`) is no riddle: the list is there, but it counts for nothing and the crew leaves it to `CB.search`.
- A breaker that trips is not named in the log, only what is missing. A starter's trips at the push-back (BREAKER with x < 0.25).

## The technical log (stage 19)
- An instrument that dies (`TECH.GOES`, decided once a flight) goes OPEN → its list (js/trouble.js, `inop:`) → no breaker is out → INOP, a sticker, 2 … 5 flights → replaced on a stand;
  or mended there on demand (`MEND` s, the aeroplane waits). `CB._dead` holds it as if its breaker were out. Faults and tripped breakers are entries too.
- **What is dead is dead everywhere** (the user, 2026-12-26), and nothing else is: clock: no stopwatch, its ring dark, the button does nothing; radio altimeter: no heights called, the landing
  list says so, the map takes height and turn from the flight (`PANEL.show`), not from those dials. None dies on a timer.
- A dead radar or TCAS (`ND.FROM`): its button's lamp is dark and the map writes WXR FAIL / TFC FAIL in amber (the user, 2026-12-26: the lamp was lit under the sticker).
- A sticker is a mesh of the pool `PLACARD.all`, always there (far under the picture; behind the panel it showed through): its shader is compiled at the start. A new place: `spot`.
- The property `faults` off: no fault, no trip, no dying; what is broken is mended.

## The music (stage 18)
- Only Wallpaper Engine tells it (docs.wallpaperengine.io, web/audio); in a browser `MUSIC.track({ artist, title })`, `MUSIC.state({ state: 1 })`, `MUSIC.heard([128 numbers])` by hand.
  The listeners are registered as the script is read, at the end of the body, once.
- The corner is drawn with the map (`ND.station`), the needle is a mesh over it (`ND.level`): the map's picture is not made anew for every beat.
- Sound and no word of a player (no media integration): after 5 s a station with NO IDENT. A game cannot be told from music by its sound.
- The names may be in any letters: canvas fonts that write them fall back to Consolas (B612 has Latin only).

## What happens now and then
- Dice are thrown on the stand (`st.fate`), at most one fault and one trouble on arrival a flight: `usual` about every third
  flight, `rare` every tenth, `often` two of three. `luck()` lets each come in its place; `st.bad` are the faults there are
  now (`S.bad` for the lamps), `st.had` goes into the logbook. An address with `from` / `to` has none, unless `?events=usual`.
- **A hold**: laps of four corners (kind `lap`) put into the route at a point 31 – 63 miles out (none there: `D42`). They do
  not count as miles to come down in: wherever a height is reckoned take `high()` (or `low(i)`), not `st.togo`.
- **A go-around** (`goround(why)`): TRAFFIC, SHEAR, GEAR by dice; UNSTABLE; CREW (FL CH pressed on the approach); FOG: at the
  minimums (the radio altimeter's bug, `DESK.dh`) the runway must be in sight, on some 1.5 % of arrivals it is not. The round
  is flown by the usual phases CLIMB, CRUISE, APPROACH. At most two; after the second in fog, elsewhere.
- **Elsewhere** (`divert(why)`): CLOSED, ILL, FOG. Where it was going is kept in `st.back`: the next flight goes there by itself.
- The flare differs from landing to landing (`hand`): that is what the marks in the book live on; the sink is told against the runway's slope.
- Pages of BOOK: `DESK.view`. A key beside an airport of its list puts the code into the entry line (the user, 2026-12-26).
- PROG, DEST: the miles and the time still to go (the user, 2026-12-26); none once landed.

## Sound (stage 11)
- **A browser only**, never Wallpaper Engine nor the tests (`SOUND.allowed`; `?sound=1|0` is an order). It waits for the first click.
  Its three settings are no properties: the top of the drawer, kept in `flightlevel.sound`.
- **Under everything real airliners** (`assets/cabin.js`, 2 MB, generated by `tools/cabin.spec.js` from recordings in
  `data_src/audio`; asked for with the first click; `beds` mixes the loops idle / thrust / cruise / dirty), over it noise and tones that follow
  the hands. Every sound has its cause on the panel (`S`, a lamp, a hand): a new one is a row in `follow`, a comparison in `watch`, or a call.
- The first loops had people talking in them (the user heard it): `mute` takes out what stands over the even hum; measured, not heard.
- The airframe (`frame`): creaks by `strain`, blows and `rattle` by `SHAKE.k`. The user on the synthesised creaks: a child's toy, then "just
  noise". So real ones, played slower; of twelve the user kept four. One creak at a time, a blow no harder than 0.55: together they were
  far too loud. `-g sound-creaks` → each one after another.
- The tanks being filled (the user, 2026-12-24): `fuelling`, `hose`: a car's nozzle played slower, a pump under it, as long as `st.load > st.fuel`.
- The recordings came through the user's other PC (branch `sounds-freesound` of the repository, not for `main`); Freesound cannot be reached here.
- The heights are called by a recorded voice (`assets/calls.js`, 56 KB, `tools/build_calls.py`; made with a speech model, nobody's; chosen by the user on 2026-12-24,
  branch `atc-voice`) through a loudspeaker of our own (`SOUND.calls`, `speak`). 
- The controllers, we and the others are put together of pieces: `js/voice.js` (pure: which ones), `assets/voices.js` (358 of them, 1.8 MB, `tools/build_voices.py`),
  `SOUND.talk` (the radio, one after another, `free`); `ATC.lasts` lays the log out by how long a line really takes. The list to be recorded: branch `atc-voice-list`.
  A new phrase in js/atc.js needs a new piece (a test says so).
- The cities: all 3305 of the list, the controllers' voice alone (we say "destination" and the station alone), `assets/cities/<n>.js` (138 files of 24 neighbours, 17 MB
  in all, 120 KB each). `SOUND.city` asks for a file when a line that names one is laid out (`lasts`); while it is not here, or the city is none of them (new airports in the data: a test says so), the line does
  without the name. The screen has the name of the data, the voice the English one (KOLN: Cologne). More files in: `tools/build_voices.py` again.
- **The controllers speak** (a trial, the user, 2026-12-24; off till switched on in the drawer: `SOUND.set.atc`): `ATC.aloud(text)` makes a line of the log
  speakable, `SOUND.talk` says it, a station a voice; no radio effect on the voice itself, the browser's speech cannot be led through ours.
- **Recordings: look where they come from, not only at the label.** FGMEMBERS/767-300 says GPL, but its `gear.wav` is signed Microsoft
  1999 and its GPWS voice has no origin: nothing of it is used.
- `SOUND.deaf` while time away is flown, `SOUND.was = null` after it: else all that changed meanwhile would sound at once.
- Heard without ears: `tests/support/hear.js` runs it on an OfflineAudioContext (`hear`, `loud`). Mean loudness: stand -47 dB, idle -33,
  cruise -21, approach -20, take-off -13; peaks under 0.8. A flight to listen to: `-g sound` → `review/sound.wav`.

## Testing
- Sheets: after a flight has been stepped on, `VEIL.k = null; lightNow()` (else the light is the start's). The README's pictures: `-g "readme|ev-hold|ev-flameout|book-sums"`
  → `docs/screens`; the cover: `-g cover` → `review/preview.gif`, copied to `preview.gif`.
- `tests/webgpu.spec.js` runs on real WebGPU (project `webgpu`, headed under xvfb, hence `--init` in tools/test.ps1: without it
  `xvfb-run` hangs for ever); everything else on WebGL 2.
- `tools/test.ps1` (Docker, volume `flightlevel-node-modules`, port 8785); sheets: `-c tools/preview.config.js [-g name]` → `review/`.
- Preview server: launch config `flight-level`, port 8783. Other sessions test on this PC too: no Docker run while anybody measures frames.
- Speed: `perfReport(60)` in the console. Targets: UHD 770 low 30 fps, RTX 5080 high a steady 60.
