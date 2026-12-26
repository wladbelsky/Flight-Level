'use strict';
/* The engines, the flaps, the landing gear. */

Object.assign(
  DIALS,
  (() => {
    const { INK, pol, face, tick, text, casing, needle, hub, scale } = DIALS,
      Z = -0.8,
      A0 = -150,
      A1 = 120; // the scale's ends, degrees from the top
    /* an engine's gauge: `o`: { name, unit, max, step, num, green, amber, red, div }: marks every `step`, numbers every
       `num` (written divided by `div`), the bands' ends, a counter in the open corner */
    function engine(x, y, size, o) {
      const r = size * 0.41,
        k = r / 4.2,
        root = casing(x, y, size, r, { deep: 0.85 }),
        at = v => lerp(A0, A1, clamp(v / o.max, 0, 1)),
        W = { x: 1.05, y: -2.0, w: 2.9, h: 1.0 };
      const f = face(
        r,
        g => {
          g.scale(k, k);
          const band = (a, b, c) => {
            g.strokeStyle = c;
            g.lineWidth = 0.24;
            g.beginPath();
            g.arc(0, 0, 3.92, (at(a) - 90) * DEG, (at(b) - 90) * DEG);
            g.stroke();
          };
          band(o.green[0], o.green[1], '#39b24a');
          band(o.green[1], o.red, '#f0a020');
          for (let v = 0; v <= o.max + 1e-6; v += o.step) {
            const big = Math.round(v / o.step) % Math.round(o.num / o.step) === 0;
            tick(g, at(v), 3.8, big ? 3.15 : 3.45, big ? 0.13 : 0.08);
            if (big) {
              const [a, b] = pol(2.45, at(v));
              text(g, String(Math.round(v / o.div)), a, b, 0.62);
            }
          }
          tick(g, at(o.red), 4.12, 3.05, 0.2, '#ff3b22');
          text(g, o.name, -0.1, -1.15, 0.5);
          if (o.unit) text(g, o.unit, 3.0, 3.05, 0.3);
          g.strokeStyle = INK;
          g.lineWidth = 0.07;
          g.strokeRect(W.x - W.w / 2 - 0.05, -W.y - W.h / 2 - 0.05, W.w + 0.1, W.h + 0.1);
        },
        [KIT.rrect(W.w * k, W.h * k, 0.05, W.x * k, W.y * k, THREE.Path)]
      );
      f.position.z = Z;
      const num = WINDOW.counter(W.w * k + 0.1, W.h * k + 0.1, { size: 0.7 });
      num.position.set(W.x * k, W.y * k, Z - 0.1);
      const hand = needle(3.55 * k, 0.34 * k, 0.9 * k);
      hand.position.z = Z + 0.35;
      const h = hub(0.42 * k);
      h.position.z = Z + 0.37;
      root.add(f, num, hand, h);
      return {
        root,
        set(v) {
          hand.rotation.z = -at(v) * DEG;
          num.userData.set(o.fix ? v.toFixed(o.fix) : String(Math.round(v)));
        },
      };
    }

    /* ---------- the flaps ---------- */
    const FLAPS = [0, 1, 5, 15, 20, 25, 30],
      flapAt = scale(FLAPS.map((v, i) => [v, -120 + i * 38]));
    function flaps(x, y, size = 7.4) {
      const r = size * 0.41,
        k = r / 4.2,
        root = casing(x, y, size, r, { deep: 0.85 });
      const f = face(r, g => {
        g.scale(k, k);
        g.strokeStyle = INK;
        g.lineWidth = 0.06;
        g.beginPath();
        g.arc(0, 0, 3.9, -210 * DEG, 18 * DEG);
        g.stroke();
        for (const v of FLAPS) {
          tick(g, flapAt(v), 3.95, 3.3, 0.13);
          const [a, b] = pol(2.6, flapAt(v));
          text(g, v ? String(v) : 'UP', a, b, 0.6);
        }
        text(g, 'FLAPS', 0, 2.4, 0.44);
      });
      f.position.z = Z;
      const hand = needle(3.5 * k, 0.34 * k, 0.9 * k),
        h = hub(0.42 * k);
      hand.position.z = Z + 0.35;
      h.position.z = Z + 0.37;
      root.add(f, hand, h);
      return {
        root,
        set: ({ flap }) => {
          hand.rotation.z = -flapAt(flap) * DEG;
        },
      };
    }

    /* ---------- the landing gear: three lamps and the lever with its wheel ---------- */
    function gear(x, y) {
      const lamp = (id, t, a, b) => {
        KIT.sootBox(x + a, y + b, 1.95, 1.5, 0.3, 0.85);
        KIT.put('black', KIT.plate(KIT.rrect(1.95, 1.5, 0.14), [], 0.22, 0.07, 4), x + a, y + b, 0.22);
        LAMPS.add(id, x + a, y + b, 0.245, 1.6, 1.15, '#2dff57');
        KIT.LETTER.print(t, x + a, y + b, 0.245, 0.27, { color: '#000000', live: true });
      };
      KIT.LETTER.print('LANDING GEAR', x - 1.2, y + 4.75, 0, 0.33);
      lamp('gearN', 'NOSE', -2.1, 3.0);
      lamp('gearL', 'LEFT', -3.2, 1.05);
      lamp('gearR', 'RIGHT', -1.0, 1.05);
      // the slot
      const sx = x + 3.0,
        sy = y - 0.6,
        L = 7.4;
      DECK.hole(KIT.rrect(0.9, L - 0.4, 0.3, sx, sy, THREE.Path));
      KIT.sootBox(sx, sy, 2.1, L + 0.6, 0.35, 0.8);
      KIT.put(
        'black',
        KIT.plate(KIT.rrect(2.1, L + 0.6, 0.25), [KIT.rrect(0.75, L - 0.6, 0.3, 0, 0, THREE.Path)], 0.24, 0.07, 6),
        sx,
        sy,
        0.24
      );
      KIT.LETTER.print('UP', x + 1.1, sy + 2.85, 0, 0.36);
      KIT.LETTER.print('OFF', x + 1.0, sy, 0, 0.32);
      KIT.LETTER.print('DN', x + 1.1, sy - 2.85, 0, 0.36);
      const lever = new THREE.Group(),
        arm = KIT.mesh('metal', new THREE.BoxGeometry(0.42, 0.55, 3.4)),
        tyre = KIT.mesh(
          'rubber',
          KIT.turn(
            [
              [0.55, -0.52],
              [0.92, -0.42],
              [1.05, -0.2],
              [1.05, 0.2],
              [0.92, 0.42],
              [0.55, 0.52],
              [0.5, 0.42],
              [0, 0.42],
            ],
            40
          )
        ),
        rim = KIT.mesh(
          'metal',
          KIT.turn(
            [
              [0.5, -0.4],
              [0.5, 0.46],
              [0.42, 0.5],
              [0.18, 0.44],
              [0, 0.44],
            ],
            28
          )
        );
      arm.position.z = 0.8;
      // (its wheel is turned to the pilot: from straight ahead one seen on its edge would not be known for a wheel)
      for (const m of [tyre, rim]) m.position.z = 2.5;
      lever.add(arm, tyre, rim);
      KIT.layer(lever, KIT.STILL);
      lever.position.set(sx, sy, 0);
      DECK.root.add(lever);
      const hit = { id: 'gear', kind: 'lever', x: sx, y: sy, z: 1.5, w: 2.6, h: L + 0.6 };
      DECK.hits.push(hit);
      let at = null;
      return {
        /* `lever`: 1 up … 0 down (it is moved in a moment); `down`: how far each leg is, 0 … 1 */
        set(q) {
          if (q.lever !== at) {
            at = q.lever;
            lever.position.y = sy + lerp(-2.85, 2.85, at);
            DECK.still = true;
          }
          ['gearN', 'gearL', 'gearR'].forEach((id, i) => LAMPS.set(id, q.gear[i] >= 1 ? 0.95 : 0));
        },
      };
    }
    return { engine, flaps, FLAPS, gear };
  })()
);
