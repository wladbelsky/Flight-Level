# Flight Level

[![tests](https://github.com/wladbelsky/Flight-Level/actions/workflows/tests.yml/badge.svg?branch=main)](https://github.com/wladbelsky/Flight-Level/actions/workflows/tests.yml)

The instrument panel of an airliner, as a live wallpaper for [Wallpaper Engine](https://www.wallpaperengine.io/) and a page
any modern browser can open: **[get it on the Steam Workshop](https://steamcommunity.com/sharedfiles/filedetails/?id=3865161491)** or
**[look at it in the browser](https://wladbelsky.github.io/Flight-Level/)**.

![Cruise by day: the dials, the map with a storm, the controllers' log](docs/screens/1-cruise.jpg)

Type an ICAO code on the cockpit keyboard, press EXEC, and the aircraft flies there by itself in real time: it is
pushed back, starts its engines, taxies, takes off, follows real airways from beacon to beacon, talks to the controllers,
comes down the glide path, lands and taxies to its stand. Then it chooses the next airport. You look at it now and then,
or take the autopilot's knobs in your own hands.

**Not for real navigation.** This is entertainment: the airways are those of 2013, the taxiways are invented.

| | | |
|---|---|---|
| ![Night: the panel lit from behind](docs/screens/2-night.jpg) | ![The airfield close up](docs/screens/3-taxi.jpg) | ![The way round a storm](docs/screens/4-storm.jpg) |
| *By night the lettering is lit from behind; the sun stands where it really is and comes in by the side windows.* | *On the ground the map shows the runways and taxiways, and the way the tower gave.* | *Seasonal weather: the radar paints storms, the route goes round them.* |
| ![A hold over a point of the route](docs/screens/5-hold.jpg) | ![An engine out at night](docs/screens/6-fault.jpg) | ![The logbook](docs/screens/7-book.jpg) |
| *Now and then something happens: a hold, a go-around, fog at the minimums, another airport.* | *Minor failures with their lamps, and the crew dealing with them.* | *The logbook: hours, airports, and a rating for every landing.* |

## What is there
- **3580 airports** with their real runways and frequencies, 30 000 points and 7345 airways between them.
- **Flying** with a mass, thrust, drag, fuel and wind: a two-engined airliner that reaches some 6000 miles.
- **Dials**: airspeed with Mach, attitude with flight directors and ILS, altitude, turn and slip, compass, vertical speed,
  radio altitude, clock, engines, fuel, flaps, gear, lamps.
- **A map** in four modes, from 640 miles down to the airfield: coasts, borders, terrain, airways, beacons, weather radar.
- **A terminal** with pages for the route, its legs, the runways, a direct, the progress, the logbook, the settings.
- **Sound, in a browser only**: the engines by their N1, the air, the wheels on the concrete, the gear, rain, creaks and blows in
  rough air, the keys and the chimes over the hum of real airliners, the altitude callouts before landing; Wallpaper Engine stays silent. It begins with the first click; its volumes are at the top of the settings, and the
  radio voices can be switched off there.
- **Other aircraft**: along the airways and into the airports round you, on the map as TCAS shows them and on the radio; all airlines are
  made up.
- **Checklists** before the start, take-off and landing: the crew goes through them on the terminal, or you tick them first; they notice what
  you have set wrong.
- **Something wrong?** Press `MASTER CAUTION` and the terminal shows what to look at. Find the cause before the crew does, and the logbook
  remembers it.
- **A technical log**: what breaks is written down; an instrument that has died gets a paper sticker, *INOP*, and flies like that till it is repaired,
  or till you call a mechanic on the stand. Failures can be switched off.
- **Your music on the ADF**, as crews once listened to broadcast stations: artist and title in the map's corner, a needle that swings with it.
  In Wallpaper Engine only.
- **171 circuit breakers**: pull one and its instrument dies, or the engine does not start, or the cabin loses its air and down you go. As on a
  real aeroplane there is a spare way for everything, so every flight still lands; the crew puts back what you pull, the sooner the more it is.
  Beside the panel on a wide screen, on the terminal (`SETUP`, fourth leaf) on any.
- **A working autopilot**: set your own heading, altitude, vertical speed or speed, then hand control back.

## Install
- **Wallpaper Engine**: subscribe to it [on the Steam Workshop](https://steamcommunity.com/sharedfiles/filedetails/?id=3865161491) and pick
  *Flight Level* from the list.
- **Wallpaper Engine, from this repository**: put these into a folder of their own in `…/wallpaper_engine/projects/myprojects/`: `project.json`, `index.html`,
  `style.css`, `preview.gif`, `js/`, and for the licences `LICENSE.md`, `CREDITS.md`, `licenses/` (about 10 MB). The rest is not needed
  there: `assets/` holds only the recordings, and the wallpaper is silent. In PowerShell, from this folder, into `Flight Level WE` beside it:
  ```powershell
  $to = '../Flight Level WE'; New-Item -ItemType Directory -Force $to | Out-Null; Copy-Item -Recurse -Force project.json, index.html, style.css, preview.gif, js, LICENSE.md, CREDITS.md, licenses $to
  ```
- **A browser**: the [hosted page](https://wladbelsky.github.io/Flight-Level/), or `python tools/serve.py 8783` and
  http://127.0.0.1:8783. On a telephone: two fingers zoom, one drags, two taps go near and back.
- **As an app**: on the hosted page, the gear → *Install as an app* (Chrome, Edge), or the browser's own menu; on an iPhone *Share → Add to
  Home Screen*. It opens in a window of its own and, after one visit, without a network.

## How to use it
Controlled entirely by mouse: Wallpaper Engine passes no keys to a wallpaper. In a browser the keyboard and the wheel work too.

- **Fly somewhere**: the code on the keys (`UACC`), then `EXEC` — on the stand, while taxiing or in the air.
- **Use it as a timer**: type minutes instead of a code (`45`, or `1.30` for an hour and a half), `EXEC`, and it chooses a flight that
  touches down in that minute, from 25 minutes to 10 hours. The terminal's lowest line and the clock's small window count down.
- **A knob** turns by a click on its right or left half; held, it runs.
- **Steer yourself**: turn HDG, ALT, V/S or SPD, then press the button beside it. `LNAV` and `VNAV` give it back; so does time, low
  ground or little fuel. `FL CH` on the approach goes round.
- **The map**: mode on the left knob, range on the right one, layers on the buttons between.
- **AUTO NEXT** on the keyboard: whether the next airport is chosen by itself.

## Settings
In Wallpaper Engine the flight is set on the panel itself (`SETUP`); switch on *Override panel settings* and those settings appear in
its own window instead, and `SETUP` only shows them. Graphics, night lighting and the taskbar margin are always there.

| Property | What it does |
|---|---|
| Choose next airport automatically · Wait on stand · Flight length | whether, when and how far the next flight goes |
| Fly on while closed | how much of the time the wallpaper was off is flown when it comes back |
| Callsign | what the controllers call you |
| Weather · Time of day | seasonal, calm or stormy · real, or always day, evening, night |
| Events | holds, go-arounds, diversions, failures: off, rare, normal, frequent |
| Traffic | off, on the map only, or on the radio as well |
| Checklists | on screen, in the log only, or off |
| Failures | off: nothing ever breaks |
| Show music on the ADF · Needles react to bass | your music in the map's corner · the needles tremble with it |
| Autopilot override | how long your own numbers are flown before the route takes over again |
| Altitude units | feet or metres |
| Night panel lighting, % · View follows the pointer · Taskbar margin, px | the picture |
| Graphics quality | auto, low (integrated graphics, 30 fps), high |
| Load save code | see below |

In a browser the same settings are behind the gear at the bottom right; most are on the terminal's SETUP page as well.
The address takes `?q=low|high`, `?from=UAAA&to=UACC` (a flight that is not kept), `?hour=1` (the light of an hour), `?sound=0`.

## Saves
The flight and the logbook are kept in the browser's storage. To carry them to another screen: SETUP, second leaf,
*COPY SAVE CODE*; then paste the code into the property *Load save code* (or the browser's settings). It replaces what was there.

## How fast it runs
Measured on Intel UHD Graphics 770 at 1920 × 1080, low preset: 9 ms a frame at cruise, 95 % of frames within 15 ms, against
a limit of 33. To measure yourself: *Settings → General → CEF
devtools port* in Wallpaper Engine, open that port in Chrome and type `perfReport(60)`.

## For developers
`CLAUDE.md` is the map: the plan, the files in their load order, the rules. Plain scripts, no build step; three.js r187
(WebGPU, WebGL 2 behind it) lies in `js/`. Tests: `powershell -ExecutionPolicy Bypass -File tools/test.ps1` (Playwright in Docker);
GitHub runs the same on every push.

## Licence
GPL-3.0 (`LICENSE.md`), which the airways of FlightGear's data (Robin A. Peel) ask for. Whose the rest is: `CREDITS.md`.
