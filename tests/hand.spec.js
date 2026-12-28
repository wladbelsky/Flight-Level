// Flying by hand: the autopilot's knobs, what takes them back, the receiver. In Node, no page
const { test, expect } = require('@playwright/test');
const load = require('./support/pure');
const { NAV, ROUTE, FLIGHT, ATC, RADIO } = load(
  'data/nav',
  'navdb',
  'route',
  'air',
  'plane',
  'taxi',
  'flight',
  'atc',
  'radio'
);
const SEED = Number(process.env.SEED || 1);
const stream = seed => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const begin = (at, to, more = {}) => {
  const f = FLIGHT.create({ at, ms: Date.UTC(2026, 11, 24, 6), seed: 3, auto: false, wait: 1, quick: true, ...more });
  expect(f.go(to)).toBe('');
  return f;
};
const until = (f, ok, most = 40000) => {
  for (let i = 0; i < most && !ok(f); i++) f.step(1);
  expect(ok(f)).toBe(true);
};
const run = (f, sec) => {
  for (let i = 0; i < sec; i++) f.step(1);
};

test('heading, height, speed and vertical speed are flown as they are set', () => {
  const f = begin('UAAA', 'UATE');
  expect(f.hand('hdg', 200)).toBe('ONLY IN FLIGHT');
  until(f, f => f.st.phase === 'CRUISE' && f.st.t > 60);
  f.hand('hdg', 200);
  run(f, 120);
  expect(Math.abs(NAV.turn(f.S.hdg, 200))).toBeLessThan(1);
  f.hand('alt', 24000);
  run(f, 60);
  expect(f.S.vs).toBeLessThan(-1200);
  run(f, 360);
  expect(Math.abs(f.S.alt - 24000)).toBeLessThan(30);
  f.hand('spd', 250);
  run(f, 90);
  expect(Math.abs(f.S.ias - 250)).toBeLessThan(3);
  f.hand('vs', { vs: 1200, alt: 28000 });
  run(f, 60);
  expect(Math.abs(f.S.vs - 1200)).toBeLessThan(60);
  run(f, 200);
  expect(Math.abs(f.S.alt - 28000)).toBeLessThan(30);
  // given back one by one
  f.give('lat');
  expect([f.st.ap.hdg, f.st.route.pts[0].name]).toEqual([null, 'PPOS']);
  run(f, 240);
  expect(Math.abs(f.st.xtk)).toBeLessThan(0.3);
  f.give('vert');
  f.give('spd');
  expect(f.st.ap).toBe(null);
  run(f, 900);
  expect(Math.abs(f.S.alt - f.st.route.level * 100)).toBeLessThan(40);
});

test('left alone the numbers stand ten minutes, or as long as is set', () => {
  for (const [limit, sec, held] of [
    [undefined, 590, true],
    [undefined, 620, false],
    [300, 320, false],
    [0, 3000, true],
  ]) {
    const f = begin('UAAA', 'UATE');
    until(f, f => f.st.phase === 'CRUISE' && f.st.t > 60);
    f.st.limit = limit;
    f.hand('hdg', 290);
    run(f, sec);
    expect(!!f.st.ap).toBe(held);
  }
});

test('towards the ground it is taken from the hand: over plains, and before mountains', () => {
  const f = begin('UAAA', 'UACC');
  until(f, f => f.st.phase === 'CRUISE');
  f.hand('alt', 1000);
  let least = Infinity;
  for (let i = 0; i < 2000; i++) {
    f.step(1);
    least = Math.min(least, f.S.alt - f.st.ground);
  }
  expect(least).toBeGreaterThan(900);
  expect(f.st.ap).toBe(null);
  // a wall of 20 000 feet south of 43 degrees
  const g = begin('UAAA', 'UATE', { ground: la => (la < 43 ? 20000 : 2000) });
  until(g, g => g.st.phase === 'CLIMB' && g.S.alt > 12000);
  g.hand('hold');
  g.hand('hdg', 180);
  let why = '';
  for (let i = 0; i < 900 && !why; i++) {
    g.step(1);
    for (const e of g.events.splice(0)) if (e.k === 'BACK') why = e.why;
  }
  expect(why).toBe('TERRAIN');
  expect(g.st.phase).toBe('CLIMB');
});

