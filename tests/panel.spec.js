// What the instruments show, and what a click does
const { test, expect } = require('./support/harness');

/* where a control stands on the page */
const spot = (wp, id) =>
  wp.eval(id => {
    const k = PANEL.KEYS.byId[id],
      v = new THREE.Vector3(k.x, k.y, k.z + 0.45).project(camera);
    return [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight];
  }, id);

test('the altimeter’s hand and drums stand for the height', async ({ wp }) => {
  await wp.boot();
  const read = alt =>
    wp.eval(alt => {
      PANEL.alt.set({ alt, qnh: 1013.25 });
      const g = PANEL.alt.root.children,
        drums = g.filter(m => m.geometry && m.userData.at).map(m => (m.rotation.x / TAU) * 10),
        hand = g.find(m => m.isMesh && m.rotation.z);
      return { drums: drums.map(d => +d.toFixed(2)), hand: hand ? +((-hand.rotation.z / TAU) % 1).toFixed(3) : 0 };
    }, alt);
  expect(await read(35240)).toEqual({ drums: [3, 5, 2, 2], hand: 0.24 });
  // every drum rolls over with the one under it, in its last twenty feet
  expect((await read(9990)).drums).toEqual([0.5, 9.5, 9.5, 9.5]);
  expect((await read(10000)).drums).toEqual([1, 0, 0, 0]);
});

test('the ball: nose up lowers the horizon, a right bank tilts it to the left', async ({ wp }) => {
  await wp.boot();
  const horizon = (pitch, roll) =>
    wp.eval(
      ([pitch, roll]) => {
        PANEL.adi.set({ pitch, roll });
        const b = PANEL.adi.ball,
          r = b.geometry.parameters.radius,
          at = d => {
            const v = new THREE.Vector3(r * Math.sin(d), 0, r * Math.cos(d));
            b.updateWorldMatrix(true, false);
            return v.applyMatrix4(b.matrixWorld).y;
          };
        return { mid: at(0) - b.parent.parent.position.y, tilt: at(0.5) - at(-0.5) };
      },
      [pitch, roll]
    );
  expect((await horizon(0, 0)).mid).toBeCloseTo(0, 5);
  expect((await horizon(10, 0)).mid).toBeLessThan(-1);
  expect((await horizon(-10, 0)).mid).toBeGreaterThan(1);
  expect((await horizon(0, 20)).tilt).toBeGreaterThan(1);
});

test('a code is written with clicks alone', async ({ wp, page }) => {
  await wp.boot({ we: true });
  for (const c of 'UACC') {
    const [x, y] = await spot(wp, 'k' + c);
    await page.mouse.move(x, y);
    await page.mouse.down();
    expect(await wp.eval(id => PANEL.KEYS.byId[id].goal, 'k' + c)).toBe(1);
    await wp.sim(0.2);
    await page.mouse.up();
  }
  await wp.sim(0.5);
  expect(await wp.eval(() => DEMO.pad)).toBe('UACC');
  expect(await wp.eval(() => PANEL.KEYS.all.every(k => k.down === 0))).toBe(true);
});

test('no two controls stand on one another, none outside the frame', async ({ wp }) => {
  await wp.boot();
  const bad = await wp.eval(() => {
    const out = [],
      K = PANEL.KEYS.all,
      V = PANEL.VIEW;
    K.forEach((a, i) => {
      if (Math.abs(a.x) + a.w / 2 > V.W / 2 || Math.abs(a.y - V.y) + a.h / 2 > V.H / 2) out.push(a.id + ' is outside');
      for (const b of K.slice(i + 1))
        if (Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2)
          out.push(a.id + ' on ' + b.id);
    });
    return out;
  });
  expect(bad).toEqual([]);
});
