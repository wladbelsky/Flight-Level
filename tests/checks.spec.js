// The checklists (js/checks.js): gone through in time, read off the panel, never in the flight's way
const { test, expect } = require('./support/harness');
const load = require('./support/pure');

const P = () => load('data/nav', 'navdb', 'route', 'air', 'plane', 'taxi', 'flight', 'atc', 'checks');

test('on flights between all sorts of airports every list is done in its time', async () => {
  const { FLIGHT, ATC, CHECKS } = P(),
    seen = [];
  for (const [i, [a, b]] of [
    ['UAAA', 'UACC'],
    ['EGLL', 'LFPG'],
    ['KDEN', 'KSLC'],
    ['LSZH', 'EDDM'],
    ['RJTT', 'RJBB'],
    ['SBGR', 'SBGL'],
  ].entries()) {
    const f = FLIGHT.create({ at: a, ms: Date.UTC(2026, 11, 24, 9), seed: 5 + i, often: 'never' }),
      it = CHECKS.create(),
      D = { dh: 200, nav: 110.3, qnh: 1013 };
    f.go(b);
    const got = [];
    for (let t = 0; t < 4 * 3600 * 4 && f.st.phase !== 'ROLLOUT'; t++) {
      f.step(0.25);
      D.qnh = f.S.qnh;
      for (const e of it.step(0.25, { st: f.st, S: f.S, D, out: 0, dead: () => false, squawk: ATC.squawk(f.st) }))
        if (e.k !== 'TICK') got.push(e.k + ' ' + e.list + (e.k === 'DONE' ? ' ' + f.st.phase : ''));
        else if (e.bad) got.push(e.bad);
      if (got.length > seen.length + 40) break;
    }
    seen.push([b, ...got]);
  }
  for (const [b, ...got] of seen)
    expect(got, b).toEqual([
      'BEGIN start',
      expect.stringMatching(/^DONE start (PARK|PUSH)$/),
      'BEGIN takeoff',
      expect.stringMatching(/^DONE takeoff (TAXI|HOLD|LINEUP)$/),
      'BEGIN landing',
      'DONE landing APPROACH',
    ]);
});

test('a list waits for the wheels and the flaps; it is gone through again after a landing broken off', async () => {
  const { CHECKS } = P(),
    st = { phase: 'APPROACH', togo: 9, trip: 1, to: 'EGLL', miss: 0, route: { from: 'LFPG', to: 'EGLL', nm: 200 } },
    S = { ra: 2600, qnh: 1010, navWant: 110.3, gear: [1, 1, 0.5], flap: 20, bad: [] },
    x = { st, S, D: { qnh: 1010, nav: 110.3, dh: 200 }, out: 0, dead: () => false, squawk: '1234' },
    it = CHECKS.create(),
    run = s => {
      const out = [];
      for (let t = 0; t < s; t += 0.5) out.push(...it.step(0.5, x).map(e => e.k + (e.say ? ' ' + e.say : '')));
      return out;
    };
  expect(run(60)).toEqual(['BEGIN', 'TICK 1010', 'TICK 110.30', 'TICK 200 FT']);
  S.gear[2] = 1;
  expect(run(20)).toEqual(['TICK DOWN']);
  S.flap = 30;
  expect(run(20)).toEqual(['TICK 30', 'DONE']);
  expect(run(60)).toEqual([]);
  st.miss = 1;
  S.flap = 15;
  expect(run(20)).toContain('BEGIN');
  S.ra = 200;
  expect(it.step(0.5, x)).toEqual([{ k: 'CUT', list: 'landing', left: ['FLAPS'] }]);
});

test('the crew opens the page over the log and closes it; a hand on the panel keeps its own', async ({ wp }) => {
  await wp.boot({ query: 'from=UAAA&to=UACC&seed=3' });
  const r = await wp.eval(() => {
    const till = (f, s = 400) => {
        for (let i = 0; i < s * 5 && !f(); i++) __t.sim(0.2);
        return f();
      },
      out = {};
    out.opened = till(() => DESK.page === 'CHECK');
    out.kept = DESK.keep().page;
    till(() => !CHECK.it.now);
    out.title = PAGES.ALL.CHECK.show().title;
    out.last = LOG.lines.filter(l => l.who === 'crew').at(-1).text;
    out.closed = till(() => DESK.page === 'LOG', 20);
    // (before take-off one reads the route)
    DESK.press('fnRTE');
    out.second = till(() => CHECK.it.now === 'takeoff', 600);
    out.mine = DESK.page;
    return out;
  });
  expect(r).toEqual({
    opened: true,
    kept: 'LOG',
    title: 'BEFORE START - DONE',
    last: 'BEFORE START CHECKLIST COMPLETE',
    closed: true,
    second: true,
    mine: 'RTE',
  });
});

test('what a hand has set wrong or pulled is said; keys tick things; the setting', async ({ wp }) => {
  await wp.boot({ query: 'from=UAAA&to=UACC&seed=3' });
  const r = await wp.eval(() => {
    const out = {},
      rows = () => PAGES.ALL.CHECK.show().rows.map(r => [r.l, r.r, r.d]),
      said = () => LOG.lines.filter(l => l.who === 'crew').map(l => l.text);
    CB.push('INSTRUMENTS|CLOCK');
    DESK.press('fnSETUP');
    for (let i = 0; i < 3; i++) DESK.press('fnNEXT');
    DESK.press('lskR3');
    out.page = DESK.page;
    DESK.press('lskL1');
    out.first = rows()[0];
    // (the doors are still open)
    DESK.press('lskL4');
    out.note = DESK.note;
    out.said = said().at(-1);
    // the altimeter, set by a hand
    DESK.baroBy = 'hand';
    DESK.qnh = Math.round(FLY.S.qnh) + 9;
    for (let i = 0; i < 4000 && !said().some(t => /TAKE-OFF CHECKLIST/.test(t)); i++) __t.sim(0.2);
    out.baro = said().filter(t => /^ALTIMETER \d+, QNH IS \d+$/.test(t)).length;
    DESK.press('fnSETUP');
    for (let i = 0; i < 3; i++) DESK.press('fnNEXT');
    const says = () => PAGES.ALL.SETUP.show().rows[2].l;
    out.set = [says()];
    for (let i = 0; i < 2; i++) {
      DESK.press('lskL3');
      out.set.push(says());
    }
    return out;
  });
  expect(r).toEqual({
    page: 'CHECK',
    first: ['<BREAKERS', '1 OUT', 'a'],
    note: 'NOT NOW',
    said: '1 BREAKER OUT',
    baro: 1,
    set: ['<ON THE SCREEN', '<IN THE LOG', '<NONE'],
  });
});
