// Review sheets (review/*.png): powershell -ExecutionPolicy Bypass -File tools/test.ps1 -c tools/preview.config.js [-g name]
const fs = require('fs'),
  path = require('path');
const { test } = require('../tests/support/harness');
const { ears } = require('../tests/support/hear');
const OUT = path.resolve(__dirname, '..', 'review');
fs.mkdirSync(OUT, { recursive: true });
const DOCS = path.resolve(__dirname, '..', 'docs', 'screens');
fs.mkdirSync(DOCS, { recursive: true });

/* `until`: the flight is flown on till this is so; `set`: what is set on the panel then */
const T = 'from=EGLL&to=LIRF&seed=4&events=usual&',
  fate = (...k) => `FLY.st.fate = ${JSON.stringify(k.map(k => ({ x: 0.5, i: 1, sec: k === 'GEAR' ? 1e9 : 120, k })))}`,
  // (as many flights as have been flown by then)
  book = `for (const c of ['LFPG', 'LEMD', 'GMMN', 'LEBL', 'LIRF', 'LGAV', 'LTFM', 'UBBB', 'UAAA', 'UACC', 'UUEE']) {
    FLY.st.often = 'often'; FLY.go(c); FLY.st.often = 'often';
    for (let i = 0; i < 40000 && !(FLY.st.phase === 'PARK' && !FLY.st.to); i++) { FLY.st.auto = false; FLY.step(1); LOG.take(); }
    FLY.st.back = null;
  }`;
