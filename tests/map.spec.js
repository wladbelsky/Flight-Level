// The map: its data read right, every mode and range drawn, the drawing cheap
const { test, expect } = require('./support/harness');

test('coasts and heights lie where the world has them', async ({ wp }) => {
  await wp.boot();
  const r = await wp.eval(() => {
    const near = (kind, la, lo) => {
      let d = 1e9;
      CHART.lines(kind, la, lo, 60, (p, a, b) => {
        for (let i = a; i < b; i++) d = Math.min(d, NAV.dist(la, lo, p[2 * i], p[2 * i + 1]));
      });
      return d;
    };
    return {
      // Dover's cliffs, the Balkhash's shore, a border on the Khorgos; far from any sea: Astana
      dover: near('coast', 51.13, 1.35),
      balkhash: near('lakes', 46.83, 74.98),
      khorgos: near('border', 44.2, 80.4),
      astana: near('coast', 51.1, 71.4),
      // over the date line
      fiji: near('coast', -16.8, -179.98),
      ground: [
        [43.05, 77.05],
        [43.35, 77.04],
        [52.3, 4.8],
        [40, -40],
        [45.83, 6.86],
      ].map(p => CHART.height(...p)),
      wrap: CHART.height(65, 180) === CHART.height(65, -180),
    };
  });
  expect(r.dover).toBeLessThan(2);
  expect(r.balkhash).toBeLessThan(4);
  expect(r.khorgos).toBeLessThan(6);
  expect(r.astana).toBeGreaterThan(1000);
  expect(r.fiji).toBeLessThan(15);
  expect(r.ground[0]).toBeGreaterThan(10000);
  expect(r.ground[1]).toBeLessThan(4000);
  expect(r.ground.slice(2, 4)).toEqual([0, 0]);
  // (Mont Blanc: the grid takes some thousands of feet off a sharp peak, see CLAUDE.md)
  expect(r.ground[4]).toBeGreaterThan(9900);
  expect(r.wrap).toBe(true);
});

test('every mode, range and layer draws a picture of its own', async ({ wp }) => {
  await wp.boot({ query: 'from=UAAA&to=UACC&seed=3&ahead=700' });
  const r = await wp.eval(() => {
    const seen = new Map(),
      twice = [];
    const look = name => {
      ND.draw(FLY.S, DESK);
      const d = ND.g.getImageData(0, 150, ND.W, 500).data;
      let h = 0;
      for (let i = 0; i < d.length; i += 28) h = (h * 31 + d[i] * 3 + d[i + 1] * 5 + d[i + 2]) | 0;
      if (seen.has(h)) twice.push(name + ' = ' + seen.get(h));
      seen.set(h, name);
    };
    for (let m = 0; m < 4; m++)
      for (let k = 0; k < ND.RANGES.length; k++) {
        if (m < 2 && k) continue;
        DESK.ndMode = m;
        DESK.ndRange = k;
        look(ND.MODES[m] + ' ' + ND.NAMES[k]);
      }
    DESK.ndMode = 2;
    DESK.ndRange = 3;
    for (const l of ['ARPT', 'STA', 'WPT', 'AWY', 'TERR']) {
      DESK.layers[l] = !DESK.layers[l];
      look('layer ' + l);
    }
    return twice;
  });
  expect(r).toEqual([]);
});

test('the mountains beside a low aeroplane are red, under a high one they are not', async ({ wp }) => {
  await wp.boot({ query: 'from=UAAA&to=UACC&seed=3&ahead=640' });
  const red = () =>
    wp.eval(() => {
      DESK.ndMode = 2;
      DESK.ndRange = 3;
      ND.draw(FLY.S, DESK);
      const d = ND.g.getImageData(0, 0, ND.W, ND.H).data;
      let n = 0;
      for (let i = 0; i < d.length; i += 4) if (d[i] > 140 && d[i + 1] < 60 && d[i + 2] < 40) n++;
      return [Math.round(FLY.S.alt), n];
    });
  const low = await red();
  expect(low[0]).toBeLessThan(9000);
  expect(low[1]).toBeGreaterThan(5000);
  await wp.eval(() => {
    for (let i = 0; i < 1500; i++) FLY.step(1);
  });
  const high = await red();
  expect(high[0]).toBeGreaterThan(30000);
  expect(high[1]).toBeLessThan(500);
});

