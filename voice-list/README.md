# What the controllers and the crew say

`vocabulary.json`, made from the lines of js/atc.js (some 3900 different ones out of simulated flights, all of them can be put together of these pieces).

- `pieces.<voice>`: a word or phrase -> where it stands: `mid` (something follows in the same row), `end` (before a comma or at the end of a line), or both.
- `cities`: only the controller, only `mid` (a station or "via" follows). `key`: the name of the file (spaces to `-`), `text`: as it is written, `icao`: an airport
  of it, to tell which place is meant and how it is said there; `batch`: 2 the busiest, 3 the rest. The order is the order of importance.
- "niner", "x-ray", "i l s", "q n h", "h f" as in the trial. Waypoints are spelt by the alphabet. The twenty names of airlines (nordvik ... halcyr) are invented.
