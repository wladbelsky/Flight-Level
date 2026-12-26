// The flight, flown without a page: many of them from stand to stand, and the ways on the ground of every airport
const { test, expect } = require('@playwright/test');
const load = require('./support/pure');
const { NAV, ROUTE, FLIGHT, TAXI, PLANE, AIR } = load('data/nav', 'navdb', 'route', 'air', 'plane', 'taxi', 'flight');
const SEED = Number(process.env.SEED || 1);
const stream = seed => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

test('the air: the standard one, and speeds there and back', () => {
  expect(AIR.at(0).a).toBeCloseTo(661.47, 1);
  expect(AIR.at(36089).T).toBeCloseTo(216.65, 1);
  // 290 knots at FL300 is Mach 0.77, 453 knots through the air
  expect(AIR.mach(290, 30000)).toBeCloseTo(0.765, 1);
  expect(AIR.tas(290, 30000)).toBeGreaterThan(440);
  for (const ft of [0, 9000, 25000, 41000]) expect(AIR.ias(AIR.mach(240, ft), ft)).toBeCloseTo(240, 6);
});

test('the aeroplane’s speeds are those of its size', () => {
  const s = PLANE.speeds(130000);
  expect(s.vref).toBeGreaterThan(125);
  expect(s.vref).toBeLessThan(145);
  expect(PLANE.fuelFor(5000)).toBeLessThan(PLANE.TANKS);
  expect(PLANE.fuelFor(6800)).toBeGreaterThan(PLANE.TANKS);
});

const M = 111194.9;
test('on the ground of every airport: a way out to every runway and in from it', () => {
  const bad = [];
  let n = 0,
    longest = 0,
    crossed = 0;
  for (const a of NAV.airports)
    for (const e of a.ends) {
      n++;
      const name = `${a.icao} ${e.id}`,
        stand = n % 9,
        d = TAXI.departure(a, e, stand),
        run = d.r.L,
        i = TAXI.arrival(a, e, Math.min(450, run * 0.2), 135, stand);
      for (const [what, P] of [
        ['push', d.push],
        ['out', d.out],
        ['in', i.way],
      ]) {
        for (let k = 1; k < P.length; k++) {
          const gap = Math.hypot(P[k].x - P[k - 1].x, P[k].y - P[k - 1].y),
            bend = Math.abs(NAV.turn(P[k - 1].h, P[k].h));
          if (!(gap < 12)) bad.push(`${name} ${what}: a gap of ${gap}`);
          if (!(bend < 38)) bad.push(`${name} ${what}: a corner of ${bend.toFixed(0)}° at ${P[k].s.toFixed(0)} m`);
          if (bad.length > 30) break;
        }
        if (!(P[P.length - 1].v === 0)) bad.push(`${name} ${what}: does not stop`);
      }
      // the push ends where the way out begins, looking the same way
      const p = d.push[d.push.length - 1],
        q = d.out[0];
      if (Math.hypot(p.x - q.x, p.y - q.y) > 1 || Math.abs(NAV.turn(p.h, q.h)) > 3)
        bad.push(`${name}: pushed to another place`);
      // it looks along the runway at the end, on its middle
      const last = d.out[d.out.length - 1];
      if (Math.abs(NAV.turn(last.h, e.brg)) > 2)
        bad.push(`${name}: lined up on ${last.h.toFixed(0)}, not ${e.brg.toFixed(0)}`);
      if (Math.abs(d.r.uv(last.x, last.y)[1]) > 2) bad.push(`${name}: beside the middle line`);
      // no runway is gone on to but where it has stopped for it
      for (const [P, stops] of [
        [d.out, [...d.stops, { s: d.hold, run: d.r.w }]],
        [i.way.filter(w => w.s > i.clear), i.stops],
      ])
        for (const r of d.g.runs) {
          // (on its own runway it has been let on to all that crosses it)
          const on = P.find(
            w =>
              Math.abs(r.uv(w.x, w.y)[1]) < 25 &&
              r.uv(w.x, w.y)[0] > 0 &&
              r.uv(w.x, w.y)[0] < r.L &&
              (r === d.r || Math.abs(d.r.uv(w.x, w.y)[1]) > TAXI.HOLD || w.s < d.hold - 50)
          );
          if (!on) continue;
          crossed++;
          if (!stops.some(s => s.run === r.w && s.s <= on.s + 1)) bad.push(`${name}: over ${r.w.a.id} without leave`);
        }
      longest = Math.max(longest, last.s);
    }
  console.log(`${n} runway ends, the longest taxi ${(longest / 1000).toFixed(1)} km, ${crossed} runways crossed`);
  // (runways that cross one another leave a few odd corners)
  expect(bad.length, bad.slice(0, 25).join('\n')).toBeLessThanOrEqual(Math.ceil(n * 0.006));
});