test('on the way in to land the flat ground round the airport is no warning', async ({ wp }) => {
  await wp.boot({ query: 'from=UAAA&to=UACC&seed=3' });
  const amber = await wp.eval(() => {
    for (let i = 0; i < 20000 && !(FLY.st.phase === 'APPROACH' && FLY.st.togo < 1.2); i++) FLY.step(0.5);
    DESK.ndMode = 2;
    DESK.ndRange = 1;
    ND.draw(FLY.S, DESK);
    const d = ND.g.getImageData(0, 0, ND.W, ND.H).data;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i] > 90 && d[i + 1] > 50 && d[i + 2] < 40 && d[i] > d[i + 1]) n++;
    return n / (ND.W * ND.H);
  });
  expect(amber).toBeLessThan(0.02);
});

test('the ground is drawn in slices beside the old picture, which stays till it is done', async ({ wp }) => {
  await wp.boot({ query: 'from=UAAA&to=UACC&seed=3&ahead=2400' });
  const r = await wp.eval(() => {
    DESK.ndRange = 2;
    ND.draw(FLY.S, DESK);
    while (ND.job) ND.work(1e9);
    const was = ND.base;
    // so far on that a new one is wanted
    for (let i = 0; i < 20; i++) FLY.step(1);
    ND.draw(FLY.S, DESK);
    const kept = ND.base === was,
      busy = !!ND.job;
    let n = 0;
    while (ND.job && n++ < 5000) ND.work(0);
    return { kept, busy, n, changed: ND.base !== was };
  });
  expect(r).toMatchObject({ kept: true, busy: true, changed: true });
  expect(r.n).toBeGreaterThan(20);
});

test('the crew chooses the range by the phase; one’s own choice stands till the next', async ({ wp }) => {
  await wp.boot({ query: 'from=UAAA&to=UACC&seed=3' });
  const at = () => wp.eval(() => ND.NAMES[DESK.ndRange]);
  await wp.sim(0.2);
  expect(await at()).toBe('GND');
  await wp.eval(() => DESK.turn('ndrange', 1));
  await wp.sim(1);
  expect(await at()).toBe('10');
  await wp.eval(() => {
    for (let i = 0; i < 2400; i++) FLY.step(1);
  });
  await wp.sim(0.2);
  expect(await at()).toBe('160');
});

test('a long line of the log goes on in the next one, nothing is cut off', async ({ wp }) => {
  await wp.boot();
  const said = 'TANGENT 417, TAXI TO HOLDING POINT A8 RWY 36 VIA B L A A8 C C1',
    r = await wp.eval(said => {
      LOG.lines.length = 0;
      LOG.add({ ms: 0, who: 'atc', text: said });
      return LOG.wrapped().map(l => l[0]);
    }, said);
  expect(r.join(' ').split(/\s+/).join(' ')).toBe(said);
  expect(Math.max(...r.map(l => l.length))).toBeLessThanOrEqual(28);
});

