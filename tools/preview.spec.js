// Review sheets (review/*.png): powershell -ExecutionPolicy Bypass -File tools/test.ps1 -c tools/preview.config.js [-g name]
const fs = require('fs'),
  path = require('path');
const { test } = require('../tests/support/harness');
const OUT = path.resolve(__dirname, '..', 'review');
fs.mkdirSync(OUT, { recursive: true });

/* `until`: the flight is flown on till this is so */
const FROM = 'from=UAAA&to=UACC&seed=3&';
const SHOTS = [
  { name: 'push', query: FROM + 'hour=16.4&rel=114', until: "FLY.st.phase === 'PUSH' && FLY.st.t > 45", nd: 0 },
  { name: 'takeoff', query: FROM + 'hour=17.6&rel=108', until: "FLY.st.phase === 'TAKEOFF' && FLY.S.ias > 128", nd: 1 },
  { name: 'climb', query: FROM + 'hour=18.6&rel=103', until: "FLY.st.phase === 'CLIMB' && FLY.S.alt > 14000", nd: 2 },
  { name: 'cruise', query: FROM + 'hour=12&rel=100', until: "FLY.st.phase === 'CRUISE' && FLY.st.leg > 4", nd: 4 },
  { name: 'approach-night', query: FROM + 'hour=1', until: "FLY.st.phase === 'APPROACH' && FLY.st.togo < 4", nd: 0 },
];
for (const s of SHOTS)
  test(s.name, async ({ wp, page }) => {
    await page.setViewportSize({ width: s.w || 1920, height: s.h || 1080 });
    // (the address's own ?hour= comes after the harness's: the last one must win)
    await wp.boot({ query: s.query });
    await wp.eval(
      ([until, nd]) => {
        const f = new Function('return ' + until);
        for (let i = 0; i < 40000 && !f(); i++) FLY.step(0.5);
        if (nd !== undefined) KNOBS.to('ndrange', (DESK.ndRange = nd));
      },
      [s.until || 'true', s.nd]
    );
    await wp.sim(s.sim || 2);
    await wp.eval(() => {
      DECK.still = true;
      __t.render();
      __t.render();
    });
    await page.screenshot({ path: path.join(OUT, s.name + '.png'), timeout: 60000 });
  });
