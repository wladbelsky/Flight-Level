'use strict';
/* What the panel is hung with: `DECK` — its root, the holes cut in its plate, what takes a click —, the keys, the lamps,
   the knobs, windows with numbers behind them. */

const DECK = {
  root: new THREE.Group(),
  holes: [],
  hits: [], // { id, kind: 'key' | 'knob' | 'lever', x, y, z (the plane it is pressed on), w, h | r, it }
  still: true, // something of the still layer has moved: it is drawn anew (js/main.js)
  hole(p) {
    this.holes.push(p);
  },
  /* what a ray finds: `at(z)` → where it goes through that plane */
  find(at) {
    for (const h of this.hits) {
      const [x, y] = at(h.z);
      if (h.r ? Math.hypot(x - h.x, y - h.y) < h.r : Math.abs(x - h.x) < h.w / 2 && Math.abs(y - h.y) < h.h / 2)
        return h;
    }
    return null;
  },
};

/* ---------- keys: a size is one instanced mesh, all their legends another ---------- */
const KEYS = {
  all: [],
  byId: {},
  add(id, text, x, y, z, w, h, o = {}) {
    const k = { id, text, x, y, z, w, h, r: o.r ?? 0.16, size: o.size ?? 0.36, color: o.color, down: 0, goal: 0 };
    // (`ring`: a lit one on its cap, so far from the middle)
    if (o.ring) {
      k.ring = KIT.layer(KIT.mesh('lit', new THREE.RingGeometry(o.ring - 0.09, o.ring, 48), false), KIT.STILL);
      DECK.root.add(k.ring);
    }
    this.all.push(k);
    this.byId[id] = k;
    if (k.r > 0.45 * Math.min(w, h)) KIT.sootDisc(x, y, w / 2, 0.2, 0.95);
    else KIT.sootBox(x, y, w, h, 0.2, 0.95);
    DECK.hits.push({ id, kind: 'key', x, y, z: z + 0.4, w: w + 0.12, h: h + 0.12, it: k });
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
        g = KIT.plate(KIT.rrect(q.w, q.h, q.r), [], 0.5, 0.09, 5, 3),
        m = new THREE.InstancedMesh(g, KIT.M.key, list.length);
      m.castShadow = m.receiveShadow = true;
      m.name = 'keys';
      m.renderOrder = -9;
      m.frustumCulled = false;
      list.forEach((k, i) => Object.assign(k, { m, i }));
      parent.add(KIT.layer(m, KIT.STILL));
    }
    const n = this.all.length,
      geo = new THREE.PlaneGeometry(1, 1),
      cell = new Float32Array(n * 4);
    this.all.forEach((k, i) => {
      k.n = i;
      k.cell = KIT.LETTER.cell(k.text, k.size, { color: k.color || '#efeadc' });
      cell.set([k.cell.u0, k.cell.v0, k.cell.u1 - k.cell.u0, k.cell.v1 - k.cell.v0], i * 4);
    });
    geo.setAttribute('cell', new THREE.InstancedBufferAttribute(cell, 4));
    if (!this.mat) {
      const c = attribute('cell', 'vec4'),
        s = texture(KIT.LETTER.tex, c.xy.add(uv().mul(c.zw))),
        mat = (this.mat = new THREE.MeshStandardNodeMaterial());
      mat.transparent = true;
      mat.depthWrite = false;
      mat.colorNode = s.rgb;
      mat.opacityNode = s.a;
      mat.roughness = 0.6;
      mat.emissiveNode = s.rgb.mul(KIT.U.back);
    }
    this.words = new THREE.InstancedMesh(geo, this.mat, n);
    this.words.renderOrder = 1;
    this.words.frustumCulled = false;
    parent.add(KIT.layer(this.words, KIT.STILL));
    for (const k of this.all) this.place(k);
  },
  _m: new THREE.Matrix4(),
  place(k) {
    const m = this._m,
      z = k.z + 0.42 - 0.24 * k.down;
    k.m.setMatrixAt(k.i, m.makeTranslation(k.x, k.y, z));
    k.m.instanceMatrix.needsUpdate = true;
    m.makeScale(k.cell.w, k.cell.h, 1).setPosition(k.x, k.y, z + 0.012);
    this.words.setMatrixAt(k.n, m);
    this.words.instanceMatrix.needsUpdate = true;
    if (k.ring) k.ring.position.set(k.x, k.y, z + 0.012);
  },
  update(dt) {
    for (const k of this.all) {
      if (k.down === k.goal) continue;
      const v = dt * (k.goal > k.down ? 22 : 11);
      k.down = k.goal > k.down ? Math.min(k.goal, k.down + v) : Math.max(k.goal, k.down - v);
      this.place(k);
      DECK.still = true;
    }
  },
};

