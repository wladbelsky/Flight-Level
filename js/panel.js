'use strict';
/* The panel put together. Two arrangements of the same parts: `wide` (16:9 and wider: at the sides more panel comes into
   sight, with rows of circuit breakers) and `tall` (4:3 and narrower). `PANEL.build(name)`, `PANEL.show(S, D)`: S what
   the aeroplane does, D what is set on the panel (js/desk.js). */

const PANEL = (() => {
  const LAYOUT = {
    /* W × H: what must be seen, cm; everything else by its middle */
    wide: {
      W: 78.4,
      H: 44.4,
      y: 0.2,
      strip: ['WIDE', 19],
      speed: [-32.7, 9.4],
      attitude: [-20.6, 9.2],
      altimeter: [-8.5, 9.4],
      turn: [-32.7, -2.4],
      compass: [-20.6, -3.6],
      climb: [-8.5, -2.4],
      engines: [
        [-35.4, -13.9],
        [-28.7, -13.9],
        [-22.0, -13.9],
        [-15.3, -13.9],
      ],
      fuel: [
        [-34.1, -19.7],
        [-27.0, -19.7],
        [-18.6, -19.7],
      ],
      gear: [-7.4, -15.2],
      map: [10.6, 5.9],
      warn: [31.4, 13.1],
      radar: [27.5, 7.15],
      clock: [35.2, 7.15],
      flaps: [27.5, -0.35],
      nav: [35.2, -0.35],
      screen: [8.1, -12.9],
      keys: [29.05, -12.9],
      screws: [
        [-26.8, 3.3],
        [-14.4, 3.3],
        [-38.4, 3.3],
        [-2.8, -4.4],
        [-38.4, -9.4],
        [-14.4, -10.2],
        [-3.0, 15.0],
        [-38.4, -21.4],
        [-11.6, -21.4],
        [31.35, -3.4],
        [31.35, 3.4],
      ],
    },
    tall: {
      W: 63.6,
      H: 49.8,
      y: -0.4,
      strip: ['TALL', 21],
      speed: [-25.9, 11.4],
      attitude: [-13.9, 11.2],
      altimeter: [-1.9, 11.4],
      turn: [-25.9, -0.4],
      compass: [-13.9, -1.3],
      climb: [-1.9, -0.4],
      engines: [
        [-28.4, -11.6],
        [-21.9, -11.6],
        [-28.4, -18.2],
        [-21.9, -18.2],
      ],
      fuel: [
        [8.1, -4.95],
        [13.0, -4.95],
        [-13.6, -22.1],
      ],
      gear: [-14.3, -15.0],
      map: [18.4, 7.9],
      warn: [23.75, -4.25],
      radar: null,
      clock: null,
      flaps: null,
      nav: null,
      screen: [0.7, -16.35],
      keys: [21.6, -16.35],
      screws: [
        [-20.0, 5.3],
        [-7.8, 5.3],
        [-31.2, 5.3],
        [-31.2, -7.8],
        [-31.2, -21.6],
        [4.6, 17.4],
      ],
    },
  };
  let I = {},
    cur = null,
    ndAt = -9;

  /* ---------- circuit breakers at the sides, for screens wider than the panel ---------- */
  const BREAKERS = {
    mesh: null,
    list: [],
    build(root, half) {
      const list = (this.list = []),
        rnd = seeded(31),
        AMPS = ['1', '2', '3', '5', '5', '7½', '10', '15', '25'],
        cap = KIT.turn(
          [
            [0.5, 0],
            [0.5, 0.06],
            [0.36, 0.08],
            [0.36, 0.62],
            [0.3, 0.68],
            [0, 0.68],
          ],
          16
        );
      for (let i = 0; i < 17; i++)
        for (let j = 0; j < 15; j++)
          for (const e of [-1, 1]) if (rnd() > 0.07) list.push([e * (half + 3.2 + i * 2.35), 14 - j * 2.5]);
      list.sort((a, b) => Math.abs(a[0]) - Math.abs(b[0]));
      const m = (this.mesh = new THREE.InstancedMesh(cap, KIT.M.black, list.length)),
        M = new THREE.Matrix4();
      list.forEach(([x, y], i) => {
        m.setMatrixAt(i, M.makeTranslation(x, y, 0));
        KIT.sootDisc(x, y, 0.5, 0.2, 0.9);
        KIT.LETTER.print(AMPS[Math.floor(rnd() * AMPS.length)], x, y, 0.68, 0.24);
      });
      for (const e of [-1, 1])
        for (let k = 0; k < 4; k++) {
          const x = e * (half + 3.2 + k * 11.75 - 1.9);
          KIT.put('white', new THREE.PlaneGeometry(0.06, 36), x + (e < 0 ? 0.0 : 0), -3.5, 0.012);
          for (const y of [16, -22]) KIT.screw(x, y, 0, 1.15);
        }
      m.castShadow = m.receiveShadow = true;
      m.frustumCulled = false;
      root.add(KIT.layer(m, KIT.STILL));
    },
    /* only those that come into sight are drawn */
    fit(half) {
      const n = this.list.findIndex(([x]) => Math.abs(x) > half + 1);
      this.mesh.count = n < 0 ? this.list.length : n;
      this.mesh.visible = this.mesh.count > 0;
    },
  };

  function build(name) {
    const L = LAYOUT[name],
      F = L.W / 2;
    cur = name;
    I = {};
    MCP.build(L.strip[1], 190, MCP[L.strip[0]]);
    for (const k of ['speed', 'attitude', 'altimeter', 'turn', 'compass', 'climb', 'radar', 'clock', 'flaps'])
      if (L[k]) I[k] = DIALS[k](...L[k]);
    const N1 = { name: 'N1', unit: '%', max: 110, step: 5, num: 20, div: 10, green: [18, 98], red: 104, fix: 1 },
      EGT = { name: 'EGT', unit: '°C', max: 1000, step: 50, num: 200, div: 100, green: [100, 750], red: 900 };
    I.eng = L.engines.map(([x, y], i) => DIALS.engine(x, y, 6.5, i < 2 ? N1 : EGT));
    I.fuel = [
      ['FUEL FLOW 1', 3, 3.4],
      ['FUEL FLOW 2', 3, 3.4],
      ['FUEL TOTAL KG', 5, 5.6],
    ].map(([t, n, w], i) => WINDOW.number(t, ...L.fuel[i], 0, n, w, 1.6));
    I.gear = DIALS.gear(...L.gear);
    ND.build(...L.map);
    CDU.screen(...L.screen);
    CDU.keys(...L.keys);
    WINDOW.captions(
      ...L.warn,
      [
        [
          ['ap', 'AUTOPILOT', '#ff3b22'],
          ['config', 'CONFIG', '#ff3b22'],
          ['engfail', 'ENG FAIL', '#ff3b22'],
          ['altalert', 'ALT ALERT', '#ffae2b'],
        ],
        [
          ['ice', 'ICE DET', '#ffae2b'],
          ['fuellow', 'FUEL LOW', '#ffae2b'],
          ['hyd', 'HYD PRESS', '#ffae2b'],
          ['doors', 'DOORS', '#ffae2b'],
        ],
        [
          ['turb', 'TURB', '#ffae2b'],
          ['brakes', 'AUTO BRK', '#ffae2b'],
          ['seatbelt', 'SEAT BELTS', '#e9e4d6'],
          ['landlt', 'LDG LIGHTS', '#e9e4d6'],
        ],
      ],
      3.7,
      1.2,
      0.29
    );
    if (L.nav) {
      // the VOR receiver
      const [x, y] = L.nav;
      I.nav = WINDOW.number('NAV 1', x, y + 1.35, 0, 5, 5.4, 1.6);
      KNOBS.add('nav', x + 1.5, y - 1.7, 0, 0.85, 1.05, { flutes: 20, skirt: 1.05 });
      KEYS.add('navtest', 'IDENT', x - 1.6, y - 1.7, 0, 2.2, 1.15, { size: 0.27, r: 0.12 });
    }
    if (L.radar) {
      const [x, y] = L.radar;
      KNOBS.add('dh', x - 2.75, y - 2.75, DIALS.LIFT, 0.5, 0.75, { flutes: 14 });
      const [p, q] = L.clock;
      KNOBS.add('chr', p - 2.75, q - 2.75, DIALS.LIFT, 0.42, 0.55, { flutes: 40 });
    }
    // the plate behind it all
    const top = L.strip[1] - MCP.H / 2 + 1.4,
      bottom = -44,
      s = KIT.rrect(190, top - bottom, 0.1, 0, (top + bottom) / 2);
    for (const [x, y] of L.screws) KIT.screw(x, y, 0, 1.15);
    BREAKERS.build(DECK.root, F);
    KIT.put('panel', KIT.plate(s, DECK.holes, 0.3, 0.05, 40), 0, 0, 0);
    KIT.put('hollow', new THREE.PlaneGeometry(190, 80), 0, -8, -9);
    KEYS.build(DECK.root);
    LAMPS.build(DECK.root);
    KIT.makeScrews(DECK.root);
    KIT.flush(DECK.root);
    KIT.SOOT.tex.needsUpdate = true;
    DECK.still = true;
    return DECK.root;
  }
  /* taken down, for the other arrangement */
  function clear() {
    DECK.root.traverse(o => {
      if (o.geometry) o.geometry.dispose();
      if (o.material && o.material.userData.tex) {
        o.material.userData.tex.dispose();
        o.material.dispose();
      }
    });
    DECK.root.clear();
    DECK.holes.length = DECK.hits.length = 0;
    KEYS.all.length = LAMPS.all.length = 0;
    KEYS.byId = {};
    LAMPS.byId = {};
    KNOBS.byId = {};
    KIT.sweep();
  }
  /* which arrangement a window of this shape gets */
  const pick = aspect => (aspect < 1.52 ? 'tall' : 'wide');

  function show(S, D) {
    I.speed.set({ ias: S.ias, mach: S.mach, vmo: S.vmo, selSpd: D.spd });
    I.attitude.set(S);
    I.altimeter.set({ alt: S.alt + (D.qnh - S.qnh) * 27.3, qnh: D.qnh, metric: CFG.metric });
    I.turn.set(S);
    I.compass.set({ hdg: S.hdg, selHdg: D.hdg, crs: D.crs, dev: S.dev, to: S.to });
    I.climb.set(S);
    if (I.radar) I.radar.set({ ra: S.ra, dh: D.dh });
    if (I.clock) I.clock.set({ utc: S.utc, chrono: D.chrono });
    if (I.flaps) I.flaps.set(S);
    I.eng.forEach((e, i) => e.set((i < 2 ? S.n1 : S.egt)[i % 2]));
    I.fuel.forEach((f, i) => f(i < 2 ? (S.ff[i] / 1000).toFixed(2) : Math.round(S.fuel / 10) * 10));
    I.gear.set(S);
    if (I.nav) I.nav(D.nav.toFixed(2));
    MCP.show(D);
    ND.work(3);
    // (the map is drawn a few times a second, or at once when something is chosen on it)
    if (D.ndDirty || T - ndAt > 0.2 || T < ndAt) {
      ndAt = T;
      D.ndDirty = false;
      ND.draw(S, D);
    }
  }

  return {
    LAYOUT,
    BREAKERS,
    build,
    clear,
    pick,
    show,
    get I() {
      return I;
    },
    get name() {
      return cur;
    },
    get VIEW() {
      return LAYOUT[cur];
    },
  };
})();