const SHOTS = [
  {
    name: 'ev-hold',
    doc: '5-hold',
    query: T + 'hour=16.4&rel=114',
    before: 'FLY.st.fate = [{ k: "HOLDING", x: 0.9, i: 0, sec: 1 }]',
    until: "FLY.st.route.pts[FLY.st.leg].kind === 'lap' && FLY.st.route.pts[FLY.st.leg - 1].kind === 'lap'",
    nd: 3,
  },
  {
    name: 'ev-goaround',
    query: T + 'hour=18.35&rel=110',
    before: fate('GEAR'),
    until: "FLY.st.miss && FLY.st.phase === 'CLIMB' && FLY.st.t > 32",
    nd: 2,
  },
  {
    name: 'ev-gear',
    query: T + 'hour=1',
    before: fate('GEAR'),
    until: "FLY.S.bad.includes('GEAR') && FLY.S.ra < 1500",
    nd: 1,
  },
  {
    name: 'ev-flameout',
    doc: '6-fault',
    query: T + 'hour=1',
    before: fate('FLAME'),
    until: "FLY.S.bad.includes('FLAME') && FLY.st.bad[0].left < 70",
  },
  {
    name: 'ev-divert',
    query: 'from=UAAA&to=UACC&seed=4&events=usual&hour=14&rel=114',
    before: fate('CLOSED'),
    until: 'FLY.st.goal && FLY.st.ms - (window.t0 = window.t0 || FLY.st.ms) > 50e3',
    set: "DESK.press('fnLOG')",
    nd: 4,
  },
  {
    name: 'book-sums',
    doc: '7-book',
    query: 'from=EGLL&seed=4&events=often&hour=16.4&rel=114',
    before: book,
    set: "DESK.press('fnBOOK')",
  },
  {
    name: 'book-flights',
    query: 'from=EGLL&seed=4&events=often&hour=1',
    before: book,
    set: "DESK.press('fnBOOK'); DESK.press('lskL1')",
  },
  /* music on the ADF: the map's corner, the log */
  ...[
    ['music-day', 15.6, 'The Tangents', 'Night Flight to Quillon'],
    ['music-night', 1, 'Нордкап', 'Огни полосы'],
  ].map(([name, hour, artist, title]) => ({
    name,
    query: `from=EGLL&to=LIRF&seed=4&hour=${hour}&rel=112&ahead=2600&events=never`,
    set: `MUSIC.track({ artist: '${artist}', title: '${title}' }); MUSIC.state({ state: 1 }); for (let i = 0; i < 150; i++) { MUSIC.heard(new Array(128).fill(i % 20 < 9 ? 0.5 : 0.3)); step(0.033); } DESK.ndDirty = true`,
    sim: 0.1,
  })),
  {
    name: 'music-noident',
    query: 'from=EGLL&to=LIRF&seed=4&hour=15.6&rel=112&ahead=2600&events=never',
    set: 'for (let i = 0; i < 250; i++) { MUSIC.heard(new Array(128).fill(i % 20 < 9 ? 0.5 : 0.3)); step(0.033); } DESK.ndDirty = true',
    sim: 0.1,
  },
  /* the technical log and its stickers */
  ...[
    ['tech-day', 15.6, 1920, 1080],
    ['tech-night', 1, 1920, 1080],
    ['tech-tall', 15.6, 1600, 1200],
  ].map(([name, hour, w, h]) => ({
    name,
    w,
    h,
    query: `from=UAAA&seed=4&hour=${hour}&rel=112&events=never`,
    set: `TECH.write('ENGINE 2 EGT HIGH', { f: 'HOT' }); TECH.done(TECH.st.list[0], 'BY YOU'); TECH.write('MAP DISPLAY BREAKER', { f: 'BREAKER' }); TECH.done(TECH.st.list[1], 'NORMAL AGAIN');
      for (const k of ['clock', 'turn', 'wxr']) { TECH.fail(k); TECH.placard(k); } TECH.mend(TECH.bad[2]); Object.assign(DESK, { page: 'BOOK', view: 'tech', leaf: 0, cduDirty: true })`,
    sim: 1.5,
  })),
  /* something is wrong: the list for it */
  {
    name: 'trouble-map',
    query: 'from=EGLL&to=LIRF&seed=4&hour=15.6&rel=112&ahead=2600&events=never',
    set: "CB.hear({ k: 'FAULT', what: 'BREAKER', x: 0.17 }); for (let i = 0; i < 40; i++) step(0.05); ALARM.press('mwarn'); TROUBLE.tick(0, 'you')",
    sim: 0.2,
  },
  {
    name: 'trouble-flame',
    query: 'from=EGLL&to=LIRF&seed=4&hour=1&ahead=2600&events=never',
    set: "FLY.st.bad = [{ k: 'FLAME', left: 120, i: 1 }]; for (let i = 0; i < 400; i++) step(0.05); TROUBLE.show(); ALARM.press('mcaut'); for (const i of [0, 1, 2]) TROUBLE.tick(i, 'you')",
    sim: 0.2,
  },
  /* what the flight feels of the breakers: no start on the stand, no air in the cabin, the lamps on a narrow screen */
  {
    name: 'cut-start',
    query: 'from=UAAA&to=UACC&seed=3&hour=15.6&rel=112',
    set: "CB.FIND = 1e9; for (let i = 0; i < 2000 && FLY.st.phase !== 'PUSH'; i++) step(0.1); for (const b of CB.all) if (b.sys === 'ENGINES') CB.push(b.id); for (let i = 0; i < 1100; i++) step(0.05); Object.assign(DESK, { page: 'LOG', leaf: 0 })",
    sim: 0.2,
  },
  {
    name: 'cut-cabin',
    query: 'from=EGLL&to=LIRF&seed=4&hour=1&ahead=2600',
    set: "CB.FIND = 1e9; for (const id of ['AIR SYSTEMS|PACK L', 'AIR SYSTEMS|PACK R']) CB.push(id); for (let i = 0; i < 1900; i++) step(0.1)",
    sim: 0.2,
  },
  {
    name: 'cut-tall',
    query: 'from=EGLL&to=LIRF&seed=4&hour=15.6&ahead=2600',
    w: 1600,
    h: 1200,
    set: "for (const id of ['HYDRAULICS|PUMP A', 'ICE & RAIN|PITOT L', 'FUEL|PUMP L FWD', 'FUEL|PUMP L AFT']) CB.push(id); Object.assign(DESK, { page: 'CB', view: 'FUEL', leaf: 0 })",
    sim: 3,
  },
  /* the checklists: before take-off with the altimeter set wrong and a breaker out, before landing while the flaps run */
  {
    name: 'check-takeoff',
    query: 'from=EGLL&to=LIRF&seed=4&hour=15.6&rel=112',
    set: "CB.press('RADIO|XPDR 1'); DESK.baroBy = 'hand'; DESK.qnh = 1030; for (let i = 0; i < 9000 && !(CHECK.it.now === 'takeoff' && CHECK.it.done.length > 3); i++) step(0.1)",
    sim: 0.2,
  },
  {
    name: 'check-landing',
    query: 'from=UAAA&to=UACC&seed=3&hour=1',
    set: "while (!(FLY.st.phase === 'APPROACH' && FLY.st.togo < 10.5)) { FLY.step(0.5); LOG.take(); } for (let i = 0; i < 4000 && !(CHECK.it.now === 'landing' && CHECK.it.done.length > 3); i++) step(0.1)",
    sim: 0.2,
  },
  /* breakers out: beside the panel, and on the terminal's page */
  {
    name: 'cb-wide',
    query: 'from=EGLL&to=LIRF&seed=4&hour=15.6&rel=112&ahead=2600',
    w: 2560,
    h: 1080,
    set: "for (const id of ['INSTRUMENTS|ADI CAPT', 'INSTRUMENTS|MAP DISPLAY', 'ENGINES|N1 IND', 'FUEL|QTY IND']) HAND.press('cb:' + id)",
    sim: 4,
  },
  {
    name: 'cb-page',
    query: 'from=EGLL&to=LIRF&seed=4&hour=1&ahead=2600',
    set: "for (const id of ['INSTRUMENTS|AIR DATA 1', 'INSTRUMENTS|CLOCK']) HAND.press('cb:' + id); Object.assign(DESK, { page: 'CB', view: 'INSTRUMENTS', leaf: 1 })",
    sim: 4,
  },
  /* the other aeroplanes: over Europe, on the way in, on the ground */
  {
    name: 'tfc-cruise',
    query: 'from=EGLL&to=LIRF&seed=4&hour=15.6&rel=112',
    until: "FLY.st.phase === 'CRUISE' && FLY.st.togo < 520",
    nd: 4,
    sim: 70,
  },
  {
    name: 'tfc-approach',
    query: 'from=LFPG&to=EGLL&seed=4&hour=17.7&rel=112',
    until: 'FLY.S.ra > 0 && FLY.st.togo < 34 && FLY.st.togo > 5',
    nd: 2,
    sim: 45,
  },
  {
    name: 'tfc-ground',
    query: 'from=EGLL&to=LIRF&seed=4&hour=1',
    until: "FLY.st.phase === 'TAXI' && FLY.st.t > 100",
    sim: 60,
  },
  /* a flight as a timer: typed, just ordered, under way, over */
  {
    name: 'timer-typed',
    query: 'from=EGLL&seed=4&hour=13&rel=114',
    set: "for (const k of ['k4', 'k5']) HAND.press(k)",
  },
  {
    name: 'timer-start',
    query: 'from=EGLL&seed=4&hour=13&rel=114',
    set: "for (const k of ['k4', 'k5', 'EXEC']) HAND.press(k)",
    sim: 14,
  },
  {
    name: 'timer-air',
    query: 'from=EGLL&seed=4&hour=17.6&rel=112',
    before: 'FLY.timer(45)',
    until: "FLY.st.phase === 'CRUISE'",
    set: "DESK.press('fnPROG')",
    nd: 4,
    sim: 9,
  },
  {
    name: 'timer-up',
    query: 'from=EGLL&seed=4&hour=1',
    before: 'FLY.timer(45)',
    until: "FLY.st.phase === 'ROLLOUT' && FLY.st.t > 9",
    sim: 6,
  },
  /* the breakers beside the panel, on a wide screen by day and at night */
  { name: 'wide-breakers', query: 'from=EGLL&to=LIRF&seed=4&hour=15.6&rel=112&ahead=2600', w: 2560, h: 1080 },
  { name: 'wide-night', query: 'from=EGLL&to=LIRF&seed=4&hour=1&ahead=2600', w: 2560, h: 1080 },
  { name: 'wide-most', query: 'from=EGLL&to=LIRF&seed=4&hour=15.6&rel=112&ahead=2600', w: 3840, h: 1080 },
  /* the README's pictures; `doc`: a shot's copy in docs/screens */
  {
    name: 'readme-1-cruise',
    doc: '1-cruise',
    query: 'from=EGLL&to=LIRF&seed=4&hour=15.6&rel=112',
    before: "WEATHER.mood = 'stormy'",
    until: "FLY.st.phase === 'CRUISE' && FLY.st.togo < 480",
    nd: 5,
    sim: 9,
  },
  {
    name: 'readme-2-night',
    doc: '2-night',
    query: 'from=RJTT&to=RKSI&seed=4&hour=1',
    before: "WEATHER.mood = 'calm'",
    until: "FLY.st.phase === 'APPROACH' && FLY.S.ra < 1100",
    nd: 1,
    sim: 9,
  },
  {
    name: 'readme-3-taxi',
    doc: '3-taxi',
    query: 'from=EHAM&to=LFPG&seed=4&hour=13&rel=114',
    until: "FLY.st.phase === 'TAXI' && FLY.st.t > 60",
  },
  {
    name: 'readme-4-storm',
    doc: '4-storm',
    query: 'from=WSSS&to=VTBS&seed=4&hour=17.6&rel=112',
    before: "WEATHER.mood = 'stormy'",
    until:
      "FLY.S.ra > 9000 && FLY.st.route.pts[FLY.st.leg].kind === 'round' && WEATHER.storms(FLY.st.lat, FLY.st.lon, 38, FLY.st.ms).some(s => s.force > 0.6)",
    nd: 4,
    sim: 9,
  },
];
for (const s of SHOTS)
  test(s.name, async ({ wp, page }) => {
    await page.setViewportSize({ width: s.w || 1920, height: s.h || 1080 });
    // (the address's own ?hour= comes after the harness's: the last one must win)
    await wp.boot({ query: s.query });
    await wp.eval(
      ([until, nd, set, before]) => {
        new Function(before)();
        const f = new Function('return ' + until);
        for (let i = 0; i < 40000 && !f(); i++) {
          FLY.step(0.5);
          LOG.take();
        }
        step(0);
        if (nd !== undefined) {
          KNOBS.to('ndrange', (DESK.ndRange = nd));
          DESK.ndSet = DESK.band;
        }
        new Function(set)();
        DESK.ndDirty = true;
        DESK.lamps();
      },
      [s.until || 'true', s.nd, s.set || '', s.before || '']
    );
    await wp.sim(s.sim || 2);
    await wp.eval(last => {
      // (the light of this moment, not of the start)
      VEIL.k = null;
      lightNow();
      new Function(last)();
      DECK.still = true;
      __t.render();
      __t.render();
    }, s.last || '');
    await page.screenshot({ path: path.join(OUT, s.name + '.png'), timeout: 60000 });
    // (the README's own copy)
    if (s.doc) {
      await page.evaluate(() => (document.getElementById('gear').hidden = true));
      await page.screenshot({ path: path.join(DOCS, s.doc + '.jpg'), type: 'jpeg', quality: 86, timeout: 60000 });
    }
  });