/* ---------- lamps: coloured caps lit from behind, one instanced mesh ---------- */
const LAMPS = {
  all: [],
  byId: {},
  add(id, x, y, z, w, h, color) {
    const l = { id, x, y, z, w, h, c: new THREE.Color(color), k: 0, on: 0, last: -1 };
    this.all.push(l);
    this.byId[id] = l;
  },
  build(parent) {
    const { attribute, uv, float } = THREE.TSL,
      geo = new THREE.PlaneGeometry(1, 1),
      m = new THREE.Matrix4();
    this.lit = new THREE.InstancedBufferAttribute(new Float32Array(this.all.length * 3), 3);
    this.lit.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('lit', this.lit);
    if (!this.mat) {
      const p = uv().sub(0.5),
        // (a bulb behind the cap: brighter in its middle)
        spot = float(1.25).sub(p.dot(p).mul(1.7)),
        mat = (this.mat = new THREE.MeshStandardNodeMaterial());
      mat.colorNode = attribute('lit', 'vec3').mul(0.12).add(0.03);
      mat.roughness = 0.35;
      mat.emissiveNode = attribute('lit', 'vec3').mul(spot);
    }
    this.mesh = new THREE.InstancedMesh(geo, this.mat, this.all.length);
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.all.forEach((l, i) => this.mesh.setMatrixAt(i, m.makeScale(l.w, l.h, 1).setPosition(l.x, l.y, l.z)));
    parent.add(KIT.layer(this.mesh, KIT.LIVE));
  },
  /* a bulb warms and cools: it takes a moment */
  update(dt) {
    let moved = false;
    this.all.forEach((l, i) => {
      if (l.k === l.on && l.k === l.last) return;
      l.k = Math.abs(l.k - l.on) < 0.004 ? l.on : lerp(l.k, l.on, 1 - Math.exp(-dt * 14));
      l.last = l.k;
      this.lit.setXYZ(i, l.c.r * l.k, l.c.g * l.k, l.c.b * l.k);
      moved = true;
    });
    if (moved) this.lit.needsUpdate = true;
  },
  set(id, k) {
    if (this.byId[id]) this.byId[id].on = +k;
  },
};

/* ---------- knobs: a click on the right half turns one step on, on the left one back ---------- */
const KNOBS = {
  byId: {},
  /* `stops`: a selector — its positions' words round it, `span` degrees in all; else it turns freely */
  add(id, x, y, z, r, h, o = {}) {
    const m = KIT.knob(r, h, o),
      k = { id, m, a: 0, goal: 0, stops: o.stops || null, span: o.span || 0, step: o.step || 15 };
    m.position.set(x, y, z);
    KIT.sootDisc(x, y, (o.skirt || r) * 1.02, 0.4, 0.95);
    if (k.stops)
      k.stops.forEach((s, i) => {
        const [p, q] = this.at(k, i, r + (o.gap ?? 0.55));
        KIT.LETTER.print(s, x + p, y + q, z, o.size ?? 0.2);
      });
    DECK.root.add(m);
    DECK.hits.push({ id, kind: 'knob', x, y, z: z + h * 0.8, r: Math.max(r * 1.15, (o.skirt || r) * 1.05), it: k });
    this.byId[id] = k;
    return k;
  },
  deg: (k, i) => (i / Math.max(1, k.stops.length - 1) - 0.5) * k.span,
  at(k, i, r) {
    const a = this.deg(k, i) * DEG;
    return [r * Math.sin(a), r * Math.cos(a)];
  },
  /* put at a stop */
  to(id, i) {
    const k = this.byId[id];
    if (k) k.goal = this.deg(k, i);
  },
  nudge(id, d) {
    const k = this.byId[id];
    if (k && !k.stops) k.goal += d * k.step;
  },
  update(dt) {
    for (const id in this.byId) {
      const k = this.byId[id];
      if (k.a === k.goal) continue;
      k.a = Math.abs(k.a - k.goal) < 0.3 ? k.goal : lerp(k.a, k.goal, 1 - Math.exp(-dt * 24));
      k.m.rotation.z = -k.a * DEG;
      DECK.still = true;
    }
  },
};

