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
  const MONTHS = 'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' '),
    day = ms => String(new Date(ms).getUTCDate()).padStart(2, '0') + ' ' + MONTHS[new Date(ms).getUTCMonth()],
    /* so long: 4:07 */
    hours = sec => Math.floor(sec / 3600) + ':' + String(Math.floor((sec % 3600) / 60)).padStart(2, '0');
  const wait = (say, run) => {
    DESK.pend = { say, run };
    DESK.note = '';
  };
  const none = [
    { label: '', l: 'NO ROUTE', c: 'd' },
    { label: '', l: 'TYPE AN AIRPORT, EXEC', c: 'g' },
    { label: 'OR A TIMER: 45, 1.30', l: 'MINUTES TILL LANDING, EXEC', c: 'g' },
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
            { label: 'DISTANCE', m: 'ALTERNATE', l: Math.round(r.nm) + ' NM', r: alternate() },
            {
              label: 'FUEL',
              m: 'NEXT FLIGHT',
              l: (FLY.st.fuel / 1000).toFixed(1) + ' T',
              r:
                (FLY.st.back || FLY.st.then || (FLY.st.later ? 'TIMER' : '') || (DESK.autoNext ? 'AUTO' : 'NONE')) +
                '>',
            },
          ],
        };
      },
      /* the next flight: what is typed is queued by the key beside it (EXEC would turn round there at once); nothing typed: taken back */
      key(side, i) {
        if (side !== 'R' || i !== 4 || DESK.leaf || !route()) return;
        const code = DESK.pad.trim();
        if (!code && !FLY.st.then && !FLY.st.later) return void (DESK.note = 'TYPE IT FIRST');
        const why = FLY.queue(code);
        DESK.note = why || (code ? '' : 'NEXT FLIGHT TAKEN BACK');
        if (!why) DESK.pad = '';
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
          burn = (st.togo / Math.max(250, st.gs || 0)) * (S.ff[0] + S.ff[1]) * (S.phase === 'CLIMB' ? 0.75 : 0.95),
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
                // (and how long it still takes: 2:07)
                { ...row('DEST', end), l: st.to, m: `${row('', end).m}  ${hours(Math.max(0, end.ms - st.ms) / 1000)}` },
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
    /* the checklist under way, or the next one (js/checks.js); a key ticks a thing before the crew comes to it */
    CHECK: {
      show() {
        const x = CHECK.x(),
          it = CHECK.it,
          t = TROUBLE.page;
        // (what is wrong goes before what is usual)
        if (t) {
          const next = t.steps.findIndex((_, i) => !t.done[i]);
          return {
            title: t.title,
            n: Math.ceil(t.steps.length / LEAF),
            rows: t.steps.slice(DESK.leaf * LEAF, DESK.leaf * LEAF + LEAF).map((s, k) => {
              const i = DESK.leaf * LEAF + k,
                a = t.done[i],
                c = a === 'WAS OUT' ? 'a' : a ? 'g' : i === next ? 'w' : 'd';
              return {
                label: s.cb ? s.cb.split('|')[0] + ' BREAKER' : 'DO',
                l: '<' + (s.cb ? s.cb.split('|')[1] : s.act),
                r: a || (s.cb ? 'LOOK' : '----'),
                c,
                d: c,
              };
            }),
          };
        }
        if (!route()) return { title: 'CHECKLIST', n: 1, rows: none };
        const k = it.which(x),
          L = CHECKS.LISTS[k],
          done = it.ticks(k, x),
          over = it.ready(k, x),
          next = it.now === k ? L.items.findIndex((_, i) => !done[i]) : -1;
        return {
          title: L.title + (over ? ' - DONE' : ''),
          n: 1,
          rows: L.items.map(([name, of], i) => {
            const a = done[i];
            return {
              label: of(x),
              l: '<' + name,
              r: a ? a.say : i === next ? '....' : '----',
              c: a ? (a.bad ? 'a' : 'g') : i === next ? 'w' : 'd',
              d: a ? (a.bad ? 'a' : 'g') : i === next ? 'w' : 'd',
            };
          }),
        };
      },
      key(side, i) {
        if (TROUBLE.page) {
          DESK.note = TROUBLE.tick(DESK.leaf * LEAF + i, 'you');
          return;
        }
        const x = CHECK.x(),
          out = route() && CFG.checks !== 'none' ? CHECK.it.hand(CHECK.it.which(x), i, x) : null;
        DESK.note = out ? '' : 'NOT NOW';
        if (out) CHECK.take(out);
      },
    },
    /* the circuit breakers (js/breakers.js): the systems, those with one out first; a key opens one, a key beside a breaker pulls it or
       puts it in; from a system PREV on its first leaf goes back to the list */
    CB: {
      systems() {
        const n = s => CB.all.filter(b => b.sys === s && CB.out.has(b.id)).length;
        return Object.keys(PANEL.BREAKERS.SYSTEMS)
          .map(s => [s, n(s)])
          .sort((a, b) => b[1] - a[1]);
      },
      show() {
        const v = DESK.view,
          L = v ? CB.all.filter(b => b.sys === v) : this.systems();
        return {
          title: v || 'CIRCUIT BREAKERS',
          n: Math.ceil(L.length / LEAF),
          rows: L.slice(DESK.leaf * LEAF, DESK.leaf * LEAF + LEAF).map(b =>
            v
              ? {
                  label: b.amps + ' A',
                  m: CB.tells(b.id),
                  l: '<' + b.name,
                  r: CB.out.has(b.id) ? 'OUT' : 'IN',
                  c: CB.out.has(b.id) ? 'a' : 'g',
                  d: CB.out.has(b.id) ? 'a' : 'd',
                }
              : { label: '', l: '<' + b[0], r: b[1] ? b[1] + ' OUT' : '', d: 'a' }
          ),
        };
      },
      key(side, i) {
        const v = DESK.view,
          b = (v ? CB.all.filter(b => b.sys === v) : this.systems())[DESK.leaf * LEAF + i];
        if (!b) return;
        if (v) CB.push(b.id);
        else Object.assign(DESK, { view: b[0], leaf: 0 });
      },
    },
    /* the logbook: the sums; a key beside FLIGHTS or AIRPORTS opens the list, one beside a flight that flight, one beside an
       airport writes its code where one is typed: EXEC flies there */
    BOOK: {
      show() {
        const B = BOOK.st,
          v = DESK.view,
          part = L => L.slice(DESK.leaf * LEAF, DESK.leaf * LEAF + LEAF),
          leaves = L => Math.max(1, Math.ceil(L.length / LEAF));
        if (v === 'flights') {
          const L = [...B.list].reverse();
          return {
            title: 'FLIGHTS',
            n: leaves(L),
            rows: L.length
              ? part(L).map(f => ({
                  label: `${day(f.off)} ${hhmm(f.off)}Z`,
                  m: (f.goal ? 'DIVERTED' : f.had.includes('AROUND') ? 'GO-AROUND' : '') || `${f.nm} NM`,
                  l: `<${f.from} ${f.to}`,
                  r: `${hours((f.on - f.off) / 1000)}  ${String(f.mark).padStart(3)}`,
                  d: f.mark >= 80 ? 'g' : f.mark >= 42 ? 'w' : 'a',
                }))
              : [{ label: '', l: 'NO FLIGHTS YET', c: 'd' }],
          };
        }
        if (v === 'airports') {
          const L = BOOK.airports();
          return {
            title: 'AIRPORTS',
            n: leaves(L),
            rows: part(L).map(([c, n]) => {
              const a = NAV.find(c);
              return {
                label: a ? NAV.country(a.cc).toUpperCase().slice(0, 22) : '',
                m: n > 1 ? `${n} TIMES` : '',
                l: '<' + c,
                r: a ? ATC.city(a) : '',
              };
            }),
          };
        }
        if (v === 'tech') {
          const L = TECH.rows,
            here = FLY.st.phase === 'PARK';
          return {
            title: 'TECHNICAL LOG',
            n: leaves(L),
            rows: L.length
              ? part(L).map(q => {
                  const on = q.s !== 'DONE',
                    left = q.by ? Math.max(1, Math.ceil((q.by - FLY.st.ms) / 60e3)) : 0;
                  return {
                    label: `${TECH.no(q)}  ${day(q.ms)}  ${q.way}`,
                    m: !on
                      ? q.end || 'DONE'
                      : q.s === 'INOP' && !q.by
                        ? `${q.left} FLIGHT${q.left > 1 ? 'S' : ''} MORE`
                        : '',
                    l: (on && q.k ? '<' : ' ') + q.t,
                    r: q.by ? left + ' MIN' : on ? (q.k && here ? 'MEND>' : q.s) : '',
                    c: on ? 'a' : 'd',
                    d: on ? (q.by ? 'w' : 'a') : 'd',
                  };
                })
              : [{ label: '', l: 'NOTHING HAS BROKEN YET', c: 'd' }],
          };
        }
        const f = v !== '' && B.list[v];
        if (f)
          return {
            title: `${f.from} ${f.to}`,
            n: 1,
            rows: [
              { label: 'TAKE-OFF', m: 'LANDING', l: `${day(f.off)} ${hhmm(f.off)}`, r: `${hhmm(f.on)}Z` },
              {
                label: 'IN THE AIR',
                m: 'FUEL',
                l: `${hours((f.on - f.off) / 1000)}  ${f.nm} NM`,
                r: (f.fuel / 1000).toFixed(1) + ' T',
              },
              { label: 'TOUCHDOWN', m: 'SPEED', l: `${f.fpm} FPM`, r: `${f.kt} KT` },
              { label: 'FROM THE THRESHOLD', m: 'OFF THE MIDDLE', l: `${f.u} M`, r: `${Math.abs(f.off0)} M` },
              {
                label: f.goal ? `INSTEAD OF ${f.goal}` : 'MARK',
                l: `${f.mark}  ${LOGBOOK.word(f.mark)}`.slice(0, 15),
                r: f.had.length ? (EVENTS.SHORT[f.had[f.had.length - 1]] || '').slice(0, 13) : '',
                d: 'a',
              },
            ],
          };
        const lands = new Set(Object.keys(B.ap).map(c => (NAV.find(c) || {}).cc)),
          b = B.best;
        return {
          title: 'LOGBOOK',
          n: 2,
          rows: [
            { label: 'FLIGHTS', m: 'HOURS', l: '<' + B.n, r: hours(B.sec) },
            { label: 'AIRPORTS', m: 'COUNTRIES', l: '<' + Object.keys(B.ap).length, r: String(lands.size) },
            { label: 'DISTANCE', m: 'FUEL', l: `${Math.round(B.nm)} NM`, r: `${Math.round(B.fuel / 1000)} T` },
            { label: 'GO-AROUNDS', m: 'DIVERSIONS', l: String(B.around), r: String(B.away) },
            b
              ? {
                  label: 'BEST LANDING',
                  m: 'ON THE WHOLE',
                  l: `<${b.to} ${b.fpm} FPM`,
                  r: String(Math.round(BOOK.mean())),
                }
              : { label: '', l: B.n ? 'NO LANDING MARKED YET' : 'NO LANDINGS YET', c: 'd' },
            {
              label: 'TECHNICAL LOG',
              m: 'DOES NOT WORK',
              l: '<' + B.tech.n + (B.tech.n === 1 ? ' ENTRY' : ' ENTRIES'),
              r: String(TECH.bad.length || 'NOTHING'),
              d: TECH.bad.length ? 'a' : 'g',
            },
            { label: 'FAULTS FOUND', m: 'BEFORE THE CREW DID', l: String(B.solved) },
          ].slice(DESK.leaf * LEAF, DESK.leaf * LEAF + LEAF),
        };
      },
      key(side, i) {
        const open = v => {
            DESK.view = v;
            DESK.leaf = 0;
          },
          L = BOOK.st.list,
          v = DESK.view;
        if (v === 'flights') {
          const k = L.length - 1 - (DESK.leaf * LEAF + i);
          if (k >= 0) open(k);
        } else if (v === 'airports') {
          const a = BOOK.airports()[DESK.leaf * LEAF + i];
          if (a) Object.assign(DESK, { pad: a[0], pend: null, note: '' });
        } else if (v === 'tech') {
          DESK.note = TECH.mend(TECH.rows[DESK.leaf * LEAF + i]);
        } else if (v === '' && DESK.leaf) {
          if (i === 0) open('tech');
        } else if (v === '') {
          if (i === 0 && L.length) open('flights');
          else if (i === 1) open('airports');
          else if (i === 4 && BOOK.st.best) {
            // (it may be older than the list)
            const k = L.findIndex(f => f.off === BOOK.st.best.off);
            if (k >= 0) open(k);
          }
        }
      },
    },
    SETUP: {
      /* which rows of each leaf Wallpaper Engine has as well: locked if it sets them (js/main.js `OWNER`) */
      BOTH: [[0, 1, 2, 3, 4], [0, 1, 2, 3], [0, 3], [0, 2, 3, 4], [0]],
      locked(i) {
        return OWNER.locked && this.BOTH[DESK.leaf].includes(i);
      },
      show() {
        const p = this.rows();
        if (OWNER.locked) p.title = 'SETUP (READ ONLY)';
        p.rows = p.rows.map((r, i) => (this.locked(i) ? { ...r, l: r.l.replace(/^</, ' '), c: 'd' } : r));
        return p;
      },
      rows: () => ({
        title: 'SETUP',
        n: 5,
        rows: [
          [
            { label: 'CALLSIGN', m: 'TYPE, PRESS KEY', l: '<' + CFG.call },
            {
              label: 'THE WAY AT CRUISE',
              m: 'TIME IS REAL',
              l: '<' + (CFG.pack === 1 ? 'FULL LENGTH' : CFG.pack + ' TIMES SHORTER'),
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
            {
              label: 'THINGS HAPPEN',
              m: 'NEXT FLIGHT ON',
              l: '<' + { never: 'NEVER', rare: 'RARELY', usual: 'NOW AND THEN', often: 'OFTEN' }[CFG.often],
            },
            { label: 'BOOK AND FLIGHT', m: 'FOR ANOTHER SCREEN', l: '<COPY SAVE CODE' },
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
          [
            {
              label: 'OTHER AIRCRAFT',
              m: 'BUTTON TFC ON THE MAP',
              l: '<' + { none: 'NONE', map: 'ON THE MAP', all: 'MAP AND RADIO' }[CFG.traffic],
            },
            {
              label: 'CIRCUIT BREAKERS',
              m: 'BESIDE THE PANEL TOO',
              l: '<LIST',
              r: CB.out.size ? CB.out.size + ' OUT' : 'ALL IN',
              d: CB.out.size ? 'a' : 'd',
            },
            {
              label: 'CHECKLISTS',
              m: 'THE LIST',
              l: '<' + { screen: 'ON THE SCREEN', log: 'IN THE LOG', none: 'NONE' }[CFG.checks],
              r: 'SEE>',
            },
            { label: 'MUSIC ON THE ADF', m: 'WALLPAPER ENGINE ONLY', l: '<' + (CFG.music ? 'ON' : 'OFF') },
            { label: 'NEEDLES TREMBLE TO IT', l: '<' + (CFG.bass ? 'ON' : 'OFF') },
          ],
          [
            {
              label: 'BREAKDOWNS',
              m: 'TECHNICAL LOG',
              l: '<' + (CFG.faults ? 'ON' : 'OFF'),
              r: 'SEE>',
            },
          ],
        ][DESK.leaf],
      }),
      key(side, i) {
        const other = x => (x === 'crew' ? 'hand' : 'crew');
        if (DESK.leaf === 4 && i === 0 && side === 'R')
          return void Object.assign(DESK, { page: 'BOOK', view: 'tech', leaf: 0 });
        if (this.locked(i) && !(DESK.leaf === 3 && i === 2 && side === 'R'))
          return void (DESK.note = 'SET IN WALLPAPER ENGINE');
        if (DESK.leaf === 4) {
          if (i === 0) choose('faults', !CFG.faults);
        } else if (DESK.leaf === 3) {
          if (i === 0) choose('traffic', next(['none', 'map', 'all'], CFG.traffic));
          else if (i === 1) Object.assign(DESK, { page: 'CB', leaf: 0, view: '' });
          else if (i === 2 && side === 'R') Object.assign(DESK, { page: 'CHECK', leaf: 0 });
          else if (i === 3) choose('music', !CFG.music);
          else if (i === 4) choose('bass', !CFG.bass);
          else if (i === 2) choose('checks', next(['screen', 'log', 'none'], CFG.checks));
        } else if (DESK.leaf === 2) {
          if (i === 0) choose('units', CFG.metric ? 'ft' : 'm');
          else if (i === 1) DESK.baroBy = other(DESK.baroBy);
          else if (i === 2) DESK.navBy = other(DESK.navBy);
          else if (i === 3) choose('handback', next(['5', '10', '30', '0'], String(CFG.handBack / 60)));
        } else if (DESK.leaf === 1) {
          if (i === 0) choose('autonext', !DESK.autoNext);
          else if (i === 1) choose('turnround', next(['2', '5', '10', '20', '40', '60'], String(CFG.rest / 60)));
          else if (i === 2) choose('nextspan', next(Object.keys(SPAN), CFG.span));
          else if (i === 3) choose('events', next(Object.keys(EVENTS.OFTEN), CFG.often));
          else if (i === 4)
            CARRY.copy().then(ok => {
              DESK.note = ok ? 'SAVE CODE COPIED' : 'CANNOT COPY HERE';
              DESK.cduDirty = true;
            });
        } else if (i === 0) {
          // (what is typed becomes the callsign; nothing typed: how it is done)
          if (!DESK.pad.trim()) return void (DESK.note = 'TYPE IT FIRST');
          choose('callsign', DESK.pad.trim());
          DESK.pad = '';
        } else if (i === 1) choose('timescale', next(['1', '5', '20', '60'], String(CFG.pack)));
        else if (i === 2) choose('weather', next(['climate', 'calm', 'stormy'], WEATHER.mood));
        else if (i === 3) choose('daytime', next(['sun', 'day', 'evening', 'night'], light()));
        else if (i === 4) choose('maxaway', next(['0', '2', '8', '24'], String(CFG.maxAway)));
      },
    },
  };
  /* where it would land if not there: looked for anew every half minute */
  const other = { key: '', at: -99, is: '' };
  function alternate() {
    if (other.key !== FLY.st.to || Math.abs(T - other.at) > 30) {
      other.key = FLY.st.to;
      other.at = T;
      other.is = FLY.alternate() || 'NONE';
    }
    return other.is;
  }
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
  return { ALL, SPAN, LEAF, hhmm, day };
})();