/* the cover (preview.gif): … -g cover */
test('cover', async ({ wp, page }) => {
  test.setTimeout(10 * 60 * 1000);
  const { gif } = require('./gif'),
    W = 256,
    N = 28,
    DT = 0.15;
  await page.setViewportSize({ width: 2 * W, height: 2 * W });
  await wp.boot({ query: 'from=LSZH&to=LIRF&seed=4&hour=17.7&rel=112' });
  await wp.eval(() => {
    WEATHER.mood = 'calm';
    const f = () => FLY.st.phase === 'CLIMB' && Math.abs(FLY.S.roll) > 16;
    for (let i = 0; i < 8000 && !f(); i++) {
      FLY.step(0.5);
      LOG.take();
    }
    // (the attitude and what stands round it)
    CAM.k = 2.1;
    CAM.u = 0.38;
    CAM.v = 0.33;
    CAM.crop();
    VEIL.k = 0;
    FLY.S.veil = 0;
    lightNow();
  });
  await wp.sim(1);
  const frames = [];
  for (let k = 0; k < N; k++) {
    await wp.sim(DT);
    const b64 = await wp.eval(W => {
      __t.render();
      const c = Object.assign(document.createElement('canvas'), { width: W, height: W }),
        x = c.getContext('2d');
      x.imageSmoothingQuality = 'high';
      x.drawImage(renderer.domElement, 0, 0, W, W);
      const d = x.getImageData(0, 0, W, W).data;
      let s = '';
      for (let i = 0; i < d.length; i += 8192) s += String.fromCharCode.apply(null, d.subarray(i, i + 8192));
      return btoa(s);
    }, W);
    frames.push(new Uint8Array(Buffer.from(b64, 'base64')));
    if (k === 0) await page.screenshot({ path: path.join(OUT, 'cover.png'), timeout: 60000 });
  }
  // (there and back again: no jump where it begins anew)
  const all = [...frames, ...frames.slice(1, -1).reverse()],
    out = gif(all, W, W, Math.round(DT * 100));
  fs.writeFileSync(path.join(OUT, 'preview.gif'), out);
  console.log('preview.gif', out.length, 'bytes');
});

