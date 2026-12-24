// What happens now and then: holds, go-arounds, other airports, faults; and the logbook. In Node, no page
const { test, expect } = require('@playwright/test');
const load = require('./support/pure');
const { NAV, PLANE, WEATHER, FLIGHT, ATC, EVENTS, LOGBOOK } = load(
  'data/nav',
  'navdb',
  'route',
  'air',
  'plane',
  'taxi',
  'events',
  'logbook',
  'flight',
  'atc'
);
const SEED = Number(process.env.SEED || 1);
const stream = seed => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/* a flight with this fate, flown to the end and watched; `each(f)` every second */
function fly(
  from,
  to,
  fate,
  { each = () => {}, seed = 3, ms = Date.UTC(2026, 11, 24, 6), often = 'usual', pack = 1 } = {}
) {
  const f = FLIGHT.create({ at: from, ms, seed, auto: false, wait: 1, quick: true, often, pack }),
    w = ATC.create({ call: 'TANGENT 417' }),
    ev = [],
    said = [],
    bad = [];
  const why = f.go(to);
  if (why) return { why };
  if (fate) f.st.fate = fate.map(k => ({ x: 0.5, i: 1, sec: 100, ...(typeof k === 'string' ? { k } : k) }));
  let t = 0;
  for (; t < 24 * 3600; t++) {
    f.step(1);
    for (const e of f.events.splice(0)) {
      ev.push({ ...e, alt: f.S.alt, ra: f.S.ra, togo: f.st.togo });
      w.hear(e, f);
    }
    said.push(...w.tick(f));
    each(f, t);
    const S = f.S;
    if (!Number.isFinite(S.ias + S.alt + f.st.lat + S.n1[0] + S.fuel)) {
      bad.push('lost in ' + f.st.phase);
      break;
    }
    if (['CLIMB', 'CRUISE', 'DESCENT', 'APPROACH'].includes(f.st.phase)) {
      if (S.ias < PLANE.stall(f.st.kg + f.st.fuel, f.st.flap) * 1.08)
        bad.push(`${S.ias.toFixed(0)} knots at ${S.alt.toFixed(0)} in ${f.st.phase}`);
      if (S.ias > S.vmo + 8) bad.push(`too fast: ${S.ias.toFixed(0)}`);
      if (Math.abs(S.roll) > 27.5) bad.push('bank ' + S.roll.toFixed(0));
      if (S.ra < 100 && f.st.togo > 3 && f.st.phase !== 'CLIMB') bad.push(`${S.ra.toFixed(0)} ft over the ground`);
    }
    if (bad.length > 8) break;
    if (f.st.phase === 'PARK' && !f.st.to) break;
  }
  const L = f.st.land;
  if (!L || L.fpm < -520 || L.u < 60 || L.u > 1600 || Math.abs(L.off) > 25) bad.push('landing ' + JSON.stringify(L));
  if (f.st.fuel < 1500) bad.push('fuel ' + f.st.fuel.toFixed(0));
  const text = said.map(l => l.text);
  for (const t of text) if (/undefined|NaN|null|  /.test(t)) bad.push(t);
  for (const l of said)
    if (!(l.who === 'note' ? /^[A-Z0-9 .,:'\-]+$/ : /^[A-Z0-9 .,'\-]+$/).test(l.text)) bad.push(l.text);
  return { f, ev, bad, text, t, L, of: k => ev.filter(e => e.k === k) };
}

const PAIRS = [
  ['UAAA', 'UACC'],
  ['EGLL', 'LIRF'],
  ['KATL', 'KDEN'],
  ['SBGR', 'SAEZ'],
];

