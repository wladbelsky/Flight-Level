# Credits

Flight Level is free software under the GNU General Public License, version 3 (`LICENSE.md`). It contains:

| What | Whose | Licence |
|---|---|---|
| `js/three.min.js` — three.js r187 | Three.js Authors, https://threejs.org | MIT |
| `js/data/font.js` — the fonts B612 and B612 Mono | The B612 Project Authors, https://github.com/polarsys/b612 | SIL Open Font License 1.1 (`licenses/OFL.txt`) |
| `js/data/nav.js`: the airways and their points (`DATA_AWY`) — from FlightGear's `Navaids/awy.dat` and `nav.dat`, data cycle 2013.10, changed in form only by `tools/build_nav.py` | Copyright 2013 Robin A. Peel (robin@x-plane.com); https://gitlab.com/flightgear/fgdata | GNU GPL, version 2 or any later version |
| `js/data/nav.js`: airports, runways, beacons, frequencies | OurAirports, https://ourairports.com/data/ | public domain |
| `js/data/nav.js`: the magnetic variation, computed from the World Magnetic Model 2025 | NOAA NCEI and the British Geological Survey | public domain |
| `js/data/climate.js`: the Köppen–Geiger climates 1991–2020, made coarser (half a degree) by `tools/build_climate.py` | Beck, H. E. et al., High-resolution (1 km) Köppen-Geiger maps for 1901–2099 based on constrained CMIP6 projections, Scientific Data 10, 724 (2023), https://www.gloh2o.org/koppen/ | CC BY 4.0 |
| `js/data/land.js`: coasts and lakes 1:10m, borders 1:50m | Natural Earth, https://www.naturalearthdata.com | public domain |
| `js/data/terrain.js`: the ground's heights, from the Terrain Tiles on AWS (terrarium, zoom 5) | Mapzen / Tilezen, https://github.com/tilezen/joerd; made of, among others: ArcticDEM (NSF, DigitalGlobe), Australia's 5 m DEM (© Commonwealth of Australia, Geoscience Australia, 2017), Austria's Digitales Geländemodell (© offene Daten Österreichs), Canada's CDEM (contains information licensed under the Open Government Licence – Canada), EU-DEM (produced using Copernicus data and information funded by the European Union), ETOPO1 and SRTM and GMTED2010 (U.S. NOAA, NASA, U.S. Geological Survey), INEGI (Mexico), LINZ (New Zealand), Kartverket (Norway), the Environment Agency (United Kingdom) | open data, each under its own terms: https://github.com/tilezen/joerd/blob/master/docs/attribution.md |
| `js/data/cabin.js`: a loop of the cabin on the approach, from [Boeing 737, vliegen, landen, taxiën en motoren afzetten](https://commons.wikimedia.org/wiki/File:Boeing_737,_vliegen,_landen,_taxi%C3%ABn_en_motoren_afzetten_-_SoundCloud_-_Beeld_en_Geluid.ogg) | Beeld en Geluid (the Netherlands Institute for Sound and Vision), by way of Wikimedia Commons | CC BY-SA 3.0, https://creativecommons.org/licenses/by-sa/3.0/ (the loop as well) |
| `js/data/cabin.js`: a loop of the take-off, from [005-Airplane int, takeoff to cruise.wav](https://freesound.org/people/Trashcan_Studios/sounds/616884/) | Trashcan_Studios | CC BY 4.0, https://creativecommons.org/licenses/by/4.0/ |
| `js/data/cabin.js`: the tanks being filled, from [gasoline_nozzle.wav](https://freesound.org/people/joedeshon/sounds/117419/) | joedeshon | CC BY 4.0, https://creativecommons.org/licenses/by/4.0/ |
| `js/data/cabin.js`: a loop of the cruise, from [Airliner, Jet, Interior Ambience, Idle in flight](https://freesound.org/people/Kinoton/sounds/438972/) | Kinoton | CC0 1.0 |
| `js/data/cabin.js`: a loop of the engines idling, from [Plane takeoff.wav](https://freesound.org/people/BonnyOrbit/sounds/334039/) | BonnyOrbit | CC0 1.0 |
| `js/data/cabin.js`: a loop of what rattles, from [airplane small int hum takeoff vibrate rattle](https://freesound.org/people/kyles/sounds/450588/) | kyles | CC0 1.0 |
| `js/data/cabin.js`: a creak, from [Metallic Groan](https://freesound.org/people/johnzwick45/sounds/496836/) | hinchinbrook | CC0 1.0 |
| `js/data/cabin.js`: three creaks, from [Submarine Creaking](https://soundbible.com/1625-Submarine-Creaking.html) | SoundBible | public domain |
| `js/data/calls.js`, `js/data/voices.js`, `js/data/cities/`: the heights called out, the controllers and the crew: synthetic speech, made for this wallpaper with [Ming-3.0-tts 0.5B](https://github.com/inclusionAI/Ming-3.0-tts) from a description in words; no real person's voice, no recording of real radio traffic | the model: inclusionAI | the model: MIT |

The recordings in `js/data/cabin.js` were changed: cut, faded, joined at their ends, words taken out of the loops, made equally loud, packed smaller (`tools/cabin.spec.js`).

The airways are those of 2013, the airports those of the day the file was made: **not for real navigation**.
