// Review sheets (review/*.png): powershell -ExecutionPolicy Bypass -File tools/test.ps1 -c tools/preview.config.js [-g name]
const fs = require('fs'),
  path = require('path');
const { test } = require('../tests/support/harness');
const OUT = path.resolve(__dirname, '..', 'review');
fs.mkdirSync(OUT, { recursive: true });

const SHOTS = [
  { name: 'day', query: 'hour=16.4&rel=114' },
  { name: 'evening', query: 'hour=18.6&rel=103' },
  { name: 'night', query: 'hour=1' },
];
for (const s of SHOTS)
  test(s.name, async ({ wp, page }) => {
    await page.setViewportSize({ width: s.w || 1920, height: s.h || 1080 });
    // (the address's own ?hour= comes after the harness's: the last one must win)
    await wp.boot({ query: s.query });
    await wp.sim(s.sim || 2);
    await wp.eval(() => {
      LIGHT.sun.shadow.needsUpdate = true;
      __t.render();
      __t.render();
    });
    await page.screenshot({ path: path.join(OUT, s.name + '.png'), timeout: 60000 });
  });