test('sent into the hold: round and round at one height, then down and in', () => {
  for (const [a, b] of PAIRS)
    for (const x of [0.1, 0.9]) {
      const turned = [],
        high = [];
      let last = null;
      const r = fly(a, b, [{ k: 'HOLDING', x }], {
        each(f) {
          const p = f.st.route && f.S.ra > 0 && f.st.route.pts[f.st.leg];
          if (p && p.kind === 'lap') {
            if (last !== null) turned.push(NAV.turn(last, f.st.hdg));
            last = f.st.hdg;
            // (from the second corner on it has come down to it)
            high.push([f.S.alt, f.S.ias]);
          }
        },
      });
      const name = `${a}-${b} ${x}`;
      expect(r.bad, name).toEqual([]);
      expect(r.of('HOLDING').length, name).toBe(1);
      expect(r.of('INHOLD').length, name).toBe(1);
      expect(r.of('LEAVE').length, name).toBe(1);
      const n = 1 + Math.floor(x * 2.6),
        sum = turned.reduce((p, q) => p + q, 0),
        end = high.slice(-240);
      console.log(
        `${name}: ${n} × round, ${(high.length / 60 / n).toFixed(1)} min each, ${sum.toFixed(0)}° to the right, at ${end[0][0].toFixed(0)} ft, ${end[0][1].toFixed(0)} kt`
      );
      expect(Math.abs(sum - 360 * n), name).toBeLessThan(110);
      expect(Math.max(...end.map(e => e[0])) - Math.min(...end.map(e => e[0])), name).toBeLessThan(150);
      expect(high.length / 60 / n, name).toBeLessThan(9);
      // the time that was given holds to a few minutes
      const late = (r.of('LEAVE')[0].ms - r.of('HOLDING')[0].till) / 60e3;
      expect(Math.abs(late), name + ' late by ' + late).toBeLessThan(5);
      expect(r.f.st.at).toBe(b);
      expect(r.text.some(t => /HOLD AT \w+, RIGHT TURNS, EXPECT APPROACH TIME \d{4}$/.test(t))).toBe(true);
    }
});

test('the landing broken off: up, round and in again, once', () => {
  for (const [a, b] of PAIRS)
    for (const k of ['TRAFFIC', 'SHEAR', 'GEAR']) {
      let least = 1e9,
        green = null;
      const r = fly(a, b, [{ k, sec: 1e9 }], {
          each(f) {
            if (f.st.miss && f.st.phase === 'CLIMB') least = Math.min(least, f.S.ra);
            if (k === 'GEAR' && f.S.bad.includes('GEAR') && f.st.gear >= 1) green = f.S.gear.map(g => +(g >= 1));
          },
        }),
        name = `${a}-${b} ${k}`;
      expect(r.bad, name).toEqual([]);
      expect(r.of('MISSED').length, name).toBe(1);
      expect(r.of('MISSED')[0].why, name).toBe(k);
      expect(least, name).toBeGreaterThan(120);
      const n = r.ev.findIndex(e => e.k === 'MISSED'),
        after = r.ev.slice(n).map(e => e.k);
      expect(
        after.filter(p => ['CLIMB', 'CRUISE', 'APPROACH', 'FLARE', 'ROLLOUT'].includes(p)),
        name
      ).toEqual(['CLIMB', 'CRUISE', 'APPROACH', 'FLARE', 'ROLLOUT']);
      const min = (r.ev.find((e, i) => i > n && e.k === 'DOWN').ms - r.ev[n].ms) / 60e3;
      expect(min, name).toBeGreaterThan(7);
      expect(min, name).toBeLessThan(24);
      expect(r.f.st.at).toBe(b);
      expect(
        r.text.filter(t => /CLEARED TO LAND$/.test(t) || /CLEARED TO LAND \d\d/.test(t)).length,
        name
      ).toBeGreaterThan(2);
      if (k === 'GEAR') {
        expect(green).toEqual([0, 1, 1]);
        expect(r.text).toContain('THREE GREENS');
      }
    }
});

