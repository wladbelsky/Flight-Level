'use strict';
/* The autopilot's strip under the glareshield. `MCP.build(y, W, o)`: along the whole width W; `MCP.show(DESK)`. */

const MCP = {
  H: 6,
  Z: 1.9,
  set: {},
  /* the wide strip: windows [id, name, x, figures, width], buttons [id, words, x, which row, has a bar] */
  WIDE: {
    win: [
      ['spd', 'IAS / MACH', -26.6, 3, 4],
      ['hdg', 'HEADING', -11.9, 3, 4],
      ['vs', 'VERT SPD', 0.4, 5, 5],
      ['alt', 'ALTITUDE', 12.6, 5, 5.2],
      ['crs', 'COURSE', 33.6, 3, 4],
    ],
    key: [
      ['autothr', 'SPD', -31.7, 0],
      ['vnav', 'VNAV', -21.6, 1],
      ['flch', 'FL CH', -21.6, -1],
      ['lnav', 'LNAV', -17.0, 0],
      ['hdghold', 'HDG', -7.0, 0],
      ['vshold', 'V/S', 6.2, 0],
      ['althold', 'ALT', 18.2, 0],
      ['loc', 'LOC', 22.2, 1],
      ['app', 'APP', 22.2, -1],
      ['cmd', 'CMD A', 27.3, 0],
    ],
    light: -36.4,
  },
  /* the narrow one: the same things closer together, the vertical speed's knob without its button beside it */
  TALL: {
    win: [
      ['spd', 'IAS / MACH', -21.4, 3, 3.8],
      ['hdg', 'HEADING', -9.4, 3, 3.8],
      ['vs', 'VERT SPD', 0.2, 5, 4.8],
      ['alt', 'ALTITUDE', 9.8, 5, 4.8],
      ['crs', 'COURSE', 27.6, 3, 3.8],
    ],
    key: [
      ['autothr', 'SPD', -25.4, 0],
      ['vnav', 'VNAV', -17.2, 1],
      ['flch', 'FL CH', -17.2, -1],
      ['lnav', 'LNAV', -13.7, 0],
      ['hdghold', 'HDG', -5.4, 0],
      ['vshold', 'V/S', 4.7, 0],
      ['althold', 'ALT', 14.5, 0],
      ['loc', 'LOC', 18.2, 1],
      ['app', 'APP', 18.2, -1],
      ['cmd', 'CMD A', 22.4, 0],
    ],
    light: -29.3,
  },
  build(y, W, o) {
    const h = this.H,
      z = this.Z,
      cut = o.win.map(([, , x, , w]) => KIT.rrect(w, 1.7, 0.1, x, 1.0, THREE.Path));
    KIT.sootBox(0, y, W + 8, h, 1.5, 1);
    KIT.put('glare', KIT.plate(KIT.rrect(W, h, 0.35), cut, 0.6, 0.14, 8, 4), 0, y, z);
    // the glareshield's lip over it and the box behind
    KIT.put('hollow', KIT.plate(KIT.rrect(W - 0.6, h - 0.5, 0.2), [], 2.2, 0), 0, y + 0.1, z - 1.6);
    KIT.put('plastic', KIT.plate(KIT.rrect(W + 2, 3, 1.1), [], 5, 1, 8, 6), 0, y + h / 2 + 1.75, z + 2.6);
    KIT.sootBox(0, y + h / 2 + 1, W + 8, 2.2, 0.8, 0.95, false);
    for (const [id, name, x, n, w] of o.win) {
      this.set[id] = WINDOW.number(name, x, y + 1.0, z, n, w);
      KNOBS.add(id, x, y - 1.55, z, 0.88, 1.25, { flutes: 22, skirt: 1.08 });
    }
    for (const [id, text, x, row] of o.key) {
      const cy = y + 0.12 + row * 1.22;
      KEYS.add(id, text, x, cy + 0.2, z - 0.02, 1.95, 1.35, { size: 0.29, r: 0.12 });
      WINDOW.bar(id, x, cy - 0.78, z);
    }
    KNOBS.add('light', o.light, y - 0.6, z, 0.72, 1.0, {
      flutes: 16,
      skirt: 0.95,
      stops: ['DIM', '', '', '', '', '', 'BRT'],
      span: 250,
      gap: 0.75,
    });
    KIT.LETTER.print('PANEL', o.light, y + 1.55, z, 0.24);
    KIT.LETTER.print('LIGHT', o.light, y + 1.1, z, 0.24);
    const E = o === this.TALL ? 31 : 38.4;
    for (const x of [-E, ...(o === this.TALL ? [] : [-14.6]), 3.6 * (o === this.TALL ? 0.8 : 1), E])
      for (const e of [-1, 1]) KIT.screw(x, y + e * (h / 2 - 0.5), z, 1.05);
  },
  show(D) {
    this.set.spd(D.spd);
    this.set.hdg(String(D.hdg).padStart(3, '0'));
    this.set.vs(D.vsOn ? (D.vs < 0 ? '-' : '') + String(Math.abs(D.vs)).padStart(4, '0') : '');
    this.set.alt(CFG.metric ? Math.round((D.alt * 0.3048) / 10) * 10 : D.alt);
    this.set.crs(String(D.crs).padStart(3, '0'));
  },
};