/* a storm put before the aeroplane, whatever the weather is */
const STORM = nm => {
  const { lat, lon, hdg } = FLY.st,
    [la, lo] = NAV.onward(lat, lon, hdg, nm);
  WEATHER.storms = () => [{ s: null, id: 7, lat: la, lon: lo, r: 14, top: 45000, force: 1, nm }];
};
test('the weather radar paints a storm green, yellow and red, ray by ray, where it stands', async ({ wp }) => {
  await wp.boot({ query: 'from=EDDF&to=LEMD&seed=4&ahead=2600' });
  const count = () =>
    wp.eval(() => {
      const X = ND.WX,
        d = X.g.getImageData(0, 0, X.SIZE, X.SIZE).data,
        n = { red: 0, yellow: 0, green: 0, x: 0, y: 0 };
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] < 200) continue;
        const k =
          d[i] > 200 && d[i + 1] < 80 ? 'red' : d[i] > 200 && d[i + 1] > 170 ? 'yellow' : d[i + 1] > 140 ? 'green' : '';
        if (k) n[k]++;
        if (k === 'red') {
          n.x += (i / 4) % X.SIZE;
          n.y += Math.floor(i / 4 / X.SIZE);
        }
      }
      return { ...n, x: n.x / n.red - X.SIZE / 2, y: X.SIZE / 2 - n.y / n.red, hdg: FLY.st.hdg };
    });
  await wp.eval(`(${STORM})(45)`);
  await wp.sim(9);
  const n = await count();
  expect(n.red).toBeGreaterThan(100);
  expect(n.yellow).toBeGreaterThan(100);
  expect(n.green).toBeGreaterThan(100);
  expect(Math.abs(((Math.atan2(n.x, n.y) / Math.PI) * 180 + 360 - n.hdg + 540) % 360) - 180).toBeLessThan(6);
  // it is gone: the next sweeps wipe it out
  await wp.eval(() => (WEATHER.storms = () => []));
  await wp.sim(9);
  expect((await count()).red).toBe(0);
});

test('rough air: the needles tremble, the lamps are lit, the flight itself stays smooth', async ({ wp }) => {
  await wp.boot({ query: 'from=EDDF&to=LEMD&seed=4&ahead=2600' });
  const look = () =>
    wp.eval(() => {
      const r = [],
        real = [];
      for (let i = 0; i < 200; i++) {
        step(0.05);
        // (what is shown beyond what is flown, without the little swaying of calm air)
        r.push(FLY.S.roll - FLY.st.roll - SWAY.roll);
        real.push(FLY.st.roll);
      }
      const far = a => Math.max(...a) - Math.min(...a);
      return { roll: far(r), real: far(real), turb: LAMPS.byId.turb.on, belts: LAMPS.byId.seatbelt.on };
    });
  await wp.eval(() => {
    const was = WEATHER.here;
    window.__rough = 0;
    WEATHER.here = (...a) => ({ ...was(...a), rough: window.__rough });
  });
  await wp.sim(30);
  const calm = await look();
  await wp.eval(() => (window.__rough = 0.8));
  await wp.sim(10);
  const wild = await look();
  expect(calm.roll).toBeLessThan(0.6);
  expect(wild.roll).toBeGreaterThan(2);
  expect(wild.real).toBeLessThan(3);
  expect([calm.turb, wild.turb > 0.5, wild.belts > 0.5]).toEqual([0, true, true]);
});

test('clouds take the sun off the panel; by night a storm’s lightning falls on it and goes', async ({ wp }) => {
  await wp.boot({ query: 'from=EDDF&to=LEMD&seed=4&ahead=2600&hour=15&rel=114' });
  const bright = o =>
    wp.eval(o => {
      LIGHT.set({ el: o.el, rel: 114, veil: o.veil });
      LIGHT.flash(o.flash || 0, 1);
      DECK.still = true;
      const s = __t.stats();
      return s.top.reduce((a, b) => a + b) + s.bottom.reduce((a, b) => a + b);
    }, o);
  const clear = await bright({ el: 30, veil: 0 }),
    grey = await bright({ el: 30, veil: 1 }),
    night = await bright({ el: -30, veil: 0 }),
    bolt = await bright({ el: -30, veil: 0, flash: 1 }),
    after = await bright({ el: -30, veil: 0 });
  expect(grey).toBeLessThan(clear * 0.85);
  expect(grey).toBeGreaterThan(night * 1.5);
  expect(bolt).toBeGreaterThan(night * 1.4);
  expect(Math.abs(after - night)).toBeLessThan(night * 0.03 + 1);
});
