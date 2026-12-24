// The weather, and what the flight does about it. In Node, no page
const { test, expect } = require('@playwright/test');
const load = require('./support/pure');
const { NAV, WEATHER, FLIGHT, ATC, PLANE, ROUTE } = load(
  'data/nav',
  'navdb',
  'route',
  'air',
  'plane',
  'taxi',
  'flight',
  'atc'
);
const SEED = Number(process.env.SEED || 1);
const H = 3600e3,
  mid = a => [...a].sort((x, y) => x - y)[a.length >> 1];

/* a place looked at through a month of some years */
function month(lat, lon, m) {
  const out = { rain: 0, storms: 0, p: [], t: [], low: [], high: [], east: 0, n: 0 };
  for (let y = 0; y < 4; y++)
    for (let h = SEED; h < 720; h += 13) {
      const ms = Date.UTC(2024 + y, m, 1) + h * H,
        u = WEATHER.wind(lat, lon, 36000, ms);
      out.n++;
      out.rain += WEATHER.sky(lat, lon, ms).rain > 0 ? 1 : 0;
      out.storms += WEATHER.storms(lat, lon, 120, ms).length;
      out.p.push(WEATHER.qnh(lat, lon, ms));
      out.t.push(WEATHER.degrees(lat, lon, 0, ms));
      out.low.push(WEATHER.wind(lat, lon, 0, ms).kt);
      out.high.push(u.kt);
      out.east -= u.kt * Math.sin((u.dir * Math.PI) / 180);
    }
  out.rain /= out.n;
  out.storms /= out.n;
  out.east /= out.n;
  return out;
}

test('the climates: where it is, there it rains, storms, freezes', () => {
  const [dubai, singapore, moscow, moscowJuly, london, tokyo] = [
    month(25.2, 55.3, 6),
    month(1.3, 104, 0),
    month(55.6, 37.3, 0),
    month(55.6, 37.3, 6),
    month(51.5, -0.5, 0),
    month(35.5, 139.8, 0),
  ];
  expect(WEATHER.kind(25.2, 55.3)).toBe('BWh');
  expect(WEATHER.kind(40, -40)).toBe('sea');
  expect(dubai.rain).toBeLessThan(0.08);
  expect(london.rain).toBeGreaterThan(0.18);
  expect(singapore.storms).toBeGreaterThan(moscow.storms + 0.4);
  expect(moscowJuly.storms).toBeGreaterThan(moscow.storms);
  expect(mid(moscow.t)).toBeLessThan(-4);
  expect(mid(moscowJuly.t)).toBeGreaterThan(13);
  expect(mid(dubai.t)).toBeGreaterThan(26);
  // the jet stream of a Japanese winter
  expect(tokyo.east).toBeGreaterThan(45);
  for (const m of [dubai, singapore, moscow, london, tokyo]) {
    expect(Math.min(...m.p)).toBeGreaterThan(965);
    expect(Math.max(...m.p)).toBeLessThan(1045);
    expect(Math.max(...m.low)).toBeLessThan(45);
    expect(mid(m.low)).toBeGreaterThan(3);
    expect(Math.max(...m.high)).toBeLessThan(230);
  }
});

test('the wind goes round a low, against the clock in the north, with it in the south', () => {
  for (const [lat, sign] of [
    [52, 1],
    [-45, -1],
  ]) {
    // the deepest place of some
    let at = null,
      least = Infinity;
    const ms = Date.UTC(2026, 10, 3 + SEED);
    for (let lon = -180; lon < 180; lon += 2) {
      const p = WEATHER.pressure(lat, lon, ms);
      if (p < least) [least, at] = [p, lon];
    }
    // east of it the wind comes from the equator's side
    const w = WEATHER.wind(lat, at + 6, 5000, ms);
    expect(Math.cos((w.dir * Math.PI) / 180) * sign).toBeLessThan(0);
  }
});

