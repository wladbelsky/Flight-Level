// What the instruments show, and what a click does
const { test, expect } = require('./support/harness');

/* where a control stands on the page */
const spot = (wp, id) =>
  wp.eval(id => {
    const k = KEYS.byId[id],
      v = new THREE.Vector3(k.x, k.y, k.z + 0.45).project(camera);
    return [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight];
  }, id);

test('the altimeter’s hand and drums stand for the height', async ({ wp }) => {
  await wp.boot();
  const read = alt =>
    wp.eval(alt => {
      PANEL.I.altimeter.set({ alt, qnh: 1013.25 });
      const g = PANEL.I.altimeter.root.children,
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
        PANEL.I.attitude.set({ pitch, roll });
        const b = PANEL.I.attitude.ball,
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
    expect(await wp.eval(id => KEYS.byId[id].goal, 'k' + c)).toBe(1);
    await wp.sim(0.2);
    await page.mouse.up();
  }
  await wp.sim(0.5);
  expect(await wp.eval(() => DESK.pad)).toBe('UACC');
  expect(await wp.eval(() => KEYS.all.every(k => k.down === 0))).toBe(true);
});

/* the arrangements and the shape of a window that gets each */
const SHAPES = [
  ['wide', 1920, 1080],
  ['wide', 2560, 1080],
  ['tall', 1600, 1200],
];
for (const [name, width, height] of SHAPES)
  test(`${width} × ${height}: every control is in the frame and a click on it finds it`, async ({ wp, page }) => {
    await page.setViewportSize({ width, height });
    await wp.boot();
    const r = await wp.eval(() => {
      const bad = [];
      for (const h of DECK.hits) {
        const v = new THREE.Vector3(h.x, h.y, h.z).project(camera),
          x = ((v.x + 1) / 2) * innerWidth,
          y = ((1 - v.y) / 2) * innerHeight;
        if (Math.abs(v.x) > 0.995 || Math.abs(v.y) > 0.995) bad.push(h.id + ' is outside');
        const f = DECK.find(CAM.through(x, y));
        if (!f || f.id !== h.id) bad.push(`${h.id} → ${f && f.id}`);
      }
      const ids = DECK.hits.map(h => h.id);
      return { name: PANEL.name, bad, twice: ids.filter((x, i) => ids.indexOf(x) !== i), n: ids.length };
    });
    expect(r.name).toBe(name);
    expect(r.bad).toEqual([]);
    expect(r.twice).toEqual([]);
    expect(r.n).toBeGreaterThan(80);
  });

test('no instrument stands on another, in either arrangement', async ({ wp }) => {
  await wp.boot();
  const bad = await wp.eval(() => {
    const out = [],
      SIZE = {
        speed: [10.4, 10.4],
        attitude: [12.6, 12.6],
        altimeter: [10.4, 10.4],
        turn: [9.4, 9.4],
        compass: [12.4, 12.4],
        climb: [9.4, 9.4],
        map: [25.2, 19.2],
        warn: [15.3, 4.1],
        radar: [7.4, 7.4],
        clock: [7.4, 7.4],
        flaps: [7.4, 7.4],
        nav: [6.4, 5.2],
        screen: [21.4, 17.6],
        keys: [20.2, 17.6],
      };
    for (const n in PANEL.LAYOUT) {
      const L = PANEL.LAYOUT[n],
        B = [];
      for (const k in SIZE) if (L[k]) B.push([k, ...L[k], ...SIZE[k]]);
      L.engines.forEach((p, i) => B.push(['engine' + i, ...p, 6.5, 6.5]));
      L.fuel.forEach((p, i) => B.push(['fuel' + i, ...p, i < 2 ? 3.9 : 6.1, 2.1]));
      B.push(['strip', 0, L.strip[1], L.W, 6]);
      B.forEach((a, i) => {
        for (const b of B.slice(i + 1)) {
          // (corners are cut: two instruments may come within a hair)
          const dx = Math.abs(a[1] - b[1]) - (a[3] + b[3]) / 2,
            dy = Math.abs(a[2] - b[2]) - (a[4] + b[4]) / 2;
          if (dx < -0.31 && dy < -0.31) out.push(`${n}: ${a[0]} on ${b[0]}`);
        }
      });
    }
    return out;
  });
  expect(bad).toEqual([]);
});

test('knobs: a click on the right half goes on, on the left back; held, it runs', async ({ wp, page }) => {
  await wp.boot({ we: true });
  const at = (id, e) =>
      wp.eval(
        ([id, e]) => {
          const h = DECK.hits.find(h => h.id === id),
            v = new THREE.Vector3(h.x + e * h.r * 0.5, h.y, h.z).project(camera);
          return [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight];
        },
        [id, e]
      ),
    click = async (id, e) => page.mouse.click(...(await at(id, e))),
    D = k => wp.eval(k => DESK[k], k);
  await click('hdg', 1);
  expect(await D('hdg')).toBe(275);
  await click('hdg', -1);
  await click('hdg', -1);
  expect(await D('hdg')).toBe(273);
  await wp.eval(() => (DESK.hdg = 360));
  await click('hdg', 1);
  expect(await D('hdg')).toBe(1);
  await click('ndrange', 1);
  expect(await wp.eval(() => ND.RANGES[DESK.ndRange])).toBe(160);
  await click('ndmode', 1);
  await click('ndmode', 1);
  expect(await wp.eval(() => ND.MODES[DESK.ndMode])).toBe('PLAN');
  await page.mouse.move(...(await at('alt', -1)));
  await page.mouse.down();
  await wp.sim(1.5);
  await page.mouse.up();
  const alt = await D('alt');
  expect(alt).toBeLessThan(34000);
  await wp.sim(1);
  expect(await D('alt')).toBe(alt);
});

test('the autopilot’s modes put one another out', async ({ wp }) => {
  await wp.boot();
  const on = id =>
    wp.eval(id => {
      DESK.press(id);
      return Object.keys(DESK.on)
        .filter(k => DESK.on[k])
        .sort()
        .join(' ');
    }, id);
  expect(await on('hdghold')).toBe('autothr cmd hdghold vnav');
  expect(await on('vshold')).toBe('autothr cmd hdghold vshold');
  expect(await on('app')).toBe('app autothr cmd');
  expect(await on('lnav')).toBe('autothr cmd lnav');
});

test('the still layer is drawn anew only when something in it has moved', async ({ wp }) => {
  await wp.boot();
  const n = await wp.eval(() => {
    const go = s => {
      const was = PIPE.drawn;
      for (let t = 0; t < s; t += 0.1) {
        __t.sim(0.1);
        __t.render();
      }
      return PIPE.drawn - was;
    };
    go(0.5);
    const quiet = go(1);
    KEYS.byId.kA.goal = 1;
    const key = go(0.3);
    KEYS.byId.kA.goal = 0;
    go(0.5);
    DESK.press('gear');
    const lever = go(0.6);
    return { quiet, key, lever, after: go(1) };
  });
  expect(n.quiet).toBe(0);
  expect(n.key).toBeGreaterThan(0);
  expect(n.lever).toBeGreaterThan(1);
  expect(n.after).toBe(0);
});

test('a window that changes its shape gets the other arrangement and leaves nothing behind', async ({ wp, page }) => {
  await wp.boot();
  const count = async (w, h) => {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForFunction(([w, h]) => PANEL.name === PANEL.pick(w / h) && camera.aspect === w / h, [w, h]);
    return wp.eval(() => {
      __t.sim(0.1);
      __t.render();
      return { name: PANEL.name, geo: renderer.info.memory.geometries, tex: renderer.info.memory.textures };
    });
  };
  const a = await count(1000, 750),
    b = await count(1280, 720);
  expect([a.name, b.name]).toEqual(['tall', 'wide']);
  await count(1000, 750);
  const c = await count(1280, 720);
  expect(c.geo).toBeLessThanOrEqual(b.geo);
  expect(c.tex).toBeLessThanOrEqual(b.tex);
  // what was set on the panel is still set
  expect(await wp.eval(() => LAMPS.byId.lnav.on)).toBe(1);
});
