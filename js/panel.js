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
    /* What they protect, by systems, as they are lettered in a cockpit (the user, 2026-12-24: numbers alone said nothing):
       'WORD WORD amperes'; the last word but the number goes under the others */
    SYSTEMS: {
      RADIO:
        'VHF 1 5|VHF 2 5|HF 1 15|HF 2 15|VOR 1 2|VOR 2 2|DME 1 1|DME 2 1|ADF 1 1|ADF 2 1|XPDR 1 3|XPDR 2 3|SELCAL 1|INTERCOM 2|AUDIO CAPT 1|AUDIO F/O 1|VOICE REC 1|MARKER BCN 1',
      INSTRUMENTS:
        'ADI CAPT 2|ADI F/O 2|HSI CAPT 2|HSI F/O 2|COMPASS 1 1|COMPASS 2 1|AIR DATA 1 3|AIR DATA 2 3|ALTIM CAPT 1|ALTIM F/O 1|RADIO ALT 2|VERT SPEED 1|TURN & SLIP 1|CLOCK 1|MAP DISPLAY 7½|FLIGHT REC 3|WX RADAR 5|TCAS 3',
      AUTOPILOT:
        'A/P CMD A 5|A/P CMD B 5|A/P SERVO 3|FLT DIR 1 2|FLT DIR 2 2|AUTO THROTTLE 5|YAW DAMP 3|MACH TRIM 2|STAB TRIM 7½|ILS 1 2|ILS 2 2|TERMINAL 5|KEYBOARD 1|MODE PANEL 3',
      ENGINES:
        'START 1 5|START 2 5|IGN L 1 3|IGN R 1 3|IGN L 2 3|IGN R 2 3|N1 IND 1|EGT IND 1|OIL PRESS 1|OIL QTY 1|OIL TEMP 1|REVERSE 1 5|REVERSE 2 5|VIB IND 1|FIRE DET 1 2|FIRE DET 2 2|FIRE EXT 1 5|FIRE EXT 2 5',
      FUEL: 'PUMP L FWD 10|PUMP L AFT 10|PUMP R FWD 10|PUMP R AFT 10|PUMP CTR L 15|PUMP CTR R 15|X-FEED VALVE 3|SPAR VLV 1 5|SPAR VLV 2 5|FLOW 1 1|FLOW 2 1|QTY IND 2|TEMP IND 1|HEAT 1 3|HEAT 2 3|FUELING CTRL 5',
      HYDRAULICS:
        'PUMP A 25|PUMP B 25|STBY PUMP 25|PRESS A 1|PRESS B 1|QTY IND 1|SHUTOFF A 3|SHUTOFF B 3|OVHT WARN 1|RUDDER STBY 5',
      'GEAR & FLAPS':
        'GEAR CTRL 5|GEAR IND 2|GEAR WARN 2|NOSE STEER 3|ANTI SKID L 5|ANTI SKID R 5|AUTO BRAKE 5|BRAKE TEMP 1|FLAP CTRL 5|FLAP IND 1|SLAT CTRL 5|SPOILER 5|AIR GND 2',
      ELECTRICAL:
        'GEN 1 CTRL 5|GEN 2 CTRL 5|APU GEN 5|BUS TIE 1 3|BUS TIE 2 3|BATTERY 25|BATT CHGR 25|TR 1 25|TR 2 25|INVERTER 25|EXT POWER 5|STBY BUS 10|VOLT METER 1',
      'AIR SYSTEMS':
        'PACK L 5|PACK R 5|BLEED 1 3|BLEED 2 3|TEMP CTRL 2|CABIN PRESS 3|OUTFLOW VALVE 5|RECIRC FAN 10|EQUIP COOL 7½|ALT WARN 1|DUCT OVHT 1',
      'ICE & RAIN':
        'PITOT L 5|PITOT R 5|STATIC HEAT 5|WINDOW L 15|WINDOW R 15|WING A/I 5|ENG 1 A/I 5|ENG 2 A/I 5|WIPER L 10|WIPER R 10|ICE DET 3|RAIN REP 3',
      LIGHTS:
        'LANDING L 15|LANDING R 15|TAXI 10|STROBE 7½|BEACON 5|NAV LT 5|LOGO 5|WING LT 5|PANEL CAPT 7½|PANEL F/O 7½|FLOOD 5|DOME 3|MAP LT 2|LAMP TEST 1',
      'CABIN & WARNING':
        'SEAT BELTS 2|NO SMOKE 2|PASS ADDR 5|CREW CALL 2|DOOR WARN 1|MASTER CAUT 2|CONFIG WARN 2|STALL WARN 5|GPWS 3|ALT ALERT 1|OXYGEN 3|GALLEY 25|WATER HEAT 10|LAV SMOKE 1',
    },
    ROWS: 4, // of breakers to a system, five in a row, under its name
    build(root, half) {
      const list = (this.list = []),
        said = [],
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
        ),
        names = Object.keys(this.SYSTEMS),
        W = 11.75, // a system's width, H its height
        H = 12.5;
      // three systems one under another, four times to either side (the last ones come into sight on 32 : 9)
      for (let k = 0; k < 4; k++)
        for (const e of [-1, 1])
          for (let j = 0; j < 3; j++) {
            const name = names[(k * 6 + (e > 0 ? 3 : 0) + j) % names.length],
              left = e * (half + 1.3 + (k + 0.5) * W) - W / 2,
              top = 15.1 - j * H,
              all = this.SYSTEMS[name].split('|');
            said.push([name, left + W / 2, top, 0.42]);
            all.slice(0, this.ROWS * 5).forEach((t, i) => {
              const [, what, amps] = /^(.*) (\S+)$/.exec(t),
                x = left + 1.18 + (i % 5) * 2.35,
                y = top - 1.35 - Math.floor(i / 5) * 2.75;
              list.push([x, y, amps, name + '|' + what]);
              // (two lines where it is long: the break nearest the middle)
              const cut = [...what.matchAll(/ /g)]
                .map(m => m.index)
                .sort((a, b) => Math.abs(a - what.length / 2) - Math.abs(b - what.length / 2))[0];
              said.push([what.length > 7 && cut ? what.slice(0, cut) + '\n' + what.slice(cut + 1) : what, x, y, 0]);
            });
          }
      list.sort((a, b) => Math.abs(a[0]) - Math.abs(b[0]));
      const m = (this.mesh = new THREE.InstancedMesh(cap, KIT.M.black, list.length)),
        M = new THREE.Matrix4();
      list.forEach(([x, y, amps, id], i) => {
        m.setMatrixAt(i, M.makeTranslation(x, y, 0));
        DECK.hits.push({ id: 'cb:' + id, kind: 'cb', x, y, z: 0.5, r: 0.6, it: null });
        KIT.sootDisc(x, y, 0.5, 0.2, 0.9);
        KIT.LETTER.print(amps, x, y, 0.68, 0.24);
      });
      for (const [t, x, y, size] of said)
        KIT.LETTER.print(t, x, size ? y : y - (t.includes('\n') ? 1.1 : 0.87), 0, size || 0.31);
      for (const e of [-1, 1])
        for (let k = 0; k < 4; k++) {
          const x = e * (half + 1.3 + k * W);
          KIT.put('white', new THREE.PlaneGeometry(0.06, 36), x, -3.5, 0.012);
          for (const y of [16, -22]) KIT.screw(x, y, 0, 1.15);
          for (const j of [1, 2])
            KIT.put('white', new THREE.PlaneGeometry(W - 1, 0.05), x + (e * W) / 2, 15.1 - j * H + 0.75, 0.012);
        }
      m.castShadow = m.receiveShadow = true;
      m.frustumCulled = false;
      root.add(KIT.layer(m, KIT.STILL));
      // the white collar that is seen of one that has sprung out (seen straight on it must stand out beside the cap)
      const ring = KIT.turn(
        [
          [0.53, 0],
          [0.53, 0.06],
          [0.34, 0.08],
          [0.34, 0.36],
          [0, 0.36],
        ],
        16
      );
      this.rings = new THREE.InstancedMesh(ring, KIT.M.white, list.length + 1);
      this.rings.frustumCulled = false;
      root.add(KIT.layer(this.rings, KIT.STILL));
      this.place();
    },
    /* those that are out stand out (js/breakers.js) */
    place() {
      if (!this.mesh) return;
      const M = new THREE.Matrix4();
      let n = 0;
      this.list.forEach(([x, y, , id], i) => {
        const out = CB.out.has(id);
        this.mesh.setMatrixAt(i, M.makeTranslation(x, y, out ? 0.34 : 0));
        if (out) this.rings.setMatrixAt(n++, M.makeTranslation(x, y, 0.06));
      });
      this.mesh.instanceMatrix.needsUpdate = this.rings.instanceMatrix.needsUpdate = true;
      // (one is always there, behind the panel: made only when the first springs out, it would hold up a frame)
      this.rings.setMatrixAt(n, M.makeTranslation(0, 0, -20));
      this.rings.count = n + 1;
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
    {
      // the captions, and beside them the two large lamps one presses (js/alarm.js)
      const [x, y] = L.warn,
        red = '#ff3b22',
        amber = '#ffae2b',
        white = '#e9e4d6',
        cap = (id, t, c) => [id, t, c];
      WINDOW.captions(
        x + 1.7,
        y,
        [
          [
            cap('ap', 'AUTOPILOT', red),
            cap('config', 'CONFIG', red),
            cap('engfail', 'ENG FAIL', red),
            cap('cabinalt', 'CABIN ALT', red),
          ],
          [
            cap('ice', 'ICE DET', amber),
            cap('fuellow', 'FUEL LOW', amber),
            cap('fuelpress', 'FUEL PRESS', amber),
            cap('hyd', 'HYD PRESS', amber),
          ],
          [
            cap('start', 'ENG START', amber),
            cap('pitot', 'PITOT HEAT', amber),
            cap('altalert', 'ALT ALERT', amber),
            cap('doors', 'DOORS', amber),
          ],
          [
            cap('turb', 'TURB', amber),
            cap('brakes', 'AUTO BRK', amber),
            cap('seatbelt', 'SEAT BELTS', white),
            cap('landlt', 'LDG LIGHTS', white),
          ],
        ],
        2.85,
        0.9,
        0.26
      );
      WINDOW.captions(
        x - 6.05,
        y,
        [[cap('mwarn', 'MASTER\nWARNING', red)], [cap('mcaut', 'MASTER\nCAUTION', amber)]],
        2.7,
        1.8,
        0.33
      );
      for (const [id, e] of [
        ['mwarn', 1],
        ['mcaut', -1],
      ])
        DECK.hits.push({ id, kind: 'lamp', x: x - 6.05, y: y + e * 0.9, z: 0.23, w: 2.6, h: 1.7, it: null });
    }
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
      KIT.LETTER.print('DH', x - 2.05, y - 3.4, DIALS.LIFT, 0.3, { align: 'left' });
      const [p, q] = L.clock;
      // (the stopwatch goes, stops and is set back by one button: nothing to turn)
      const rim = [
        [0.62, 0],
        [0.62, 0.17],
        [0.6, 0.2],
        [0.56, 0.2],
        [0.54, 0.16],
        [0.54, 0],
      ];
      KIT.put('metal', KIT.turn(rim, 48), p - 2.75, q - 2.75, DIALS.LIFT);
      KEYS.add('chr', '', p - 2.75, q - 2.75, DIALS.LIFT, 1.04, 1.04, { r: 0.52, ring: 0.33 });
      KIT.LETTER.print('CHR', p - 2.05, q - 3.4, DIALS.LIFT, 0.3, { align: 'left' });
    }
    // the plate behind it all
    const top = L.strip[1] - MCP.H / 2 + 1.4,
      bottom = -44,
      s = KIT.rrect(190, top - bottom, 0.1, 0, (top + bottom) / 2);
    for (const [x, y] of L.screws) KIT.screw(x, y, 0, 1.15);
    BREAKERS.build(DECK.root, F);
    PLACARD.build(DECK.root);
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
    if (I.clock) I.clock.set({ utc: S.utc, chrono: CB.dead('clock') ? null : D.chrono });
    if (I.flaps) I.flaps.set(S);
    I.eng.forEach((e, i) => e.set((i < 2 ? S.n1 : S.egt)[i % 2]));
    I.fuel.forEach((f, i) =>
      f(CB.dead(['ff0', 'ff1', 'qty'][i]) ? '' : i < 2 ? (S.ff[i] / 1000).toFixed(2) : Math.round(S.fuel / 10) * 10)
    );
    I.gear.set(S);
    if (I.nav) I.nav(CB.dead('vor') ? '' : D.nav.toFixed(2));
    MCP.show(D);
    ND.work(3);
    // (the map is drawn a few times a second, or at once when something is chosen on it)
    if (D.ndDirty || T - ndAt > 0.2 || T < ndAt) {
      ndAt = T;
      D.ndDirty = false;
      // (it knows the height over the ground and the turn by itself: those two dials may be dead)
      ND.draw({ ...S, ra: FLY.S.ra, turn: FLY.S.turn }, D);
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
