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
  await wp.boot({ we: true, query: 'from=UAAA' });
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
  // … and EXEC sends it there
  await page.mouse.click(...(await spot(wp, 'EXEC')));
  await wp.sim(0.2);
  expect(await wp.eval(() => [FLY.st.to, DESK.pad, DESK.note])).toEqual(['UACC', '', '']);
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
      let seen = 0;
      for (const h of DECK.hits) {
        const v = new THREE.Vector3(h.x, h.y, h.z).project(camera),
          x = ((v.x + 1) / 2) * innerWidth,
          y = ((1 - v.y) / 2) * innerHeight;
        const outside = Math.abs(v.x) > 0.995 || Math.abs(v.y) > 0.995;
        // (the breakers go on past the edge of the frame, for wider screens: those in sight must be found)
        if (outside && h.kind === 'cb') continue;
        if (outside) bad.push(h.id + ' is outside');
        if (h.kind === 'cb') seen++;
        const f = DECK.find(CAM.through(x, y));
        if (!f || f.id !== h.id) bad.push(`${h.id} → ${f && f.id}`);
      }
      const ids = DECK.hits.filter(h => h.kind !== 'cb').map(h => h.id);
      return { name: PANEL.name, bad, seen, twice: ids.filter((x, i) => ids.indexOf(x) !== i), n: ids.length };
    });
    expect(r.name).toBe(name);
    expect(r.bad).toEqual([]);
    expect(r.twice).toEqual([]);
    expect(r.n).toBeGreaterThan(80);
    if (width === 2560) expect(r.seen).toBeGreaterThan(60);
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
  // (from a number of one's own: the crew's follows the aeroplane)
  await wp.eval(() => Object.assign(DESK, { hdg: 274, alt: 35000, mine: { hdg: 60, alt: 60 } }));
  await click('hdg', 1);
  expect(await D('hdg')).toBe(275);
  await click('hdg', -1);
  await click('hdg', -1);
  expect(await D('hdg')).toBe(273);
  await wp.eval(() => (DESK.hdg = 360));
  await click('hdg', 1);
  expect(await D('hdg')).toBe(1);
  await wp.eval(() => Object.assign(DESK, { ndRange: 4, ndSet: DESK.band }));
  await click('ndrange', 1);
  expect(await wp.eval(() => ND.NAMES[DESK.ndRange])).toBe('160');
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

test('the autopilot’s strip steers: HDG, FL CH, V/S, ALT, SPD, and back by LNAV and VNAV', async ({ wp }) => {
  await wp.boot({ query: 'from=UAAA&to=UATE&seed=3&ahead=2400' });
  const press = id =>
    wp.eval(id => {
      DESK.press(id);
      __t.sim(0.1);
      return {
        on: Object.keys(DESK.on)
          .filter(k => DESK.on[k])
          .sort()
          .join(' '),
        lamps: LAMPS.all
          .filter(l => l.on && KEYS.byId[l.id] && !l.id.startsWith('nd'))
          .map(l => l.id)
          .sort()
          .join(' '),
        note: DESK.note,
      };
    }, id);
  await wp.sim(0.2);
  const all = await wp.eval(() =>
    Object.keys(DESK.on)
      .filter(k => DESK.on[k])
      .sort()
      .join(' ')
  );
  expect(all).toBe('autothr cmd lnav vnav');
  await wp.eval(() => {
    for (let i = 0; i < 40; i++) DESK.turn('hdg', -1);
  });
  const want = await wp.eval(() => DESK.hdg);
  const h = await press('hdghold');
  expect(h.on).toBe('autothr cmd hdghold vnav');
  expect(h.lamps).toBe('autothr cmd hdghold vnav');
  // (to another height than it has: else that is caught at once)
  await wp.eval(() => {
    for (let i = 0; i < 30; i++) DESK.turn('alt', -1);
    for (let i = 0; i < 8; i++) DESK.turn('vs', -1);
  });
  expect((await press('vshold')).on).toBe('autothr cmd hdghold vshold');
  expect((await press('althold')).on).toBe('althold autothr cmd hdghold');
  // (high up it comes round by about a degree a second)
  await wp.eval(() => FLY.step(70));
  await wp.sim(0.2);
  expect(await wp.eval(want => Math.abs(NAV.turn(FLY.S.hdg, want)) < 2, want)).toBe(true);
  // the knob turned while it steers: it follows
  await wp.eval(() => {
    for (let i = 0; i < 20; i++) DESK.turn('hdg', 1);
  });
  expect(await wp.eval(() => FLY.st.ap.hdg)).toBe(((want + 20 - 1) % 360) + 1);
  expect((await press('lnav')).on).toBe('althold autothr cmd lnav');
  expect((await press('vnav')).on).toBe('autothr cmd lnav vnav');
  expect(await wp.eval(() => FLY.st.ap)).toBe(null);
});

