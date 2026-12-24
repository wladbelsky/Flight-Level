'use strict';
/* What is said on the radio, put together of recorded pieces (the user, 2026-12-24). PURE: which pieces, in which order; js/sound.js plays
   them. A line is spoken as js/atc.js `aloud` has it; at every place the longest phrase there is (js/data/voices.js) is taken. What is
   none: a city, if it is recorded (`cities`), else the line does without it; else a waypoint, by the alphabet. */
const VOICE = (() => {
  const GAP = 0.008, // s between two pieces, at a comma, between two speakers (the user, 2026-12-24: shorter than they were)
    COMMA = 0.17,
    TURN = 0.6,
    ALPHA =
      'alpha bravo charlie delta echo foxtrot golf hotel india juliett kilo lima mike november oscar papa quebec romeo sierra tango uniform victor whiskey x-ray yankee zulu'.split(
        ' '
      ),
    STATION = /^(tower|ground|approach|departure|delivery|control|center|radar|radio)$/;
  let towns = null;
  /* the cities as they are spoken → an airport of theirs */
  const town = s => {
    if (!towns) {
      towns = new Map();
      for (const a of NAV.airports) {
        const n = ATC.aloud(ATC.city(a)).toLowerCase();
        if (!towns.has(n)) towns.set(n, a.icao);
      }
    }
    return towns.get(s);
  };
  const spelt = s => [...s.toLowerCase()].filter(c => c >= 'a' && c <= 'z').map(c => ALPHA[c.charCodeAt(0) - 97]);

  /* `words`: the phrases one voice has: { phrase: { mid, end } }; `cities`: those recorded, a Set (whatever has a `has`) or nothing.
     → [{ k: the piece, end: does it end a row, city: is it one }] and `odd`: what had to be spelt */
  function rows(text, call, words, cities = null) {
    const out = [],
      odd = [];
    for (const part of ATC.aloud(text, call)
      .toLowerCase()
      .split(/[,.!?]+/)) {
      const w = part.split(' ').filter(Boolean),
        row = [];
      for (let i = 0; i < w.length;) {
        let n = Math.min(6, w.length - i);
        for (; n > 0; n--) {
          const s = w.slice(i, i + n).join(' ');
          if (Object.hasOwn(words, s)) {
            row.push({ k: s });
            break;
          }
          const icao = town(s);
          if (!icao) continue;
          const last = row.at(-1);
          if (cities && cities.has(s)) row.push({ k: s, city: true });
          // (nobody has said this name: "cleared to destination", the station alone, or the airport's code)
          else if (last && /^(re)?cleared to$/.test(last.k) && words['cleared to destination'])
            last.k = 'cleared to destination';
          else if (!STATION.test(w[i + n] || '')) row.push(...spelt(icao).map(k => ({ k })));
          break;
        }
        if (!n) {
          odd.push(w[i]);
          row.push(...spelt(w[i]).map(k => ({ k })));
          n = 1;
        }
        i += n;
      }
      if (!row.length) continue;
      row.at(-1).end = true;
      out.push(...row);
    }
    return { row: out, odd };
  }
  /* a line on the clock: `length(piece, mid | end)` s → [{ k, end, city, at }], `sec`: how long all of it is */
  function timed(row, length) {
    let at = 0;
    const list = row.map(q => {
      const p = { ...q, at };
      at += length(q) + (q.end ? COMMA : GAP);
      return p;
    });
    return { list, sec: Math.max(0, at - COMMA) };
  }
  return { rows, timed, TURN };
})();