test('in fog the runway must be seen at the minimums: twice not, and it goes elsewhere, then on', () => {
  const was = WEATHER.sky,
    b = NAV.find('UACC');
  WEATHER.sky = (la, lo, ms) =>
    NAV.dist(la, lo, b.lat, b.lon) < 30 ? { cover: 1, rain: 0, storm: 0, fog: 1 } : { ...was(la, lo, ms), fog: 0 };
  const r = fly('UAAA', 'UACC', []);
  expect(r.bad).toEqual([]);
  expect(r.of('MISSED').map(e => [e.why, e.last])).toEqual([
    ['FOG', false],
    ['FOG', true],
  ]);
  for (const e of r.of('MISSED')) expect(Math.abs(e.ra - 200)).toBeLessThan(25);
  expect(r.of('ALTERNATE').length).toBe(1);
  expect(r.f.st.at).not.toBe('UACC');
  expect(r.f.st.back).toBe('UACC');
  expect(r.of('FLOWN')[0].goal).toBe('UACC');
  // on the stand it is said, and it goes on there by itself though AUTO NEXT is off
  const f = r.f;
  for (let i = 0; i < 200 && !f.st.to; i++) f.step(1);
  expect(f.st.to).toBe('UACC');
  expect([f.st.back, f.st.tried]).toEqual([null, 'UACC']);
  // whoever sets the minimums lower sees it in time; with rare events off nothing keeps it from landing
  const low = fly('UAAA', 'UACC', [], { each: f => (f.st.dh = 50) });
  expect(low.of('MISSED')).toEqual([]);
  const never = fly('UAAA', 'UACC', null, { often: 'never' });
  expect(never.of('MISSED')).toEqual([]);
  expect(never.f.st.at).toBe('UACC');
  WEATHER.sky = was;
});

test('an airport shut, somebody ill: it lands elsewhere and the first goal is the next', () => {
  for (const [a, b] of PAIRS)
    for (const k of ['CLOSED', 'ILL']) {
      const r = fly(a, b, [k]),
        name = `${a}-${b} ${k}`;
      expect(r.bad, name).toEqual([]);
      if (k === 'ILL' && !r.of('ALTERNATE').length) continue;
      expect(r.of('ALTERNATE').length, name).toBe(1);
      expect(r.f.st.at, name).toBe(r.of('ALTERNATE')[0].to);
      // (unless it is next door)
      const [p, q] = [NAV.find(b), NAV.find(r.f.st.at)];
      expect(r.f.st.back, name).toBe(NAV.dist(p.lat, p.lon, q.lat, q.lon) < 60 ? null : b);
      expect(
        r.text.some(t => /REQUEST DIVERSION TO/.test(t) && t.includes(ATC.city(p) + ',')),
        name
      ).toBe(false);
      expect(r.text.some(t => /REQUEST DIVERSION TO/.test(t))).toBe(true);
      // (the controllers there speak to it as on any arrival)
      expect(r.text.some(t => t.startsWith('CONTACT') || /CONTACT .* TOWER/.test(t))).toBe(true);
    }
});

test('faults: each comes, shows, and is over or landed with', () => {
  const [a, b] = ['EGLL', 'LIRF'];
  for (const k of ['DOORS', 'HOT', 'FLAME', 'HYD', 'AP', 'FLAPS']) {
    let seen = 0,
      n1 = 200,
      other = 0,
      egt = 0,
      flap = 0,
      slow = 1e9,
      drop = 0;
    const r = fly(a, b, [{ k, sec: ['HYD', 'FLAPS'].includes(k) ? 1e9 : 130 }], {
      each(f) {
        if (!f.S.bad.includes(k)) return;
        seen++;
        if (f.S.n1[1] < n1) [n1, other] = [f.S.n1[1], f.S.n1[0]];
        egt = Math.max(egt, f.S.egt[1] - f.S.egt[0]);
        flap = Math.max(flap, f.S.flap);
        slow = Math.min(slow, f.S.ias);
        drop = Math.max(drop, f.st.route.level * 100 - f.S.alt);
      },
    });
    expect(r.bad, k).toEqual([]);
    expect(seen, k).toBeGreaterThan(100);
    expect(r.f.st.at).toBe(b);
    expect(r.text).toContain(EVENTS.words(k, 1));
    if (EVENTS.words(k, 1, true)) expect(r.text).toContain(EVENTS.words(k, 1, true));
    if (k === 'FLAME') {
      console.log(`flame out: N1 ${n1.toFixed(0)} beside ${other.toFixed(0)}, ${slow.toFixed(0)} knots at least`);
      expect(n1).toBeLessThan(15);
      expect(other).toBeGreaterThan(80);
      // (it sinks a little: one engine does not hold it there)
      expect(drop).toBeLessThan(900);
    }
    if (k === 'HOT') expect(egt).toBeGreaterThan(80);
    if (k === 'FLAPS') {
      expect(flap).toBeCloseTo(20, 5);
      expect(r.L.kt).toBeGreaterThan(PLANE.speeds(r.f.st.kg + r.f.st.fuel).vref + 2);
    }
  }
});