/* the user, 2026-12-27: "see that no knob breaks the game". Each of these once flew on for hours with nothing in the tanks */
for (const [name, from, to, does] of [
  ['as fast as it can', 'EFHK', 'RJTT', (f, t) => t % 30 === 0 && f.hand('spd', 350)],
  ['as slow as it can', 'KJFK', 'EGLL', (f, t) => t % 30 === 0 && f.hand('spd', 100)],
  ['the wheels hanging out', 'EFHK', 'RJTT', (f, t) => t % 45 === 0 && (f.st.gearSet = 1)],
  ['away from there', 'EFHK', 'RJTT', (f, t) => t % 30 === 0 && f.hand('hdg', 270)],
  ['round and round the runway', 'UAAA', 'UACC', f => f.st.phase === 'APPROACH' && f.S.ra < 1500 && f.again()],
])
  test(`with “until cancelled”, ${name}: before the fuel is gone it is taken from the hand, and it lands`, () => {
    const f = begin(from, to, { often: 'never' });
    f.st.limit = 0;
    let least = Infinity;
    for (let t = 0; t < 30 * 3600 && (f.st.to || t < 60); t++) {
      if (['CRUISE', 'DESCENT', 'APPROACH'].includes(f.st.phase)) does(f, t);
      f.step(1);
      f.events.length = 0;
      least = Math.min(least, f.st.fuel);
    }
    expect(f.st.at).toBe(to);
    expect(least).toBeGreaterThan(700);
    expect(f.st.land.fpm).toBeGreaterThan(-520);
  });

test('held down again and again before a mountain range, it still comes over it', () => {
  // from 43 degrees southwards 14 000 feet higher within thirty miles, as the Andes stand beside Santiago
  const ground = la => 2000 + 14000 * Math.min(1, Math.max(0, (43 - la) * 2)),
    f = begin('UAAA', 'UATE', { ground });
  until(f, f => f.st.phase === 'CLIMB' && f.S.alt > 9000);
  f.st.limit = 0;
  let least = Infinity;
  for (let t = 0; t < 1200; t++) {
    if (t % 30 === 0) f.hand('alt', 1000);
    if (!f.st.ap || f.st.ap.hdg === null) f.hand('hdg', 180);
    f.step(1);
    least = Math.min(least, f.S.alt - ground(f.st.lat));
  }
  expect(f.st.lat).toBeLessThan(42.4);
  expect(least).toBeGreaterThan(200);
});

test('it does not climb where it is too heavy to fly: told once, and never near its slowest', () => {
  const f = begin('EFHK', 'RJTT', { often: 'never' });
  until(f, f => f.st.phase === 'CRUISE' && f.st.t > 60);
  f.st.limit = 0;
  f.events.length = 0;
  f.hand('alt', 43000);
  f.hand('spd', 100);
  let least = 9,
    told = 0;
  const { PLANE } = load('plane'),
    look = sec => {
      for (let t = 0; t < sec; t++) {
        f.step(1);
        told += f.events.splice(0).filter(e => e.k === 'HEAVY').length;
        least = Math.min(least, f.S.ias / PLANE.stall(f.st.kg + f.st.fuel, 0));
      }
    };
  look(3600);
  expect(told).toBe(1);
  expect(f.S.alt).toBeLessThan(41000);
  // given back it cruises on at a height it can hold
  f.give('all');
  look(3600);
  expect(Math.abs(f.S.alt - f.st.route.level * 100)).toBeLessThan(1300);
  expect(least).toBeGreaterThan(1.08);
});

