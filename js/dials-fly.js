'use strict';
/* The other flight instruments: airspeed, turn and slip, the horizontal situation (compass), vertical speed, the radio
   altimeter, the clock. As in js/dials.js: a function builds one where it stands and returns `set(values)`. */

Object.assign(
  DIALS,
  (() => {
    const { INK, LIFT, pol, face, tick, text, casing, needle, hub } = DIALS,
      Z = -0.95;
    /* values → degrees through a table [[value, degrees], …] */
    const scale = tab => v => {
      let i = 0;
      while (i < tab.length - 2 && v > tab[i + 1][0]) i++;
      const [a, p] = tab[i],
        [b, q] = tab[i + 1];
      return lerp(p, q, clamp((v - a) / (b - a), i ? -9 : 0, i === tab.length - 2 ? 1 : 9));
    };
    const place = (root, m, z) => {
      m.position.z = z;
      root.add(m);
      return m;
    };
    /* a marker riding on the rim of a dial, pointing in */
    function bug(r, w = 0.5, mat = 'orange') {
      const s = new THREE.Shape();
      [
        [0, r - 0.42],
        [w / 2, r],
        [w / 2, r + 0.16],
        [-w / 2, r + 0.16],
        [-w / 2, r],
      ].forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
      s.closePath();
      return KIT.mesh(mat, KIT.plate(s, [], 0.08, 0.02, 3, 1));
    }

    /* ---------- airspeed ---------- */
    const SPEED = scale([
      [40, 14],
      [60, 28],
      [100, 82],
      [200, 200],
      [300, 282],
      [420, 346],
    ]);
    function speed(x, y, size = 10.4) {
      const r = size * 0.41,
        k = r / 4.2,
        root = casing(x, y, size, r),
        W = { x: 0, y: -1.75, w: 2.0, h: 0.72 };
      place(
        root,
        face(
          r,
          g => {
            g.scale(k, k);
            for (let v = 60; v <= 420; v += v < 200 ? 5 : 10) {
              const big = v % (v < 200 ? 20 : 50) === 0;
              tick(g, SPEED(v), 4.08, big ? 3.45 : 3.76, big ? 0.1 : 0.055);
            }
            for (const v of [60, 80, 100, 120, 140, 160, 180, 200, 250, 300, 350, 400]) {
              const [a, b] = pol(v < 200 ? 2.98 : 2.86, SPEED(v));
              text(g, String(v), a, b, v < 100 ? 0.42 : 0.4);
            }
            text(g, 'KNOTS', 0, -1.3, 0.32);
            text(g, 'MACH', 0, 1.05, 0.31);
            g.strokeStyle = INK;
            g.lineWidth = 0.045;
            g.strokeRect(W.x - W.w / 2 - 0.05, -W.y - W.h / 2 - 0.05, W.w + 0.1, W.h + 0.1);
          },
          [KIT.rrect(W.w * k, W.h * k, 0.06, W.x * k, W.y * k, THREE.Path)]
        ),
        Z
      );
      const mach = WINDOW.counter(W.w * k + 0.1, W.h * k + 0.1, { size: 0.66 });
      mach.position.set(W.x * k, W.y * k, Z - 0.12);
      root.add(mach);
      // the striped hand: the most it may fly
      const pole = place(root, new THREE.Group(), Z + 0.2);
      pole.add(needle(3.5 * k, 0.17 * k, 0, 'white', 0.04));
      for (let i = 0; i < 5; i++) {
        const b = KIT.mesh('red', new THREE.BoxGeometry(0.15 * k, 0.32 * k, 0.03), false);
        b.position.set(0, (0.7 + i * 0.6) * k, 0.012);
        pole.add(b);
      }
      const hand = place(root, needle(3.72 * k, 0.24 * k, 1.05 * k), Z + 0.42);
      place(root, hub(0.34 * k), Z + 0.44);
      const sel = place(root, bug(4.0 * k, 0.46 * k), Z + 0.3);
      return {
        root,
        set(s) {
          hand.rotation.z = -SPEED(s.ias) * DEG;
          pole.rotation.z = -SPEED(s.vmo) * DEG;
          sel.rotation.z = -SPEED(s.selSpd) * DEG;
          mach.userData.set(s.mach < 0.4 ? '----' : s.mach.toFixed(3).slice(1));
        },
      };
    }

    /* ---------- the turn's rate and the ball ---------- */
    function turn(x, y, size = 9.4) {
      const r = size * 0.41,
        k = r / 4.2,
        root = casing(x, y, size, r),
        R = 6.2, // the tube is bent round a point over the dial
        A = 17; // degrees of it to each side
      place(
        root,
        face(r, g => {
          g.scale(k, k);
          for (const e of [-1, 1]) {
            tick(g, e * 90, 4.05, 3.3, 0.16);
            tick(g, e * 110, 4.05, 3.3, 0.16);
            text(g, e < 0 ? 'L' : 'R', e * 3.35, 1.95, 0.42);
          }
          text(g, 'TURN', 0, -2.5, 0.26);
          text(g, '2 MIN', 0, 3.42, 0.26);
          // the tube
          g.lineCap = 'round';
          g.strokeStyle = '#d9d4c6';
          g.lineWidth = 0.86;
          g.beginPath();
          g.arc(0, 2.3 - R, R, (90 - A) * DEG, (90 + A) * DEG);
          g.stroke();
          g.lineCap = 'butt';
          g.strokeStyle = '#17150f';
          g.lineWidth = 0.07;
          for (const e of [-1, 1]) {
            const p = (90 + e * 4.6) * DEG;
            g.beginPath();
            g.moveTo((R - 0.43) * Math.cos(p), 2.3 - R + (R - 0.43) * Math.sin(p));
            g.lineTo((R + 0.43) * Math.cos(p), 2.3 - R + (R + 0.43) * Math.sin(p));
            g.stroke();
          }
        }),
        Z
      );
      // an aeroplane seen from behind
      const s = new THREE.Shape();
      [
        [0, 1.05],
        [0.09, 0.42],
        [0.42, 0.24],
        [3.15, 0.09],
        [3.15, -0.09],
        [0.42, -0.24],
        [0, -0.42],
      ].forEach(([a, b], i) => (i ? s.lineTo(a * k, b * k) : s.moveTo(a * k, b * k)));
      for (const [a, b] of [
        [-0.42, -0.24],
        [-3.15, -0.09],
        [-3.15, 0.09],
        [-0.42, 0.24],
        [-0.09, 0.42],
      ])
        s.lineTo(a * k, b * k);
      s.closePath();
      const plane = place(root, KIT.mesh('white', KIT.plate(s, [], 0.07, 0.02, 3, 1)), Z + 0.4),
        ball = place(root, KIT.mesh('plastic', new THREE.SphereGeometry(0.33 * k, 20, 14)), Z + 0.2);
      return {
        root,
        set(q) {
          plane.rotation.z = -clamp(q.turn / 3, -1.6, 1.6) * 20 * DEG;
          const p = clamp(q.slip, -1, 1) * (A - 1.5) * DEG;
          ball.position.x = R * Math.sin(p) * k;
          ball.position.y = -(2.3 - R + R * Math.cos(p)) * k;
        },
      };
    }

    /* ---------- the horizontal situation: a card that turns, the course and how far off it is ---------- */
    function compass(x, y, size = 12.4) {
      const r = size * 0.425,
        k = r / 5.35,
        root = casing(x, y, size, r, { deep: 1.05 }),
        rim = 4.5 * k;
      const ring = face(
        r,
        g => {
          g.scale(k, k);
          for (const d of [45, 90, 135, 180, 225, 270, 315]) tick(g, d, 4.6, 5.0, 0.1);
          g.fillStyle = '#ff7a1a';
          g.beginPath();
          g.moveTo(0, -4.42);
          g.lineTo(-0.27, -5.02);
          g.lineTo(0.27, -5.02);
          g.fill();
        },
        [KIT.disc(rim)],
        { base: '#1a1b1d' }
      );
      ring.castShadow = true;
      place(root, ring, Z + 0.1);
      const card = place(
        root,
        face(rim + 0.1, g => {
          g.scale(k, k);
          for (let d = 0; d < 360; d += 5) tick(g, d, 4.45, d % 10 ? 4.12 : 3.85, d % 10 ? 0.05 : 0.08);
          for (let i = 0; i < 12; i++) {
            const [a, b] = pol(3.38, i * 30);
            g.save();
            g.translate(a, b);
            g.rotate(i * 30 * DEG);
            text(g, { 0: 'N', 3: 'E', 6: 'S', 9: 'W' }[i] || String(i * 3), 0, 0, i % 3 ? 0.46 : 0.58);
            g.restore();
          }
        }),
        Z - 0.12
      );
      const sel = place(root, bug(4.3 * k, 0.62 * k), Z);
      // the course: its arrow, the dots, the bar between
      const crs = place(root, new THREE.Group(), Z + 0.12),
        part = pts => {
          const s = new THREE.Shape();
          pts.forEach(([a, b], i) => (i ? s.lineTo(a * k, b * k) : s.moveTo(a * k, b * k)));
          s.closePath();
          return KIT.mesh('gold', KIT.plate(s, [], 0.05, 0.012, 3, 1));
        };
      crs.add(
        part([
          [-0.07, 2.1],
          [-0.07, 2.75],
          [-0.3, 2.75],
          [0, 3.45],
          [0.3, 2.75],
          [0.07, 2.75],
          [0.07, 2.1],
        ]),
        part([
          [-0.07, -3.3],
          [-0.07, -2.1],
          [0.07, -2.1],
          [0.07, -3.3],
        ])
      );
      for (const i of [-2, -1, 1, 2]) {
        const d = KIT.mesh('white', new THREE.RingGeometry(0.07 * k, 0.13 * k, 16), false);
        d.position.x = i * 0.8 * k;
        crs.add(d);
      }
      const bar = part([
        [-0.075, -1.95],
        [-0.075, 1.95],
        [0.075, 1.95],
        [0.075, -1.95],
      ]);
      crs.add(bar);
      const to = part([
        [-0.26, 1.0],
        [0, 1.5],
        [0.26, 1.0],
      ]);
      to.position.x = 0.5 * k;
      const way = new THREE.Group();
      way.add(to);
      crs.add(way);
      // our own aeroplane, from above
      const s = new THREE.Shape();
      [
        [0, 0.85],
        [0.1, 0.25],
        [0.95, 0.05],
        [0.95, -0.13],
        [0.1, -0.1],
        [0.08, -0.55],
        [0.4, -0.7],
        [0.4, -0.82],
        [-0.4, -0.82],
        [-0.4, -0.7],
        [-0.08, -0.55],
        [-0.1, -0.1],
        [-0.95, -0.13],
        [-0.95, 0.05],
        [-0.1, 0.25],
      ].forEach(([a, b], i) => (i ? s.lineTo(a * k, b * k) : s.moveTo(a * k, b * k)));
      s.closePath();
      place(root, KIT.mesh('orange', KIT.plate(s, [], 0.07, 0.015, 3, 1)), Z + 0.55);
      return {
        root,
        card,
        set(q) {
          card.rotation.z = q.hdg * DEG;
          sel.rotation.z = (q.hdg - q.selHdg) * DEG;
          crs.rotation.z = (q.hdg - q.crs) * DEG;
          bar.position.x = clamp(q.dev, -2.5, 2.5) * 0.8 * k;
          way.visible = q.to !== 0;
          way.rotation.z = q.to < 0 ? Math.PI : 0;
        },
      };
    }

    /* ---------- vertical speed ---------- */
    const CLIMB = scale([
      [0, 0],
      [0.5, 34],
      [1, 66],
      [2, 108],
      [4, 146],
      [6, 172],
    ]);
    function climb(x, y, size = 9.4) {
      const r = size * 0.41,
        k = r / 4.2,
        root = casing(x, y, size, r);
      place(
        root,
        face(r, g => {
          g.scale(k, k);
          for (const e of [-1, 1]) {
            for (const v of [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.5, 2, 2.5, 3, 3.5, 4, 5, 6]) {
              const big = [0.5, 1, 2, 4, 6].includes(v);
              tick(g, 270 + e * CLIMB(v), 4.05, big ? 3.4 : 3.72, big ? 0.1 : 0.055);
            }
            for (const v of [0.5, 1, 2, 4, 6]) {
              const [a, b] = pol(2.86, 270 + e * CLIMB(v));
              text(g, v === 0.5 ? '.5' : String(v), a, b, 0.5);
            }
          }
          tick(g, 270, 4.05, 3.2, 0.13);
          text(g, '0', -2.75, 0, 0.5);
          text(g, 'VERTICAL', 0.5, -1.55, 0.3);
          text(g, 'SPEED', 0.5, -1.05, 0.3);
          text(g, '1000 FT', 0.5, 1.15, 0.3);
          text(g, 'PER MIN', 0.5, 1.65, 0.3);
        }),
        Z
      );
      const hand = place(root, needle(3.7 * k, 0.24 * k, 1.0 * k), Z + 0.42);
      place(root, hub(0.34 * k), Z + 0.44);
      return {
        root,
        set({ vs }) {
          const v = clamp(vs / 1000, -6.2, 6.2);
          hand.rotation.z = (90 - Math.sign(v) * CLIMB(Math.abs(v))) * DEG;
        },
      };
    }

    /* ---------- the radio altimeter ---------- */
    const RADIO = scale([
      [0, 10],
      [100, 62],
      [500, 190],
      [1000, 246],
      [2500, 316],
      [3500, 346],
    ]);
    function radar(x, y, size = 7.4) {
      const r = size * 0.41,
        k = r / 4.2,
        root = casing(x, y, size, r, { knob: true });
      place(
        root,
        face(r, g => {
          g.scale(k, k);
          for (let v = 0; v <= 2500; v += v < 100 ? 10 : v < 500 ? 50 : v < 1000 ? 100 : 500) {
            const big = [0, 50, 100, 200, 300, 400, 500, 1000, 1500, 2000, 2500].includes(v);
            tick(g, RADIO(v), 4.05, big ? 3.4 : 3.7, big ? 0.12 : 0.07);
          }
          for (const [v, s] of [
            [0, '0'],
            [100, '1'],
            [200, '2'],
            [300, '3'],
            [400, '4'],
            [500, '5'],
            [1000, '10'],
            [2500, '25'],
          ]) {
            const [a, b] = pol(2.7, RADIO(v));
            text(g, s, a, b, 0.62);
          }
          text(g, 'RADIO', 0, -1.05, 0.42);
          text(g, '100 FT', 0, 1.25, 0.4);
        }),
        Z
      );
      const hand = place(root, needle(3.6 * k, 0.3 * k, 0.9 * k), Z + 0.35);
      place(root, hub(0.4 * k), Z + 0.37);
      const dh = place(root, bug(3.95 * k, 0.62 * k), Z + 0.24);
      // the hand hides here when it is too high to tell
      const m = new THREE.Shape();
      m.absarc(0, 0, 3.85 * k, (90 - 333) * DEG, (90 - 359) * DEG, true);
      m.absarc(0, 0, 1.3 * k, (90 - 359) * DEG, (90 - 333) * DEG, false);
      m.closePath();
      place(root, KIT.mesh('plastic', KIT.plate(m, [], 0.08, 0.02, 10, 1)), Z + 0.55);
      return {
        root,
        set(q) {
          hand.rotation.z = -RADIO(q.ra) * DEG;
          dh.rotation.z = -RADIO(q.dh) * DEG;
        },
      };
    }

    /* ---------- the clock ---------- */
    function clock(x, y, size = 7.4) {
      const r = size * 0.41,
        k = r / 4.2,
        root = casing(x, y, size, r, { knob: true }),
        W = { x: 0, y: -1.75, w: 2.7, h: 0.86 };
      place(
        root,
        face(
          r,
          g => {
            g.scale(k, k);
            for (let i = 0; i < 60; i++) tick(g, i * 6, 4.05, i % 5 ? 3.76 : 3.4, i % 5 ? 0.06 : 0.13);
            for (let i = 1; i <= 12; i++) {
              const [a, b] = pol(2.78, i * 30);
              if (i !== 6) text(g, String(i), a, b, 0.6);
            }
            text(g, 'UTC', 0, -1.35, 0.44);
            text(g, 'CHR', 0, 0.88, 0.36);
          },
          [KIT.rrect(W.w * k, W.h * k, 0.05, W.x * k, W.y * k, THREE.Path)]
        ),
        Z
      );
      const chr = WINDOW.counter(W.w * k + 0.1, W.h * k + 0.1, { size: 0.68 });
      chr.position.set(W.x * k, W.y * k, Z - 0.1);
      root.add(chr);
      const H = place(root, needle(2.1 * k, 0.36 * k, 0.5 * k), Z + 0.24),
        M = place(root, needle(3.45 * k, 0.28 * k, 0.6 * k), Z + 0.34),
        S = place(root, needle(3.7 * k, 0.12 * k, 1.1 * k, 'orange', 0.03), Z + 0.42);
      place(root, hub(0.26 * k), Z + 0.45);
      return {
        root,
        set({ utc, chrono }) {
          H.rotation.z = -(utc / 43200) * TAU;
          M.rotation.z = -(utc / 3600) * TAU;
          // (the second hand steps)
          S.rotation.z = -(Math.floor(utc) / 60) * TAU;
          // (null: the clock is dead)
          const c = Math.floor(chrono);
          chr.userData.set(
            chrono === null
              ? ''
              : String(Math.floor(c / 60) % 100).padStart(2, '0') + ':' + String(c % 60).padStart(2, '0')
          );
        },
      };
    }
    return { scale, bug, speed, turn, compass, climb, radar, clock, LIFT };
  })()
);
