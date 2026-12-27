// The lists for when something is wrong (js/trouble.js): the cause can be found, by a hand or by the crew
const { test, expect } = require('./support/harness');
const FLY_ON = 'from=EGLL&to=LIRF&seed=3&ahead=2600&events=never';

test('every breaker named in a list is one there is, and every fault’s list ends it', async ({ wp }) => {
  await wp.boot({ query: FLY_ON });
  const r = await wp.eval(() => {
    const L = Object.entries(TROUBLE.LISTS).flatMap(([k, f]) => [0, 1].map(i => [k, f(i)])),
      steps = L.flatMap(q => q[1].slice(1)),
      out = {
        ghosts: steps.filter(s => s.cb && !CB.all.some(b => b.id === s.cb)).map(s => s.cb),
        long: L.map(q => q[1][0])
          .concat(CB.all.filter(b => CB.does(b.id).length).map(b => TROUBLE.dead(b.id)[0]))
          .filter(t => t.length > 24),
        // its own breaker is in the list of every dead instrument
        lost: CB.all.filter(b => CB.does(b.id).length && !TROUBLE.dead(b.id).some(s => s.cb === b.id)).map(b => b.id),
        mended: {},
      };
    for (const k of ['FLAME', 'HOT', 'AP', 'DOORS', 'HYD']) {
      FLY.st.bad = [{ k, left: 1e6, i: 1 }];
      __t.sim(1);
      const n = TROUBLE.now;
      const last = TROUBLE.tick(n.steps.length - 1, 'you');
      n.steps.forEach((_, i) => TROUBLE.tick(i, 'you'));
      __t.sim(45);
      out.mended[k] = [last, FLY.st.bad.length, TROUBLE.now];
    }
    out.had = FLY.st.had.filter(k => k === 'SOLVED').length;
    return out;
  });
  expect(r).toEqual({
    ghosts: [],
    long: [],
    lost: [],
    mended: Object.fromEntries(['FLAME', 'HOT', 'AP', 'DOORS', 'HYD'].map(k => [k, ['OTHER STEPS FIRST', 0, null]])),
    had: 5,
  });
});

test('a breaker trips: the caution, its list, the cause found by a hand is in the logbook', async ({ wp, page }) => {
  await wp.boot({ query: FLY_ON });
  const at = await wp.eval(() => {
    CB.hear({ k: 'FAULT', what: 'BREAKER', x: 0.01 });
    __t.sim(1);
    const h = DECK.hits.find(h => h.id === 'mcaut'),
      v = new THREE.Vector3(h.x, h.y, h.z).project(camera);
    window.id = CB.tripped;
    // (one reads something else: the page is not taken away)
    return [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight];
  });
  await page.mouse.click(...at);
  const r = await wp.eval(() => {
    const out = { page: DESK.page, lit: LAMPS.byId.mcaut.on > 0, title: PAGES.ALL.CHECK.show().title };
    __t.sim(1);
    out.dark = LAMPS.byId.mcaut.on;
    const i = TROUBLE.now.steps.findIndex(s => s.cb === id);
    TROUBLE.tick(i ? 0 : 1, 'you');
    __t.sim(1);
    out.still = CB.out.size;
    DESK.leaf = Math.floor(i / 5);
    DESK.press('lskL' + ((i % 5) + 1));
    out.row = PAGES.ALL.CHECK.show().rows[i % 5].r;
    __t.sim(1);
    out.out = CB.out.size;
    out.had = FLY.st.had.includes('SOLVED');
    return out;
  });
  expect(r).toEqual({
    page: 'CHECK',
    lit: true,
    title: 'NO CLOCK',
    dark: 0,
    still: 1,
    row: 'WAS OUT',
    out: 0,
    had: true,
  });
});

test('the crew finds it if nobody does, and shows its list; what a hand has pulled is left to the hand', async ({
  wp,
}) => {
  await wp.boot({ query: FLY_ON });
  const r = await wp.eval(() => {
    const out = {};
    __t.sim(25);
    CB.hear({ k: 'FAULT', what: 'BREAKER', x: 0.2 });
    __t.sim(1);
    out.page = DESK.page;
    __t.sim(60);
    out.log = DESK.page;
    let s = 61;
    while (CB.out.size && s < 400) {
      __t.sim(1);
      s++;
    }
    out.found = s > TROUBLE.GRACE && s < TROUBLE.GRACE + 45;
    out.shown = DESK.page;
    __t.sim(60);
    out.after = DESK.page;
    out.had = FLY.st.had.includes('SOLVED');
    CB.push('INSTRUMENTS|CLOCK');
    __t.sim(220);
    out.mine = [CB.out.size, TROUBLE.now.own];
    TROUBLE.now.steps.forEach((_, i) => TROUBLE.tick(i, 'you'));
    __t.sim(1);
    out.nothing = [CB.out.size, FLY.st.had.includes('SOLVED')];
    return out;
  });
  expect(r).toEqual({
    page: 'CHECK',
    log: 'LOG',
    found: true,
    shown: 'CHECK',
    after: 'LOG',
    had: false,
    mine: [1, true],
    nothing: [0, false],
  });
});

test('a starter trips at the push-back: the engine waits for whoever finds it', async ({ wp }) => {
  await wp.boot({ query: 'from=UAAA&to=UACC&seed=3' });
  const r = await wp.eval(() => {
    const till = (f, s) => {
        for (let i = 0; i < s * 4 && !f(); i++) __t.sim(0.25);
        return !!f();
      },
      out = {};
    CFG.often = 'usual';
    FLY.st.fate = [{ k: 'BREAKER', x: 0.2, i: 0, sec: 600 }];
    out.list = till(() => TROUBLE.now && FLY.st.phase === 'PUSH' && TROUBLE.now.key === 'start1', 200);
    out.title = TROUBLE.now.title;
    out.told = LOG.lines.some(l => /TRIPPED/.test(l.text));
    TROUBLE.tick(0, 'you');
    out.off = till(() => FLY.st.phase === 'TAXI', 260);
    out.had = FLY.st.had.filter(k => k !== 'BREAKER');
    return out;
  });
  expect(r).toEqual({ list: true, title: 'ENGINE 2 DOES NOT START', told: false, off: true, had: ['SOLVED'] });
});