test('the same everywhere it is asked: no jumps in time or place, storms drift and die', () => {
  const ms = Date.UTC(2026, 6, 10, 9);
  for (let i = 0; i < 300; i++) {
    const a = WEATHER.wind(45 + i * 0.05, 10 + i * 0.05, 30000, ms + i * 60e3),
      b = WEATHER.wind(45 + (i + 1) * 0.05, 10 + (i + 1) * 0.05, 30000, ms + (i + 1) * 60e3);
    expect(Math.abs(a.kt - b.kt)).toBeLessThan(6);
  }
  WEATHER.mood = 'stormy';
  const first = WEATHER.storms(45, 10, 300, ms);
  expect(first.length).toBeGreaterThan(5);
  expect(WEATHER.storms(45, 10, 300, ms)).toEqual(first);
  const later = new Map(WEATHER.storms(45, 10, 340, ms + 4 * 60e3).map(s => [s.id, s]));
  let same = 0;
  for (const s of first) {
    const q = later.get(s.id);
    if (!q) continue;
    same++;
    expect(NAV.dist(s.lat, s.lon, q.lat, q.lon)).toBeLessThan(4);
    expect(Math.abs(s.force - q.force)).toBeLessThan(0.25);
  }
  expect(same).toBeGreaterThan(first.length * 0.7);
  const old = new Set(WEATHER.storms(45, 10, 400, ms + 3 * H).map(s => s.id));
  expect(first.filter(s => old.has(s.id))).toEqual([]);
  // across 180 degrees and at the poles nothing is lost
  expect(WEATHER.storms(5, 179.9, 300, ms).some(s => s.lon < 0)).toBe(true);
  expect(() => WEATHER.storms(89.9, 0, 200, ms)).not.toThrow();
  WEATHER.mood = 'calm';
  expect(WEATHER.storms(5, 100, 600, ms)).toEqual([]);
  WEATHER.mood = 'climate';
});

/* flown through a stormy sky: how many seconds inside a storm, how many ways round */
function stormy(from, to, day, avoid, pack = 1) {
  const f = FLIGHT.create({
      at: from,
      ms: Date.UTC(2026, 6, day, 8),
      seed: 3,
      auto: false,
      wait: 1,
      quick: true,
      pack,
    }),
    w = ATC.create({ call: 'TANGENT 417' }),
    said = [];
  if (f.go(to)) return null;
  let inside = 0,
    round = 0;
  for (let t = 0; t < 60000; t++) {
    if (!avoid) f.st.rounded = f.st.ms;
    f.step(1);
    for (const e of f.events.splice(0)) {
      if (e.k === 'AROUND') round++;
      w.hear(e, f);
    }
    said.push(...w.tick(f).map(l => l.text));
    if (f.S.ra > 9000 && f.st.togo > 80 && t % 10 === 0)
      for (const s of WEATHER.storms(f.st.lat, f.st.lon, 20, f.st.ms))
        if (s.nm < s.r && s.force > 0.4 && s.top > f.st.alt) {
          inside += 10;
          break;
        }
    if (f.st.phase === 'PARK' && !f.st.to) break;
  }
  return { inside, round, said, at: f.st.at, nm: f.st.route.nm, L: f.st.land };
}
test('storms are flown round, the controllers are asked, and it lands where it should', () => {
  WEATHER.mood = 'stormy';
  let through = 0,
    round = 0,
    n = 0,
    quick = 0,
    blind = 0;
  const words = [];
  for (const [a, b] of [
    ['UAAA', 'UACC'],
    ['LIRF', 'EDDF'],
    ['KATL', 'KDFW'],
    ['VTBS', 'WSSS'],
    ['SBGR', 'SBSV'],
    ['EDDM', 'LEMD'],
  ]) {
    const r = stormy(a, b, 3 + SEED, true),
      q = stormy(a, b, 3 + SEED, false);
    expect(r.at).toBe(b);
    const short = stormy(a, b, 3 + SEED, true, 20);
    expect(short.at).toBe(b);
    quick += short.inside;
    expect(r.L.fpm).toBeGreaterThan(-520);
    through += r.inside;
    blind += q.inside;
    round += r.round;
    n++;
    words.push(...r.said);
  }
  WEATHER.mood = 'climate';
  console.log(
    `${n} flights: ${round} ways round, ${through} s inside storms, ${blind} without them; with a way 20 times shorter ${quick}`
  );
  expect(quick).toBeLessThan(60);
  expect(round).toBeGreaterThan(2);
  expect(through).toBeLessThan(blind * 0.45);
  expect(words.some(t => /REQUEST \d+ MILES (LEFT|RIGHT) OF TRACK DUE WEATHER/.test(t))).toBe(true);
  expect(words.some(t => /CLEAR OF WEATHER$/.test(t))).toBe(true);
  expect(words.some(t => /WEATHER: WIND \d{3} DEGREES \d+ KNOTS, .* -?\d+ C, (QNH|ALTIMETER)/.test(t))).toBe(true);
  expect(words.filter(t => /undefined|NaN|null/.test(t))).toEqual([]);
});

