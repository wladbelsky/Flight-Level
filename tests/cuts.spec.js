// What the flight feels of a breaker that is out (js/breakers.js CUTS, js/flight.js `cut`): nothing starts without current,
// in the air there is a spare way for everything, and every flight lands
const { test, expect } = require('./support/harness');
const load = require('./support/pure');

const P = () => load('data/nav', 'navdb', 'route', 'air', 'plane', 'taxi', 'flight', 'atc');
const ALL =
  'start0 start1 ign0 ign1 fuel0 fuel1 spar0 spar1 hydA hydB flap gear rev0 rev1 skid0 skid1 autobrake spoiler press pitot'.split(
    ' '
  );
/* a flight stepped till `f` says so: → what happened on it */
function fly(f, till, most = 6 * 3600) {
  const seen = [];
  for (let t = 0; t < most && !till(f.st, f.S); t += 0.5) {
    f.step(0.5);
    seen.push(...f.events.splice(0));
  }
  return seen;
}
const start = (F, a, b, seed = 5) => {
  const f = F.create({ at: a, ms: Date.UTC(2026, 11, 24, 9), seed, often: 'never' });
  f.go(b);
  return f;
};

test('an engine without its starter does not turn, without a spark or fuel it does not light; put back, it starts', async () => {
  const { FLIGHT } = P();
  for (const [k, least, most] of [
    ['start1', 0, 0],
    ['ign1', 0.29, 0.31],
    ['fuel1', 0.29, 0.31],
    ['spar1', 0.29, 0.31],
  ]) {
    const f = start(FLIGHT, 'UAAA', 'UACC');
    f.st.cut = [k];
    const seen = fly(f, st => st.phase === 'PUSH' && st.t > 400);
    expect(f.st.phase, k).toBe('PUSH');
    expect(f.st.run[0], k).toBe(1);
    expect(f.st.run[1], k).toBeGreaterThanOrEqual(least);
    expect(f.st.run[1], k).toBeLessThanOrEqual(most);
    expect(f.S.ff[1], k).toBe(0);
    expect(seen.filter(e => e.k === 'STUCK').map(e => [e.why, e.i])).toEqual([[k.slice(0, -1), 1]]);
    f.st.cut = [];
    fly(f, st => st.phase === 'TAXI', 200);
    expect(f.st.phase, k).toBe('TAXI');
  }
});

test('in the air the engines run on without all of it; the flaps wait on the ground', async () => {
  const { FLIGHT } = P(),
    f = start(FLIGHT, 'UAAA', 'UACC');
  fly(f, st => st.phase === 'TAXI');
  f.st.cut = ['flap'];
  fly(f, () => false, 1500);
  expect([f.st.phase, f.st.flap]).toEqual(['HOLD', 0]);
  f.st.cut = [];
  fly(f, st => st.phase === 'CRUISE');
  f.st.cut = ['start0', 'start1', 'ign0', 'ign1', 'spar0', 'spar1', 'rev0', 'rev1'];
  fly(f, () => false, 120);
  expect(f.st.run).toEqual([1, 1]);
  expect(f.st.n1[0]).toBeGreaterThan(50);
});

test('without air in the cabin it goes down to 10 000 feet, or as low as the ground lets it; with it, up again', async () => {
  const { FLIGHT } = P(),
    f = start(FLIGHT, 'EGLL', 'LEMD');
  fly(f, st => st.phase === 'CRUISE' && st.t > 60);
  const top = f.st.route.level;
  f.st.cut = ['press'];
  const seen = fly(f, st => st.alt < 10300, 1500);
  expect(f.st.alt).toBeLessThan(10300);
  expect(seen.filter(e => e.k === 'LID').map(e => [e.why, e.ft, e.down])).toEqual([['CABIN', 10000, true]]);
  f.st.cut = [];
  fly(f, st => st.alt > top * 100 - 100 || st.phase === 'DESCENT', 3000);
  expect(f.st.alt).toBeGreaterThan(20000);
  // over high ground
  const g = FLIGHT.create({ at: 'EGLL', ms: Date.UTC(2026, 11, 24, 9), seed: 5, often: 'never', ground: () => 14200 });
  g.go('LEMD');
  fly(g, st => st.phase === 'CRUISE' && st.t > 60);
  g.st.cut = ['press'];
  fly(g, () => false, 900);
  expect(Math.abs(g.st.alt - 17000)).toBeLessThan(150);
});

test('without the pumps in the tanks it goes down to 24 000 feet', async () => {
  const { FLIGHT } = P(),
    f = start(FLIGHT, 'EGLL', 'LEMD');
  fly(f, st => st.phase === 'CRUISE' && st.t > 60);
  f.st.cut = ['fuel0'];
  fly(f, () => false, 600);
  expect(Math.abs(f.st.alt - 24000)).toBeLessThan(150);
});

