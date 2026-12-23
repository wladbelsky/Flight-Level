'use strict';
/* The map screen: the module (tube, knobs, buttons) and its drawing. The rose, the range, the modes, the route flown and what
   lies round it; coasts, airways, weather, terrain and the airfield close up come with stage 5. */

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
  /* what lies round the aeroplane, looked for anew when it has moved on or something is chosen: [kind, name, lat, lon] */
  seen: { key: '', list: [], lat: 0, lon: 0 },
  around(S, D, range) {
    const s = this.seen,
      { lat, lon } = FLY.st,
      key = range + Object.values(D.layers).join();
    if (key === s.key && NAV.dist(lat, lon, s.lat, s.lon) < range * 0.08) return s.list;
    Object.assign(s, { key, lat, lon, list: [] });
    const far = range * 1.35,
      on = FLY.st.route ? new Set(FLY.st.route.pts.map(p => p.name)) : new Set();
    // (the wider the view, the fewer of them)
    if (D.layers.ARPT)
      for (const [i] of NAV.nearAirports(lat, lon, far)
        .filter(([i]) => range <= 160 || NAV.airports[i].sched === 2)
        .slice(0, 26))
        s.list.push(['ARPT', NAV.airports[i].icao, NAV.airports[i].lat, NAV.airports[i].lon]);
    if (D.layers.STA && range <= 160)
      for (const [i] of NAV.nearBeacons(lat, lon, far)
        .filter(([i]) => NAV.beacons[i].kind === 'V' || range <= 20)
        .slice(0, 26))
        s.list.push(['STA', NAV.beacons[i].id, NAV.beacons[i].lat, NAV.beacons[i].lon]);
    if (D.layers.WPT && range <= 40)
      for (const [i] of NAV.nearPoints(lat, lon, far)
        .filter(([i]) => !NAV.net.radio.has(i))
        .slice(0, 34))
        s.list.push(['WPT', NAV.net.names[i], NAV.net.lat[i], NAV.net.lon[i]]);
    s.list = s.list.filter(p => !on.has(p[1]));
    return s.list;
  },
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
      up = plan ? 0 : S.trueHdg,
      // (the rose is a compass': it shows magnetic north)
      mag = plan ? 0 : S.hdg,
      st = FLY.st;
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
        const a = wrap(d - mag + 180, 360) - 180;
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
    const at = (la, lo) => {
      const d = NAV.dist(st.lat, st.lon, la, lo) * px,
        a = (NAV.bearing(st.lat, st.lon, la, lo) - up) * DEG;
      return [cx + d * Math.sin(a), cy - d * Math.cos(a)];
    };
    if (mode === 'MAP' || plan) {
      for (const [kind, name, la, lo] of this.around(S, D, range)) this.sign(kind, ...at(la, lo), name);
      const P = st.to && st.route ? st.route.pts : [],
        i0 = Math.max(0, (S.ra > 0 ? st.leg : 1) - 1);
      g.strokeStyle = C.route;
      g.lineWidth = 4;
      g.beginPath();
      P.slice(i0).forEach((p, i) => {
        // (a long leg is a great circle: bent on the way)
        const q = P[i0 + i - 1],
          n = i ? Math.min(12, Math.ceil((p.nm - q.nm) / 90)) : 1;
        for (let k = 1; k <= n; k++) {
          const [la, lo] =
            k === n
              ? [p.lat, p.lon]
              : NAV.onward(q.lat, q.lon, NAV.bearing(q.lat, q.lon, p.lat, p.lon), ((p.nm - q.nm) * k) / n);
          g[i ? 'lineTo' : 'moveTo'](...at(la, lo));
        }
      });
      g.stroke();
      let last = null;
      P.slice(i0).forEach((p, i) => {
        const [x, y] = at(p.lat, p.lon);
        if (x < -60 || x > W + 60 || y < -40 || y > H + 40) return;
        // (names that would lie on one another are left out)
        if (last && Math.hypot(x - last[0], y - last[1]) < 34) return;
        last = [x, y];
        this.sign('WPT', x, y, p.name);
        if (i0 + i === st.leg) this.text(p.name, x + 17, y + 22, 25, C.route);
      });
    } else {
      // the course and how far off it is
      const a = (D.crs - mag) * DEG;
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
      g.rotate(S.trueHdg * DEG);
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
    const eta = new Date(S.nextMs || 0);
    this.text(
      S.nextMs
        ? String(eta.getUTCHours()).padStart(2, '0') + String(eta.getUTCMinutes()).padStart(2, '0') + 'Z'
        : '----Z',
      W - 26,
      92,
      30,
      C.ink,
      'right'
    );
    this.text(S.nextNm.toFixed(1) + ' NM', W - 26, 134, 30, C.ink, 'right');
    this.text(mode, 26, H - 24, 28, C.green);
    this.LAYERS.filter(l => D.layers[l]).forEach((l, i) => this.text(l, 26, H - 66 - i * 34, 25, C.cyan));
    this.tex.needsUpdate = true;
  },
};