/* to listen to (review/<name>.wav): … -g "sound" ; a flight, and the airframe in a climb, a turn, rough air */
for (const name of ['sound', 'sound-airframe'])
  test(name, async ({ wp }) => {
    await wp.boot({ query: 'from=UAAA&to=UACC&seed=3&q=low' });
    await wp.eval(ears);
    // (the 737 under it, as a browser has it after the first click)
    await wp.page.addScriptTag({ path: path.resolve(__dirname, '..', 'js', 'data', 'cabin.js') });
    const b64 = await wp.eval(async name => {
      const R = 24000,
        S = () => FLY.S,
        /* [seconds, from when on, what a hand does meanwhile { second: a key }] */
        here = WEATHER.here,
        rough = k => {
          WEATHER.here = (...a) => ({ ...here(...a), rough: k });
        },
        FRAME = [
          [40, () => S().ra > 6000],
          [15, () => FLY.st.phase === 'CRUISE', {}, 0.3],
          [20, () => true, {}, 0.55],
          [20, () => true, {}, 0.95],
        ],
        FILM =
          name !== 'sound'
            ? FRAME
            : [
                [17, () => FLY.st.phase === 'PUSH' && S().n1[0] + S().n1[1] > 14],
                [
                  9,
                  () => FLY.st.phase === 'TAXI' && S().gs > 13,
                  { 2: 'fnRTE', 3.2: 'fnLOG', 4.6: 'kU', 5: 'kA', 5.4: 'DEL' },
                ],
                [54, () => FLY.st.phase === 'TAKEOFF'],
                [5, () => S().ra > 0 && S().alt > 9950 + FLY.st.ground],
                [6, () => S().phase === 'CLIMB' && S().level - S().alt < 930],
                [7, () => FLY.st.phase === 'CRUISE' && FLY.st.togo < 300],
                [24, () => FLY.st.phase === 'APPROACH' && S().lever === 0],
                [34, () => S().ra > 0 && S().ra < 170 && FLY.st.phase === 'APPROACH'],
              ],
        total = FILM.reduce((s, f) => s + f[0], 0),
        film = FILM.map(f => [...f]);
      let left = 0,
        now = null,
        t0 = 0;
      const b = await hear(
        total,
        t => {
          if (!now || t - t0 >= left) {
            now = film.shift() || now;
            [left, t0] = [now[0], t];
            if (now[3]) rough(now[3]);
            // on to the next piece: unheard
            SOUND.deaf = true;
            for (let i = 0; i < 60000 && !now[1](); i++) {
              FLY.step(0.1);
              LOG.take();
            }
            step(0);
            SOUND.deaf = false;
            SOUND.was = null;
          }
          const keys = now[2] || {};
          for (const s in keys)
            if (t - t0 >= +s) {
              HAND.press(keys[s]);
              delete keys[s];
            }
          step(1 / 30);
        },
        { rate: R }
      );
      return wav(b);
    }, name);
    fs.writeFileSync(path.join(OUT, name + '.wav'), Buffer.from(b64, 'base64'));
  });

