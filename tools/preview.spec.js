// Review sheets (review/*.png): powershell -ExecutionPolicy Bypass -File tools/test.ps1 -c tools/preview.config.js [-g name]
const fs = require('fs'),
  path = require('path');
const { test } = require('../tests/support/harness');
const OUT = path.resolve(__dirname, '..', 'review');
fs.mkdirSync(OUT, { recursive: true });

/* `until`: the flight is flown on till this is so; `set`: what is set on the panel then */
const T = 'from=EDDF&to=LEMD&seed=4&';
const SHOTS = [
  {
    name: 'wx-storms',
    query: 'from=VTBS&to=WSSS&seed=4&hour=16.4&rel=114',
    before: "WEATHER.mood = 'stormy'",
    until: "FLY.st.route.pts.some(p => p.kind === 'round') && FLY.S.storm && FLY.S.storm.nm < 38",
    nd: 5,
  },
  {
    name: 'wx-lightning',
    query: 'from=VTBS&to=WSSS&seed=4&hour=1',
    before: "WEATHER.mood = 'stormy'",
    until: "FLY.S.storm && FLY.S.storm.nm < 24 && FLY.st.phase !== 'PARK' && FLY.S.alt > 20000",
    set: "DESK.press('fnPROG'); DESK.leaf = 1",
    last: 'LIGHT.flash(0.8, 1)',
    nd: 4,
  },
  {
    name: 'wx-cloud',
    query: T + 'hour=14&rel=114',
    until: "FLY.st.phase === 'DESCENT' && FLY.S.alt < 14000",
    last: 'LIGHT.set({ el: 40, rel: 114, veil: 1 })',
  },
  {
    name: 'wx-rain',
    query: 'from=EHAM&to=EGPH&seed=4&hour=12&rel=110',
    before: 'const was = WEATHER.sky; WEATHER.sky = (a, b, c) => ({ ...was(a, b, c), rain: 0.75 })',
    until: "FLY.st.phase === 'CLIMB' && FLY.S.alt > 6000",
    sim: 9,
    nd: 3,
  },
  {
    name: 'wx-stand',
    query: 'from=EHAM&seed=4&hour=18.35&rel=110',
    set: 'FLY.st.wait = 512; for (let i = 0; i < 3; i++) { FLY.step(1); LOG.take(); }',
  },
  {
    name: 'wx-phone',
    query: 'from=EDDF&to=LEMD&seed=4&hour=16.4&rel=114&q=low',
    w: 412,
    h: 860,
    until: "FLY.st.phase === 'CRUISE'",
    last: 'CAM.zoom(2.4, 330, 380, 206, 380)',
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
