'use strict';
/* The round instruments: each built where it stands, `set()` moves what moves in it. Here what they are made of, the
   altimeter and the attitude indicator; the others are in js/dials-fly.js and js/dials-sys.js.
   A dial's drawing is made in centimetres from its middle, y down (a canvas'), angles clockwise from the top. */

const DIALS = (() => {
  const INK = '#f1ecdf';
  const pol = (r, deg) => [r * Math.sin(deg * DEG), -r * Math.cos(deg * DEG)];

  /* a face of radius r drawn by `draw(g)`; `holes`: windows cut through it */
  function face(r, draw, holes = [], o = {}) {
    const PX = r > 3.6 ? 1024 : 512,
      cv = KIT.canvas(PX, PX),
      g = cv.getContext('2d');
    g.translate(PX / 2, PX / 2);
    g.scale(PX / 2 / r, PX / 2 / r);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineCap = 'butt';
    draw(g);
    const m = KIT.mesh(KIT.face(cv, o), KIT.sheet(KIT.disc(r, 0, 0, THREE.Shape), 2 * r, 2 * r, holes), false);
    m.name = 'face';
    return m;
  }
  function tick(g, deg, r0, r1, w, col = INK) {
    const [a, b] = pol(r0, deg),
      [c, d] = pol(r1, deg);
    g.strokeStyle = col;
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(a, b);
    g.lineTo(c, d);
    g.stroke();
  }
  function text(g, s, x, y, size, col = INK, weight = 700, font = 'B612') {
    // (a canvas scaled up rounds small fonts: written large, drawn small)
    // (the smallest words of a dial are kept readable)
    const k = 0.01;
    size = Math.max(size, size < 0.3 ? 0.31 : size);
    g.save();
    g.translate(x, y);
    g.scale(k, k);
    g.font = `${weight} ${(size * 1.36) / k}px "${font}"`;
    g.fillStyle = col;
    g.fillText(s, 0, ((size * 0.05) / k) * 1);
    g.restore();
  }

  /* the case of an instrument: a flange with its corners cut, held by four screws, a deep bezel, its glass; the place
     is told to the panel (PANEL.hole), whose plate is cut there. → a group at the middle, z = 0 the panel's face */
  const LIFT = 0.34;
  /* (`knob`: a knob or a button stands on the lower left corner, in the place of that corner's screw) */
  function casing(x, y, size, r, { deep = 1.0, knob = false } = {}) {
    DECK.hole(KIT.disc(r + 0.25, x, y));
    const c = size * 0.13,
      a = size / 2;
    KIT.soot(
      g => {
        g.moveTo(x - a + c, y - a);
        for (const [p, q] of [
          [a - c, -a],
          [a, c - a],
          [a, a - c],
          [a - c, a],
          [c - a, a],
          [-a, a - c],
          [-a, c - a],
        ])
          g.lineTo(x + p, y + q);
        g.closePath();
      },
      0.42,
      0.85
    );
    KIT.put('black', KIT.plate(KIT.octo(size, size, c), [KIT.disc(r, 0, 0)], LIFT, 0.07, 64), x, y, LIFT);
    // (the wall inside hides in the live layer too what it stands before)
    const wall = KIT.turn(
      [
        [r + 0.02, LIFT - 0.06],
        [r - 0.05, LIFT - 0.12],
        [r - 0.12, -deep],
      ],
      72
    );
    KIT.put('mask', wall.clone(), x, y);
    KIT.put('plastic', wall, x, y);
    const s = size / 2 - c * 0.62;
    for (const i of [-1, 1])
      for (const j of [-1, 1]) if (!knob || i + j > -2) KIT.screw(x + i * s, y + j * s, LIFT, 0.95);
    KIT.put('glass', KIT.lens(r - 0.02), x, y, LIFT - 0.2);
    KIT.put('mask', new THREE.RingGeometry(r, r + 0.7, 72, 1), x, y, LIFT - 0.08);
    const root = new THREE.Group();
    root.position.set(x, y, 0);
    DECK.root.add(root);
    return root;
  }

  /* a pointer from the middle up: its tip at `len`, a tail behind the hub */
  function needle(len, w, tail = 0.9, mat = 'white', thick = 0.05) {
    const s = new THREE.Shape();
    s.moveTo(-w * 0.32, -tail);
    s.lineTo(w * 0.32, -tail);
    s.lineTo(w * 0.5, len - w * 1.6);
    s.lineTo(0, len);
    s.lineTo(-w * 0.5, len - w * 1.6);
    s.closePath();
    return KIT.mesh(mat, KIT.plate(s, [], thick, 0.012, 4, 1));
  }
  const hub = (r, h = 0.16) =>
    KIT.mesh(
      'black',
      KIT.turn(
        [
          [r, -h],
          [r, 0],
          [r - 0.05, 0.05],
          [0, 0.07],
        ],
        32
      )
    );

  /* ---------- a counter's drum: marks round a cylinder lying along x; `at(i)`: the mark i of `n` faces the pilot ---------- */
  function drum(marks, r, w, { bg = '#141414', fg = INK, size = 0.5, font = 'B612 Mono', hatch = -1 } = {}) {
    const n = marks.length,
      H = 1024,
      W = Math.round((H * w) / (TAU * r)),
      cv = KIT.canvas(W, H),
      g = cv.getContext('2d'),
      px = H / (TAU * r);
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    g.font = `700 ${size * px * 1.36}px "${font}"`;
    g.fillStyle = fg;
    marks.forEach((s, i) => {
      for (const o of [0, 1]) {
        // (the first one lies across the seam: drawn at both ends)
        const y = H * (1 - i / n) - o * H;
        if (y < -H / n) continue;
        if (i === hatch) {
          g.save();
          g.beginPath();
          g.rect(0, y - H / n / 2, W, H / n);
          g.clip();
          g.fillStyle = '#2f6b3a';
          g.fillRect(0, y - H / n / 2, W, H / n);
          g.strokeStyle = '#d8d3c4';
          g.lineWidth = px * 0.1;
          for (let k = -6; k < 12; k++) {
            g.beginPath();
            g.moveTo(k * px * 0.26, y + H / n / 2);
            g.lineTo(k * px * 0.26 + px * 0.5, y - H / n / 2);
            g.stroke();
          }
          g.restore();
        } else g.fillText(s, W / 2, y + size * px * 0.5);
      }
    });
    const seg = 60,
      geo = new THREE.CylinderGeometry(r, r, w, seg, 1, true),
      p = geo.attributes.position,
      q = geo.attributes.uv,
      no = geo.attributes.normal;
    let v = 0;
    for (let j = 0; j < 2; j++)
      for (let i = 0; i <= seg; i++, v++) {
        const a = (i / seg) * TAU,
          x = (j ? 1 : -1) * (w / 2);
        p.setXYZ(v, x, r * Math.sin(a), r * Math.cos(a));
        no.setXYZ(v, 0, Math.sin(a), Math.cos(a));
        q.setXY(v, j, i / seg);
      }
    const ix = [];
    for (let i = 0; i < seg; i++) {
      const a = i,
        b = i + 1,
        c = i + seg + 1,
        d = i + seg + 2;
      ix.push(a, c, d, a, d, b);
    }
    geo.setIndex(ix);
    const m = KIT.mesh(KIT.face(cv, { base: bg }), geo, false);
    m.userData.at = i => {
      m.rotation.x = (i / n) * TAU;
    };
    return m;
  }

  /* ---------- the altimeter: one hand a thousand feet round, a counter of drums, the setting under it ---------- */
  function altimeter(x, y, size = 10.4) {
    const r = size * 0.41,
      k = r / 4.2,
      Z = -0.95,
      root = casing(x, y, size, r, { knob: true }),
      win = (w, h, cx, cy) => KIT.rrect(w * k, h * k, 0.08, cx * k, cy * k, THREE.Path),
      C = { x: 0, y: 1.25, w: 3.3, h: 0.9 },
      B = [
        { x: -1.12, y: -1.5, w: 1.72, h: 0.62 },
        { x: 1.12, y: -1.5, w: 1.72, h: 0.62 },
      ];
    const f = face(
      r,
      g => {
        g.scale(k, k);
        for (let i = 0; i < 50; i++) tick(g, i * 7.2, 4.08, i % 5 ? 3.76 : 3.45, i % 5 ? 0.055 : 0.1);
        for (let i = 0; i < 10; i++) {
          const [a, b] = pol(2.92, i * 36);
          text(g, String(i), a, b, 0.62);
        }
        text(g, 'ALT', -0.55, -2.12, 0.24);
        g.strokeStyle = INK;
        g.lineWidth = 0.045;
        const box = o => g.strokeRect(o.x - o.w / 2 - 0.05, -o.y - o.h / 2 - 0.05, o.w + 0.1, o.h + 0.1);
        box(C);
        B.forEach(box);
        text(g, 'MB', B[0].x, 0.92, 0.17);
        text(g, 'IN HG', B[1].x, 0.92, 0.17);
      },
      [win(C.w, C.h, C.x, C.y), ...B.map(b => win(b.w, b.h, b.x, b.y))]
    );
    f.position.z = Z;
    root.add(f);
    // the counter: ten thousands, thousands, hundreds, twenties
    const R = 1.3 * k,
      dig = [...'0123456789'],
      D = [
        drum(dig, R, 0.74 * k, { size: 0.56 * k, hatch: 0 }),
        drum(dig, R, 0.74 * k, { size: 0.56 * k }),
        drum(dig, R, 0.62 * k, { size: 0.44 * k }),
        drum(['00', '20', '40', '60', '80', '00', '20', '40', '60', '80'], R, 1.02 * k, { size: 0.4 * k }),
      ];
    let at = -1.6 * k;
    for (const [i, w] of [0.74, 0.74, 0.62, 1.02].entries()) {
      D[i].position.set(at + (w * k) / 2, C.y * k, Z - R - 0.06);
      at += (w + 0.03) * k;
      root.add(D[i]);
    }
    // the setting
    const cv = KIT.canvas(512, 96),
      g = cv.getContext('2d'),
      baro = KIT.mesh(KIT.face(cv, { base: '#0d0d0d' }), new THREE.PlaneGeometry(4.1 * k, 0.77 * k), false);
    baro.position.set(0, -1.5 * k, Z - 0.12);
    root.add(baro);
    // feet or metres
    const unit = WINDOW.counter(1.0 * k, 0.44 * k, { size: 0.75 });
    unit.position.set(0.62 * k, 2.12 * k, Z + 0.02);
    root.add(unit);
    let set = '';
    const hand = needle(3.72 * k, 0.24 * k, 1.05 * k);
    hand.position.z = Z + 0.42;
    root.add(hand);
    const h = hub(0.34 * k);
    h.position.z = Z + 0.44;
    root.add(h);
    // the setting's knob on the flange's corner
    KNOBS.add('baro', x - size * 0.385, y - size * 0.385, LIFT, 0.62, 0.85, { flutes: 16 });
    KIT.LETTER.print('BARO', x - size * 0.385 + 1.75, y - size * 0.46, LIFT, 0.3);
    return {
      root,
      set({ alt, qnh, metric = false }) {
        unit.userData.set(metric ? 'M' : 'FT');
        if (metric) alt *= 0.3048;
        const a = Math.max(0, alt),
          roll = (unit, last) => Math.floor(a / unit) + clamp((wrap(a, unit) - (unit - last)) / last, 0, 1);
        hand.rotation.z = -(alt / 1000) * TAU;
        D[3].userData.at(wrap(a, 200) / 20);
        D[2].userData.at(roll(100, 20) % 10);
        D[1].userData.at(roll(1000, 20) % 10);
        D[0].userData.at(roll(10000, 20) % 10);
        const s = Math.round(qnh) + '|' + (qnh * 0.02953).toFixed(2);
        if (s !== set) {
          set = s;
          const [mb, hg] = s.split('|');
          g.clearRect(0, 0, 512, 96);
          g.fillStyle = INK;
          g.font = '700 74px "B612 Mono"';
          g.textAlign = 'center';
          g.textBaseline = 'alphabetic';
          g.fillText(mb, 256 - (1.12 / 4.1) * 512, 74);
          g.fillText(hg.replace('.', ''), 256 + (1.12 / 4.1) * 512, 74);
          baro.material.userData.tex.needsUpdate = true;
        }
      },
    };
  }

  /* ---------- the attitude indicator: a real ball behind a mask, the aeroplane fixed before it ---------- */
  const PITCH = 2; // degrees of the ball to a degree of pitch: the middle is spread, as on a real one
  function ballTexture() {
    const W = 2048,
      H = 2048,
      span = 130, // degrees of longitude drawn
      cv = KIT.canvas(W, H),
      g = cv.getContext('2d'),
      X = d => W / 2 + (d / span) * W,
      Y = p => H / 2 - ((p * PITCH) / 180) * H,
      sky = g.createLinearGradient(0, Y(38), 0, Y(0)),
      gnd = g.createLinearGradient(0, Y(0), 0, Y(-38));
    sky.addColorStop(0, '#2d6fae');
    sky.addColorStop(1, '#5aa0d6');
    gnd.addColorStop(0, '#6b4526');
    gnd.addColorStop(1, '#3d2514');
    g.fillStyle = sky;
    g.fillRect(0, 0, W, H / 2);
    g.fillStyle = gnd;
    g.fillRect(0, H / 2, W, H / 2);
    g.strokeStyle = g.fillStyle = INK;
    g.lineWidth = 12;
    g.beginPath();
    g.moveTo(0, H / 2);
    g.lineTo(W, H / 2);
    g.stroke();
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (let p = -35; p <= 35; p += 2.5) {
      if (!p) continue;
      const big = p % 10 === 0,
        mid = p % 5 === 0,
        // (a meridian runs together towards the poles: the lines are drawn longer there)
        s = 1 / Math.cos(p * PITCH * DEG),
        w = (big ? 15 : mid ? 8.5 : 4) * s;
      g.lineWidth = big ? 9 : 7;
      g.beginPath();
      g.moveTo(X(-w), Y(p));
      g.lineTo(X(w), Y(p));
      g.stroke();
      if (big)
        for (const e of [-1, 1]) {
          g.save();
          g.translate(X(e * (w + 5 * s)), Y(p));
          g.scale(1.38 * s, 1);
          g.font = '700 62px "B612"';
          g.fillText(Math.abs(p), 0, 4);
          g.restore();
        }
    }
    // the ground's lines run to the middle of the horizon
    g.globalAlpha = 0.35;
    g.lineWidth = 6;
    for (const d of [-60, -42, -26, 26, 42, 60]) {
      g.beginPath();
      g.moveTo(X(d * 0.62), Y(0));
      g.lineTo(X(d * 1.5), Y(-34));
      g.stroke();
    }
    return { cv, span };
  }
  function attitude(x, y, size = 12.6) {
    const r = size * 0.425,
      k = r / 5.35,
      Z = -1.05,
      root = casing(x, y, size, r, { deep: 1.1 }),
      open = 4.2 * k;
    // the mask with the bank's scale
    const mask = face(
      r,
      g => {
        g.scale(k, k);
        for (const d of [10, 20, 30, 45, 60])
          for (const e of [-1, 1]) tick(g, e * d, 4.25, d % 30 ? 4.55 : 4.8, d % 30 ? 0.07 : 0.11);
        g.fillStyle = INK;
        g.beginPath();
        g.moveTo(0, -4.27);
        g.lineTo(-0.24, -4.75);
        g.lineTo(0.24, -4.75);
        g.fill();
        // the deviations' dots: the glide path on the right, the localizer below
        g.strokeStyle = INK;
        g.lineWidth = 0.05;
        for (const i of [-2, -1, 1, 2])
          for (const [cx, cy] of [
            [4.66, i * 0.95],
            [i * 0.95, 4.66],
          ]) {
            g.beginPath();
            g.arc(cx, cy, 0.1, 0, TAU);
            g.stroke();
          }
        tick(g, 90, 4.42, 4.92, 0.06);
        tick(g, 180, 4.42, 4.92, 0.06);
      },
      [KIT.disc(open)],
      { base: '#1a1b1d' }
    );
    mask.position.z = Z;
    mask.castShadow = true;
    root.add(mask);
    root.add(
      Object.assign(
        KIT.mesh(
          'black',
          KIT.turn(
            [
              [open + 0.12, 0],
              [open + 0.06, 0.05],
              [open, 0],
              [open, -0.7],
            ],
            72
          )
        )
      )
    );
    root.children[root.children.length - 1].position.z = Z;
    // the ball
    const { cv, span } = ballTexture(),
      R = 5 * k,
      ball = KIT.mesh(
        KIT.face(cv, { glow: 0.55 }),
        new THREE.SphereGeometry(R, 72, 72, (90 - span / 2) * DEG, span * DEG),
        false
      ),
      roll = new THREE.Group();
    ball.material.roughness = 0.62;
    roll.position.z = Z - 0.12 - R;
    roll.add(ball);
    // the pointer of the bank rides with the ball
    const ptr = new THREE.Shape();
    ptr.moveTo(0, open - 0.04);
    ptr.lineTo(-0.26 * k, open - 0.55 * k);
    ptr.lineTo(0.26 * k, open - 0.55 * k);
    ptr.closePath();
    const pm = KIT.mesh('white', KIT.plate(ptr, [], 0.05, 0.01, 2, 1));
    pm.position.z = R - 0.5;
    roll.add(pm);
    root.add(roll);
    // the aeroplane, and the director's bars behind it
    const wing = e => {
      const s = new THREE.Shape(),
        t = 0.13 * k;
      [
        [3.0, t],
        [1.15, t],
        [1.15, -0.62 * k],
        [1.15 + 0.24, -0.62 * k],
        [1.15 + 0.24, -t],
        [3.0, -t],
      ].forEach(([a, b], i) => (i ? s.lineTo(e * a * k, b) : s.moveTo(e * a * k, b)));
      s.closePath();
      return s;
    };
    const plane = new THREE.Group();
    for (const e of [-1, 1]) {
      const m = KIT.mesh('orange', KIT.plate(wing(e), [], 0.07, 0.02, 4, 1)),
        b = KIT.mesh('hollow', KIT.plate(wing(e), [], 0.04, 0, 4, 1));
      b.scale.set(1.0, 1.0, 1);
      m.position.z = 0.03;
      plane.add(m, b);
    }
    plane.add(KIT.mesh('orange', KIT.plate(KIT.rrect(0.38 * k, 0.38 * k, 0.04), [], 0.07, 0.02, 4, 1)));
    plane.position.z = Z + 0.62;
    root.add(plane);
    const bar = (w, h) => {
        const m = KIT.mesh('white', new THREE.BoxGeometry(w, h, 0.04));
        m.position.z = Z + 0.3;
        root.add(m);
        return m;
      },
      fp = bar(5.4 * k, 0.09 * k),
      fr = bar(0.09 * k, 5.4 * k);
    // the deviations' pointers
    const tri = (dx, dy) => {
        const s = new THREE.Shape();
        if (dx) {
          s.moveTo(-0.28 * k, 0);
          s.lineTo(0.22 * k, 0.24 * k);
          s.lineTo(0.22 * k, -0.24 * k);
        } else {
          s.moveTo(0, 0.28 * k);
          s.lineTo(0.24 * k, -0.22 * k);
          s.lineTo(-0.24 * k, -0.22 * k);
        }
        s.closePath();
        const m = KIT.mesh('orange', KIT.plate(s, [], 0.05, 0.01, 2, 1));
        m.position.set(dx * k, dy * k, Z + 0.12);
        root.add(m);
        return m;
      },
      gs = tri(4.66, 0),
      loc = tri(0, -4.66);
    return {
      root,
      ball,
      set(s) {
        roll.rotation.z = s.roll * DEG;
        ball.rotation.x = clamp(s.pitch, -35, 35) * PITCH * DEG;
        fp.position.y = clamp((s.fdPitch || 0) * 0.17, -2.6, 2.6) * k;
        fr.position.x = clamp((s.fdRoll || 0) * 0.08, -2.6, 2.6) * k;
        gs.position.y = clamp(s.gsDev || 0, -2.4, 2.4) * 0.95 * k;
        loc.position.x = clamp(s.loc || 0, -2.4, 2.4) * 0.95 * k;
      },
    };
  }

  return { INK, LIFT, pol, face, tick, text, casing, needle, hub, drum, altimeter, attitude };
})();
