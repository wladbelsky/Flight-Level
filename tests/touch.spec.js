// Fingers in a browser: a tap presses, a drag and a pinch move the picture and press nothing
const { test, expect } = require('./support/harness');

test.use({ viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true });

const view = wp => wp.eval(() => ({ k: CAM.k, u: CAM.u, v: CAM.v }));
/* fingers put on, moved in steps, lifted: [[x, y, x1, y1], …] */
const fingers = (wp, paths, steps = 8) =>
  wp.eval(
    ([paths, steps]) => {
      const el = document.getElementById('c'),
        send = (type, i, x, y) =>
          el.dispatchEvent(
            new PointerEvent(type, {
              pointerId: 10 + i,
              pointerType: 'touch',
              clientX: x,
              clientY: y,
              bubbles: true,
              button: type === 'pointermove' ? -1 : 0,
            })
          );
      paths.forEach((p, i) => send('pointerdown', i, p[0], p[1]));
      for (let s = 1; s <= steps; s++)
        paths.forEach((p, i) => {
          if (p.length > 2)
            send('pointermove', i, p[0] + ((p[2] - p[0]) * s) / steps, p[1] + ((p[3] - p[1]) * s) / steps);
        });
      paths.forEach((p, i) => send('pointerup', i, p[2] ?? p[0], p[3] ?? p[1]));
    },
    [paths, steps]
  );
/* where a key stands on the page now */
const spot = (wp, id) =>
  wp.eval(id => {
    const k = DECK.hits.find(h => h.id === id),
      p = new THREE.Vector3(k.x, k.y, k.z || 0).project(camera);
    return [((p.x + 1) / 2) * innerWidth, ((1 - p.y) / 2) * innerHeight];
  }, id);

test('a tap presses a key, before and after a pinch; a drag over keys presses none', async ({ wp }) => {
  await wp.boot({ query: 'from=UAAA' });
  expect(await wp.eval(() => [CFG.low, CFG.dpr])).toEqual([true, 2]);
  const typed = () => wp.eval(() => DESK.pad);
  await fingers(wp, [await spot(wp, 'kU')]);
  expect(await typed()).toBe('U');
  // the two fingers go apart about that key: it stays between them, larger
  const [x, y] = await spot(wp, 'kA');
  await fingers(wp, [
    [x - 20, y, x - 80, y],
    [x + 20, y, x + 80, y],
  ]);
  const near = await view(wp);
  expect(near.k).toBeGreaterThan(3.5);
  expect(near.k).toBeLessThan(4.5);
  const [x1, y1] = await spot(wp, 'kA');
  expect(Math.hypot(x1 - x, y1 - y)).toBeLessThan(12);
  expect(await typed()).toBe('U');
  await fingers(wp, [[x1, y1]]);
  expect(await typed()).toBe('UA');
  // one finger drags: the key goes with it, nothing is typed
  await fingers(wp, [[x1, y1, x1 + 60, y1 - 90]]);
  const [x2, y2] = await spot(wp, 'kA');
  expect(Math.hypot(x2 - x1 - 60, y2 - y1 + 90)).toBeLessThan(6);
  expect(await typed()).toBe('UA');
  // back to the whole panel, and never beyond its edge
  await fingers(wp, [
    [40, 400, 190, 400],
    [370, 400, 220, 400],
  ]);
  await fingers(wp, [
    [40, 400, 190, 400],
    [370, 400, 220, 400],
  ]);
  expect(await view(wp)).toEqual({ k: 1, u: 0.5, v: 0.5 });
  expect(await wp.eval(() => __t.stats().spread)).toBeGreaterThan(40);
});

test('a finger resting on a knob turns it on and on, a short one once; the drawer fits the screen', async ({ wp }) => {
  await wp.boot({ query: 'from=UAAA' });
  const [x, y] = await spot(wp, 'hdg'),
    hdg = () => wp.eval(() => DESK.hdg),
    was = await hdg();
  await fingers(wp, [[x + 2, y]]);
  expect(await hdg()).toBe((was % 360) + 1);
  await wp.eval(
    ([x, y]) => {
      const el = document.getElementById('c'),
        o = { pointerId: 5, pointerType: 'touch', clientX: x + 2, clientY: y, bubbles: true };
      el.dispatchEvent(new PointerEvent('pointerdown', o));
      __t.sim(1.5);
      el.dispatchEvent(new PointerEvent('pointerup', o));
    },
    [x, y]
  );
  expect(await hdg()).toBeGreaterThan(was + 6);
  await wp.page.locator('#gear').tap();
  const b = await wp.page.locator('#settings').boundingBox();
  expect(b.x).toBeGreaterThanOrEqual(0);
  expect(b.y).toBeGreaterThanOrEqual(0);
  expect(b.x + b.width).toBeLessThanOrEqual(412);
});

test('a finger on the picture leaves no flash of the browser’s own', async ({ wp, page }) => {
  await wp.boot({ query: 'from=UAAA' });
  expect(await page.evaluate(() => getComputedStyle(document.getElementById('c')).webkitTapHighlightColor)).toBe(
    'rgba(0, 0, 0, 0)'
  );
});