/* ---------- windows and numbers ---------- */
const WINDOW = {
  /* a frame let into a plate whose front is at z, w × h clear inside */
  frame(x, y, w, h, z, deep = 0.5) {
    KIT.put(
      'black',
      KIT.plate(KIT.rrect(w + 0.5, h + 0.5, 0.18), [KIT.rrect(w, h, 0.1, 0, 0, THREE.Path)], 0.16, 0.05, 5),
      x,
      y,
      z + 0.16
    );
    this.mask(x, y, w, h, z + 0.12);
    KIT.sootBox(x, y, w + 0.5, h + 0.5, 0.18, 0.7);
    for (const e of [-1, 1]) {
      const a = new THREE.PlaneGeometry(w, deep),
        b = new THREE.PlaneGeometry(deep, h);
      a.rotateX((e * Math.PI) / 2);
      b.rotateY((-e * Math.PI) / 2);
      for (const m of ['mask', 'plastic']) {
        KIT.put(m, a.clone(), x, y + (e * h) / 2, z - deep / 2 + 0.1);
        KIT.put(m, b.clone(), x + (e * w) / 2, y, z - deep / 2 + 0.1);
      }
    }
  },
  /* the live layer's own rim round a window */
  mask(x, y, w, h, z, r = 0.1) {
    KIT.put(
      'mask',
      KIT.sheet(KIT.rrect(w + 1.6, h + 1.6, r), 1, 1, [KIT.rrect(w, h, r, 0, 0, THREE.Path)], 6),
      x,
      y,
      z
    );
  },
  SEG: [0x3f, 0x06, 0x5b, 0x4f, 0x66, 0x6d, 0x7d, 0x07, 0x7f, 0x6f],
  /* seven-segment numbers: → set(string); a point stands after the figure it follows */
  digits(x, y, z, n, w, h, color = '#ffe2b0') {
    const px = 60,
      cv = KIT.canvas(Math.round(w * px), Math.round(h * px)),
      g = cv.getContext('2d'),
      m = KIT.mesh(KIT.screen(cv, 1), new THREE.PlaneGeometry(w, h), false);
    m.position.set(x, y, z);
    DECK.root.add(m);
    let was = null;
    return s => {
      s = String(s);
      if (s === was) return;
      was = s;
      const W = cv.width,
        H = cv.height,
        dh = Math.min(H * 0.68, W / n / 0.8),
        dw = dh * 0.52,
        gap = dw * 0.42,
        x0 = (W - n * dw - (n - 1) * gap) / 2 + dw * 0.08,
        dots = [];
      let t = '';
      for (const c of s)
        if (c === '.') dots.push(t.length);
        else t += c;
      const pad = n - t.length;
      t = t.padStart(n, ' ');
      g.fillStyle = '#0c0a08';
      g.fillRect(0, 0, W, H);
      for (let i = 0; i < n; i++) {
        const code = t[i] === ' ' ? 0 : t[i] === '-' ? 0x40 : (this.SEG[+t[i]] ?? 0),
          e = dh * 0.05,
          M = dh / 2;
        g.save();
        g.translate(x0 + i * (dw + gap), (H - dh) / 2);
        g.transform(1, 0, -0.1, 1, dh * 0.05, 0);
        const seg = (on, a, b, c, d) => {
          g.fillStyle = on ? color : '#1b1712';
          g.beginPath();
          const P =
            b === d
              ? [
                  [a + e * 0.4, b],
                  [a + e * 1.4, b - e],
                  [c - e * 1.4, b - e],
                  [c - e * 0.4, b],
                  [c - e * 1.4, b + e],
                  [a + e * 1.4, b + e],
                ]
              : [
                  [a, b + e * 0.4],
                  [a + e, b + e * 1.4],
                  [a + e, d - e * 1.4],
                  [a, d - e * 0.4],
                  [a - e, d - e * 1.4],
                  [a - e, b + e * 1.4],
                ];
          P.forEach(([p, q], i) => (i ? g.lineTo(p, q) : g.moveTo(p, q)));
          g.fill();
        };
        seg(code & 1, 0, 0, dw, 0);
        seg(code & 2, dw, 0, dw, M);
        seg(code & 4, dw, M, dw, dh);
        seg(code & 8, 0, dh, dw, dh);
        seg(code & 16, 0, M, 0, dh);
        seg(code & 32, 0, 0, 0, M);
        seg(code & 64, 0, M, dw, M);
        if (dots.includes(i + 1 - pad)) {
          g.fillStyle = color;
          g.beginPath();
          g.arc(dw + gap * 0.5, dh, e * 1.15, 0, TAU);
          g.fill();
        }
        g.restore();
      }
      m.material.userData.tex.needsUpdate = true;
    };
  },
  /* a window with numbers and its name over it */
  number(name, x, y, z, n, w, h = 1.7, size = 0.24) {
    this.frame(x, y, w, h, z);
    KIT.put('glass', new THREE.PlaneGeometry(w, h), x, y, z - 0.02);
    if (name) KIT.LETTER.print(name, x, y + h / 2 + 0.52, z, size);
    return this.digits(x, y, z - 0.35, n, w, h);
  },
  /* a small counter printed on black, lit as the dials are: → a mesh, its `userData.set(string)` */
  counter(w, h, { size = 0.62, color = DIALS.INK } = {}) {
    const px = 90,
      cv = KIT.canvas(Math.round(w * px), Math.round(h * px)),
      g = cv.getContext('2d'),
      m = KIT.mesh(KIT.face(cv, { base: '#0d0d0d' }), new THREE.PlaneGeometry(w, h), false);
    let was = null;
    m.userData.set = s => {
      if (s === was) return;
      was = s;
      g.clearRect(0, 0, cv.width, cv.height);
      g.fillStyle = color;
      g.font = `700 ${h * px * size * 1.36}px "B612 Mono"`;
      g.textAlign = 'center';
      g.textBaseline = 'alphabetic';
      g.fillText(s, cv.width / 2, cv.height / 2 + h * px * size * 0.5);
      m.material.userData.tex.needsUpdate = true;
    };
    return m;
  },
  /* a bar of light under or over a button */
  bar(id, x, y, z, w = 1.15, color = '#46ff6a') {
    LAMPS.add(id, x, y, z + 0.02, w, 0.16, color);
    KIT.put(
      'black',
      KIT.plate(KIT.rrect(w + 0.3, 0.36, 0.08), [KIT.rrect(w, 0.16, 0.03, 0, 0, THREE.Path)], 0.08, 0.03, 3),
      x,
      y,
      z + 0.08
    );
  },
  /* captions: black letters over a lamp: dark, they are not to be read */
  captions(x, y, rows, w = 3.2, h = 1.02, size = 0.27) {
    const n = rows[0].length,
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
        KIT.LETTER.print(text, cx, cy, 0.225, size, { color: '#000000', live: true });
      })
    );
  },
};