/* a whole flight, watched every second */
function fly(from, to, seed) {
  const bad = [],
    f = FLIGHT.create({ at: from, ms: Date.UTC(2026, 5, 1) + seed * 7777777, seed, auto: false, wait: 1, quick: true }),
    why = f.go(to);
  if (why) return { why };
  const seen = [],
    most = { roll: 0, over: 0, low: 0, vs: 0, turn: 0 };
  let t = 0,
    level = 0;
  while (t < 20 * 3600) {
    f.step(1);
    t++;
    const { S, st } = f;
    if (seen[seen.length - 1] !== st.phase) seen.push(st.phase);
    for (const k of ['lat', 'lon', 'alt', 'tas', 'hdg', 'fuel', 'pitch', 'roll'])
      if (!Number.isFinite(st[k])) return { bad: [`${k} is ${st[k]} in ${st.phase}`], seen };
    most.roll = Math.max(most.roll, Math.abs(S.roll));
    most.over = Math.max(most.over, S.ias - S.vmo);
    if (S.alt < 9500 && st.phase !== 'TAKEOFF') most.low = Math.max(most.low, S.ias);
    most.vs = Math.max(most.vs, Math.abs(S.vs));
    if (['TAXI', 'TAXIIN', 'PUSH', 'LINEUP'].includes(st.phase)) most.turn = Math.max(most.turn, Math.abs(S.turn));
    level = Math.max(level, S.alt);
    if (st.phase === 'PARK' && !st.to) break;
  }
  const L = f.st.land,
    r = f.st.route,
    end = NAV.find(to).ends.find(e => e.id === r.arr),
    ord = 'PUSH TAXI HOLD LINEUP TAKEOFF CLIMB CRUISE DESCENT APPROACH FLARE ROLLOUT TAXIIN SHUTDOWN PARK';
  if (seen.join(' ') !== ord && seen.join(' ') !== ord.replace('CRUISE ', '')) bad.push('phases ' + seen.join(' '));
  if (!L) return { bad: [...bad, 'never landed'], seen };
  if (most.roll > 27) bad.push('bank ' + most.roll.toFixed(0));
  if (most.over > 6) bad.push('too fast by ' + most.over.toFixed(0));
  if (most.low > 285) bad.push('low at ' + most.low.toFixed(0));
  if (most.vs > 5200) bad.push('climb or sink ' + most.vs.toFixed(0));
  if (most.turn > 14) bad.push('turns on the ground ' + most.turn.toFixed(0) + '°/s');
  if (L.fpm < -480 || L.fpm > -40) bad.push('touched down at ' + L.fpm);
  if (L.u < 100 || L.u > Math.max(900, end.len * 0.3048 * 0.42))
    bad.push(`touched down ${L.u} m in, of ${(end.len * 0.3048).toFixed(0)}`);
  if (Math.abs(L.off) > 22) bad.push(`touched down ${L.off} m beside the middle`);
  if (f.st.lift > end.len && f.st.lift > NAV.find(from).ends.find(e => e.id === r.dep).len * 0.3048)
    bad.push('left the ground beyond the runway');
  if (f.st.fuel < 2500) bad.push('fuel left ' + f.st.fuel.toFixed(0));
  if (f.st.at !== to) bad.push('at ' + f.st.at);
  return { bad, t, L, nm: r.nm, level, fuel: f.st.fuel };
}

