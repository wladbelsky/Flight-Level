// The technical log (js/techlog.js): what dies gets its sticker, flies on for a while, is mended
const { test, expect } = require('./support/harness');
const FLY_ON = 'from=EGLL&to=LIRF&seed=3&ahead=2600&events=never';

test('an instrument dies: the caution, the list, the sticker, the log; a click on the paper opens it', async ({
  wp,
  page,
}) => {
  await wp.boot({ query: FLY_ON });
  const r = await wp.eval(() => {
    const out = {},
      geo = () => (__t.render(), [renderer.info.memory.geometries, renderer.info.memory.textures].join());
    out.idle = PLACARD.all.every(a => a.m.position.y < -100 && a.s.position.y < -100);
    const was = geo();
    TECH.fail('clock');
    __t.sim(1.5);
    out.dead = CB.dead('clock');
    out.lit = LAMPS.byId.mcaut.on > 0;
    out.title = TROUBLE.now.title;
    out.sticker = TECH.bad[0].s;
    TROUBLE.now.steps.forEach((_, i) => TROUBLE.tick(i, 'you'));
    __t.sim(1);
    out.same = geo() === was;
    out.after = [TECH.bad[0].s, PLACARD.all[0].m.position.z > 0, FLY.st.had.includes('SOLVED')];
    out.said = LOG.lines.filter(l => l.who === 'crew').at(-1).text;
    out.quiet = LAMPS.byId.mcaut.on;
    const h = DECK.hits.find(h => h.id === 'paper:clock'),
      v = new THREE.Vector3(h.x, h.y, h.z).project(camera);
    out.at = [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight];
    return out;
  });
  await page.mouse.click(...r.at);
  delete r.at;
  expect(r).toEqual({
    idle: true,
    dead: true,
    lit: true,
    title: 'NO CLOCK',
    sticker: 'OPEN',
    same: true,
    after: ['INOP', true, false],
    said: 'CLOCK INOP, TECH LOG 001',
    quiet: 0,
  });
  const s = await wp.eval(() => {
    const p = PAGES.ALL[DESK.page].show();
    DESK.press('lskL1');
    return [p.title, p.rows[0].l, p.rows[0].r, DESK.note];
  });
  expect(s).toEqual(['TECHNICAL LOG', '<CLOCK', 'INOP', 'ONLY ON STAND']);
});

test('a dead radar does not look like fair weather: no lamp, FAIL on the map; both are right again once mended', async ({
  wp,
}) => {
  await wp.boot({ query: FLY_ON });
  const r = await wp.eval(() => {
    const seen = () => {
      const said = [],
        text = ND.text;
      ND.text = function (s, ...a) {
        said.push(s);
        return text.call(this, s, ...a);
      };
      __t.sim(1.5);
      ND.text = text;
      return ['WXR', 'TFC'].map(l => [LAMPS.byId['nd' + l].on > 0, said.includes(l), said.includes(l + ' FAIL')]);
    };
    const out = [seen()];
    TECH.fail('wxr');
    out.push(seen());
    TECH.done(TECH.bad[0], 'REPAIRED');
    TECH.fail('tfc');
    out.push(seen());
    TECH.done(TECH.bad[0], 'REPAIRED');
    out.push(seen());
    return out;
  });
  const well = [true, true, false],
    dead = [false, false, true];
  expect(r).toEqual([
    [well, well],
    [dead, well],
    [well, dead],
    [well, well],
  ]);
});

test('a dead clock and a dead radio altimeter: nothing of them goes on, and the map does not take the aeroplane on the ground for a flying one', async ({
  wp,
}) => {
  await wp.boot({ query: 'from=EGLL&to=LIRF&seed=3&events=never' });
  const r = await wp.eval(() => {
    const out = {},
      draw = ND.draw,
      list = CHECKS.LISTS.landing.items.find(q => q[0] === 'MINIMUMS')[2];
    HAND.press('chr');
    DESK.step(5);
    out.lit = KIT.U.ring.value.r > 0;
    out.well = list(CHECK.x()).bad;
    TECH.fail('clock');
    TECH.fail('ra');
    DESK.step(5);
    HAND.press('chr');
    out.clock = [DESK.chr, Math.round(DESK.chrono), KIT.U.ring.value.r];
    out.list = list(CHECK.x()).bad;
    ND.draw = function (S, D) {
      out.map = S.ra;
      return draw.call(this, S, D);
    };
    __t.sim(2);
    ND.draw = draw;
    for (const q of TECH.bad) TECH.done(q, 'REPAIRED');
    out.again = KIT.U.ring.value.r > 0;
    return out;
  });
  expect(r).toEqual({
    lit: true,
    clock: [1, 5, 0],
    list: 'NO RADIO HEIGHT FOR THE MINIMUMS',
    map: 0,
    again: true,
  });
});