test('with everything out from the take-off on every flight lands and stops on the runway', async () => {
  const { FLIGHT, NAV } = P(),
    bad = [];
  let longer = 0;
  for (const [i, [a, b]] of [
    ['UAAA', 'UACC'],
    ['EGLL', 'LEMD'],
    ['KDEN', 'KSLC'],
    ['LSZH', 'LIRF'],
    ['RJTT', 'RJBB'],
    ['SBGR', 'SBGL'],
    ['ZBAA', 'ZUUU'],
    ['EGLL', 'KJFK'],
  ].entries()) {
    const roll = cut => {
      const f = start(FLIGHT, a, b, 5 + i);
      fly(f, st => st.phase === 'TAKEOFF');
      f.st.cut = cut;
      // (the wheels: the crew sees to them)
      fly(f, st => st.phase === 'CRUISE' || (st.phase === 'CLIMB' && st.t > 200), 3000);
      f.st.cut = cut.filter(k => k !== 'gear');
      fly(f, st => st.phase === 'APPROACH', 14 * 3600);
      f.st.cut = cut;
      fly(f, st => st.phase === 'ROLLOUT', 3 * 3600);
      const land = { ...f.st.land },
        end = NAV.find(f.st.to).ends.find(e => e.id === f.st.route.arr);
      let u = f.st.down[0];
      const flap = f.st.flap,
        gear = f.st.gear;
      for (let t = 0; t < 200 && f.st.phase === 'ROLLOUT' && f.st.tas > 15; t += 0.1) {
        f.step(0.1);
        u += f.st.tas * 0.5144 * 0.1;
      }
      if (u > end.len * 0.3048) bad.push([b, 'off the end', u]);
      if (f.st.tas > 60) bad.push([b, 'never slow', f.st.tas]);
      if (gear < 1) bad.push([b, 'no wheels', gear]);
      if (land.fpm < -700) bad.push([b, 'hard', land.fpm]);
      return [u - f.st.down[0], flap];
    };
    const [clean] = roll([]),
      [all, flap] = roll(ALL);
    if (Math.abs(flap - 15) > 0.6) bad.push([b, 'flaps', flap]);
    if (all > clean) longer++;
  }
  expect(bad).toEqual([]);
  expect(longer).toBeGreaterThan(5);
});

test('the engines’ breakers pulled on the stand: no start, the lamps come on, the crew finds them', async ({ wp }) => {
  await wp.boot({ query: 'from=UAAA&to=UACC&seed=3' });
  const r = await wp.eval(() => {
    const said = () => LOG.lines.filter(l => l.who === 'crew').map(l => l.text),
      till = (f, s) => {
        for (let i = 0; i < s * 4 && !f(); i++) __t.sim(0.25);
        return f();
      },
      out = {};
    till(() => FLY.st.phase === 'PUSH', 200);
    out.dark = [LAMPS.byId.mcaut.on, LAMPS.byId.mwarn.on];
    for (const id of ['ENGINES|START 1', 'ENGINES|START 2']) CB.push(id);
    __t.sim(0.5);
    out.lit = LAMPS.byId.mcaut.on > 0;
    HAND.press('mcaut');
    __t.sim(0.5);
    out.off = LAMPS.byId.mcaut.on;
    // (as if the crew had no eyes for them yet)
    CB.FIND = 1e9;
    till(() => said().some(t => /DOES NOT TURN/.test(t)), 60);
    out.run = [...FLY.st.run];
    out.again = LAMPS.byId.mcaut.on > 0;
    out.started = till(() => FLY.st.phase === 'TAXI', 500);
    out.said = said().filter(t => /ENGINE|START/.test(t) && !/CHECKLIST/.test(t));
    return out;
  });
  expect(r).toEqual({
    dark: [0, 0],
    lit: true,
    off: 0,
    run: [0, 0],
    again: true,
    started: true,
    said: [
      'START 1 BREAKER PULLED',
      'START 2 BREAKER PULLED',
      'ENGINE 2 DOES NOT TURN, STARTER DEAD',
      'START 2 BREAKER BACK IN',
      'ENGINE 1 DOES NOT TURN, STARTER DEAD',
      'START 1 BREAKER BACK IN',
    ],
  });
});

test('the more are out the sooner the crew puts them back: nobody pulls them all', async ({ wp }) => {
  await wp.boot({ query: 'from=EGLL&to=LIRF&seed=3&ahead=2600' });
  const r = await wp.eval(() => {
    const out = {},
      time = n => {
        CB.reset();
        CB.look = 0;
        for (const b of CB.all.filter(b => !CB.does(b.id).length).slice(0, n)) CB.press(b.id);
        let s = 0;
        while (CB.out.size === n && s < 1200) {
          __t.sim(0.5);
          s += 0.5;
        }
        return s;
      };
    out.one = time(1);
    out.five = time(5);
    out.many = time(40);
    // two a second, as fast as a hand can
    CB.reset();
    let most = 0;
    for (let k = 0; k < 400; k++) {
      const b = CB.all.find(b => !CB.out.has(b.id) && !CB.does(b.id).includes('cdu'));
      CB.press(b.id);
      __t.sim(0.5);
      most = Math.max(most, CB.out.size);
    }
    out.most = most;
    return out;
  });
  expect(Math.abs(r.one - 480)).toBeLessThan(15);
  expect(Math.abs(r.five - 19)).toBeLessThan(4);
  expect(r.many).toBeLessThan(1.1);
  expect(r.most).toBeLessThan(50);
});