/* many flights are flown at once in several tests: each takes its own part of them */
for (const [name, lo, hi, n, parts] of [
  ['short', 70, 400, 24, 2],
  ['middling', 400, 1500, 16, 2],
  ['long', 1500, 5000, 5, 2],
])
  for (let part = 0; part < parts; part++)
    test(`flights from stand to stand, ${name} ${part + 1}/${parts}`, () => {
      const rnd = stream(SEED * 991 + lo * 7 + part * 13),
        A = NAV.airports.filter(a => a.sched),
        bad = [],
        down = [];
      let done = 0,
        hours = 0;
      while (done < n) {
        const a = A[Math.floor(rnd() * A.length)],
          b = A[Math.floor(rnd() * A.length)],
          d = NAV.dist(a.lat, a.lon, b.lat, b.lon);
        if (d < lo || d > hi) continue;
        done++;
        const r = fly(a.icao, b.icao, SEED * 100 + done + part * 1000);
        if (r.why) {
          bad.push(`${a.icao}-${b.icao}: ${r.why}`);
          continue;
        }
        for (const x of r.bad) bad.push(`${a.icao}-${b.icao} ${d.toFixed(0)} nm: ${x}`);
        if (r.L) down.push(r.L.fpm);
        if (d > 3000) console.log(`${a.icao}-${b.icao} ${r.nm.toFixed(0)} nm: ${(r.fuel / 1000).toFixed(1)} t left`);
        hours += (r.t || 0) / 3600;
      }
      down.sort((a, b) => a - b);
      console.log(
        `${name} ${part + 1}: ${n} flights, ${hours.toFixed(0)} hours; touched down at ${down[0]} … ${down[down.length - 1]} ft/min`
      );
      expect(bad, bad.join('\n')).toEqual([]);
    });

test('sent elsewhere on the way, straight to a point, to another runway: it lands there all the same', () => {
  const rnd = stream(SEED * 37),
    A = NAV.airports.filter(a => a.sched),
    bad = [],
    said = {};
  let n = 0;
  while (n < 26) {
    const a = A[Math.floor(rnd() * A.length)],
      b = A[Math.floor(rnd() * A.length)],
      d = NAV.dist(a.lat, a.lon, b.lat, b.lon);
    if (d < 250 || d > 1500) continue;
    n++;
    const f = FLIGHT.create({
      at: a.icao,
      ms: Date.UTC(2026, 8, 1) + n * 9e6,
      seed: n,
      auto: false,
      wait: 1,
      quick: true,
    });
    if (f.go(b.icao)) continue;
    const name = `${a.icao}-${b.icao}`,
      // when: from the push-back to late in the descent
      when = rnd() * 1.15;
    let t = 0,
      asked = 0,
      goal = b.icao;
    while (t < 20 * 3600) {
      f.step(1);
      t++;
      const st = f.st,
        done = st.to && st.route && f.S.ra > 0 ? 1 - st.togo / st.route.nm : st.phase === 'TAXI' ? 0 : -1;
      if (!asked && done >= Math.min(when, 0.92) - 0.02 && done >= 0) {
        asked = 1;
        const what = n % 3;
        let why;
        if (what === 0) {
          const c = NAV.nearAirports(st.lat, st.lon, 600)
              .map(([i]) => NAV.airports[i])
              .filter(c => c.sched && c.icao !== b.icao),
            to = c[Math.floor(rnd() * c.length)];
          why = f.go(to.icao);
          if (!why && !st.then) goal = to.icao;
          st.then = null;
        } else if (what === 1) {
          const L = f.legs();
          why = f.direct(L[Math.floor(L.length / 2)].i);
        } else {
          const e = b.ends.filter(e => e.len >= ROUTE.NEED && e.id !== st.route.arr)[0];
          why = e ? f.land(e.id) : 'none';
        }
        said[why || 'done'] = (said[why || 'done'] || 0) + 1;
      }
      if (Math.abs(f.S.roll) > 27.5) {
        bad.push(`${name}: bank ${f.S.roll}`);
        break;
      }
      if (!Number.isFinite(st.lat + st.alt + st.tas)) {
        bad.push(`${name}: lost`);
        break;
      }
      if (st.phase === 'PARK' && !st.to) break;
    }
    const L = f.st.land;
    if (f.st.at !== goal) bad.push(`${name}: at ${f.st.at}, not ${goal} (${f.st.phase})`);
    if (L && (L.fpm < -520 || L.u < 60 || L.u > 1500 || Math.abs(L.off) > 25))
      bad.push(`${name}: ${JSON.stringify(L)}`);
    if (f.st.fuel < 1500) bad.push(`${name}: ${f.st.fuel.toFixed(0)} kg left`);
  }
  console.log('asked in the air: ' + JSON.stringify(said));
  expect(bad, bad.join('\n')).toEqual([]);
  expect(said.done).toBeGreaterThan(8);
});