test('one’s own word: once more round, only on the approach', () => {
  let done = 0;
  const r = fly('UAAA', 'UACC', null, {
    often: 'never',
    each(f) {
      if (f.st.phase === 'CRUISE' && !done) expect(f.again()).toBe('ONLY ON APPROACH');
      if (f.st.phase === 'APPROACH' && f.st.togo < 4 && !done) {
        done = 1;
        expect(f.again()).toBe('');
      }
    },
  });
  expect(r.bad).toEqual([]);
  expect(r.of('MISSED').map(e => e.why)).toEqual(['CREW']);
  expect(r.f.st.at).toBe('UACC');
});

/* many flights are flown in parts, at once */
for (let part = 0; part < 4; part++)
  test(`often: whatever comes, it lands somewhere and the book has it ${part + 1}/4`, () => {
    const rnd = stream(SEED * 71 + part * 1009),
      A = NAV.airports.filter(a => a.sched),
      B = LOGBOOK.create(null),
      had = {},
      bad = [];
    let n = 0;
    while (n < 16) {
      const a = A[Math.floor(rnd() * A.length)],
        b = A[Math.floor(rnd() * A.length)],
        d = NAV.dist(a.lat, a.lon, b.lat, b.lon);
      if (d < 120 || d > 1300) continue;
      const r = fly(a.icao, b.icao, null, {
        often: 'often',
        // (every other one with its way made shorter)
        pack: [1, 20, 1, 60][n % 4],
        seed: SEED * 100 + part * 50 + n,
        ms: Date.UTC(2026, 9, 1) + (part * 16 + n) * 11.3 * 3600e3,
      });
      n++;
      if (r.why) continue;
      for (const x of r.bad) bad.push(`${a.icao}-${b.icao}: ${x}`);
      const w = r.of('FLOWN');
      if (w.length !== 1) {
        bad.push(`${a.icao}-${b.icao}: ${w.length} in the book`);
        continue;
      }
      if (!B.add(w[0])) bad.push(`${a.icao}-${b.icao}: ${JSON.stringify(w[0])}`);
      for (const k of w[0].had) had[k] = (had[k] || 0) + 1;
      const q = NAV.find(r.f.st.at);
      if (q !== b && r.f.st.back !== b.icao && !w[0].had.includes('FOG') && NAV.dist(q.lat, q.lon, b.lat, b.lon) >= 60)
        bad.push(`${a.icao}-${b.icao}: forgot where it was going`);
    }
    const m = B.st.list.map(f => f.mark).sort((x, y) => x - y);
    console.log(B.st.list.map(f => `${f.fpm}/${f.u}/${f.off0}=${f.mark}`).join(' '));
    console.log(`${n} flights: ${JSON.stringify(had)}; marks ${m[0]} … ${m[m.length >> 1]} … ${m[m.length - 1]}`);
    expect(bad, bad.join('\n')).toEqual([]);
    expect(B.st.n).toBe(B.st.list.length);
  });

test('how often: never nothing, seldom about every tenth flight, usually every third', () => {
  const rnd = stream(SEED),
    share = o => {
      let n = 0;
      for (let i = 0; i < 4000; i++) n += EVENTS.plan(rnd, o, 800).length > 0;
      return n / 4000;
    };
  expect(share('never')).toBe(0);
  expect(share(undefined)).toBe(0);
  expect(share('rare')).toBeGreaterThan(0.07);
  expect(share('rare')).toBeLessThan(0.15);
  expect(share('usual')).toBeGreaterThan(0.25);
  expect(share('usual')).toBeLessThan(0.38);
  expect(share('often')).toBeGreaterThan(0.65);
});