test('on the ground the strip says why it does not steer', async ({ wp }) => {
  await wp.boot({ query: 'from=UAAA' });
  expect(
    await wp.eval(() => {
      DESK.press('hdghold');
      return DESK.note;
    })
  ).toBe('ONLY IN FLIGHT');
});

test('the altimeter: set by hand it stays wrong, in metres it shows metres', async ({ wp }) => {
  await wp.boot({ query: 'from=UAAA&to=UACC&seed=3&ahead=2400' });
  const shown = () =>
    wp.eval(() => {
      __t.sim(0.1);
      const d = PANEL.I.altimeter.root.children.filter(m => m.userData.at).map(m => (m.rotation.x / TAU) * 10),
        whole = i => Math.floor((d[i] + 0.02) % 10);
      return whole(0) * 10000 + whole(1) * 1000 + whole(2) * 100;
    });
  expect(await shown()).toBe(36000);
  await wp.eval(() => {
    DESK.baroBy = 'hand';
    for (let i = 0; i < 20; i++) DESK.turn('baro', -1);
  });
  await wp.sim(60);
  // twenty millibars low: some 550 feet low
  expect(await shown()).toBe(35400);
  await wp.eval(() => {
    DESK.baroBy = 'crew';
    PROP.units('m');
  });
  await wp.sim(46);
  expect(await shown()).toBe(10900);
});

test('the compass shows the VOR with the map at VOR, the runway’s beam near it', async ({ wp }) => {
  await wp.boot({ query: 'from=EDDF&to=LEMD&seed=4&ahead=2400' });
  const at = () =>
    wp.eval(() => {
      __t.sim(0.2);
      return { src: FLY.S.src, nav: FLY.S.nav && FLY.S.nav.kind, by: DESK.navBy };
    });
  expect(await at()).toEqual({ src: 'LNAV', nav: 'VOR', by: 'crew' });
  await wp.eval(() => DESK.turn('ndmode', -1));
  expect((await at()).src).toBe('VOR');
  await wp.eval(() => {
    DESK.turn('ndmode', 1);
    for (let i = 0; i < 20000 && !(FLY.st.phase === 'APPROACH' && FLY.st.togo < 7); i++) FLY.step(1);
  });
  expect(await at()).toEqual({ src: 'ILS', nav: 'ILS', by: 'crew' });
  expect(await wp.eval(() => Math.abs(FLY.S.dev))).toBeLessThan(0.2);
  // a frequency of one's own stands for a while, then the crew's again, and the setting is not touched (the user, 2026-12-27)
  const tuned = () => wp.eval(() => [+(DESK.nav - FLY.S.navWant).toFixed(2), DESK.navBy]);
  expect(await tuned()).toEqual([0, 'crew']);
  await wp.eval(() => {
    // (it stays in the air meanwhile)
    FLY.step = () => {};
    DESK.turn('nav', 1);
  });
  await wp.sim(30);
  expect(await tuned()).toEqual([0.05, 'crew']);
  await wp.sim(95);
  expect(await tuned()).toEqual([0, 'crew']);
  // on SETUP the hand alone: the crew never
  await wp.eval(() => {
    DESK.navBy = 'hand';
    DESK.turn('nav', 1);
  });
  await wp.sim(130);
  expect(await tuned()).toEqual([0.05, 'hand']);
});