test('a destination given too late for this flight is the next one', () => {
  const f = FLIGHT.create({ at: 'UAAA', ms: 1e12, seed: 5, auto: false, wait: 1, quick: true });
  f.go('UACC');
  for (let i = 0; i < 20000 && f.st.phase !== 'APPROACH'; i++) f.step(1);
  expect(f.go('UATE')).toBe('');
  expect([f.st.to, f.st.then]).toEqual(['UACC', 'UATE']);
  for (let i = 0; i < 4000 && f.st.to !== 'UATE'; i++) f.step(1);
  expect([f.st.at, f.st.to, f.st.then]).toEqual(['UACC', 'UATE', null]);
});

test('the next flight is queued on the way, after one that ended elsewhere too', () => {
  for (const ill of [false, true]) {
    const f = FLIGHT.create({
      at: 'EGLL',
      ms: 1e12,
      seed: 5,
      auto: false,
      wait: 1,
      quick: true,
      often: ill ? 'often' : 'never',
    });
    f.go('LEMD');
    f.st.fate = ill ? [{ k: 'CLOSED', x: 0.5, i: 0, sec: 1 }] : [];
    for (let i = 0; i < 20000 && f.st.phase !== 'CRUISE'; i++) f.step(1);
    expect(f.queue('XXXX')).toBe('NOT IN DATA BASE');
    expect(f.queue('LEMD')).toBe('THIS FLIGHT GOES THERE');
    expect(f.queue('LEPA')).toBe('');
    expect([f.st.to, f.st.then, f.st.phase]).toEqual(['LEMD', 'LEPA', 'CRUISE']);
    const been = [];
    for (let i = 0; i < 90000 && been.at(-1) !== 'LEPA'; i++) {
      f.step(1);
      if (f.st.phase === 'PARK' && f.st.at !== been.at(-1) && f.st.at !== 'EGLL') {
        been.push(f.st.at);
        f.st.often = 'never';
      }
    }
    expect(been.slice(-2)).toEqual(['LEMD', 'LEPA']);
    expect(been.length).toBe(ill ? 3 : 2);
    expect(f.st.then).toBe(null);
  }
});

test('what is kept is enough to fly on from: the same flight comes of it', () => {
  const a = FLIGHT.create({ at: 'UAAA', ms: 1e12, seed: 5, auto: false, wait: 1, quick: true });
  expect(a.go('UACC')).toBe('');
  // on the ground, in the air, at the other end
  let n = 0;
  for (const sec of [100, 300, 1200, 2500, 1200, 500]) {
    for (let i = 0; i < sec; i++) a.step(1);
    const b = FLIGHT.create({ st: JSON.parse(JSON.stringify(a.st)) });
    const c = FLIGHT.create({ st: JSON.parse(JSON.stringify(a.st)) });
    for (let i = 0; i < 60; i++) {
      b.step(1);
      c.step(1);
    }
    expect(b.st).toEqual(c.st);
    const keep = JSON.parse(JSON.stringify(a.st)),
      d = FLIGHT.create({ st: keep });
    for (let i = 0; i < 60; i++) {
      a.step(1);
      d.step(1);
    }
    expect(d.st.phase).toBe(a.st.phase);
    expect(NAV.dist(d.st.lat, d.st.lon, a.st.lat, a.st.lon)).toBeLessThan(0.2);
    expect(Math.abs(d.st.alt - a.st.alt)).toBeLessThan(120);
    n++;
  }
  expect(n).toBe(6);
});

test('a destination it cannot fly to is refused, with the reason', () => {
  const f = FLIGHT.create({ at: 'UAAA', ms: 1e12, auto: false });
  expect(f.go('ZZZZ')).toBe('NOT IN DATA BASE');
  expect(f.go('UAAA')).toBe('ALREADY THERE');
  expect(f.go('SCEL')).toBe('BEYOND RANGE');
  expect(f.go('NQZ')).toBe('');
  expect(f.go('UACC')).toBe('ALREADY GOING THERE');
  expect(f.direct(3)).toBe('ONLY IN FLIGHT');
  expect(f.land('99')).toBe('NOT IN DATA BASE');
});