test('a runway the wind has turned against is changed on the way; one chosen by hand is not', () => {
  // (the weather at the start and at the end put against each other: the runway of the opposite wind is given)
  let changed = 0,
    kept = 0;
  for (let k = 0; k < 6; k++)
    for (const pick of [false, true]) {
      const f = FLIGHT.create({
        at: 'EDDM',
        ms: Date.UTC(2026, 1, 3 + k * 5),
        seed: 3,
        auto: false,
        wait: 1,
        quick: true,
      });
      expect(f.go('EDDH')).toBe('');
      const b = NAV.find('EDDH'),
        now = b.ends.find(e => e.id === f.st.route.arr),
        other = b.ends.find(e => e.id === now.other.id);
      if (pick) expect(f.land(other.id)).toBe('');
      else f.st.route.arr = other.id;
      for (let t = 0; t < 20000 && !(f.st.phase === 'APPROACH'); t++) f.step(1);
      const w = WEATHER.wind(b.lat, b.lon, b.elev, f.st.ms),
        e = b.ends.find(e => e.id === f.st.route.arr),
        nose = w.kt * Math.cos(((w.dir - e.brg) * Math.PI) / 180);
      if (pick) {
        kept++;
        expect(e.id).toBe(other.id);
      } else if (e.id !== other.id) {
        changed++;
        expect(nose).toBeGreaterThan(-6);
      }
    }
  expect(kept).toBe(6);
  expect(changed).toBeGreaterThan(0);
});

test('on the stand: the tanks fill before the eyes, the next flight waits its time and says so', () => {
  const f = FLIGHT.create({ at: 'UAAA', ms: Date.UTC(2026, 11, 24, 6), seed: 3, auto: false, wait: 1 }),
    w = ATC.create({ call: 'TANGENT 417' }),
    said = [];
  const run = sec => {
    for (let i = 0; i < sec; i++) {
      f.step(1);
      for (const e of f.events.splice(0)) w.hear(e, f);
      said.push(...w.tick(f).map(l => l.text));
    }
  };
  run(3);
  const had = f.st.fuel;
  expect(f.go('LTFM')).toBe('');
  expect(f.st.fuel).toBe(had);
  run(5);
  const some = f.st.fuel;
  expect(some).toBeGreaterThan(had + 500);
  expect(some).toBeLessThan(f.st.load);
  while (f.st.phase === 'PARK') run(1);
  expect(f.st.t).toBeLessThan(3);
  expect(f.st.fuel).toBeGreaterThan(f.st.load - 100);
  expect(f.st.fuel).toBeGreaterThan(PLANE.fuelFor(ROUTE.NEED && f.st.route.nm));
  expect(said.some(t => /^FUELLING TO [\d.]+ T$/.test(t))).toBe(true);
  // there: ten minutes, or as long as is set; a flight one asks for does not wait
  f.st.auto = true;
  for (let i = 0; i < 40000 && !(f.st.phase === 'PARK' && !f.st.to); i++) run(1);
  expect(f.st.at).toBe('LTFM');
  expect(f.S.rest).toBeGreaterThan(590);
  run(300);
  expect(f.S.rest).toBeGreaterThan(290);
  expect(f.st.to).toBe(null);
  run(320);
  expect(f.st.to).toBeTruthy();
  expect(f.S.rest).toBe(null);
  expect(said).toContain('NEXT FLIGHT IN 10 MIN');
  expect(said).toContain('NEXT FLIGHT IN 1 MIN');
});
