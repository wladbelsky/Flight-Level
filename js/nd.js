'use strict';
/* The map screen: the module (tube, knobs, buttons) and its drawing. Stage 2: the picture's frame — the rose, the range,
   the modes — over a made-up route; the real world comes with stage 5. */

const ND = {
  W: 1280,
  H: 800,
  MODES: ['APP', 'VOR', 'MAP', 'PLAN'],
  RANGES: [10, 20, 40, 80, 160, 320, 640],
  LAYERS: ['ARPT', 'STA', 'WPT', 'AWY', 'WXR', 'TERR'],
  COL: { ink: '#e8ecea', route: '#ff5ad0', cyan: '#5fe6ff', green: '#4dff7c', amber: '#ffb63d', dim: '#5b6a66' },
  cv: null,
  g: null,
  tex: null,
  build(cx, cy) {
    const w = 25.2,
      h = 19.2,
      z = 0.5,
      sw = 22.4,
      sh = 14,
      sy = 1.85;
    DECK.hole(KIT.rrect(w - 1, h - 1, 0.3, cx, cy, THREE.Path));
    KIT.sootBox(cx, cy, w, h, 0.6, 0.9);
    KIT.put(
      'black',
      KIT.plate(KIT.rrect(w, h, 0.6), [KIT.rrect(sw, sh, 0.7, 0, sy, THREE.Path)], 0.65, 0.16, 10, 4),
      cx,
      cy,
      z
    );
    KIT.put('hollow', new THREE.PlaneGeometry(w - 0.5, h - 0.5), cx, cy, z - 1.8);
    this.collar(cx, cy + sy, sw, sh, z);
    Object.assign(this, SCREEN.tube(cx, cy + sy, sw, sh, z, this.W, this.H));
    const y = cy - 7.15;
    KNOBS.add('ndmode', cx - 9.6, y - 0.25, z, 0.78, 1.05, {
      flutes: 18,
      skirt: 0.98,
      stops: this.MODES,
      span: 120,
      gap: 0.85,
      size: 0.21,
    });
    KNOBS.add('ndrange', cx + 9.6, y - 0.25, z, 0.78, 1.05, {
      flutes: 18,
      skirt: 0.98,
      stops: this.RANGES.map(String),
      span: 210,
      gap: 0.85,
      size: 0.21,
    });
    this.LAYERS.forEach((t, i) => {
      const x = cx + (i - 2.5) * 2.35;
      KEYS.add('nd' + t, t, x, y + 0.12, z - 0.02, 1.9, 1.1, { size: 0.25, r: 0.12 });
      WINDOW.bar('nd' + t, x, y - 0.84, z);
    });
    for (const a of [-1, 1])
      for (const b of [-1, 1]) KIT.screw(cx + a * (w / 2 - 0.5), cy + b * (h / 2 - 0.5), z, 0.95);
  },
  collar(x, y, w, h, z) {
    KIT.put(
      'plastic',
      KIT.plate(
        KIT.rrect(w + 0.7, h + 0.7, 0.8),
        [KIT.rrect(w - 0.25, h - 0.25, 0.6, 0, 0, THREE.Path)],
        0.28,
        0.12,
        10,
        4
      ),
      x,
      y,
      z + 0.22
    );
    WINDOW.mask(x, y, w - 0.25, h - 0.25, z + 0.14, 0.6);
    KIT.sootBox(x, y, w + 0.7, h + 0.7, 0.25, 0.75);
  },

  /* ---------- the drawing ---------- */
  /* made up, till there is a real one: miles right and ahead of the aeroplane, north up */
  ROUTE: [
    ['', -46, -52],
    ['', 0, 0],
    ['LOVIT', 9, 42],
    ['KZ', 34, 96],
    ['BIRUN', 28, 168],
    ['AST', 60, 236],
  ],
  PLACES: [
    ['ARPT', 'UAAA', -52, -40],
    ['ARPT', 'UAAH', 62, 58],
    ['STA', 'ALM', -38, 22],
    ['STA', 'BLH', 48, 128],
    ['WPT', 'TUKIR', -30, 78],
    ['WPT', 'OKTAM', 78, 24],
    ['WPT', 'GARLI', -12, 130],
  ],
  text(s, x, y, size, col, al = 'left', weight = 400) {
    const g = this.g;
    g.font = `${weight} ${size}px "B612 Mono"`;
    g.textAlign = al;
    g.fillStyle = col;
    g.fillText(s, x, y);
  },
  sign(kind, x, y, name) {
    const g = this.g,
      C = this.COL;
    g.lineWidth = 3;
    g.beginPath();
    if (kind === 'ARPT') {
      g.strokeStyle = C.cyan;
      g.arc(x, y, 9, 0, TAU);
    } else if (kind === 'STA') {
      g.strokeStyle = C.green;
      for (let i = 0; i < 6; i++) {
        const a = (i * 60 + 30) * DEG;
        g[i ? 'lineTo' : 'moveTo'](x + 11 * Math.sin(a), y - 11 * Math.cos(a));
      }
      g.closePath();
    } else {
      g.strokeStyle = C.ink;
      g.moveTo(x, y - 11);
      g.quadraticCurveTo(x + 2.5, y - 2.5, x + 11, y);
      g.quadraticCurveTo(x + 2.5, y + 2.5, x, y + 11);
      g.quadraticCurveTo(x - 2.5, y + 2.5, x - 11, y);
      g.quadraticCurveTo(x - 2.5, y - 2.5, x, y - 11);
    }
    g.stroke();
    this.text(name, x + 17, y + 22, 25, g.strokeStyle);
  },
  draw(S, D) {
    const g = this.g,
      { W, H, COL: C } = this,
      mode = this.MODES[D.ndMode],
      range = this.RANGES[D.ndRange],
      plan = mode === 'PLAN',
      cx = W / 2,
      cy = plan ? H * 0.54 : H * 0.89,
      R = plan ? H * 0.4 : H * 0.72,
      px = R / range,
      up = plan ? 0 : S.hdg;
    g.fillStyle = '#020605';
    g.fillRect(0, 0, W, H);
    g.lineJoin = 'round';
    g.textBaseline = 'alphabetic';
    // the rose
    g.save();
    g.beginPath();
    g.rect(0, plan ? 0 : 74, W, H);
    g.clip();
    g.strokeStyle = g.fillStyle = C.ink;
    g.lineWidth = 3;
    if (!plan) {
      g.beginPath();
      g.arc(cx, cy, R, -Math.PI * 0.97, -Math.PI * 0.03);
      g.stroke();
      for (let d = 0; d < 360; d += 5) {
        const a = wrap(d - up + 180, 360) - 180;
        if (Math.abs(a) > 84) continue;
        const s = Math.sin(a * DEG),
          c = Math.cos(a * DEG),
          l = d % 10 ? 12 : 24;
        g.beginPath();
        g.moveTo(cx + R * s, cy - R * c);
        g.lineTo(cx + (R - l) * s, cy - (R - l) * c);
        g.stroke();
        if (d % 30 === 0) {
          g.save();
          g.translate(cx + (R - 50) * s, cy - (R - 50) * c);
          g.rotate(a * DEG);
          this.text(String(d / 10 || 36), 0, 8, 32, C.ink, 'center', 700);
          g.restore();
        }
      }
    }
    g.strokeStyle = C.dim;
    g.lineWidth = 2;
    g.beginPath();
    g.arc(cx, cy, R / 2, plan ? 0 : -Math.PI, plan ? TAU : 0);
    if (plan) {
      g.moveTo(cx + R, cy);
      g.arc(cx, cy, R, 0, TAU);
    }
    g.stroke();
    this.text(String(range / 2), cx + R / 2 + 8, cy - 10, 25, C.cyan);
    // what lies there
    const at = (e, n) => {
      const a = -up * DEG,
        x = e * Math.cos(a) - n * -Math.sin(a) * -1,
        y = e * -Math.sin(a) + n * Math.cos(a);
      return [cx + x * px, cy - y * px];
    };
    if (mode === 'MAP' || plan) {
      for (const [kind, name, e, n] of this.PLACES) if (D.layers[kind]) this.sign(kind, ...at(e, n), name);
      g.strokeStyle = C.route;
      g.lineWidth = 4;
      g.beginPath();
      this.ROUTE.forEach(([, e, n], i) => g[i ? 'lineTo' : 'moveTo'](...at(e, n)));
      g.stroke();
      this.ROUTE.forEach(([name, e, n], i) => {
        if (!name) return;
        const [x, y] = at(e, n);
        this.sign('WPT', x, y, name);
        if (i === 2) this.text(name, x + 17, y + 22, 25, C.route);
      });
    } else {
      // the course and how far off it is
      const a = (D.crs - up) * DEG;
      g.save();
      g.translate(cx, cy);
      g.rotate(a);
      g.strokeStyle = C.route;
      g.lineWidth = 6;
      const o = clamp(S.dev, -2.5, 2.5) * 46;
      g.beginPath();
      g.moveTo(o, -R * 0.45);
      g.lineTo(o, R * 0.2);
      g.stroke();
      g.strokeStyle = C.ink;
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(0, -R * 0.5);
      g.lineTo(0, -R * 0.86);
      g.lineTo(-16, -R * 0.78);
      g.moveTo(0, -R * 0.86);
      g.lineTo(16, -R * 0.78);
      g.stroke();
      for (const i of [-2, -1, 1, 2]) {
        g.beginPath();
        g.arc(i * 46, -R * 0.12, 7, 0, TAU);
        g.stroke();
      }
      g.restore();
    }
    // the chosen heading
    if (!plan) {
      const a = (D.hdg - S.hdg) * DEG;
      g.save();
      g.translate(cx, cy);
      g.rotate(a);
      g.strokeStyle = C.route;
      g.lineWidth = 4;
      g.strokeRect(-20, -R - 16, 16, 14);
      g.strokeRect(4, -R - 16, 16, 14);
      g.setLineDash([12, 14]);
      g.beginPath();
      g.moveTo(0, -R);
      g.lineTo(0, -R * 0.1);
      g.globalAlpha = 0.6;
      g.stroke();
      g.restore();
    }
    g.restore();
    // the aeroplane
    g.strokeStyle = C.ink;
    g.lineWidth = 4;
    g.beginPath();
    if (plan) {
      g.save();
      g.translate(cx, cy);
      g.rotate(S.hdg * DEG);
      g.moveTo(0, -20);
      g.lineTo(14, 16);
      g.lineTo(-14, 16);
      g.closePath();
      g.stroke();
      g.restore();
    } else {
      g.moveTo(cx, cy);
      g.lineTo(cx + 17, cy + 42);
      g.lineTo(cx - 17, cy + 42);
      g.closePath();
      g.stroke();
      // the heading in its box
      g.lineWidth = 3;
      g.fillStyle = '#020605';
      g.fillRect(cx - 58, 14, 116, 50);
      g.strokeRect(cx - 58, 14, 116, 50);
      const h = Math.round(S.hdg) % 360 || 360;
      this.text(String(h).padStart(3, '0'), cx, 54, 42, C.ink, 'center', 700);
      this.text('HDG', cx - 76, 52, 28, C.green, 'right');
      this.text('MAG', cx + 76, 52, 28, C.green, 'left');
    }
    // the corners
    g.fillStyle = '#020605';
    g.fillRect(0, 0, 330, 104);
    g.fillRect(W - 214, 0, 214, 146);
    this.text('GS', 26, 50, 25, C.ink);
    this.text(String(Math.round(S.gs)), 64, 50, 36, C.ink);
    this.text('TAS', 150, 50, 25, C.ink);
    this.text(String(Math.round(S.tas)), 206, 50, 36, C.ink);
    this.text(`${String(S.wind[0]).padStart(3, '0')}°/${S.wind[1]}`, 26, 92, 30, C.ink);
    g.save();
    g.translate(58, 132);
    g.rotate((S.wind[0] - up + 180) * DEG);
    g.lineWidth = 3;
    g.strokeStyle = C.ink;
    g.beginPath();
    g.moveTo(0, 22);
    g.lineTo(0, -22);
    g.lineTo(-8, -10);
    g.moveTo(0, -22);
    g.lineTo(8, -10);
    g.stroke();
    g.restore();
    this.text(S.next, W - 26, 50, 34, C.route, 'right', 700);
    this.text(S.nextEta + 'Z', W - 26, 92, 30, C.ink, 'right');
    this.text(S.nextNm.toFixed(1) + ' NM', W - 26, 134, 30, C.ink, 'right');
    this.text(mode, 26, H - 24, 28, C.green);
    this.LAYERS.filter(l => D.layers[l]).forEach((l, i) => this.text(l, 26, H - 66 - i * 34, 25, C.cyan));
    this.tex.needsUpdate = true;
  },
};