test('turned click by click past what it can climb to, it is told once; and again when the level had been one it can reach', () => {
  const f = begin('EFHK', 'RJTT', { often: 'never' });
  until(f, f => f.st.phase === 'CRUISE' && f.st.t > 60);
  f.st.limit = 0;
  f.hand('spd', 100);
  f.hand('alt', 40000);
  run(f, 3000);
  f.events.length = 0;
  const told = () =>
    f.events
      .splice(0)
      .filter(e => e.k === 'HEAVY')
      .map(e => e.ft);
  const clicks = (a, b) => {
    for (let v = a; v !== b; v += Math.sign(b - a) * 100) {
      f.hand('alt', v);
      f.step(0.3);
    }
    f.hand('alt', b);
  };
  clicks(40000, 43000);
  run(f, 300);
  expect(told().length).toBeLessThan(2);
  clicks(43000, 30000);
  expect(told()).toEqual([]);
  clicks(30000, 43000);
  run(f, 900);
  expect(told()).toEqual([43000]);
});

/* it once sank back to the ground there: slower than the least speed it has higher up */
for (const [from, to] of [
  ['SLLP', 'SPJC'],
  ['ZULS', 'ZUUU'],
  ['ZUDC', 'ZUUU'],
])
  test(`off a runway above 10 000 feet it climbs away: ${from}`, () => {
    const f = begin(from, to, { often: 'never' });
    until(f, f => f.st.phase === 'CLIMB');
    const off = f.S.alt;
    let slowest = 9999,
      lowest = 9999;
    for (let t = 0; t < 90; t++) {
      f.step(1);
      lowest = Math.min(lowest, f.S.alt - off);
      slowest = Math.min(slowest, f.S.vs);
    }
    expect(slowest).toBeGreaterThan(150);
    expect(lowest).toBeGreaterThan(0);
    expect(f.S.alt - off).toBeGreaterThan(900);
  });

test('whatever the hands do on the way, it lands where it was going', () => {
  const rnd = stream(SEED * 53),
    A = NAV.airports.filter(a => a.sched),
    bad = [],
    whys = {};
  let n = 0;
  while (n < 24) {
    const a = A[Math.floor(rnd() * A.length)],
      b = A[Math.floor(rnd() * A.length)],
      d = NAV.dist(a.lat, a.lon, b.lat, b.lon);
    if (d < 200 || d > 1200) continue;
    n++;
    const f = FLIGHT.create({
      at: a.icao,
      ms: Date.UTC(2026, 3, 1) + n * 8e6,
      seed: n,
      auto: false,
      wait: 1,
      quick: true,
    });
    if (f.go(b.icao)) continue;
    const w = ATC.create({ call: 'TANGENT 417' }),
      name = `${a.icao}-${b.icao}`;
    let t = 0,
      next = 1500,
      words = 0;
    while (t < 20 * 3600) {
      f.step(1);
      t++;
      if (t >= next) {
        // every few minutes another knob
        next = t + 60 + Math.floor(rnd() * 500);
        const k = Math.floor(rnd() * 8);
        if (k === 0) f.hand('hdg', Math.floor(rnd() * 360) || 360);
        if (k === 1) f.hand('alt', 2000 + Math.floor(rnd() * 400) * 100);
        if (k === 2)
          f.hand('vs', { vs: Math.round((rnd() - 0.5) * 100) * 100, alt: 5000 + Math.floor(rnd() * 370) * 100 });
        if (k === 3) f.hand('spd', 150 + Math.floor(rnd() * 200));
        if (k === 4) f.hand('hold');
        if (k > 4) f.give(['lat', 'vert', 'spd'][k - 5]);
      }
      for (const e of f.events.splice(0)) {
        if (e.k === 'BACK') whys[e.why || 'hand'] = (whys[e.why || 'hand'] || 0) + 1;
        w.hear(e, f);
      }
      words += w.tick(f).filter(l => /undefined|NaN/.test(l.text)).length;
      const S = f.S;
      if (!Number.isFinite(S.ias + S.alt + f.st.lat)) {
        bad.push(`${name}: lost`);
        break;
      }
      if (['CLIMB', 'CRUISE', 'DESCENT'].includes(f.st.phase)) {
        if (S.ias < PLANE_SLOW(f)) {
          bad.push(
            `${name}: ${S.ias.toFixed(0)} knots at ${S.alt.toFixed(0)} in ${f.st.phase}, ${JSON.stringify(f.st.ap)}`
          );
          break;
        }
        if (S.ias > S.vmo + 14) {
          bad.push(`${name}: too fast, ${S.ias.toFixed(0)} of ${S.vmo.toFixed(0)}, ${JSON.stringify(f.st.ap)}`);
          break;
        }
      }
      if (f.st.phase === 'PARK' && !f.st.to) break;
    }
    if (words) bad.push(`${name}: ${words} broken lines`);
    if (f.st.at !== b.icao) bad.push(`${name}: at ${f.st.at} (${f.st.phase}), ${JSON.stringify(f.st.ap)}`);
    const L = f.st.land;
    if (L && (L.fpm < -520 || L.u < 60 || L.u > 1600 || Math.abs(L.off) > 25))
      bad.push(`${name}: ${JSON.stringify(L)}`);
    if (f.st.fuel < 1000) bad.push(`${name}: ${f.st.fuel.toFixed(0)} kg left`);
  }
  console.log('given back: ' + JSON.stringify(whys));
  expect(bad, bad.join('\n')).toEqual([]);
});
/* slower than this it would fall */
const { PLANE } = load('plane');
const PLANE_SLOW = f => PLANE.stall(f.st.kg + f.st.fuel, f.st.flap) * 1.05;

