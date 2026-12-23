'use strict';
/* The panel: where everything stands, what can be pressed. Stage 1: a piece of it, to judge the materials by — the
   autopilot's strip, the attitude indicator, the altimeter, lamps and the terminal with its keys. */

const PANEL = (() => {
  const root = new THREE.Group(),
    holes = [],
    hits = []; // what takes a click: { id, x, y, w, h | r, press }
  const hole = p => holes.push(p);

  /* ---------- keys: a size is one instanced mesh, their legends another ---------- */
  const KEYS = {
    all: [],
    byId: {},
    meshes: [],
    add(id, text, x, y, z, w, h, o = {}) {
      const k = { id, text, x, y, z, w, h, r: o.r ?? 0.16, size: o.size ?? 0.36, color: o.color, down: 0, goal: 0 };
      this.all.push(k);
      this.byId[id] = k;
      if (k.r > 0.45 * Math.min(w, h)) KIT.sootDisc(x, y, w / 2, 0.2, 0.95);
      else KIT.sootBox(x, y, w, h, 0.2, 0.95);
      hits.push({ id, x, y, w: w + 0.12, h: h + 0.12, key: k });
      return k;
    },
    build(parent) {
      const { attribute, uv, texture } = THREE.TSL,
        by = new Map();
      for (const k of this.all) {
        const s = [k.w, k.h, k.r].join();
        if (!by.has(s)) by.set(s, []);
        by.get(s).push(k);
      }
      for (const list of by.values()) {
        const q = list[0],
          m = new THREE.InstancedMesh(KIT.plate(KIT.rrect(q.w, q.h, q.r), [], 0.5, 0.09, 6, 4), KIT.M.key, list.length);
        m.castShadow = m.receiveShadow = true;
        m.name = 'keys';
        list.forEach((k, i) => Object.assign(k, { m, i }));
        this.meshes.push(m);
        parent.add(m);
      }
      const n = this.all.length,
        geo = new THREE.PlaneGeometry(1, 1),
        cell = new Float32Array(n * 4),
        mat = new THREE.MeshStandardNodeMaterial();
      this.all.forEach((k, i) => {
        k.cell = KIT.LETTER.cell(k.text, k.size, { color: k.color || '#efeadc' });
        cell.set([k.cell.u0, k.cell.v0, k.cell.u1 - k.cell.u0, k.cell.v1 - k.cell.v0], i * 4);
      });
      geo.setAttribute('cell', new THREE.InstancedBufferAttribute(cell, 4));
      const c = attribute('cell', 'vec4'),
        s = texture(KIT.LETTER.tex, c.xy.add(uv().mul(c.zw)));
      mat.transparent = true;
      mat.depthWrite = false;
      mat.colorNode = s.rgb;
      mat.opacityNode = s.a;
      mat.roughness = 0.6;
      mat.emissiveNode = s.rgb.mul(KIT.U.back);
      this.words = new THREE.InstancedMesh(geo, mat, n);
      this.words.renderOrder = 1;
      this.words.frustumCulled = false;
      parent.add(this.words);
      for (const k of this.all) this.place(k);
    },
    place(k) {
      const m = (this._m = this._m || new THREE.Matrix4()),
        i = this.all.indexOf(k),
        z = k.z + 0.42 - 0.24 * k.down;
      k.m.setMatrixAt(k.i, m.makeTranslation(k.x, k.y, z));
      k.m.instanceMatrix.needsUpdate = true;
      m.makeScale(k.cell.w, k.cell.h, 1).setPosition(k.x, k.y, z + 0.012);
      this.words.setMatrixAt(i, m);
      this.words.instanceMatrix.needsUpdate = true;
    },
    /* true while any of them is on its way */
    update(dt) {
      let moved = false;
      for (const k of this.all) {
        if (k.down === k.goal) continue;
        const v = dt * (k.goal > k.down ? 22 : 11);
        k.down = k.goal > k.down ? Math.min(k.goal, k.down + v) : Math.max(k.goal, k.down - v);
        this.place(k);
        moved = true;
      }
      return moved;
    },
  };

  /* ---------- lamps: coloured caps lit from behind, one instanced mesh ---------- */
  const LAMPS = {
    all: [],
    byId: {},
    add(id, x, y, z, w, h, color) {
      const l = { id, x, y, z, w, h, c: new THREE.Color(color), k: 0, on: 0 };
      this.all.push(l);
      this.byId[id] = l;
    },
    build(parent) {
      const { attribute, uv, float } = THREE.TSL,
        geo = new THREE.PlaneGeometry(1, 1),
        mat = new THREE.MeshStandardNodeMaterial(),
        m = new THREE.Matrix4();
      this.lit = new THREE.InstancedBufferAttribute(new Float32Array(this.all.length * 3), 3);
      this.lit.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('lit', this.lit);
      const p = uv().sub(0.5),
        // (a bulb behind the cap: brighter in its middle)
        spot = float(1.25).sub(p.dot(p).mul(1.7));
      mat.colorNode = attribute('lit', 'vec3').mul(0.12).add(0.03);
      mat.roughness = 0.35;
      mat.emissiveNode = attribute('lit', 'vec3').mul(spot);
      this.mesh = new THREE.InstancedMesh(geo, mat, this.all.length);
      this.mesh.receiveShadow = true;
      this.all.forEach((l, i) => this.mesh.setMatrixAt(i, m.makeScale(l.w, l.h, 1).setPosition(l.x, l.y, l.z)));
      parent.add(this.mesh);
    },
    /* a bulb warms and cools: it takes a moment */
    update(dt) {
      let moved = false;
      this.all.forEach((l, i) => {
        if (Math.abs(l.k - l.on) < 0.004 && l.k === l.last) return;
        l.k = Math.abs(l.k - l.on) < 0.004 ? l.on : lerp(l.k, l.on, 1 - Math.exp(-dt * 14));
        l.last = l.k;
        this.lit.setXYZ(i, l.c.r * l.k, l.c.g * l.k, l.c.b * l.k);
        moved = true;
      });
      if (moved) this.lit.needsUpdate = true;
      return moved;
    },
    set(id, k) {
      this.byId[id].on = k;
    },
  };

  /* a window with a frame, let into a plate whose front is at z */
  function frame(x, y, w, h, z, deep = 0.5) {
    const f = KIT.rrect(w + 0.5, h + 0.5, 0.18);
    KIT.put('black', KIT.plate(f, [KIT.rrect(w, h, 0.1, 0, 0, THREE.Path)], 0.16, 0.05, 6), x, y, z + 0.16);
    KIT.sootBox(x, y, w + 0.5, h + 0.5, 0.18, 0.7);
    for (const [bw, bh, bx, by] of [
      [w, deep, 0, h / 2],
      [w, deep, 0, -h / 2],
    ]) {
      const g = new THREE.PlaneGeometry(bw, bh);
      g.rotateX(((by > 0 ? 1 : -1) * Math.PI) / 2);
      KIT.put('plastic', g, x + bx, y + by, z - deep / 2 + 0.1);
    }
    for (const e of [-1, 1]) {
      const g = new THREE.PlaneGeometry(deep, h);
      g.rotateY((-e * Math.PI) / 2);
      KIT.put('plastic', g, x + (e * w) / 2, y, z - deep / 2 + 0.1);
    }
  }

  /* ---------- seven-segment numbers behind a window ---------- */
  const SEG = [0x3f, 0x06, 0x5b, 0x4f, 0x66, 0x6d, 0x7d, 0x07, 0x7f, 0x6f];
  function digits(x, y, z, n, w = 4.6, h = 1.75) {
    const PXC = 72,
      cv = KIT.canvas(Math.round(w * PXC), Math.round(h * PXC)),
      g = cv.getContext('2d'),
      m = KIT.mesh(KIT.screen(cv, 1), new THREE.PlaneGeometry(w, h), false);
    m.position.set(x, y, z);
    root.add(m);
    let was = null;
    return s => {
      if (s === was) return;
      was = s;
      const W = cv.width,
        H = cv.height,
        dh = H * 0.68,
        dw = dh * 0.52,
        gap = dw * 0.42,
        x0 = (W - n * dw - (n - 1) * gap) / 2 + dw * 0.08;
      g.fillStyle = '#0c0a08';
      g.fillRect(0, 0, W, H);
      s = String(s).padStart(n, ' ');
      for (let i = 0; i < n; i++) {
        const code = s[i] === ' ' ? 0 : s[i] === '-' ? 0x40 : SEG[+s[i]],
          t = dh * 0.1;
        g.save();
        g.translate(x0 + i * (dw + gap), (H - dh) / 2);
        g.transform(1, 0, -0.1, 1, dh * 0.05, 0);
        const seg = (on, a, b, c, d) => {
          g.fillStyle = on ? '#ffe2b0' : '#1b1712';
          const e = t * 0.5,
            hz = b === d;
          g.beginPath();
          if (hz) {
            g.moveTo(a + e * 0.4, b);
            g.lineTo(a + e * 1.4, b - e);
            g.lineTo(c - e * 1.4, b - e);
            g.lineTo(c - e * 0.4, b);
            g.lineTo(c - e * 1.4, b + e);
            g.lineTo(a + e * 1.4, b + e);
          } else {
            g.moveTo(a, b + e * 0.4);
            g.lineTo(a + e, b + e * 1.4);
            g.lineTo(a + e, d - e * 1.4);
            g.lineTo(a, d - e * 0.4);
            g.lineTo(a - e, d - e * 1.4);
            g.lineTo(a - e, b + e * 1.4);
          }
          g.fill();
        };
        const M = dh / 2;
        seg(code & 1, 0, 0, dw, 0);
        seg(code & 2, dw, 0, dw, M);
        seg(code & 4, dw, M, dw, dh);
        seg(code & 8, 0, dh, dw, dh);
        seg(code & 16, 0, M, 0, dh);
        seg(code & 32, 0, 0, 0, M);
        seg(code & 64, 0, M, dw, M);
        g.restore();
      }
      m.material.userData.tex.needsUpdate = true;
    };
  }

  /* ---------- the autopilot's strip under the glareshield ---------- */
  const MCP = { y: 11.3, h: 6.0, z: 1.9 };
  const out = {};
  function strip(W) {
    const { y, h, z } = MCP,
      win = [
        ['IAS/MACH', -16.4, 3, 'spd'],
        ['HEADING', -3.2, 3, 'hdg'],
        ['ALTITUDE', 10.4, 5, 'alt'],
      ],
      cut = win.map(([, x, n]) => KIT.rrect(n > 3 ? 5.4 : 4, 1.7, 0.1, x, 1.15, THREE.Path));
    KIT.sootBox(0, y, W + 8, h, 1.5, 1);
    KIT.put('glare', KIT.plate(KIT.rrect(W, h, 0.35), cut, 0.6, 0.14, 8, 4), 0, y, z);
    // the glareshield's lip over it and the box behind
    KIT.put('hollow', KIT.plate(KIT.rrect(W - 0.6, h - 0.5, 0.2), [], 2.2, 0), 0, y + 0.1, z - 1.6);
    KIT.put('plastic', KIT.plate(KIT.rrect(W + 2, 3, 1.1), [], 5, 1, 8, 6), 0, y + h / 2 + 1.75, z + 2.6);
    KIT.sootBox(0, y + h / 2 + 1, W + 8, 2.2, 0.8, 0.95, false);
    for (const [name, x, n, id] of win) {
      const w = n > 3 ? 5.4 : 4;
      frame(x, y + 1.15, w, 1.7, z);
      out[id] = digits(x, y + 1.15, z - 0.35, n, w, 1.7);
      KIT.put('glass', new THREE.PlaneGeometry(w, 1.7), x, y + 1.15, z - 0.02);
      KIT.LETTER.print(name, x, y + 2.52, z, 0.24);
      const kn = KIT.knob(0.88, 1.25, { flutes: 22, skirt: 1.08 });
      kn.position.set(x, y - 1.45, z);
      KIT.sootDisc(x, y - 1.45, 1.1, 0.45, 0.95);
      root.add(kn);
      out[id + 'Knob'] = kn;
      hits.push({ id, x, y: y - 1.45, r: 1.2, knob: kn });
    }
    // the lit buttons
    for (const [id, text, x, dy] of [
      ['autothr', 'SPD', -20.6, -0.1],
      ['vnav', 'VNAV', -12.4, 1.2],
      ['flch', 'FL CH', -12.4, -1.1],
      ['lnav', 'LNAV', -9.4, 1.2],
      ['hdghold', 'HDG', 1.2, 1.2],
      ['loc', 'LOC', 4.2, 1.2],
      ['app', 'APP', 4.2, -1.1],
      ['althold', 'ALT', 15.6, 1.2],
      ['cmd', 'CMD A', 20.2, -0.1],
    ]) {
      KEYS.add(id, text, x, y + dy, z - 0.02, 1.9, 1.35, { size: 0.27, r: 0.12 });
      LAMPS.add(id, x, y + dy - 0.98, z + 0.02, 1.15, 0.16, '#46ff6a');
      KIT.put(
        'black',
        KIT.plate(KIT.rrect(1.45, 0.36, 0.08), [KIT.rrect(1.15, 0.16, 0.03, 0, 0, THREE.Path)], 0.08, 0.03, 4),
        x,
        y + dy - 0.98,
        z + 0.08
      );
    }
    for (const x of [-W / 2 + 1, -6.6, 7.4, W / 2 - 1])
      for (const e of [-1, 1]) KIT.screw(x, y + e * (h / 2 - 0.62), z, 1.05);
  }

  /* ---------- the terminal: a tube, keys beside it, letters and numbers under it ---------- */
  function terminal(cx, cy) {
    const w = 15.8,
      h = 20.8,
      z = 0.55,
      sw = 10.6,
      sh = 7.7,
      sy = 5.75;
    hole(KIT.rrect(w - 1, h - 1, 0.3, cx, cy, THREE.Path));
    KIT.sootBox(cx, cy, w, h, 0.6, 0.9);
    KIT.put(
      'panel',
      KIT.plate(KIT.rrect(w, h, 0.45), [KIT.rrect(sw, sh, 0.55, 0, sy, THREE.Path)], 0.7, 0.13, 10, 4),
      cx,
      cy,
      z
    );
    KIT.put('hollow', new THREE.PlaneGeometry(w - 0.5, h - 0.5), cx, cy, z - 1.6);
    // the tube's frame: a sloped collar down to the glass
    const collar = KIT.rrect(sw + 0.7, sh + 0.7, 0.7);
    KIT.put(
      'black',
      KIT.plate(collar, [KIT.rrect(sw - 0.25, sh - 0.25, 0.5, 0, 0, THREE.Path)], 0.28, 0.12, 12, 4),
      cx,
      cy + sy,
      z + 0.22
    );
    KIT.sootBox(cx, cy + sy, sw + 0.7, sh + 0.7, 0.25, 0.75);
    const cv = KIT.canvas(1024, Math.round((1024 * sh) / sw)),
      tube = KIT.dome(sw, sh, 0.28),
      scr = KIT.mesh(KIT.screen(cv, 0.95), tube, false);
    scr.position.set(cx, cy + sy, z - 0.5);
    root.add(scr);
    const glass = KIT.mesh('tube', tube, false);
    glass.receiveShadow = false;
    glass.renderOrder = 5;
    glass.position.set(cx, cy + sy, z - 0.47);
    root.add(glass);
    out.cdu = { cv, g: cv.getContext('2d'), tex: scr.material.userData.tex };
    const K = (id, t, x, y, a, b, o) => KEYS.add(id, t, cx + x, cy + y, z, a, b, o);
    for (let i = 0; i < 6; i++)
      for (const [e, s] of [
        [-1, 'L'],
        [1, 'R'],
      ])
        K('lsk' + s + (i + 1), '–', e * 6.68, sy + 2.55 - i * 1.13, 1.05, 0.72, { size: 0.34, r: 0.1 });
    [
      ['RTE', 'DEP\nARR', 'LEGS', 'PROG', 'LOG'],
      ['DIR', 'NEXT\nAPT', 'BOOK', 'PREV', 'NEXT'],
    ].forEach((row, j) =>
      row.forEach((t, i) =>
        K('fn' + t.replace('\n', ''), t, -5.75 + i * 2.3, 0.72 - j * 1.32, 2.0, 1.08, {
          size: t.includes('\n') ? 0.22 : 0.28,
          r: 0.12,
        })
      )
    );
    K('EXEC', 'EXEC', 5.9, 0.06, 1.75, 1.2, { size: 0.28, r: 0.12 });
    LAMPS.add('exec', cx + 5.9, cy + 0.98, z + 0.03, 1.2, 0.16, '#ffffff');
    KIT.put(
      'black',
      KIT.plate(KIT.rrect(1.5, 0.36, 0.08), [KIT.rrect(1.2, 0.16, 0.03, 0, 0, THREE.Path)], 0.08, 0.03, 4),
      cx + 5.9,
      cy + 0.98,
      z + 0.08
    );
    const row = i => -2.2 - i * 1.4;
    ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', '±'].forEach((t, i) =>
      K('k' + t, t, -6.2 + (i % 3) * 1.42, row(1 + Math.floor(i / 3)), 1.16, 1.16, { size: 0.5, r: 0.56 })
    );
    [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ', '/', 'SP', 'DEL', 'CLR'].forEach((t, i) =>
      K('k' + t, t, -1.42 + (i % 5) * 1.82, row(Math.floor(i / 5)), 1.5, 1.14, {
        size: t.length > 1 ? 0.27 : 0.46,
        r: 0.14,
      })
    );
    for (const a of [-1, 1])
      for (const b of [-1, 1]) KIT.screw(cx + a * (w / 2 - 0.42), cy + b * (h / 2 - 0.42), z, 0.85);
  }

  /* ---------- captions: black letters over a lamp: dark, they are not to be read ---------- */
  function captions(x, y, rows) {
    const w = 3.2,
      h = 1.02,
      n = rows[0].length,
      m = rows.length,
      W = n * w + 0.5,
      H = m * h + 0.5;
    KIT.sootBox(x, y, W, H, 0.3, 0.8);
    KIT.put('black', KIT.plate(KIT.rrect(W, H, 0.12), [], 0.2, 0.06, 4), x, y, 0.2);
    rows.forEach((row, j) =>
      row.forEach(([id, text, color], i) => {
        const cx = x + (i - (n - 1) / 2) * w,
          cy = y - (j - (m - 1) / 2) * h;
        LAMPS.add(id, cx, cy, 0.225, w - 0.14, h - 0.14, color);
        KIT.LETTER.print(text, cx, cy, 0.225, 0.27, { color: '#000000' });
      })
    );
  }

  let alt, adi;
  const VIEW = { W: 53.3, H: 30, y: 0.4 };
  function build() {
    const W = 58;
    terminal(16.55, -3.45);
    adi = DIALS.attitude(-17.6, 0.9);
    alt = DIALS.altimeter(-4.2, 1.9);
    // the gear's three lamps
    for (const [id, t, x, y] of [
      ['gearN', 'NOSE', -4.2, -6.2],
      ['gearL', 'LEFT', -6.3, -8.4],
      ['gearR', 'RIGHT', -2.1, -8.4],
    ]) {
      KIT.sootBox(x, y, 1.9, 1.5, 0.3, 0.85);
      KIT.put('black', KIT.plate(KIT.rrect(1.95, 1.5, 0.14), [], 0.22, 0.07, 5), x, y, 0.22);
      LAMPS.add(id, x, y, 0.245, 1.55, 1.1, '#2dff57');
      KIT.LETTER.print(t, x, y, 0.245, 0.25, { color: '#000000' });
    }
    KIT.LETTER.print('LANDING GEAR', -4.2, -10.2, 0, 0.27);
    captions(-17.6, -9.6, [
      [
        ['ap', 'AUTOPILOT', '#ff3b22'],
        ['cfg', 'CONFIG', '#ff3b22'],
        ['altn', 'ALT ALERT', '#ffae2b'],
      ],
      [
        ['ice', 'ICE DET', '#ffae2b'],
        ['fuel', 'FUEL LOW', '#ffae2b'],
        ['door', 'DOORS', '#ffae2b'],
      ],
    ]);
    strip(W);
    const top = MCP.y - MCP.h / 2 + 1.4,
      bottom = -VIEW.H / 2 - 3,
      s = KIT.rrect(W, top - bottom, 0.1, 0, (top + bottom) / 2);
    KIT.put('panel', KIT.plate(s, holes, 0.3, 0.05, 48), 0, 0, 0);
    KIT.put('hollow', new THREE.PlaneGeometry(W, VIEW.H + 6), 0, 0, -9);
    for (const x of [-23.9, -10.6, 2.2, 7.6])
      for (const y of [6.6, -5.2, -12.9]) if (!(x === -10.6 && y === 6.6)) KIT.screw(x, y, 0, 1.15);
    KEYS.build(root);
    LAMPS.build(root);
    KIT.makeScrews(root);
    KIT.flush(root);
    return root;
  }

  /* what stands at a place of the panel */
  function at(x, y) {
    for (const h of hits) {
      if (h.r ? Math.hypot(x - h.x, y - h.y) < h.r : Math.abs(x - h.x) < h.w / 2 && Math.abs(y - h.y) < h.h / 2)
        return h;
    }
    return null;
  }

  return {
    root,
    hole,
    build,
    at,
    KEYS,
    LAMPS,
    VIEW,
    out,
    get alt() {
      return alt;
    },
    get adi() {
      return adi;
    },
  };
})();
