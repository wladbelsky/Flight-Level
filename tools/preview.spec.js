// Review sheets (review/*.png): powershell -ExecutionPolicy Bypass -File tools/test.ps1 -c tools/preview.config.js [-g name]
const fs = require('fs'),
  path = require('path');
const { test } = require('../tests/support/harness');
const OUT = path.resolve(__dirname, '..', 'review');
fs.mkdirSync(OUT, { recursive: true });

/* `until`: the flight is flown on till this is so; `set`: what is set on the panel then */
const T = 'from=UAAA&to=UACC&seed=3&';
const SHOTS = [
  { name: 'atc-taxi', query: T + 'hour=16.4&rel=114', until: "FLY.st.phase === 'HOLD'" },
  {
    name: 'atc-cruise-legs',
    query: T + 'hour=18.6&rel=103',
    until: "FLY.st.phase === 'CRUISE' && FLY.st.leg > 3",
    set: "DESK.press('fnLEGS'); DESK.press('lskL4')",
  },
  {
    name: 'atc-divert',
    query: T + 'hour=12&rel=100',
    until: "FLY.st.phase === 'CRUISE' && FLY.st.leg > 4",
    set: "for (const c of 'UATE') DESK.press('k' + c); DESK.press('EXEC'); for (let i = 0; i < 90; i++) { FLY.step(1); LOG.take(); }",
    nd: 6,
  },
  { name: 'atc-landing-night', query: T + 'hour=1', until: "FLY.st.phase === 'APPROACH' && FLY.st.togo < 1.2" },
];
for (const s of SHOTS)
  test(s.name, async ({ wp, page }) => {
    await page.setViewportSize({ width: s.w || 1920, height: s.h || 1080 });
    // (the address's own ?hour= comes after the harness's: the last one must win)
    await wp.boot({ query: s.query });
    await wp.eval(
      ([until, nd, set]) => {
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
