'use strict';
/* The screens' tubes, the terminal (the log above, the line for what is typed under it) and its keyboard. */

const SCREEN = {
  /* a bulging tube behind a rim whose plate's front is at z: → { cv, g, tex } */
  tube(x, y, w, h, z, pw, ph, bulge = 0.3) {
    const cv = KIT.canvas(pw, ph),
      dome = KIT.dome(w, h, bulge),
      m = KIT.mesh(KIT.screen(cv, 0.95), dome, false),
      glass = KIT.mesh('tube', dome, false);
    m.position.set(x, y, z - 0.55);
    glass.receiveShadow = false;
    glass.renderOrder = 5;
    glass.position.set(x, y, z - 0.52);
    DECK.root.add(m, KIT.layer(glass, KIT.STILL));
    return { cv, g: cv.getContext('2d'), tex: m.material.userData.tex };
  },
};

const CDU = {
  W: 1024,
  H: 896,
  ROWS: 11,
  COLS: 28,
  COL: { g: '#5dff8b', c: '#8fe9ff', a: '#ffc14d', w: '#f4f6f0', d: '#2f9d58', m: '#ff7ddb' },
  screen(cx, cy) {
    const w = 21.4,
      h = 17.6,
      z = 0.55,
      sw = 16.4,
      sh = 14.35,
      sy = 0.35;
    DECK.hole(KIT.rrect(w - 1, h - 1, 0.3, cx, cy, THREE.Path));
    KIT.sootBox(cx, cy, w, h, 0.6, 0.9);
    KIT.put(
      'panel',
      KIT.plate(KIT.rrect(w, h, 0.45), [KIT.rrect(sw, sh, 0.55, 0, sy, THREE.Path)], 0.7, 0.13, 10, 4),
      cx,
      cy,
      z
    );
    KIT.put('hollow', new THREE.PlaneGeometry(w - 0.5, h - 0.5), cx, cy, z - 1.8);
    ND.collar(cx, cy + sy, sw, sh, z);
    Object.assign(this, SCREEN.tube(cx, cy + sy, sw, sh, z, this.W, this.H));
    for (let i = 0; i < 6; i++)
      for (const [e, s] of [
        [-1, 'L'],
        [1, 'R'],
      ])
        KEYS.add('lsk' + s + (i + 1), '–', cx + e * 9.55, cy + sy + 4.55 - i * 1.98, z, 1.35, 0.95, {
          size: 0.4,
          r: 0.12,
        });
    for (const a of [-1, 1])
      for (const b of [-1, 1]) KIT.screw(cx + a * (w / 2 - 0.45), cy + b * (h / 2 - 0.45), z, 0.9);
  },
  keys(cx, cy) {
    const w = 20.2,
      h = 17.6,
      z = 0.55;
    KIT.sootBox(cx, cy, w, h, 0.6, 0.9);
    KIT.put('panel', KIT.plate(KIT.rrect(w, h, 0.45), [], 0.7, 0.13, 10, 4), cx, cy, z);
    const K = (id, t, x, y, a, b, o) => KEYS.add(id, t, cx + x, cy + y, z, a, b, o);
    [
      ['RTE', 'DEP\nARR', 'LEGS', 'PROG', 'LOG', 'DIR'],
      ['BOOK', 'SETUP', 'AUTO\nNEXT', 'PREV', 'NEXT'],
    ].forEach((row, j) =>
      row.forEach((t, i) =>
        K('fn' + t.replace('\n', ''), t, -8.1 + i * 3.02, 7.05 - j * 1.75, 2.6, 1.35, {
          size: t.includes('\n') ? 0.29 : 0.36,
          r: 0.14,
        })
      )
    );
    K('EXEC', 'EXEC', 7.0, 5.3, 2.6, 1.35, { size: 0.36, r: 0.14 });
    // (their lamps stand beside the keys: what is chosen by itself, what waits to be done)
    WINDOW.bar('AUTONEXT', cx - 8.1 + 2 * 3.02, cy + 4.22, z, 1.5);
    WINDOW.bar('EXEC', cx + 7.0, cy + 4.22, z, 1.5, '#ffffff');
    const row = i => 2.75 - i * 1.98;
    [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ', '/', 'SP', 'DEL', 'CLR'].forEach((t, i) =>
      K('k' + t, t, -8.55 + (i % 6) * 2.02, row(Math.floor(i / 6)), 1.72, 1.6, {
        size: t.length > 1 ? 0.36 : 0.6,
        r: 0.16,
      })
    );
    ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', '±'].forEach((t, i) =>
      K('k' + t, t, 4.6 + (i % 3) * 1.98, row(Math.floor(i / 3)), 1.6, 1.6, { size: 0.62, r: 0.8 })
    );
    KIT.LETTER.print('FLIGHT LEVEL', cx + 6.6, cy + row(4), z, 0.36);
    KIT.LETTER.print('ICAO CODE OR\nMINUTES TO LANDING', cx + 6.6, cy + row(4) - 0.9, z, 0.19);
    for (const a of [-1, 1])
      for (const b of [-1, 1]) KIT.screw(cx + a * (w / 2 - 0.45), cy + b * (h / 2 - 0.45), z, 0.9);
  },
  /* a page (js/pages.js); `pad`: what is typed; `hint`: what that means, beside it: [text, colour]; `note`: a message in the line's place; `ask`: what waits for EXEC */
  last: {}, // what is shown now
  draw({ title, page, rows, plain, pad, note, ask, hint }) {
    this.last = { title, note, hint };
    if (CB.dead('cdu')) {
      this.g.fillStyle = '#010302';
      this.g.fillRect(0, 0, this.W, this.H);
      this.tex.needsUpdate = true;
      return;
    }
    const g = this.g,
      { W, H, COL } = this,
      line = (s, x, y, size, col, al = 'left', weight = 400) => {
        // (a song's name may be in letters it has not got)
        g.font = `${weight} ${size}px "B612 Mono", Consolas, monospace`;
        g.textAlign = al;
        g.fillStyle = col;
        g.fillText(s, x, y);
      };
    g.fillStyle = '#04110a';
    g.fillRect(0, 0, W, H);
    g.textBaseline = 'alphabetic';
    line(title, W / 2, 68, 50, COL.w, 'center');
    line(page, W - 36, 66, 36, COL.g, 'right');
    if (plain) rows.forEach(([s, c], i) => line(s, 36, 144 + i * 59, 45, COL[c]));
    else
      // (each large line beside its key: js/cdu.js `screen`)
      rows.forEach((q, i) => {
        const y = 188 + i * 123.6;
        if (q.label) line(q.label, 52, y - 50, 31, COL.c);
        if (q.m) line(q.m, W - 52, y - 50, 31, COL.c, 'right');
        if (q.l) line(q.l, 36, y, 47, COL[q.c || 'g']);
        if (q.r) line(q.r, W - 36, y, 47, COL[q.d || 'g'], 'right');
      });
    g.fillStyle = '#1d6b39';
    g.fillRect(36, H - 110, W - 72, 3);
    if (note) line(note, 36, H - 42, 48, COL.a);
    else if (ask) line(ask + ' ?', 36, H - 42, 48, COL.w);
    else {
      line('TO', 36, H - 42, 44, COL.g);
      line(pad || '----', 124, H - 42, 56, pad ? COL.w : COL.d, 'left', 700);
      if (hint) line(hint[0], W - 36, H - 44, 40, COL[hint[1]], 'right');
    }
    this.tex.needsUpdate = true;
  },
};
