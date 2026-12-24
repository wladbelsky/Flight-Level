'use strict';
/* The terminal's pages. A page is asked for what it shows (`show()` → { title, n: how many leaves, rows }) and told which
   key beside the screen was pressed (`key(side, i)`, side 'L' or 'R', i 0 … 4).
   Rows of a page with keys: { label, l, r, c, d, m }: a small line over a large one; l, r the words at the left and the
   right, c, d their colours, m a small word at the right of the label. The log's rows are plain lines.
   What is chosen waits in `DESK.pend` = { say, run() } till EXEC is pressed; CLR forgets it. */

const PAGES = (() => {
  const LEAF = 5;
  const hhmm = ms => {
    const d = new Date(ms);
    return String(d.getUTCHours()).padStart(2, '0') + String(d.getUTCMinutes()).padStart(2, '0');
  };
  const level = ft => (ft >= 10000 ? 'FL' + Math.round(ft / 100) : String(Math.round(ft / 10) * 10));
  const wrapped = (s, n) => {
    const out = [''];
    for (const w of s.split(' ')) {
      if (out[out.length - 1].length + 1 + w.length > n) out.push('');
      out[out.length - 1] += (out[out.length - 1] ? ' ' : '') + w;
    }
    return out;
  };
  const wait = (say, run) => {
    DESK.pend = { say, run };
    DESK.note = '';
  };
  const none = [
    { label: '', l: 'NO ROUTE', c: 'd' },
    { label: '', l: 'TYPE AN AIRPORT, EXEC', c: 'g' },
  ];
  const route = () => FLY.st.to && FLY.st.route;

  /* the points ahead; a key beside one: straight there */
  const points = title => ({
    show() {
      const L = FLY.legs();
      if (!L.length) return { title, n: 1, rows: none };
      const n = Math.ceil(L.length / LEAF);
      return {
        title,
        n,
        rows: L.slice(DESK.leaf * LEAF, DESK.leaf * LEAF + LEAF).map((p, k) => ({
          label: `${String(p.crs).padStart(3, '0')}°  ${p.via || 'DCT'}`,
          m: p.nm.toFixed(p.nm < 100 ? 1 : 0) + ' NM',
          l: p.name,
          c: DESK.leaf || k || !(FLY.S.ra > 0) ? 'g' : 'm',
          r: `${hhmm(p.ms)}  ${level(p.ft)}`,
        })),
      };
    },
    key(side, i) {
      const p = FLY.legs()[DESK.leaf * LEAF + i];
      if (p) wait(`DIRECT TO ${p.name}`, () => FLY.direct(p.i));
    },
  });

  const SPAN = { short: [70, 700], medium: [180, 1600], long: [1200, 4300], any: [70, 4300] },
    next = (list, x) => list[(list.indexOf(x) + 1) % list.length];

  const ALL = {
    LOG: {
      show() {
        const L = LOG.wrapped(),
          n = Math.max(1, Math.ceil(L.length / CDU.ROWS)),
          // (leaf 0 the newest; PREV goes back in time)
          end = L.length - DESK.leaf * CDU.ROWS;
        return { title: 'ATC LOG', n, plain: true, rows: L.slice(Math.max(0, end - CDU.ROWS), end) };
      },
    },
    RTE: {
      show() {
        const r = route();
        if (!r)
          return {
            title: 'ROUTE',
            n: 1,
            rows: [{ label: 'ORIGIN', l: FLY.st.at, r: '----', m: 'DEST', d: 'd' }, ...none.slice(1)],
          };
        const T = wrapped(r.text, 25),
          n = 1 + Math.ceil(T.length / LEAF);
        if (DESK.leaf)
          return {
            title: 'ROUTE',
            n,
            rows: T.slice((DESK.leaf - 1) * LEAF, DESK.leaf * LEAF).map(l => ({ label: '', l })),
          };
        const a = NAV.find(r.from),
          b = NAV.find(r.to);
        return {
          title: 'ROUTE',
          n,
          rows: [
            { label: 'ORIGIN', m: 'DEST', l: a.icao, r: b.icao },
            { label: ATC.city(a), m: ATC.city(b), l: 'RW' + r.dep, r: 'RW' + r.arr },
            { label: 'FLIGHT', m: 'CRUISE', l: CFG.call, r: 'FL' + r.level },
            { label: 'DISTANCE', m: 'GREAT CIRCLE', l: Math.round(r.nm) + ' NM', r: Math.round(r.gc) + ' NM' },
            {
              label: 'FUEL',
              m: 'NEXT FLIGHT',
              l: (FLY.st.fuel / 1000).toFixed(1) + ' T',
              r: FLY.st.then || (DESK.autoNext ? 'AUTO' : 'NONE'),
            },
          ],
        };
      },
    },
    /* the runways of the airport ahead: a key beside one chooses it */
    DEPARR: {
      list() {
        const r = route();
        return r ? NAV.find(r.to).ends.filter(e => e.len >= ROUTE.NEED) : [];
      },
      show() {
        const r = route();
        if (!r) return { title: 'ARRIVAL', n: 1, rows: none };
        const E = this.list(),
          b = NAV.find(r.to),
          w = AIR.wind(b.lat, b.lon, b.elev, FLY.st.ms);
        return {
          title: r.to + ' ARRIVAL',
          n: Math.ceil(E.length / LEAF),
          rows: E.slice(DESK.leaf * LEAF, DESK.leaf * LEAF + LEAF).map(e => {
            const nose = Math.round(w.kt * Math.cos((w.dir - e.brg) * DEG));
            return {
              label: `${String(Math.round(NAV.magnetic(e.brg, e.lat, e.lon)) || 360).padStart(3, '0')}°  ${RADIO.ils(e).toFixed(2)}`,
              m: nose >= 0 ? `HEADWIND ${nose}` : `TAILWIND ${-nose}`,
              l: 'ILS ' + e.id + (e.id === r.arr ? '  <SEL>' : ''),
              c: e.id === r.arr ? 'm' : 'g',
              r: Math.round(e.len * 0.3048) + ' M',
            };
          }),
        };
      },
      key(side, i) {
        const e = this.list()[DESK.leaf * LEAF + i];
        if (e) wait(`LAND ON RW${e.id}`, () => FLY.land(e.id));
      },
    },
    LEGS: points('LEGS'),
    DIR: points('DIRECT TO'),
    PROG: {
      show() {
        const L = FLY.legs();
        if (!L.length) return { title: 'PROGRESS', n: 1, rows: none };
        const S = FLY.S,
          st = FLY.st,
          end = L[L.length - 1],
          down = (FLY.marks().find(m => m[0] === 'T/D') || [])[1],
          done = st.route.nm - st.togo,
          burn = Math.max(0, (end.ms - st.ms) / 3600e3) * (S.ff[0] + S.ff[1]) * (S.phase === 'CLIMB' ? 0.75 : 0.95),
          row = (label, p) => ({
            label,
            m: p.togo.toFixed(p.togo < 100 ? 1 : 0) + ' NM',
            l: p.name,
            r: hhmm(p.ms) + 'Z',
          });
        return {
          title: 'PROGRESS',
          n: 2,
          rows: DESK.leaf
            ? wx()
            : [
                { ...row('TO', L[0]), c: 'm' },
                L[1] ? row('NEXT', L[1]) : { label: 'NEXT', l: '----', c: 'd' },
                { ...row('DEST', end), l: st.to },
                {
                  label: 'WIND',
                  m: 'TOP OF DESCENT',
                  l: `${String(S.wind[0]).padStart(3, '0')}°/${S.wind[1]}`,
                  r: down && S.ra > 0 ? Math.round(down - done) + ' NM' : '----',
                },
                {
                  label: 'FUEL',
                  m: 'AT DEST',
                  l: (st.fuel / 1000).toFixed(1) + ' T',
                  r: S.ra > 0 ? Math.max(0, (st.fuel - burn) / 1000).toFixed(1) + ' T' : '----',
                },
              ],
        };
      },
    },
    /* where it has been: the whole of it comes with stage 9 */
    BOOK: {
      show() {
        const L = [...FLY.st.seen].reverse();
        return {
          title: 'LOGBOOK',
          n: Math.max(1, Math.ceil(L.length / LEAF)),
          rows: L.length
            ? L.slice(DESK.leaf * LEAF, DESK.leaf * LEAF + LEAF).map(c => ({
                label: NAV.country(NAV.find(c).cc).toUpperCase().slice(0, 26),
                l: c,
                r: ATC.city(NAV.find(c)),
              }))
            : [{ label: '', l: 'NO LANDINGS YET', c: 'd' }],
        };
      },
    },
    SETUP: {
      show: () => ({
        title: 'SETUP',
        n: 3,
        rows: [
          [
            { label: 'CALLSIGN', m: 'TYPE, PRESS KEY', l: '<' + CFG.call },
            {
              label: 'FLIGHT SPEED',
              m: 'ABOVE FL100',
              l: '<' + (CFG.timeScale === 1 ? 'REAL TIME' : CFG.timeScale + ' TIMES'),
            },
            {
              label: 'WEATHER',
              l: '<' + { climate: 'BY CLIMATE', calm: 'ALWAYS CALM', stormy: 'MANY STORMS' }[WEATHER.mood],
            },
            { label: 'LIGHT', l: '<' + { sun: 'BY THE SUN', day: 'DAY', evening: 'EVENING', night: 'NIGHT' }[light()] },
            { label: 'FLIES WHILE CLOSED', m: 'UP TO', l: '<' + (CFG.maxAway ? CFG.maxAway + ' H' : 'NO') },
          ],
          [
            { label: 'NEXT FLIGHT BY ITSELF', l: '<' + (DESK.autoNext ? 'ON' : 'OFF') },
            { label: 'CHOSEN AFTER', m: 'ON THE STAND', l: '<' + CFG.rest / 60 + ' MIN' },
            { label: 'ITS LENGTH', l: '<' + CFG.span.toUpperCase(), r: SPAN[CFG.span].join('-') + ' NM', d: 'd' },
          ],
          [
            { label: 'HEIGHTS IN', l: '<' + (CFG.metric ? 'METRES' : 'FEET') },
            {
              label: 'ALTIMETER SET BY',
              m: 'QNH HERE',
              l: '<' + DESK.baroBy.toUpperCase(),
              r: String(Math.round(FLY.st.qnh)),
            },
            { label: 'RECEIVER TUNED BY', m: 'NAV 1', l: '<' + DESK.navBy.toUpperCase(), r: DESK.nav.toFixed(2) },
            {
              label: 'MY NUMBERS STEER FOR',
              l: '<' + (CFG.handBack ? CFG.handBack / 60 + ' MIN' : 'AS LONG AS SET'),
            },
            { label: 'MINIMUMS', m: 'KNOB ON RADIO ALT', l: DESK.dh + ' FT' },
          ],
        ][DESK.leaf],
      }),
      key(side, i) {
        const other = x => (x === 'crew' ? 'hand' : 'crew');
        if (DESK.leaf === 2) {
          if (i === 0) choose('units', CFG.metric ? 'ft' : 'm');
          else if (i === 1) DESK.baroBy = other(DESK.baroBy);
          else if (i === 2) DESK.navBy = other(DESK.navBy);
          else if (i === 3) choose('handback', next(['5', '10', '30', '0'], String(CFG.handBack / 60)));
        } else if (DESK.leaf === 1) {
          if (i === 0) choose('autonext', !DESK.autoNext);
          else if (i === 1) choose('turnround', next(['2', '5', '10', '20', '40', '60'], String(CFG.rest / 60)));
          else if (i === 2) choose('nextspan', next(Object.keys(SPAN), CFG.span));
        } else if (i === 0) {
          // (what is typed becomes the callsign; nothing typed: how it is done)
          if (!DESK.pad.trim()) return void (DESK.note = 'TYPE IT FIRST');
          choose('callsign', DESK.pad.trim());
          DESK.pad = '';
        } else if (i === 1) choose('timescale', next(['1', '5', '20', '60'], String(CFG.timeScale)));
        else if (i === 2) choose('weather', next(['climate', 'calm', 'stormy'], WEATHER.mood));
        else if (i === 3) choose('daytime', next(['sun', 'day', 'evening', 'night'], light()));
        else if (i === 4) choose('maxaway', next(['0', '2', '8', '24'], String(CFG.maxAway)));
      },
    },
  };
  /* the weather: where it goes, where it came from, here */
  function wx() {
    const st = FLY.st,
      S = FLY.S,
      at = (what, code) => {
        const a = NAV.find(code),
          r = WEATHER.report(a, st.ms),
          d = Math.round(NAV.magnetic(r.wind.dir, a.lat, a.lon)) || 360;
        return [
          { label: `${what} ${code}`, m: 'QNH ' + r.qnh, l: r.words, r: r.t + ' C' },
          { label: 'WIND', l: `${String(d).padStart(3, '0')}°/${Math.round(r.wind.kt)}` },
        ];
      },
      s = S.storm || WEATHER.storms(st.lat, st.lon, 160, st.ms)[0];
    return [
      ...at('DEST', st.to),
      ...at('FROM', st.route.from),
      s
        ? {
            label: 'NEAREST STORM',
            m: 'TOP',
            l: `${Math.round(s.nm)} NM ${String(Math.round(NAV.magnetic(NAV.bearing(st.lat, st.lon, s.lat, s.lon), st.lat, st.lon)) || 360).padStart(3, '0')}°`,
            r: 'FL' + Math.round(s.top / 1000) * 10,
            c: 'a',
          }
        : { label: 'STORMS', l: 'NONE WITHIN 160 NM' },
    ];
  }
  /* which light is held (the property `daytime`) */
  function light() {
    return { 13: 'day', 18.35: 'evening', 1: 'night' }[CFG.hour] || 'sun';
  }
  return { ALL, SPAN, LEAF, hhmm };
})();
