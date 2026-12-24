// A flight as a timer: so many minutes typed, the wheels touch in that minute (js/flight.js `timer`)
const { test, expect, SEED } = require('./support/harness');
const pure = require('./support/pure');

const load = () => pure('data/nav', 'navdb', 'route', 'air', 'plane', 'taxi', 'flight');
const NOW = Date.UTC(2026, 11, 24, 9);
/* flown to its end: → { late (s), off, back … } */
function fly(P, from, min, seed, o = {}) {
  const f = P.FLIGHT.create({ at: from, ms: NOW, seed, wait: 600, often: 'often', pack: 1 });
  f.st.auto = false;
  const why = f.timer(min);
  if (why) return { why, to: f.st.to, route: f.st.route, due: f.st.due, events: f.events.length };
  let late = null,
    off = false;
  for (let i = 0; i < 60000 && late === null && !off; i++) {
    f.step(1);
    if (o.each) o.each(f, i);
    for (const e of f.events.splice(0)) {
      if (e.k === 'TIMEUP') late = e.late;
      if (e.k === 'TIMEOFF') off = true;
    }
  }
  return { late, off, f };
}

test('thirty flights of half an hour to three hours land in their minute, or say why not', () => {
  const P = load(),
    big = P.NAV.airports.filter(a => a.sched === 2),
    rnd = (
      s => () =>
        ((s = (s * 16807) % 2147483647) - 1) / 2147483646
    )(SEED * 7919 + 1),
    done = [],
    no = [];
  for (let n = 0; n < 30; n++) {
    const min = [25, 30, 40, 60, 90, 180][n % 6],
      r = fly(P, big[Math.floor(rnd() * big.length)].icao, min, SEED * 100 + n);
    if (r.why) no.push(r.why);
    else if (r.off) no.push('off');
    else done.push(Math.abs(r.late));
  }
  done.sort((a, b) => a - b);
  console.log(
    `${done.length} in time: median ${done[done.length >> 1]} s, worst ${done.at(-1)} s; ${no.length} not: ${no.join('; ')}`
  );
  expect(no.length).toBeLessThan(8);
  expect(done[done.length >> 1]).toBeLessThan(60);
  expect(done.at(-1)).toBeLessThan(240);
});

test('what cannot be is refused, and leaves nothing behind', () => {
  const P = load();
  for (const [min, why] of [
    [10, 'AT LEAST 25 MINUTES'],
    [0, 'AT LEAST 25 MINUTES'],
    [900, 'AT MOST 10 HOURS'],
  ]) {
    const r = fly(P, 'UAAA', min, 3);
    expect(r).toMatchObject({ why, to: null, due: null, events: 0 });
  }
});

test('under way: the time left is kept too, within what the way allows; another airport ends it', () => {
  const P = load(),
    f = P.FLIGHT.create({ at: 'EGLL', ms: NOW, seed: 5, wait: 0, often: 'never', pack: 1 });
  f.st.auto = false;
  expect(f.go('LIRF')).toBe('');
  expect(f.timer(60)).toBe('');
  expect(f.st.to).not.toBe(null);
  for (let i = 0; i < 9000 && f.st.phase !== 'CLIMB'; i++) f.step(1);
  expect(f.timer(5)).toMatch(/^AT LEAST \d+ MINUTES$/);
  expect(f.timer(599)).toMatch(/^AT MOST \d+ MINUTES$/);
  const to = f.st.to,
    due = f.st.due;
  expect(due).toBeGreaterThan(f.st.ms);
  const other = P.ROUTE.pickNext(f.st, () => 0.5, new Set([to]), [150, 500]).icao;
  f.events.length = 0;
  expect(f.go(other)).toBe('');
  expect(f.st.due).toBe(null);
  // (and says why)
  expect(f.events.find(e => e.k === 'TIMEOFF')).toMatchObject({ why: 'NEW', min: 60 });
});

test('typed on the keys: the terminal counts down, the clock’s small window too, and it says when the time is up', async ({
  wp,
}) => {
  await wp.boot({ query: 'from=EGLL&seed=4' });
  const r = await wp.eval(() => {
    const out = {};
    // what is typed is answered at once
    out.hints = ['4', '45', '1.', '1.30', '120', '999', 'UACC'].map(s => {
      DESK.pad = s;
      DESK.cduDirty = true;
      __t.sim(0.1);
      return CDU.last.hint && CDU.last.hint[0];
    });
    DESK.pad = '';
    for (const k of ['k4', 'k5', 'EXEC']) HAND.press(k);
    __t.sim(3);
    out.log = LOG.lines.map(l => l.text).join(' | ');
    out.due = Math.round((FLY.st.due - FLY.st.ms) / 60e3);
    out.line = CDU.last.note;
    out.clock = DESK.chrono;
    for (let i = 0; i < 9000 && FLY.st.due; i++) {
      FLY.step(0.5);
      LOG.take();
    }
    __t.sim(25);
    out.end = CDU.last.note;
    out.last = LOG.lines.map(l => l.text).join(' | ');
    // hours.minutes, and what is no time
    DESK.pad = '1.30';
    DESK.exec();
    out.taxiing = [DESK.note, FLY.st.later && FLY.st.later.min, PAGES.ALL.RTE.show().rows[4].r];
    return out;
  });
  expect(r.log).toMatch(/45 MINUTES FROM NOW: DOWN AT .+ AT \d{4}/);
  expect(r.hints).toEqual([
    'AT LEAST 25 MIN',
    'LAND IN 45 MIN ?',
    null,
    'LAND IN 1 H 30 MIN ?',
    'LAND IN 2 H ?',
    'AT MOST 10 H',
    null,
  ]);
  expect(r.due).toBe(45);
  expect(r.line).toBe('LANDING IN 45 MIN');
  expect(r.clock).toBeGreaterThan(44 * 60);
  expect(r.end).toBe('TIME IS UP: 45 MIN');
  expect(r.last).toMatch(/45 MINUTES ARE UP/);
  // (this flight is over: it is the next one's)
  expect(r.taxiing).toEqual(['', 90, 'TIMER>']);
});

test('a time typed on the way to the stand is the next flight’s', () => {
  const { FLIGHT } = load();
  for (const min of [40, 26]) {
    const f = FLIGHT.create({
      at: 'EGLL',
      ms: Date.UTC(2026, 11, 24, 9),
      seed: 4,
      auto: false,
      wait: 1,
      often: 'never',
    });
    f.go('EHAM');
    for (let i = 0; i < 40000 && f.st.phase !== 'TAXIIN'; i++) f.step(0.5);
    const at = f.st.ms;
    expect(f.timer(min)).toBe('');
    expect([f.st.to, f.st.due]).toEqual(['EHAM', null]);
    for (let i = 0; i < 4000 && !f.st.due; i++) f.step(0.5);
    expect([f.st.at, f.st.phase, f.st.mins]).toEqual(['EHAM', 'PARK', min]);
    // (forty minutes from when they were typed; of twenty-six too few are left at the stand)
    const from = min === 40 ? at : f.st.ms;
    expect(Math.abs(f.st.due - from - min * 60e3)).toBeLessThan(2000);
    for (let i = 0; i < 40000 && f.st.phase !== 'ROLLOUT'; i++) f.step(0.5);
    expect(Math.abs(f.st.ms - from - min * 60e3), min).toBeLessThan(150e3);
  }
});
