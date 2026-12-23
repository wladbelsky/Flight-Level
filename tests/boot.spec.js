// The page starts, draws, takes its properties, and opens from the disk as Wallpaper Engine opens it
const path = require('path');
const { test, expect } = require('./support/harness');

test('a frame is drawn by day and by night, the day the brighter', async ({ wp }) => {
  await wp.boot({ query: 'hour=12' });
  await wp.sim(1);
  const day = await wp.eval(() => __t.stats());
  await wp.eval(() => {
    CFG.hour = 1;
    lightNow();
  });
  const night = await wp.eval(() => __t.stats());
  expect(day.spread).toBeGreaterThan(120);
  expect(night.spread).toBeGreaterThan(60);
  const mean = s => s.bottom.reduce((a, x) => a + x, 0) / 3;
  expect(mean(day)).toBeGreaterThan(mean(night) * 2);
});

test('Wallpaper Engine’s properties are taken, kept and given again', async ({ wp, page }) => {
  await wp.boot({ we: true });
  await wp.eval(() => __t.props({ light: 60, parallax: false }));
  expect(await wp.eval(() => [CFG.light, CFG.parallax])).toEqual([60, false]);
  expect(await page.locator('#gear').isHidden()).toBe(true);
  await page.reload();
  await page.waitForFunction(() => typeof shadersReady !== 'undefined' && shadersReady, null, { timeout: 120000 });
  expect(await wp.eval(() => [CFG.light, CFG.parallax])).toEqual([60, false]);
});

test('a window of no size keeps the last good picture size', async ({ wp }) => {
  await wp.boot();
  const w = await wp.eval(() => {
    const was = renderer.domElement.width;
    document.documentElement.style.cssText = 'width:0;height:0;position:absolute';
    resize();
    const now = renderer.domElement.width;
    document.documentElement.style.cssText = '';
    return [was, now, Number.isFinite(camera.position.z)];
  });
  expect(w[1]).toBeGreaterThan(0);
  expect(w[2]).toBe(true);
});

test('opened from the disk it starts and asks for nothing it may not have', async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  await page.goto('file://' + path.resolve(__dirname, '..', 'index.html') + '?gl=webgl2&noloop&hour=12');
  await page.waitForFunction(() => typeof shadersReady !== 'undefined' && shadersReady, null, { timeout: 120000 });
  expect(await page.evaluate(() => document.fonts.check('700 20px "B612 Mono"'))).toBe(true);
  expect(errors).toEqual([]);
});
