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
    name: 'hand-heading',
    query: T + 'hour=16.4&rel=114',
    until: "FLY.st.phase === 'CRUISE' && FLY.st.t > 400",
    set: "for (let i = 0; i < 50; i++) DESK.turn('hdg', -1); DESK.press('hdghold'); for (let i = 0; i < 60; i++) DESK.turn('alt', -1); DESK.press('flch'); for (let i = 0; i < 24; i++) { FLY.step(1); LOG.take(); }",
    nd: 5,
  },
  {
    name: 'hand-vor',
    query: T + 'hour=18.6&rel=103',
    until: "FLY.st.phase === 'CRUISE' && FLY.st.t > 900",
    set: "DESK.turn('ndmode', -1); DESK.press('navtest')",
    nd: 4,
  },
  {
    name: 'hand-ils-night',
    query: T + 'hour=1',
    until: "FLY.st.phase === 'APPROACH' && FLY.st.togo < 5",
    set: "DESK.turn('ndmode', -1); DESK.turn('ndmode', -1)",
  },
  {
    name: 'hand-setup-metres',
    query: T + 'hour=12&rel=100',
    until: "FLY.st.phase === 'CRUISE'",
    set: "PROP.units('m'); PROP.callsign('POLARIS 72'); DESK.press('fnSETUP')",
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
