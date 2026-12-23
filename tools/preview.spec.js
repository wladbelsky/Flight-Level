// Review sheets (review/*.png): powershell -ExecutionPolicy Bypass -File tools/test.ps1 -c tools/preview.config.js [-g name]
const fs = require('fs'),
  path = require('path');
const { test } = require('../tests/support/harness');
const OUT = path.resolve(__dirname, '..', 'review');
fs.mkdirSync(OUT, { recursive: true });

/* `until`: the flight is flown on till this is so; `set`: what is set on the panel then */
const SHOTS = [
  {
    name: 'map-taxi',
    query: 'from=EGLL&to=LFPG&seed=4&hour=16.4&rel=114',
    until: "FLY.st.phase === 'TAXI' && FLY.st.t > 40",
  },
  {
    name: 'map-almaty',
    query: 'from=UAAA&to=UACC&seed=3&hour=18.6&rel=103',
    until: "FLY.st.phase === 'CLIMB' && FLY.S.alt > 7500",
    nd: 3,
  },
  {
    name: 'map-alps',
    query: 'from=LSGG&to=LIMC&seed=4&hour=12&rel=100',
    until: "FLY.st.phase === 'CLIMB' && FLY.S.alt > 9500",
    nd: 4,
  },
  {
    name: 'map-airways',
    query: 'from=EDDF&to=LEMD&seed=4&hour=1',
    until: "FLY.st.phase === 'CRUISE'",
    nd: 4,
    set: 'DESK.layers.AWY = true; DESK.layers.WPT = false',
  },
  {
    name: 'map-atlantic',
    query: 'from=EGLL&to=KJFK&seed=4&hour=16.4&rel=114',
    until: "FLY.st.phase === 'CRUISE' && FLY.st.togo < 1500",
    nd: 7,
  },
];
for (const s of SHOTS)
  test(s.name, async ({ wp, page }) => {
    await page.setViewportSize({ width: s.w || 1920, height: s.h || 1080 });
    // (the address's own ?hour= comes after the harness's: the last one must win)
    await wp.boot({ query: s.query });
    await wp.eval(
      ([until, nd, set]) => {
        const f = new Function('return ' + until);
        for (let i = 0; i < 40000 && !f(); i++) FLY.step(0.5);
        step(0);
        if (nd !== undefined) {
          KNOBS.to('ndrange', (DESK.ndRange = nd));
          DESK.ndSet = DESK.band;
        }
        new Function(set)();
        DESK.ndDirty = true;
        DESK.lamps();
      },
      [s.until || 'true', s.nd, s.set || '']
    );
    await wp.sim(s.sim || 2);
    await wp.eval(() => {
      DECK.still = true;
      __t.render();
      __t.render();
    });
    await page.screenshot({ path: path.join(OUT, s.name + '.png'), timeout: 60000 });
  });
