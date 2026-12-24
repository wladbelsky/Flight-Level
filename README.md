# Flight Level

The instrument panel of an airliner as a live wallpaper for Wallpaper Engine: dials, a map, a terminal with its keyboard.
**In the making** — it flies by itself between real airports along real airways; type an airport's code on the keys and press EXEC, on the ground or in the air; the terminal's pages show the route, the legs, the runways, a logbook, the settings. There is weather, and now and then something happens: a hold, a go-around, another airport, a fault.

**Not for real navigation.** This is entertainment.

- Look at it in a browser: `python tools/serve.py 8783`, then http://127.0.0.1:8783 (`?hour=1` the light of an hour, `?q=low|high`).
- Tests (Docker): `powershell -ExecutionPolicy Bypass -File tools/test.ps1`

Licence: GPL-3.0 (`LICENSE.md`); what is not ours is named in `CREDITS.md`.
