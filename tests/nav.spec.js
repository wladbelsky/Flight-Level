// The navigation database and the route builder: pure, run in Node without a page
const { test, expect } = require('@playwright/test');
const load = require('./support/pure');
const { NAV, ROUTE } = load('data/nav', 'navdb', 'route');

const stream = seed => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const SEED = Number(process.env.SEED || 1);

test('airports are found by ICAO and by IATA code, with what is known of them', () => {
  const a = NAV.find('uaaa');
  expect([a.icao, a.iata, a.cc, a.elev]).toEqual(['UAAA', 'ALA', 'KZ', 2234]);
  expect(NAV.find('ALA')).toBe(a);
  expect(a.freq.T).toBe(119.4);
  expect(a.ends.map(e => e.id).sort()).toEqual(['05L', '05R', '23L', '23R']);
  const h = NAV.find('EGLL').ends.find(e => e.id === '27L');
  expect(h.len).toBe(12001);
  expect(Math.abs(NAV.turn(h.brg, 269.7))).toBeLessThan(0.5);
  expect(NAV.find('ZZZZ')).toBe(null);
  expect(NAV.find('')).toBe(null);
  expect(NAV.airports.length).toBeGreaterThan(3300);
});

test('every runway runs the way its name says, and is about as long as it says', () => {
  const bad = [];
  for (const a of NAV.airports)
    for (const e of a.ends) {
      if (Math.abs(a.lat) > 65) continue;
      const off = Math.abs(NAV.turn(NAV.magnetic(e.brg, e.lat, e.lon), parseInt(e.id, 10) * 10)),
        nm = NAV.dist(e.lat, e.lon, e.other.lat, e.other.lon) * 6076;
      if (off > 30 || nm / e.len < 0.55 || nm / e.len > 1.6)
        bad.push(`${a.icao} ${e.id} ${off.toFixed(0)}° ${nm.toFixed(0)}/${e.len}`);
    }
  // (a few mistakes of the table are its own)
  expect(bad.length, bad.slice(0, 20).join('\n')).toBeLessThan(60);
});

test('the variation is the world magnetic model’s', () => {
  // its published values for 2025.0, at sea level: a year or two on they have moved by some tenths
  for (const [lat, lon, d] of [
    [80, 0, 1.28],
    [0, 120, -0.16],
    [-80, -120, 68.78],
  ])
    expect(Math.abs(NAV.turn(NAV.variation(lat, lon), d))).toBeLessThan(1.5);
});

test('points near a place are all those near it, over the date line and round the poles too', () => {
  for (const [la, lo] of [
    [43.3, 77],
    [0, 179.9],
    [-20, -179.5],
    [88.5, 10],
    [65, -179.99],
  ]) {
    const got = NAV.nearPoints(la, lo, 200).map(p => p[0]),
      all = [];
    for (let i = 0; i < NAV.net.N; i++) if (NAV.dist(la, lo, NAV.net.lat[i], NAV.net.lon[i]) <= 200) all.push(i);
    expect(got.slice().sort((a, b) => a - b)).toEqual(all);
  }
});

test('the runway in use looks into the wind', () => {
  const a = NAV.find('UAAA');
  expect(ROUTE.runway(a, { dir: 230, kt: 12 }).id.slice(0, 2)).toBe('23');
  expect(ROUTE.runway(a, { dir: 60, kt: 12 }).id.slice(0, 2)).toBe('05');
});

test('eastward one flies odd thousands, westward even', () => {
  for (const nm of [60, 130, 220, 400, 1200, 5000]) {
    expect((ROUTE.level(nm, 90) / 10) % 2).toBe(1);
    expect((ROUTE.level(nm, 270) / 10) % 2).toBe(0);
  }
});