test('how long it still takes is told with the winds of the whole way', () => {
  const rnd = stream(SEED * 613 + 5),
    A = NAV.airports.filter(a => a.sched),
    off = [];
  while (off.length < 6) {
    const a = A[Math.floor(rnd() * A.length)],
      b = A[Math.floor(rnd() * A.length)],
      d = NAV.dist(a.lat, a.lon, b.lat, b.lon);
    if (d < 1200 || d > 3500) continue;
    const f = FLIGHT.create({
      at: a.icao,
      ms: 1.79e12 + off.length * 9e9,
      seed: SEED * 10 + off.length,
      auto: false,
      wait: 1,
      quick: true,
    });
    if (f.go(b.icao)) continue;
    let eta = 0;
    for (let t = 0; t < 60000 && f.st.phase !== 'ROLLOUT'; t++) {
      f.step(1);
      if (!eta && f.st.phase === 'CRUISE') eta = f.legs().pop().ms;
    }
    off.push([`${a.icao}-${b.icao}`, (eta - f.st.ms) / 60e3]);
  }
  console.log(off.map(([k, m]) => `${k} ${m.toFixed(1)}`).join(', ') + ' minutes');
  for (const [k, m] of off) expect(Math.abs(m), k).toBeLessThan(9);
  const all = off.map(([, m]) => Math.abs(m)).sort((x, y) => x - y);
  expect(all[3]).toBeLessThan(3);
});

test('great ways and small: in real time from the first mile to the last, it lands in time and with fuel left', () => {
  const bad = [],
    sum = {};
  for (const [a, b] of [
    ['UAAA', 'UACC'],
    ['EGLL', 'KJFK'],
    ['EDDF', 'VABB'],
    ['KLAX', 'KJFK'],
    ['SBGR', 'EDDF'],
    ['LSGG', 'LIMC'],
    ['NZAA', 'SCEL'],
  ]) {
    const f = FLIGHT.create({ at: a, ms: 1.79e12, seed: 4, auto: false, wait: 1, quick: true }),
      name = `${a}-${b}`,
      why = f.go(b);
    if (why) {
      bad.push(name + ' ' + why);
      continue;
    }
    const had = f.st.fuel;
    let t = 0,
      air = 0,
      eta = 0,
      off = 0,
      roll = 0,
      jump = 0,
      was = null;
    for (; t < 90000 && !(f.st.phase === 'PARK' && !f.st.to); t++) {
      f.step(1);
      const { st, S } = f;
      if (S.ra > 0) air++;
      // (told in the climb, how near was it)
      if (!eta && st.phase === 'CLIMB' && S.alt > 9000) eta = f.legs().pop().ms;
      if (!off && st.phase === 'ROLLOUT') off = (st.ms - eta) / 60e3;
      roll = Math.max(roll, Math.abs(S.roll));
      if (was !== null && st.phase === 'CRUISE') jump = Math.max(jump, Math.abs(NAV.turn(was, st.hdg)));
      was = st.hdg;
      if ((st.k || 1) !== 1) bad.push(`${name}: hurried ${st.k}`);
      if (st.phase === 'CRUISE' && st.t > 200 && Math.abs(st.xtk) > 12) bad.push(`${name}: ${st.xtk.toFixed(0)} off`);
      if (!Number.isFinite(st.lat + S.ias + st.fuel)) {
        bad.push(name + ' lost');
        break;
      }
    }
    const L = f.st.land;
    (sum[a + '-' + b] = sum[a + '-' + b] || []).push(
      `${Math.floor(air / 3600)}:${String(Math.floor((air % 3600) / 60)).padStart(2, '0')} ${((had - f.st.fuel) / 1000).toFixed(0)} t eta ${off.toFixed(1)}`
    );
    if (f.st.at !== b) bad.push(`${name} at ${f.st.at} ${f.st.phase}`);
    if (!L || L.fpm < -480 || Math.abs(L.off) > 22) bad.push(name + ' ' + JSON.stringify(L));
    if (roll > 27.5) bad.push(`${name} bank ${roll}`);
    if (jump > 4) bad.push(`${name} turns ${jump.toFixed(1)}° in a second`);
    if (f.st.fuel < 4000) bad.push(`${name} ${f.st.fuel.toFixed(0)} kg`);
    if (f.st.ms - 1.79e12 - t * 1000 > 1500) bad.push(name + ': the clock ran away');
    if (Math.abs(off) > 3 + (air / 3600) * 0.4) bad.push(`${name}: told ${off.toFixed(0)} min wrong`);
  }
  for (const k in sum) console.log(k + ': ' + sum[k].join(' | '));
  expect(bad, bad.join('\n')).toEqual([]);
});