/* the tanks being filled on the stand (review/sound-fuel.wav) */
test('sound-fuel', async ({ wp }) => {
  await wp.boot({ query: 'from=UAAA&seed=3&q=low' });
  await wp.eval(ears);
  await wp.page.addScriptTag({ path: path.resolve(__dirname, '..', 'js', 'data', 'cabin.js') });
  const b64 = await wp.eval(async () => {
    let went = false;
    return wav(
      await hear(
        50,
        t => {
          if (!went && t > 3) {
            went = true;
            FLY.go('EGLL');
          }
          step(1 / 30);
        },
        { rate: 24000 }
      )
    );
  });
  fs.writeFileSync(path.join(OUT, 'sound-fuel.wav'), Buffer.from(b64, 'base64'));
});

/* every creak of js/data/cabin.js, five seconds each, over the hum of the cruise (review/sound-creaks.wav) */
test('sound-creaks', async ({ wp }) => {
  await wp.boot({ query: 'q=low' });
  await wp.eval(ears);
  await wp.page.addScriptTag({ path: path.resolve(__dirname, '..', 'js', 'data', 'cabin.js') });
  const b64 = await wp.eval(async () => {
    const n = DATA_CABIN.creaks.length;
    let next = 0;
    // (none but these)
    SOUND.strain = () => 0;
    return wav(
      await hear(
        n * 5 + 1,
        t => {
          panel({
            n1: [86, 86.3],
            ias: 200,
            gs: 440,
            ra: 30000,
            alt: 35000,
            gear: [0, 0, 0],
            lever: 1,
            phase: 'CRUISE',
          });
          if (next < n && t > 1 + next * 5) SOUND.creak(1, next++);
        },
        { rate: 24000 }
      )
    );
  });
  fs.writeFileSync(path.join(OUT, 'sound-creaks.wav'), Buffer.from(b64, 'base64'));
});

