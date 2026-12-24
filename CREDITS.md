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

The airways are those of 2013, the airports those of the day the file was made: **not for real navigation**.