test('kept in the middle of it all and taken up again, the flight ends the same way', () => {
  for (const k of ['HOLDING', 'TRAFFIC', 'FLAME', 'CLOSED']) {
    let kept = null;
    const r = fly('EGLL', 'LIRF', [k], {
      each(f) {
        const on =
          f.st.miss ||
          f.S.bad.length ||
          f.st.goal ||
          (f.st.route && f.st.route.turn && f.st.route.pts[f.st.leg].kind === 'lap');
        if (on && !kept) kept = JSON.stringify(f.st);
      },
    });
    const g = FLIGHT.create({ st: JSON.parse(kept) });
    for (let i = 0; i < 20000 && !(g.st.phase === 'PARK' && !g.st.to); i++) g.step(1);
    expect(g.st.at, k).toBe(r.f.st.at);
    expect(Math.abs(g.st.ms - r.f.st.ms), k).toBeLessThan(60e3);
  }
});

test('flights from before there was a logbook are written into it from the airports seen, once', () => {
  const B = LOGBOOK.create(null),
    way = () => 1000;
  expect(B.past([], way)).toBe(false);
  expect(B.past(['UAAA', 'ULLI', 'EDDF', 'LEMD'], way)).toBe(true);
  expect(B.st).toMatchObject({ n: 4, bare: 4, nm: 3000 });
  expect(B.st.sec / 3600).toBeGreaterThan(6);
  expect(B.past(['UAAA', 'ULLI'], way)).toBe(false);
  // those without a mark do not count for the mean
  expect(B.mean()).toBe(0);
  const t = 1e12;
  B.add({
    from: 'LEMD',
    to: 'UACC',
    goal: '',
    t0: t,
    off: t + 1,
    on: t + 36e5,
    t1: t + 4e6,
    nm: 400,
    fuel: 6000,
    fpm: -140,
    u: 440,
    off0: 1,
    kt: 131,
    had: [],
  });
  expect(B.st.n).toBe(5);
  expect(B.mean()).toBe(B.st.list[0].mark);
});

test('the logbook: sums, the best landing, and nothing broken is believed', () => {
  const e = (from, to, h, more = {}) => ({
    from,
    to,
    goal: '',
    t0: 1e12,
    off: 1e12 + 6e5,
    on: 1e12 + 6e5 + h * 3600e3,
    t1: 1e12 + 12e5 + h * 3600e3,
    nm: 400,
    fuel: 6000,
    fpm: -140,
    u: 440,
    off0: 1,
    kt: 131,
    had: [],
    ...more,
  });
  const B = LOGBOOK.create(null);
  B.add(e('UAAA', 'UACC', 1.5));
  B.add(e('UACC', 'UAAA', 2, { fpm: -420, u: 900, had: ['AROUND', 'AROUND'] }));
  B.add(e('UAAA', 'UATE', 1, { goal: 'UBBB', fpm: -100 }));
  expect([B.st.n, B.st.sec / 3600, B.st.nm, B.st.around, B.st.away]).toEqual([3, 4.5, 1200, 2, 1]);
  expect(B.airports()).toEqual([
    ['UAAA', 1],
    ['UACC', 1],
    ['UATE', 1],
  ]);
  expect(B.st.list.map(f => LOGBOOK.word(f.mark))).toEqual(['VERY SMOOTH', 'HARD', 'VERY SMOOTH']);
  const again = LOGBOOK.create(JSON.parse(JSON.stringify(B.st)));
  expect(again.st).toEqual(B.st);
  for (const bad of [
    7,
    'x',
    [],
    {},
    { v: 2 },
    { v: 1, n: NaN, list: [1, null, {}], ap: { '<b>': 3, UAAA: -1 }, best: 4 },
  ]) {
    const c = LOGBOOK.create(bad);
    expect([c.st.n, c.st.list.length, Object.keys(c.st.ap).length, c.st.best]).toEqual([0, 0, 0, null]);
  }
  for (let i = 0; i < LOGBOOK.MOST + 40; i++) B.add(e('UAAA', 'UACC', 1));
  expect(B.st.list.length).toBe(LOGBOOK.MOST);
  expect(B.st.n).toBe(LOGBOOK.MOST + 43);
  expect(JSON.stringify(B.st).length).toBeLessThan(90000);
});