test('on the stand it is mended on demand, and the aeroplane waits; else after some flights', async ({ wp }) => {
  await wp.boot({ query: 'from=UAAA&seed=3&events=never' });
  const r = await wp.eval(() => {
    const out = {},
      go = f => {
        for (let i = 0; i < 90000 && !f(); i++) {
          FLY.step(0.5);
          LOG.take();
        }
        return f();
      };
    DESK.autoNext = FLY.st.auto = false;
    for (const k of ['turn', 'wxr', 'ff1']) {
      TECH.fail(k);
      TECH.placard(k);
    }
    TECH.fail('nothing');
    out.bad = TECH.bad.length;
    out.seen = PLACARD.all.filter(a => a.m.position.z > 0).length;
    FLY.go('UACC');
    FLY.st.wait = 5;
    Object.assign(DESK, { page: 'BOOK', view: 'tech', leaf: 0 });
    const t0 = FLY.st.ms;
    DESK.press('lskR1');
    out.row = PAGES.ALL.BOOK.show().rows[0].r;
    out.again = TECH.mend(TECH.rows[0]);
    go(() => TECH.bad.length === 2);
    out.took = Math.round((FLY.st.ms - t0) / 1000);
    out.phase = FLY.st.phase;
    out.alive = CB.dead('ff1');
    out.off = PLACARD.all.filter(a => a.m.position.z > 0).length;
    // the others: so many flights as is written
    const q = TECH.bad[0];
    q.left = 1;
    const other = TECH.bad[1].left;
    go(() => FLY.st.phase === 'CRUISE');
    out.flying = CB.dead('turn');
    go(() => FLY.st.phase === 'PARK' && FLY.st.at === 'UACC');
    out.done = [q.s, q.end, CB.dead('turn'), TECH.bad.length, TECH.bad[0].left === other - 1];
    // kept with the logbook, and read again; nonsense is not
    const kept = LOGBOOK.create(JSON.parse(JSON.stringify(BOOK.st))).st.tech;
    out.kept = [kept.n, kept.list.length];
    const odd = LOGBOOK.create({
      v: 1,
      tech: { n: 'x', list: [null, { no: 1, ms: 2, t: '<b>', way: 'A', s: 'INOP' }] },
    }).st.tech;
    out.odd = [odd.n, odd.list.length];
    // the switch
    choose('faults', false);
    __t.sim(0.5);
    out.none = [TECH.bad.length, PLACARD.all.every(a => a.m.position.z < 0)];
    return out;
  });
  expect(r.took).toBeGreaterThanOrEqual(90);
  expect(r.took).toBeLessThan(93);
  delete r.took;
  expect(r).toEqual({
    bad: 3,
    seen: 3,
    row: '2 MIN',
    again: 'UNDER REPAIR',
    phase: 'PARK',
    alive: false,
    off: 2,
    flying: true,
    done: ['DONE', 'REPLACED', false, 1, true],
    kept: [3, 3],
    odd: [0, 0],
    none: [0, true],
  });
});

test('faults and breakers are written down with how they ended; how often instruments die; none with the switch off', async ({
  wp,
}) => {
  await wp.boot({ query: 'from=EGLL&to=LIRF&seed=3&ahead=2600&events=usual' });
  const r = await wp.eval(() => {
    const out = {},
      run = s => {
        for (let i = 0; i < s * 2; i++) {
          FLY.step(0.5);
          LOG.take();
          CB.tick(FLY.S);
        }
      };
    FLY.st.fate = [{ k: 'DOORS', x: 0.1, i: 0, sec: 30 }];
    TECH.st.trip = FLY.st.trip;
    for (const k of ['HOT', 'BREAKER']) {
      FLY.st.bad.push({ k, left: 60, i: 1 });
      FLY.events.push({ k: 'FAULT', ms: FLY.st.ms, what: k, i: 1, x: 0.01 });
    }
    run(90);
    out.list = TECH.st.list.map(q => [q.t, q.s, q.end]);
    // the dice of a thousand flights
    const f = FLY.st,
      trip = f.trip,
      togo = f.togo;
    let n = 0;
    const kinds = new Set();
    f.phase = 'CRUISE';
    for (let i = 0; i < 1000; i++) {
      f.trip = 5000 + i;
      f.togo = f.route.nm;
      TECH.tick();
      if (TECH.st.at) {
        n++;
        kinds.add(TECH.st.next);
      }
    }
    out.share = n / 1000;
    out.kinds = kinds.size;
    TECH.st.at = 0;
    f.trip = trip;
    f.togo = togo;
    CFG.faults = false;
    f.fate = EVENTS.BREAKS.map(k => ({ k, x: 0, i: 0, sec: 60 })).concat({ k: 'HOLDING', x: 0.5, i: 0, sec: 1 });
    TECH.tick();
    out.left = f.fate.map(q => q.k);
    out.trip = CB.trip(0.3);
    return out;
  });
  expect(r.list).toEqual([
    ['ENGINE 2 EGT HIGH', 'DONE', 'NORMAL AGAIN'],
    ['CLOCK BREAKER', 'DONE', 'NORMAL AGAIN'],
  ]);
  expect(r.share).toBeGreaterThan(0.08);
  expect(r.share).toBeLessThan(0.16);
  expect(r.kinds).toBe(8);
  expect(r.left).toEqual(['HOLDING']);
  expect(r.trip).toBe('');
});