test('on the way a frequency of one’s own stands ten minutes, or till the runway’s beam is within reach', async ({
  wp,
}) => {
  await wp.boot({ query: 'from=EDDF&to=LEMD&seed=4&ahead=2400' });
  const r = await wp.eval(() => {
    const own = () => 'nav' in DESK.mine,
      out = [];
    step(0.05);
    DESK.turn('nav', 1);
    DESK.crew(FLY.S, 590);
    out.push(own());
    DESK.crew(FLY.S, 20);
    out.push(own());
    DESK.turn('nav', 1);
    DESK.crew({ ...FLY.S, navIls: true, navWant: 110.3 }, 0.1);
    out.push(own(), DESK.nav);
    // (what an older version kept: a turn of the knob had set it to the hand)
    const k = DESK.keep();
    DESK.take({ ...k, navBy: 'hand' });
    out.push(DESK.navBy);
    delete k.tune;
    DESK.take({ ...k, navBy: 'hand' });
    out.push(DESK.navBy);
    // from the hand to the crew on SETUP: at once
    Object.assign(DESK, { page: 'SETUP', leaf: 2, navBy: 'hand' });
    DESK.turn('nav', 1);
    PAGES.ALL.SETUP.key('L', 2);
    out.push(DESK.navBy, own());
    return out;
  });
  expect(r).toEqual([true, false, false, 110.3, 'hand', 'crew', 'crew', false]);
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
    // (the crew moves the lever)
    FLY.st.gearSet = 0;
    const lever = go(0.6);
    return { quiet, key, lever, after: go(1) };
  });
  expect(n.quiet).toBe(0);
  expect(n.key).toBeGreaterThan(0);
  expect(n.lever).toBeGreaterThan(0);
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
  expect(await wp.eval(() => LAMPS.byId.AUTONEXT.on)).toBe(1);
});

test('a code that is none is refused, and says so', async ({ wp }) => {
  await wp.boot({ query: 'from=UAAA' });
  const say = code =>
    wp.eval(code => {
      for (const c of code) DESK.press('k' + c);
      DESK.press('EXEC');
      return [DESK.note, FLY.st.to];
    }, code);
  expect(await say('ZZZZ')).toEqual(['NOT IN DATA BASE', null]);
  expect(await say('SCEL')).toEqual(['BEYOND RANGE', null]);
  expect(await say('UAAA')).toEqual(['ALREADY THERE', null]);
});

test('the instruments show the flight: in the cruise and on the glide path', async ({ wp }) => {
  await wp.boot({ query: 'from=UAAA&to=UACC&seed=3&ahead=2400' });
  const read = () =>
    wp.eval(() => {
      __t.sim(3);
      const I = PANEL.I,
        drums = I.altimeter.root.children.filter(m => m.userData.at).map(m => (m.rotation.x / TAU) * 10);
      return {
        phase: FLY.S.phase,
        alt: Math.floor(drums[0] + 0.02) * 10000 + Math.floor((drums[1] + 0.02) % 10) * 1000,
        real: FLY.S.alt,
        qnh: DESK.qnh - FLY.S.qnh,
        card: wrap((I.compass.card.rotation.z / TAU) * 360 - FLY.S.hdg + 180, 360) - 180,
        lamps: ['lnav', 'app', 'gearN', 'landlt'].map(k => (LAMPS.byId[k].on > 0 ? 1 : 0)),
        next: FLY.S.next,
      };
    });
  const c = await read();
  expect(c.phase).toBe('CRUISE');
  expect(Math.abs(c.alt - c.real)).toBeLessThan(1000);
  expect(c.qnh).toBe(0);
  expect(Math.abs(c.card)).toBeLessThan(0.5);
  expect(c.lamps).toEqual([1, 0, 0, 0]);
  await wp.eval(() => {
    for (let i = 0; i < 9000 && !(FLY.st.phase === 'APPROACH' && FLY.st.togo < 4); i++) FLY.step(1);
  });
  const a = await read();
  expect(a.phase).toBe('APPROACH');
  expect(a.lamps).toEqual([0, 1, 1, 1]);
  expect(a.next).toMatch(/^RW/);
});