/* what is asked of every route */
function faults(r) {
  const out = [],
    P = r.pts,
    names = P.filter(p => p.kind === 'way').map(p => p.name + p.lat.toFixed(2) + p.lon.toFixed(2));
  if (new Set(names).size !== names.length) out.push('a point twice');
  const cap = r.gc > 1500 ? 1.14 : r.gc > 500 ? 1.25 : r.gc > 200 ? 1.5 : 9;
  if (r.nm / r.gc > cap) out.push('long ×' + (r.nm / r.gc).toFixed(2));
  if (r.gc <= 200 && r.nm > r.gc + 110) out.push('long +' + (r.nm - r.gc).toFixed(0));
  for (let i = 1; i < P.length; i++) {
    const nm = NAV.dist(P[i - 1].lat, P[i - 1].lon, P[i].lat, P[i].lon);
    if (!Number.isFinite(nm) || nm > 1400) out.push(`${nm.toFixed(0)} nm to ${P[i].name}`);
    if (P[i].via) {
      // it says an airway leads here: one does
      const a = P[i - 1].node,
        b = P[i].node,
        N = NAV.net;
      let ok = false;
      for (let k = N.head[a]; k < N.head[a + 1]; k++) {
        const e = N.link[k];
        if ((N.ea[e] === b || N.eb[e] === b) && N.ways[N.ew[e]].includes(P[i].via)) ok = true;
      }
      if (!ok) out.push(`no ${P[i].via} from ${P[i - 1].name} to ${P[i].name}`);
    }
    if (i > 1 && P[i].kind === 'way' && P[i - 1].kind === 'way') {
      const t = Math.abs(
        NAV.turn(
          NAV.bearing(P[i - 2].lat, P[i - 2].lon, P[i - 1].lat, P[i - 1].lon),
          NAV.bearing(P[i - 1].lat, P[i - 1].lon, P[i].lat, P[i].lon)
        )
      );
      if (t > 116 && P[i - 2].kind === 'way') out.push(`turns ${t.toFixed(0)}° at ${P[i - 1].name}`);
    }
  }
  return out;
}

for (const [name, lo, hi, n] of [
  ['short', 60, 300, 250],
  ['middling', 300, 1600, 250],
  ['long', 1600, 6000, 120],
])
  test(`routes between any airports, ${name}: whole, not long, on real airways`, () => {
    const rnd = stream(SEED * 77 + lo),
      A = NAV.airports.filter(a => a.sched),
      bad = [];
    let done = 0,
      way = 0,
      all = 0,
      sum = 0,
      slow = 0;
    while (done < n) {
      const a = A[Math.floor(rnd() * A.length)],
        b = A[Math.floor(rnd() * A.length)],
        d = NAV.dist(a.lat, a.lon, b.lat, b.lon);
      if (d < lo || d > hi) continue;
      done++;
      const w = () => ({ dir: rnd() * 360, kt: rnd() * 25 }),
        t = Date.now(),
        r = ROUTE.build(a, b, { windFrom: w(), windTo: w() });
      slow = Math.max(slow, Date.now() - t);
      if (!r) {
        bad.push(`${a.icao}-${b.icao}: none`);
        continue;
      }
      for (const f of faults(r)) bad.push(`${a.icao}-${b.icao} ${d.toFixed(0)} nm: ${f}`);
      sum += r.nm / r.gc;
      r.pts.forEach((p, i) => {
        if (!i) return;
        all += p.nm - r.pts[i - 1].nm;
        if (p.via) way += p.nm - r.pts[i - 1].nm;
      });
    }
    console.log(
      `${name}: ×${(sum / n).toFixed(3)} of the great circle, ${((way / all) * 100).toFixed(0)} % on airways, the slowest ${slow} ms`
    );
    // (an island or a pole now and then has its own way; many would be a fault)
    expect(bad.length, bad.slice(0, 25).join('\n')).toBeLessThanOrEqual(Math.ceil(n * 0.02));
  });

test('the next airport by itself: within reach, seldom one already seen', () => {
  const rnd = stream(SEED + 5),
    seen = new Set();
  let here = NAV.find('UAAA'),
    again = 0;
  for (let i = 0; i < 200; i++) {
    const to = ROUTE.pickNext(here, rnd, seen);
    expect(to).not.toBe(here);
    const d = NAV.dist(here.lat, here.lon, to.lat, to.lon);
    expect(d).toBeLessThan(2600);
    if (seen.has(to.icao)) again++;
    seen.add(to.icao);
    here = to;
  }
  expect(again).toBeLessThan(60);
});
