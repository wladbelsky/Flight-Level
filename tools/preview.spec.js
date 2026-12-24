// Review sheets (review/*.png): powershell -ExecutionPolicy Bypass -File tools/test.ps1 -c tools/preview.config.js [-g name]
const fs = require('fs'),
  path = require('path');
const { test } = require('../tests/support/harness');
const OUT = path.resolve(__dirname, '..', 'review');
fs.mkdirSync(OUT, { recursive: true });

/* `until`: the flight is flown on till this is so; `set`: what is set on the panel then */
const T = 'from=EGLL&to=LIRF&seed=4&events=usual&',
  fate = (...k) => `FLY.st.fate = ${JSON.stringify(k.map(k => ({ x: 0.5, i: 1, sec: k === 'GEAR' ? 1e9 : 120, k })))}`,
  // (as many flights as have been flown by then)
  book = `for (const c of ['LFPG', 'LEMD', 'GMMN', 'LEBL', 'LIRF', 'LGAV', 'LTFM', 'UBBB', 'UAAA', 'UACC', 'UUEE']) {
    FLY.st.often = 'often'; FLY.go(c); FLY.st.often = 'often';
    for (let i = 0; i < 40000 && !(FLY.st.phase === 'PARK' && !FLY.st.to); i++) { FLY.st.auto = false; FLY.step(1); LOG.take(); }
    FLY.st.back = null;
  }`;
const SHOTS = [
  {
    name: 'ev-hold',
    query: T + 'hour=16.4&rel=114',
    before: 'FLY.st.fate = [{ k: "HOLDING", x: 0.9, i: 0, sec: 1 }]',
    until: "FLY.st.route.pts[FLY.st.leg].kind === 'lap' && FLY.st.route.pts[FLY.st.leg - 1].kind === 'lap'",
    nd: 3,
  },
  {
    name: 'ev-goaround',
    query: T + 'hour=18.35&rel=110',
    before: fate('GEAR'),
    until: "FLY.st.miss && FLY.st.phase === 'CLIMB' && FLY.st.t > 32",
    nd: 2,
  },
  {
    name: 'ev-gear',
    query: T + 'hour=1',
    before: fate('GEAR'),
    until: "FLY.S.bad.includes('GEAR') && FLY.S.ra < 1500",
    nd: 1,
  },
  {
    name: 'ev-flameout',
    query: T + 'hour=1',
    before: fate('FLAME'),
    until: "FLY.S.bad.includes('FLAME') && FLY.st.bad[0].left < 70",
  },
  {
    name: 'ev-divert',
    query: 'from=UAAA&to=UACC&seed=4&events=usual&hour=14&rel=114',
    before: fate('CLOSED'),
    until: 'FLY.st.goal && FLY.st.ms - (window.t0 = window.t0 || FLY.st.ms) > 50e3',
    set: "DESK.press('fnLOG')",
    nd: 4,
  },
  {
    name: 'book-sums',
    query: 'from=EGLL&seed=4&events=often&hour=16.4&rel=114',
    before: book,
    set: "DESK.press('fnBOOK')",
  },
  {
    name: 'book-flights',
    query: 'from=EGLL&seed=4&events=often&hour=1',
    before: book,
    set: "DESK.press('fnBOOK'); DESK.press('lskL1')",
  },
];
for (const s of SHOTS)
  test(s.name, async ({ wp, page }) => {
    await page.setViewportSize({ width: s.w || 1920, height: s.h || 1080 });
    // (the address's own ?hour= comes after the harness's: the last one must win)
    await wp.boot({ query: s.query });
    await wp.eval(
      ([until, nd, set, before]) => {
        new Function(before)();
        const f = new Function('return ' + until);
        for (let i = 0; i < 40000 && !f(); i++) {
          FLY.step(0.5);
          LOG.take();
        }
        step(0);
        if (nd !== undefined) {
          KNOBS.to('ndrange', (DESK.ndRange = nd));
          DESK.ndSet = DESK.band;
        }
        new Function(set)();
        DESK.ndDirty = true;
        DESK.lamps();
      },
      [s.until || 'true', s.nd, s.set || '', s.before || '']
    );
    await wp.sim(s.sim || 2);
    await wp.eval(last => {
      new Function(last)();
      DECK.still = true;
      __t.render();
      __t.render();
    }, s.last || '');
    await page.screenshot({ path: path.join(OUT, s.name + '.png'), timeout: 60000 });
  });