/* the start screen, wide and upright: … -g splash */
for (const [name, width, height] of [
  ['splash', 1920, 1080],
  ['splash-phone', 390, 844],
])
  test(name, async ({ wp, page }) => {
    await page.setViewportSize({ width, height });
    await wp.boot({ query: 'q=low' });
    await page.evaluate(() => {
      const s = document.getElementById('splash');
      s.hidden = false;
      s.classList.remove('off');
      s.style.cssText = 'transition:none';
      s.querySelector('.s').textContent = `CHARTS · ${NAV.airports.length} AIRPORTS`;
      document.getElementById('gear').hidden = true;
      // (the ray some way past north, as at three quarters of its round)
      for (const a of document.getAnimations()) {
        a.pause();
        a.currentTime = (a.effect.getTiming().delay || 0) + 4500 * 1.93 - (a.effect.getTiming().delay || 0);
      }
    });
    await page.screenshot({ path: path.join(OUT, name + '.png'), timeout: 60000 });
  });

/* icons/*.png from favicon.svg, with square corners (each system cuts its own) */
test('icons', async ({ page }) => {
  const root = path.resolve(__dirname, '..'),
    svg = fs.readFileSync(path.join(root, 'favicon.svg'), 'utf8').replace(' rx="14"', '');
  for (const n of [192, 512]) {
    await page.setViewportSize({ width: n, height: n });
    await page.setContent(`<style>body{margin:0}svg{display:block;width:${n}px;height:${n}px}</style>${svg}`);
    await page.screenshot({ path: path.join(root, 'icons', `icon-${n}.png`) });
  }
});