test('the receiver: a VOR’s radials, to and from, on both sides of the course', () => {
  const b = NAV.beacons.find(b => b.id === 'EPL' && b.kind === 'V'),
    var0 = NAV.variation(b.lat, b.lon),
    // so many miles from it on a radial (magnetic)
    at = (radial, nm) => NAV.onward(b.lat, b.lon, radial + var0, nm);
  // north-west of it on radial 350, flying 360 away: the course lies to the right
  let r = RADIO.read(b.freq, 360, ...at(350, 40), 20000);
  expect([r.id, r.kind, r.way]).toEqual(['EPL', 'VOR', -1]);
  expect(r.radial).toBeCloseTo(350, 0);
  expect(r.dev).toBeCloseTo(2, 1);
  expect(r.nm).toBeCloseTo(40, 1);
  // south-west of it, radial 190, flying 360 to it: the course lies to the right again
  r = RADIO.read(b.freq, 360, ...at(190, 40), 20000);
  expect(r.way).toBe(1);
  expect(r.dev).toBeCloseTo(2, 0);
  r = RADIO.read(b.freq, 360, ...at(180, 40), 20000);
  expect(Math.abs(r.dev)).toBeLessThan(0.1);
  // low down and far off it is not heard
  expect(RADIO.read(b.freq, 360, ...at(180, 140), 3000)).toBe(null);
});

test('localizers: every end of an airport has a channel of its own, and is heard before it', () => {
  for (const code of ['UAAA', 'EGLL', 'KORD', 'EHAM']) {
    const a = NAV.find(code),
      F = a.ends.map(RADIO.ils);
    expect(new Set(F).size).toBe(F.length);
    for (const x of F) {
      expect(x).toBeGreaterThanOrEqual(108.1);
      expect(x).toBeLessThan(112);
      expect(Math.floor(x * 10 + 1e-6) % 2).toBe(1);
    }
  }
  const e = NAV.find('UAAA').ends.find(e => e.id === '23R'),
    p = NAV.onward(e.lat, e.lon, e.brg + 180, 10),
    // a mile to the left of the line
    q = NAV.onward(...p, e.brg - 90, 1);
  expect(Math.abs(RADIO.read(RADIO.ils(e), 230, ...p, 5000).dev)).toBeLessThan(0.05);
  expect(RADIO.read(RADIO.ils(e), 230, ...q, 5000).dev).toBeGreaterThan(1);
});

test('the route builder and the receiver agree on the runway flown to', () => {
  const f = begin('UAAA', 'UACC');
  until(f, f => f.st.phase === 'APPROACH' && f.st.togo < 6);
  const e = NAV.find('UACC').ends.find(e => e.id === f.st.route.arr),
    r = RADIO.read(RADIO.ils(e), 0, f.st.lat, f.st.lon, f.S.alt);
  expect(r.end).toBe(e);
  expect(Math.abs(r.dev)).toBeLessThan(0.1);
  expect(ROUTE.NEED).toBeGreaterThan(0);
});
