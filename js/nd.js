'use strict';
/* The map screen: the module (tube, knobs, buttons) and its drawing. `draw(S, D)` a few times a second: the rose, the
   route, what lies round it, near an airport its runways, close up its taxiways. The ground under it all (coasts, borders,
   airways, terrain) is a picture of its own, north up, drawn anew only when the aeroplane has moved on (`under`). The
   weather radar (`radar`) sweeps from side to side and paints what it meets, green, yellow, red. */

const ND = {
  W: 1280,
  H: 800,
  MODES: ['APP', 'VOR', 'MAP', 'PLAN'],
  /* miles from the aeroplane to the rose; the first is the airfield close up */
  RANGES: [0.8, 10, 20, 40, 80, 160, 320, 640],
  NAMES: ['GND', '10', '20', '40', '80', '160', '320', '640'],
  LAYERS: ['ARPT', 'STA', 'WPT', 'AWY', 'WXR', 'TERR', 'TFC'],
  FROM: { WXR: 'wxr', TFC: 'tfc' }, // what a layer comes from, as js/breakers.js calls it
  COL: {
    ink: '#e8ecea',
    route: '#ff5ad0',
    cyan: '#5fe6ff',
    green: '#4dff7c',
    amber: '#ffb63d',
    dim: '#5b6a66',
    coast: '#4f8f86',
    border: '#55604f',
    way: '#46607a',
  },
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
    // the needle of the music's loudness, over the corner `station` draws
    this.vu = KIT.mesh(
      new THREE.MeshBasicNodeMaterial({ color: '#ffc46a' }),
      new THREE.PlaneGeometry(0.055, 1.06).translate(0, 0.53, 0),
      false
    );
    this.vu.position.set(cx + (this.VU[0] / this.W - 0.5) * sw, cy + sy + (0.5 - this.VU[1] / this.H) * sh, z - 0.24);
    this.vu.visible = false;
    DECK.root.add(this.vu);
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
      stops: this.NAMES,
      span: 240,
      gap: 0.85,
      size: 0.21,
    });
    this.LAYERS.forEach((t, i) => {
      const x = cx + (i - 3) * 2.05;
      KEYS.add('nd' + t, t, x, y + 0.12, z - 0.02, 1.78, 1.1, { size: 0.25, r: 0.12 });
      WINDOW.bar('nd' + t, x, y - 0.84, z);
    });
    for (const a of [-1, 1])
      for (const b of [-1, 1]) KIT.screw(cx + a * (w / 2 - 0.5), cy + b * (h / 2 - 0.5), z, 0.95);
  },
  VU: [952, 706], // px: where the needle turns
  /* the needle: 0 … 1, or −1: there is none */
  level(k) {
    if (!this.vu) return;
    this.vu.visible = k >= 0 && !CB.dead('map');
    this.vu.rotation.z = lerp(0.85, -0.85, clamp(k, 0, 1));
  },
  /* the station the ADF is tuned to: the PC's music (js/music.js) */
  station() {
    if (!MUSIC.on) return;
    const { g, W, H, COL: C } = this,
      [x, y] = this.VU;
    g.fillStyle = '#020605';
    g.fillRect(W - 394, H - 186, 394, 186);
    // the scale: the last quarter of it is loud
    g.lineWidth = 3;
    for (const [a, b, c] of [
      [-0.85, 0.42, C.ink],
      [0.42, 0.85, '#ff5a3c'],
    ]) {
      g.strokeStyle = c;
      g.beginPath();
      g.arc(x, y, 68, a - Math.PI / 2, b - Math.PI / 2);
      g.stroke();
    }
    g.strokeStyle = C.ink;
    g.beginPath();
    for (let i = 0; i <= 6; i++) {
      const a = lerp(-0.85, 0.85, i / 6) - Math.PI / 2;
      g.moveTo(x + 68 * Math.cos(a), y + 68 * Math.sin(a));
      g.lineTo(x + 76 * Math.cos(a), y + 76 * Math.sin(a));
    }
    g.stroke();
    this.text('ADF 1', W - 26, H - 142, 28, C.cyan, 'right');
    this.text(MUSIC.khz + ' KHZ', W - 26, H - 106, 28, C.cyan, 'right');
    // (a station that does not say who it is)
    if (!MUSIC.named) return this.text('NO IDENT', W - 26, H - 62, 27, C.amber, 'right');
    this.text(MUSIC.cut(MUSIC.artist || MUSIC.title), W - 26, H - 62, 27, C.ink, 'right');
    if (MUSIC.artist) this.text(MUSIC.cut(MUSIC.title), W - 26, H - 26, 27, C.green, 'right');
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
  seen: { key: '', list: [], ways: [], lat: 0, lon: 0 },
  around(S, D, range) {
    const s = this.seen,
      { lat, lon } = FLY.st,
      key = range + Object.values(D.layers).join() + FLY.st.trip;
    if (key === s.key && NAV.dist(lat, lon, s.lat, s.lon) < range * 0.08) return s;
    Object.assign(s, { key, lat, lon, list: [], ways: [] });
    const far = range * 1.35,
      on = FLY.st.route ? new Set(FLY.st.route.pts.map(p => p.name)) : new Set(),
      N = NAV.net;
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
        .filter(([i]) => !N.radio.has(i))
        .slice(0, 34))
        s.list.push(['WPT', N.names[i], N.lat[i], N.lon[i]]);
    s.list = s.list.filter(p => !on.has(p[1]));
    // the airways' names, at the middle of their longer stretches in sight, each once
    if (D.layers.AWY && range <= 160) {
      const got = new Set(),
        cand = [];
      for (const [i] of NAV.nearPoints(lat, lon, range))
        for (let k = N.head[i]; k < N.head[i + 1]; k++) {
          const e = N.link[k];
          if (N.ea[e] === i && N.len[e] > range * 0.12) cand.push(e);
        }
      for (const e of cand.sort((a, b) => N.len[b] - N.len[a])) {
        const name = N.ways[N.ew[e]][0];
        if (got.has(name) || got.size > 15) continue;
        got.add(name);
        const [a, b] = [N.ea[e], N.eb[e]],
          m = NAV.onward(N.lat[a], N.lon[a], NAV.bearing(N.lat[a], N.lon[a], N.lat[b], N.lon[b]), N.len[e] / 2);
        s.ways.push([name, ...m]);
      }
    }
    return s;
  },

  /* ---------- the ground under it all: north up, drawn now and then and turned with the aeroplane ---------- */
  BASE: 2100, // px: wide enough for the farthest corner whichever way it is turned
  STALE: 60, // px moved before it is drawn anew
  base: null, // the picture shown: { cv, g, key, lat, lon, px, alt }
  next: null, // … and the one being drawn
  job: null,
  under(S, D, px, range) {
    const { lat, lon } = FLY.st,
      key = [range, D.layers.TERR, D.layers.AWY].join(),
      B = this.base,
      far = b => NAV.dist(lat, lon, b.lat, b.lon) * px,
      // (the heights are coloured by how far under the aeroplane they lie)
      deep = b => D.layers.TERR && Math.abs(S.alt - b.alt) > 400 && Math.min(S.alt, b.alt) < 32000;
    if (B && B.key === key && far(B) < this.BASE / 4) {
      // (chosen and taken back)
      if (this.job && this.job.key) this.job = null;
      // a new one is drawn beside it, a few milliseconds a frame (`work`), and takes its place when it is done
      if (!this.job && (far(B) > this.STALE || deep(B))) this.job = this.paint(S.alt, key, px, range, D.layers);
      return B;
    }
    // the first of all: at once
    if (!B) {
      this.job = this.paint(S.alt, key, px, range, D.layers);
      while (this.job) this.work(1e9);
      return this.base;
    }
    // something else is wanted: it is there some frames later; so long what there is serves, made larger or smaller
    // (`draw`), if it shows this place at all
    if (!this.job || this.job.key !== key) {
      this.job = this.paint(S.alt, key, px, range, D.layers);
      this.job.key = key;
    }
    return far(B) * (B.px / px) < this.BASE / 4 && B.px * 5 > px ? B : null;
  },
  /* on the ground: what will be wanted first after the take-off, drawn in time (`R`: the rose's radius then) */
  ahead(S, D, R) {
    const range = this.RANGES[2];
    if (this.base || this.job) return;
    this.job = this.paint(S.alt, [range, D.layers.TERR, D.layers.AWY].join(), R / range, range, D.layers);
  },
  /* on with the drawing for so many milliseconds; true when a new picture has taken its place */
  work(ms) {
    if (!this.job) return false;
    // (somebody has just chosen another range and waits for it)
    const hurry = !!this.job.key;
    if (hurry) ms *= 2.5;
    const t = performance.now();
    do {
      if (this.job.next().done) {
        this.job = null;
        [this.base, this.next] = [this.next, this.base];
        if (hurry) DESK.ndDirty = true;
        return true;
      }
    } while (performance.now() - t < ms);
    return false;
  },
  *paint(alt, key, px, range, layers) {
    const B = this.next || (this.next = { cv: KIT.canvas(this.BASE, this.BASE) }),
      { lat, lon } = FLY.st,
      g = B.g || (B.g = B.cv.getContext('2d')),
      { TERR, AWY } = layers,
      C = this.COL,
      M = this.BASE / 2,
      far = (M * 1.42) / px,
      at = (la, lo) => {
        const d = NAV.dist(lat, lon, la, lo) * px,
          a = NAV.bearing(lat, lon, la, lo) * DEG;
        return [M + d * Math.sin(a), M - d * Math.cos(a)];
      };
    Object.assign(B, { key, lat, lon, px, alt });
    g.clearRect(0, 0, this.BASE, this.BASE);
    if (TERR && CHART.ready()) yield* this.terrain(g, alt, M, px, lat, lon);
    if (range > 1) {
      g.lineJoin = 'round';
      for (const [kind, col, wide, dash, most] of [
        ['border', C.border, 2, [14, 7], 700],
        ['lakes', C.coast, 1.6, [], 200],
        ['coast', C.coast, 2.4, [], 700],
      ]) {
        if (range > most) continue;
        const todo = [];
        CHART.lines(kind, lat, lon, far, (pts, a, b) => todo.push([pts, a, b]));
        g.setLineDash(dash);
        g.strokeStyle = col;
        g.lineWidth = wide;
        for (let k = 0; k < todo.length; k++) {
          const [pts, a, b] = todo[k];
          // (points nearer together than a pixel or two are passed over)
          let x0 = 1e9,
            y0 = 1e9;
          g.beginPath();
          for (let i = a; i < b; i++) {
            const [x, y] = at(pts[2 * i], pts[2 * i + 1]);
            if (i > a && i < b - 1 && Math.abs(x - x0) + Math.abs(y - y0) < 2.5) continue;
            g[i === a ? 'moveTo' : 'lineTo'](x, y);
            x0 = x;
            y0 = y;
          }
          g.stroke();
          if (k % 12 === 11) yield;
        }
      }
      g.setLineDash([]);
    }
    if (AWY && range <= 320 && range > 1) {
      const N = NAV.net,
        all = NAV.nearPoints(lat, lon, far);
      g.strokeStyle = C.way;
      g.lineWidth = 1.6;
      for (let q = 0; q < all.length; q++) {
        const i = all[q][0],
          p = at(N.lat[i], N.lon[i]);
        g.beginPath();
        for (let k = N.head[i]; k < N.head[i + 1]; k++) {
          const e = N.link[k],
            j = N.ea[e] === i ? N.eb[e] : N.ea[e];
          // (each once; on a wide view the high ones alone)
          if (j < i || (range > 80 && !N.high(e))) continue;
          g.moveTo(...p);
          g.lineTo(...at(N.lat[j], N.lon[j]));
        }
        g.stroke();
        if (q % 40 === 39) yield;
      }
    }
  },
  /* the ground in coarse squares, as such a display shows it: red above the aeroplane, amber about its height, green
     under it; further down only how the land lies, faintly */
  CELL: 7,
  CALM: 500, // ft over an airport's own height: ground no higher is nothing to warn of near it
  *terrain(g, alt, M, px, lat, lon) {
    let calm = -1e9;
    for (const c of [FLY.st.at, FLY.st.to]) {
      const a = c && NAV.find(c);
      if (a && NAV.dist(lat, lon, a.lat, a.lon) < 25) calm = Math.max(calm, a.elev + this.CALM);
    }
    const n = Math.ceil((2 * M) / this.CELL),
      cv = this.tcv || (this.tcv = KIT.canvas(n, n)),
      t = cv.getContext('2d'),
      img = t.createImageData(n, n),
      d = img.data;
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const x = ((i + 0.5) * this.CELL - M) / px,
          y = (M - (j + 0.5) * this.CELL) / px,
          r = Math.hypot(x, y);
        if (r * px > M * 1.02) continue;
        const [la, lo] = NAV.onward(lat, lon, (Math.atan2(x, y) / DEG + 360) % 360, r),
          h = CHART.smooth(la, lo),
          o = (j * n + i) * 4,
          up = h - alt,
          odd = (i + j) & 1;
        if (h < 60) continue;
        let c;
        if (h > calm && up > 2000) c = odd ? [176, 24, 15, 230] : [92, 10, 6, 220];
        else if (h > calm && up > -500) c = odd || up > 1200 ? [196, 132, 18, 215] : [104, 68, 7, 200];
        else if (h > calm && up > -2000) c = odd ? [30, 150, 50, 215] : [14, 80, 26, 190];
        else {
          // how the land lies: dark green, olive, brown, grey
          const k = Math.min(1, h / 16000);
          c = [26 + 84 * k, 44 + 38 * k, 26 + 46 * k * k, 120 + 110 * k];
        }
        d[o] = c[0];
        d[o + 1] = c[1];
        d[o + 2] = c[2];
        d[o + 3] = c[3];
      }
      if (j % 6 === 5) yield;
    }
    t.putImageData(img, 0, 0);
    g.imageSmoothingEnabled = false;
    g.drawImage(cv, 0, 0, n * this.CELL, n * this.CELL);
    g.imageSmoothingEnabled = true;
  },

  /* VOR and APP: the course chosen, how far off it one is, the station's bearing; on an ILS the glide path beside it */
  beam(S, D, cx, cy, R, mag, mode) {
    const g = this.g,
      C = this.COL,
      s = S.nav,
      ils = s && s.kind === 'ILS';
    g.save();
    g.translate(cx, cy);
    g.rotate((D.crs - mag) * DEG);
    if (s && s.kind !== 'DME') {
      g.strokeStyle = C.route;
      g.lineWidth = 6;
      const o = clamp(S.src === 'LNAV' ? 0 : S.dev, -2.5, 2.5) * 46;
      g.beginPath();
      g.moveTo(o, -R * 0.45);
      g.lineTo(o, R * 0.2);
      g.stroke();
    }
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
    if (s && !ils) {
      // the way to the station, a thin green pointer on the rose
      g.save();
      g.translate(cx, cy);
      g.rotate((s.to - mag) * DEG);
      g.strokeStyle = C.green;
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(0, -R + 4);
      g.lineTo(-13, -R + 34);
      g.moveTo(0, -R + 4);
      g.lineTo(13, -R + 34);
      g.moveTo(0, -R + 4);
      g.lineTo(0, -R + 70);
      g.stroke();
      g.restore();
    }
    if (ils) {
      const x = this.W - 90,
        y = this.H * 0.52;
      g.strokeStyle = C.ink;
      for (const i of [-2, -1, 1, 2]) {
        g.beginPath();
        g.arc(x, y + i * 62, 7, 0, TAU);
        g.stroke();
      }
      g.beginPath();
      g.moveTo(x - 16, y);
      g.lineTo(x + 16, y);
      g.stroke();
      g.fillStyle = C.route;
      const o = clamp(-S.gsDev, -2.4, 2.4) * 62;
      g.beginPath();
      g.moveTo(x - 18, y + o);
      g.lineTo(x, y + o - 13);
      g.lineTo(x + 18, y + o);
      g.lineTo(x, y + o + 13);
      g.fill();
    }
    // what is heard
    const L = [
      [`${mode === 'APP' ? 'ILS' : 'VOR'} ${D.nav.toFixed(2)}`, C.ink],
      [s ? s.id + '  ' + s.name.toUpperCase().slice(0, 14) : 'NO SIGNAL', s ? C.green : C.amber],
      ...(s ? [[`DME ${s.nm.toFixed(1)}`, C.ink]] : []),
      [`CRS ${String(D.crs).padStart(3, '0')}`, C.ink],
      ...(s && s.kind === 'VOR' ? [[s.way > 0 ? 'TO' : 'FROM', C.ink]] : []),
    ];
    L.forEach(([t, c], i) => this.text(t, 26, 210 + i * 38, 30, c));
  },

  /* ---------- the weather radar ---------- */
  /* A picture north up round the aeroplane, renewed ray by ray as the aerial swings: 90 degrees to either side of the
     nose and back in some seconds */
  WX: { cv: null, SIZE: 1400, WIDE: 90, RAY: 2.5, RATE: 48, at: -90, way: 1, t: 0, key: '' },
  radar(S, px, range) {
    const X = this.WX,
      { lat, lon, ms } = FLY.st,
      M = X.SIZE / 2,
      key = range + '|' + WEATHER.mood;
    if (!X.cv) {
      X.cv = KIT.canvas(X.SIZE, X.SIZE);
      X.g = X.cv.getContext('2d');
    }
    // the storms as they stand now, looked for once a second or two; the rain's own field beside them
    if (key !== X.key || Math.abs(T - X.looked) > 2) {
      X.looked = T;
      const c = Math.cos(lat * DEG) * 60;
      X.list = WEATHER.storms(lat, lon, range * 1.1, ms).map(s => ({
        x: wrap(s.lon - lon + 180, 360) * c - 180 * c,
        y: (s.lat - lat) * 60,
        r: s.r,
        f: s.force,
        n: s.id % 1000,
      }));
    }
    let todo = (T - X.t) * X.RATE;
    X.t = T;
    if (key !== X.key || todo > 180 || todo < 0) {
      // another range: the whole of it at once
      X.key = key;
      X.g.clearRect(0, 0, X.SIZE, X.SIZE);
      X.at = -X.WIDE;
      X.way = 1;
      todo = 2 * X.WIDE;
    }
    const rays = Math.floor((X.left = (X.left || 0) + todo) / X.RAY);
    X.left -= rays * X.RAY;
    for (let i = 0; i < rays; i++) {
      this.ray(S.trueHdg + X.at, M, px, range);
      X.at += X.way * X.RAY;
      if (Math.abs(X.at) > X.WIDE) {
        X.way = -X.way;
        X.at = clamp(X.at, -X.WIDE, X.WIDE);
      }
    }
    return X.cv;
  },
  GATES: 36,
  ray(brg, M, px, range) {
    const X = this.WX,
      g = X.g,
      { lat, lon, ms } = FLY.st,
      a0 = (brg - X.RAY * 0.56 - 90) * DEG,
      a1 = (brg + X.RAY * 0.56 - 90) * DEG,
      sx = Math.sin(brg * DEG),
      cy = Math.cos(brg * DEG),
      far = Math.min(M, range * px * 1.02),
      c = Math.cos(lat * DEG) * 60,
      step = range / this.GATES,
      low = 1 - smoothstep(17000, 26000, FLY.S.alt);
    g.globalCompositeOperation = 'destination-out';
    g.beginPath();
    g.moveTo(M, M);
    g.arc(M, M, M, a0, a1);
    g.fill();
    g.globalCompositeOperation = 'source-over';
    let rain = 0;
    for (let k = 0; k < this.GATES; k++) {
      const d = (k + 0.5) * step,
        x = d * sx,
        y = d * cy;
      // rain lies wide and soft, and low: from high up the beam goes over it
      if (k % 2 === 0) {
        const la = clamp(lat + y / 60, -89, 89),
          lo = lon + x / c,
          w = low > 0 ? WEATHER.sky(la, lo, ms).rain : 0;
        rain = w > 0.2 ? low * (0.08 + 0.3 * w + 0.12 * WEATHER.field(la, lo, ms, 28, 3, 9)) : 0;
      }
      // the ragged edge is the storm's own: the same however often it is painted
      let e = 0;
      for (const s of X.list) {
        const dx = x - s.x,
          dy = y - s.y,
          q = Math.hypot(dx, dy) / s.r;
        if (q > 1.5) continue;
        const an = Math.atan2(dx, dy),
          rag = 1 + 0.17 * Math.sin(an * 3 + s.n) + 0.11 * Math.sin(an * 5 + s.n * 1.7);
        e = Math.max(e, s.f * (1.25 - q / rag));
      }
      // (the heaviest of it is yellow, never red)
      const wide = rain > e;
      e = Math.max(e, Math.min(rain, 0.5));
      if (e < 0.2) continue;
      g.fillStyle = e > 0.72 ? '#e0261c' : e > 0.44 ? '#e8c51e' : '#1fa73a';
      // (thinner than a storm: the route and the names stay readable over it)
      g.globalAlpha = wide ? 0.42 : 1;
      g.beginPath();
      g.arc(M, M, Math.min(far, (d + step * 0.53) * px), a0, a1);
      g.arc(M, M, Math.max(0, (d - step * 0.53) * px), a1, a0, true);
      g.fill();
    }
    g.globalAlpha = 1;
  },

  /* ---------- an airfield: its runways to scale, near by its taxiways, stands and the way it is taxied ---------- */
  field(apt, at, px, close) {
    const g = this.g,
      C = this.COL,
      F = TAXI.field(apt),
      m = 1 / 1852,
      P = p => at(...F.F.from(...p));
    g.lineCap = 'butt';
    if (close) {
      g.strokeStyle = '#3f4a52';
      g.lineWidth = Math.max(4, 24 * m * px);
      const L = TAXI.lines(F);
      g.beginPath();
      for (const l of L) {
        g.moveTo(...P(l.a));
        g.lineTo(...P(l.b));
      }
      g.stroke();
      for (const s of F.stands) {
        const [x, y] = P(F.main.at(s.u, F.main.side * 392));
        this.text(s.name, x, y + 7, 20, C.dim, 'center');
      }
      const said = new Set();
      for (const l of L) {
        if (!l.name || said.has(l.name)) continue;
        said.add(l.name);
        const f = l.name.length > 1 ? 0.62 : 0.43,
          [x, y] = P([l.a[0] + (l.b[0] - l.a[0]) * f, l.a[1] + (l.b[1] - l.a[1]) * f]);
        this.text(l.name, x, y + 8, 23, C.amber, 'center', 700);
      }
    }
    for (const r of F.runs) {
      const a = P(r.a),
        b = P(r.b);
      g.strokeStyle = close ? '#8f979c' : C.ink;
      g.lineWidth = Math.max(close ? 6 : 5, 46 * m * px);
      g.beginPath();
      g.moveTo(...a);
      g.lineTo(...b);
      g.stroke();
      if (close) {
        g.strokeStyle = C.ink;
        g.lineWidth = 1.5;
        g.setLineDash([12, 10]);
        g.beginPath();
        g.moveTo(...a);
        g.lineTo(...b);
        g.stroke();
        g.setLineDash([]);
        const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1,
          k = 24 / d;
        this.text(r.w.a.id, a[0] - (b[0] - a[0]) * k, a[1] - (b[1] - a[1]) * k + 9, 27, C.ink, 'center', 700);
        this.text(r.w.b.id, b[0] + (b[0] - a[0]) * k, b[1] + (b[1] - a[1]) * k + 9, 27, C.ink, 'center', 700);
      }
    }
  },
  /* the place so many miles along the route */
  on(P, nm) {
    if (nm <= P[0].nm || nm >= P[P.length - 1].nm) return null;
    const i = P.findIndex(p => p.nm >= nm),
      a = P[i - 1],
      b = P[i];
    return NAV.onward(a.lat, a.lon, NAV.bearing(a.lat, a.lon, b.lat, b.lon), nm - a.nm);
  },
  text(s, x, y, size, col, al = 'left', weight = 400) {
    const g = this.g;
    g.font = `${weight} ${size}px "B612 Mono", Consolas, monospace`;
    g.textAlign = al;
    g.fillStyle = col;
    g.fillText(s, x, y);
  },
  /* names keep off one another: what comes first has the place; → is there room */
  boxes: [],
  room(x, y, w, h) {
    for (const b of this.boxes) if (x < b[0] + b[2] && b[0] < x + w && y < b[1] + b[3] && b[1] < y + h) return false;
    this.boxes.push([x, y, w, h]);
    return true;
  },
  /* The other aeroplanes as TCAS shows them: a diamond, filled when it is within six miles and 1200 feet, an amber disc when nearer
     still; how much higher or lower in hundreds of feet, an arrow if it climbs or sinks */
  others(S, at, range, close) {
    if (range > 160) return;
    const g = this.g,
      C = this.COL,
      far = range * 1.4;
    for (const t of TFC.list) {
      if (t.nm > far || (close && t.alt > S.alt + 1500)) continue;
      const [x, y] = at(t.lat, t.lon);
      if (x < -20 || x > this.W + 20 || y < 60 || y > this.H + 20) continue;
      const up = Math.round((t.alt - S.alt) / 100),
        by = Math.abs(up) < 12 && t.nm < 6,
        warn = S.ra > 0 && t.nm < 3.4 && Math.abs(up) < 9,
        r = range > 80 ? 9 : 14;
      // (in the air: who is ten thousand feet off concerns nobody)
      if (S.ra > 0 && Math.abs(up) > 99) continue;
      g.strokeStyle = g.fillStyle = warn ? C.amber : C.ink;
      g.lineWidth = 3;
      g.beginPath();
      if (warn) g.arc(x, y, r, 0, TAU);
      else {
        g.moveTo(x, y - r);
        g.lineTo(x + r * 0.72, y);
        g.lineTo(x, y + r);
        g.lineTo(x - r * 0.72, y);
        g.closePath();
      }
      if (by || warn) g.fill();
      else g.stroke();
      if (close || range > 80) continue;
      const col = warn ? C.amber : C.ink;
      this.text(
        (up < 0 ? '-' : '+') + String(Math.min(99, Math.abs(up))).padStart(2, '0'),
        x,
        up < 0 ? y + r + 22 : y - r - 5,
        24,
        col,
        'center'
      );
      if (Math.abs(t.vs) > 500) {
        const e = t.vs > 0 ? -1 : 1,
          X = x + r + 7;
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(X, y - e * 9);
        g.lineTo(X, y + e * 9);
        g.moveTo(X - 5, y + e * 3);
        g.lineTo(X, y + e * 9);
        g.lineTo(X + 5, y + e * 3);
        g.stroke();
      }
    }
  },
  /* `must`: drawn whatever lies there */
  sign(kind, x, y, name, col = null, must = false) {
    const g = this.g,
      C = this.COL;
    if (!this.room(x - 10, y - 10, 20, 20) && !must) return;
    const free = this.room(x + 14, y + 2, name.length * 15.5, 24) || must;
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
    if (free) this.text(name, x + 17, y + 22, 25, col || g.strokeStyle);
  },
  draw(S, D) {
    if (CB.dead('map')) {
      this.g.fillStyle = '#010202';
      this.g.fillRect(0, 0, this.W, this.H);
      this.tex.needsUpdate = true;
      return;
    }
    const g = this.g,
      { W, H, COL: C } = this,
      mode = this.MODES[D.ndMode],
      range = this.RANGES[D.ndRange],
      plan = mode === 'PLAN',
      cx = W / 2,
      close = range < 1,
      // (on the ground what is behind it counts as well)
      cy = plan ? H * 0.54 : close ? H * 0.7 : H * 0.89,
      R = plan ? H * 0.4 : close ? H * 0.53 : H * 0.72,
      px = R / range,
      up = plan ? 0 : S.trueHdg,
      // (the rose is a compass': it shows magnetic north)
      mag = plan ? 0 : S.hdg,
      st = FLY.st;
    g.fillStyle = '#020605';
    g.fillRect(0, 0, W, H);
    g.lineJoin = 'round';
    g.textBaseline = 'alphabetic';
    // (the corners' words, the aeroplane)
    this.boxes = [
      [0, 0, 330, 160],
      [W - 214, 0, 214, 150],
      [0, H - 250, 110, 250],
      [cx - 16, cy, 32, 44],
    ];
    // the rose
    g.save();
    g.beginPath();
    g.rect(0, plan ? 0 : 74, W, H);
    g.clip();
    if (mode === 'MAP' || plan) {
      // (close up on the ground there is nothing under it)
      const B = close ? null : this.under(S, D, px, range);
      if (close) this.ahead(S, D, H * 0.72);
      g.save();
      g.translate(cx, cy);
      g.rotate(-up * DEG);
      if (B) {
        // (still that of another range: to this one's scale)
        const d = NAV.dist(st.lat, st.lon, B.lat, B.lon) * px,
          a = NAV.bearing(st.lat, st.lon, B.lat, B.lon) * DEG,
          w = this.BASE * (px / B.px);
        g.drawImage(B.cv, d * Math.sin(a) - w / 2, -d * Math.cos(a) - w / 2, w, w);
      }
      if (!close && !plan && D.layers.WXR && S.ra > 0 && !CB.dead('wxr')) {
        const X = this.radar(S, px, range);
        g.drawImage(X, -X.width / 2, -X.height / 2);
      }
      g.restore();
    }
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
    this.text(
      close ? ((range / 2) * 1852 > 700 ? '750 M' : '') : String(range / 2),
      cx + R / 2 + 8,
      cy - 10,
      25,
      C.cyan
    );
    // what lies there
    const at = (la, lo) => {
      const d = NAV.dist(st.lat, st.lon, la, lo) * px,
        a = (NAV.bearing(st.lat, st.lon, la, lo) - up) * DEG;
      return [cx + d * Math.sin(a), cy - d * Math.cos(a)];
    };
    if (mode === 'MAP' || plan) {
      const seen = this.around(S, D, range),
        ports = [NAV.find(st.at), st.to && NAV.find(st.to)].filter(Boolean);
      // the airports flown from and to, with their runways, near them
      if (range <= 40)
        for (const a of ports)
          if (NAV.dist(st.lat, st.lon, a.lat, a.lon) < range * 1.6 + 3) this.field(a, at, px, close);
      if (range <= 40 && range > 1 && st.route && st.to) {
        // the runway's line drawn on for 14 miles before it
        const e = NAV.find(st.to).ends.find(e => e.id === st.route.arr);
        g.strokeStyle = C.ink;
        g.lineWidth = 2;
        g.setLineDash([16, 12]);
        g.beginPath();
        g.moveTo(...at(e.lat, e.lon));
        g.lineTo(...at(...NAV.onward(e.lat, e.lon, e.brg + 180, 14)));
        g.stroke();
        g.setLineDash([]);
      }
      // the way along the ground
      const W0 = close && FLY.way;
      if (W0) {
        const F = TAXI.field(st.phase === 'ROLLOUT' || st.phase === 'TAXIIN' ? NAV.find(st.to) : NAV.find(st.at)).F,
          Q = W0.way || W0.out;
        g.strokeStyle = C.route;
        g.lineWidth = 4;
        g.beginPath();
        let pen = false;
        for (let i = 0; i < Q.length; i++) {
          if (st.phase !== 'PUSH' && Q[i].s < st.s) continue;
          g[pen ? 'lineTo' : 'moveTo'](...at(...F.from(Q[i].x, Q[i].y)));
          pen = true;
        }
        g.stroke();
      }
      const P =
          st.to && st.route && !close && !['ROLLOUT', 'TAXIIN', 'SHUTDOWN'].includes(st.phase) ? st.route.pts : [],
        i0 = Math.max(0, (S.ra > 0 ? st.leg : 1) - 1);
      g.strokeStyle = C.route;
      g.lineWidth = 4;
      g.beginPath();
      P.slice(i0).forEach((p, i) => {
        // (a long leg is a great circle: bent on the way)
        const q = P[i0 + i - 1],
          on = P[i0 + i + 1];
        // (a hold: round its corners)
        if (i && on && (p.kind === 'lap' || on.kind === 'lap')) {
          g.arcTo(...at(p.lat, p.lon), ...at(on.lat, on.lon), Math.max(1, (st.route.turn || 2) * 0.98 * px));
          return;
        }
        const n = i ? Math.min(12, Math.ceil((p.nm - q.nm) / 90)) : 1;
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
        // (the corners of a hold have no names)
        if (p.kind === 'lap' && i0 + i !== st.leg) return;
        if (x < -60 || x > W + 60 || y < -40 || y > H + 40) return;
        // (names that would lie on one another are left out)
        if (last && Math.hypot(x - last[0], y - last[1]) < 34) return;
        last = [x, y];
        this.sign('WPT', x, y, p.name, i0 + i === st.leg ? C.route : null, true);
      });
      if (!close) {
        for (const [name, la, lo] of seen.ways) {
          const [x, y] = at(la, lo);
          if (this.room(x - 26, y - 20, 52, 24)) this.text(name, x, y, 22, '#7f9fc0', 'center');
        }
        for (const [kind, name, la, lo] of seen.list) this.sign(kind, ...at(la, lo), name);
      }
      if (D.layers.TFC && !CB.dead('tfc')) this.others(S, at, range, close);
      if (S.nav && S.nav.b && !close) {
        const [x, y] = at(S.nav.b.lat, S.nav.b.lon);
        g.strokeStyle = C.green;
        g.lineWidth = 2;
        g.beginPath();
        g.arc(x, y, 20, 0, TAU);
        g.stroke();
      }
      // where the climb ends and the descent begins
      for (const [name, nm] of P.length ? FLY.marks() : []) {
        const p = this.on(P, nm);
        if (!p) continue;
        const [x, y] = at(...p);
        g.strokeStyle = C.green;
        g.lineWidth = 3;
        g.beginPath();
        g.arc(x, y, 8, 0, TAU);
        g.stroke();
        this.text(name, x + 15, y - 10, 25, C.green);
      }
      // where it will be, turning as it turns now, in half a minute, one, one and a half
      if (S.ra > 0 && !plan && range <= 40) {
        g.strokeStyle = C.ink;
        g.lineWidth = 3;
        let x = 0,
          y = 0,
          a = (st.track - up) * DEG;
        const v = (S.gs / 3600) * px;
        for (let k = 0; k < (range > 20 ? 3 : range > 10 ? 2 : 1); k++) {
          g.beginPath();
          for (let s = 0; s <= 24; s += 3) {
            g[s ? 'lineTo' : 'moveTo'](cx + x, cy - y);
            x += Math.sin(a) * v * 3;
            y += Math.cos(a) * v * 3;
            a += S.turn * 3 * DEG;
          }
          g.stroke();
          x += Math.sin(a) * v * 3;
          y += Math.cos(a) * v * 3;
        }
      }
    } else this.beam(S, D, cx, cy, R, mag, mode);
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
    this.text(close ? 'GND' : mode, 26, H - 24, 28, C.green);
    if (!close && (mode === 'MAP' || plan))
      this.LAYERS.filter(l => D.layers[l]).forEach((l, i) => {
        // (else a dead radar looks like fair weather)
        const dead = CB.dead(this.FROM[l]);
        this.text(l + (dead ? ' FAIL' : ''), 26, H - 66 - i * 34, 25, dead ? C.amber : C.cyan);
      });
    this.station();
    this.tex.needsUpdate = true;
  },
};