test('at cruise in calm air the hands are never quite still, and never wild; on the stand nothing sways', async ({
  wp,
}) => {
  await wp.boot({ query: 'from=EGLL&to=LIRF&seed=4' });
  const look = sec =>
    wp.eval(sec => {
      const out = {};
      for (let i = 0; i < sec * 4; i++) {
        // (four looks a second)
        step(0.05);
        FLY.S.rough = 0;
        for (let k = 0; k < 4; k++) step(0.05);
        const S = FLY.S,
          v = {
            alt: S.alt,
            vs: S.vs,
            ias: S.ias,
            roll: S.roll - FLY.st.roll,
            pitch: S.pitch - FLY.st.pitch,
            hdg: S.hdg,
            n1: S.n1[0],
            ff: S.ff[0] / 100,
          };
        for (const k in v) (out[k] = out[k] || []).push(v[k]);
      }
      const r = {};
      for (const k in out) {
        const a = out[k];
        let step = 0;
        for (let i = 1; i < a.length; i++) step = Math.max(step, Math.abs(a[i] - a[i - 1]));
        r[k] = [Math.max(...a) - Math.min(...a), step];
      }
      return r;
    }, sec);
  const still = await look(20);
  for (const k of ['roll', 'pitch', 'vs', 'alt', 'ias']) expect(still[k][0], k).toBe(0);
  await wp.eval(() => {
    WEATHER.mood = 'calm';
    for (let i = 0; i < 30000 && !(FLY.st.phase === 'CRUISE' && FLY.st.t > 200); i++) FLY.step(0.5);
    // (no turbulence here: what is seen is the swaying alone)
    const here = WEATHER.here;
    WEATHER.here = (...a) => ({ ...here(...a), rough: 0 });
    __t.sim(30);
  });
  // (what is shown does not come back into the flight: it is flown as one that nobody looks at)
  const twin = await wp.eval(() => {
    const st = JSON.parse(JSON.stringify(FLY.st)),
      b = FLIGHT.create({ st, ground: CHART.smooth });
    __t.sim(40);
    for (let i = 0; i < 800; i++) b.step(0.05);
    return [FLY.st.tas - b.st.tas, FLY.st.n1[0] - b.st.n1[0], FLY.st.alt - b.st.alt].map(Math.abs);
  });
  expect(Math.max(...twin)).toBeLessThan(0.05);
  const r = await look(150);
  console.log(JSON.stringify(r, (k, v) => (typeof v === 'number' ? +v.toFixed(2) : v)));
  // how far it goes in all, least and most, and the most in a quarter of a second
  for (const [k, least, most, jump] of [
    ['alt', 12, 90, 3],
    ['vs', 150, 700, 40],
    ['ias', 2, 11, 0.5],
    ['roll', 1.4, 6, 0.6],
    ['pitch', 0.15, 2, 0.2],
    ['n1', 0.8, 5, 0.3],
  ]) {
    expect(r[k][0], k).toBeGreaterThan(least);
    expect(r[k][0], k).toBeLessThan(most);
    expect(r[k][1], k + ' jumps').toBeLessThan(jump);
  }
});

test('no knob stands on a screw, in either arrangement', async ({ wp }) => {
  await wp.boot();
  const bad = await wp.eval(() => {
    const out = [],
      { screw } = KIT;
    for (const n in PANEL.LAYOUT) {
      const S = [];
      KIT.screw = (x, y, z, k) => {
        S.push([x, y, 0.3 * k]);
        screw(x, y, z, k);
      };
      PANEL.clear();
      PANEL.build(n);
      for (const h of DECK.hits.filter(h => h.kind === 'knob' || h.id === 'chr'))
        for (const [x, y, r] of S) if (Math.hypot(h.x - x, h.y - y) < (h.r || h.w / 2) + r) out.push(`${n}: ${h.id}`);
      if (S.length < 40) out.push(`${n}: ${S.length} screws`);
    }
    KIT.screw = screw;
    return out;
  });
  expect(bad).toEqual([]);
});

test('the paint is coarser on a large screen, as it was on a usual one and on a telephone', async ({ wp, page }) => {
  await wp.boot();
  const at = async (width, height) => {
    await page.setViewportSize({ width, height });
    return wp.eval(() => {
      resize();
      return KIT.U.coarse.value / KIT.COARSE;
    });
  };
  expect(await at(1920, 1080)).toBeLessThan(0.05);
  expect(await at(844, 390)).toBe(0);
  expect(await at(2560, 1440)).toBeCloseTo(1, 1);
  expect(await at(3840, 2160)).toBeCloseTo(1.4, 1);
});

test("the clock's button: the stopwatch goes, stops, is set back", async ({ wp }) => {
  await wp.boot();
  const got = await wp.eval(() => {
    const h = DECK.hits.find(h => h.id === 'chr'),
      out = [h.kind, !!KNOBS.byId.chr, DECK.find(() => [h.x, h.y]) === h];
    for (let i = 0; i < 3; i++) {
      HAND.press('chr');
      const was = DESK.chrono;
      DESK.step(5);
      out.push([was, DESK.chrono]);
    }
    return out;
  });
  expect(got).toEqual(['key', false, true, [0, 5], [5, 5], [0, 0]]);
});
