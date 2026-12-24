// The other aeroplanes (js/traffic.js): who is there, how they move, what the controllers say to them
const { test, expect } = require('./support/harness');
const load = require('./support/pure');

const P = () => load('data/nav', 'navdb', 'route', 'air', 'plane', 'taxi', 'flight', 'traffic', 'atc');
const NOON = Date.UTC(2026, 11, 24, 12),
  AIR = { alt: 35000, air: true, level: 350 };

test('many over Europe, hardly any over the ocean, fewer by night; whoever asks sees the same ones', () => {
  const { TRAFFIC } = P(),
    n = (lat, lon, ms = NOON) => TRAFFIC.create().near(lat, lon, ms, AIR).length;
  expect(n(51.47, -0.45)).toBeGreaterThan(15);
  expect(n(50.03, 8.57)).toBeGreaterThan(12);
  expect(n(52, -35)).toBeLessThan(4);
  expect(n(-20, -140)).toBeLessThan(4);
  let day = 0,
    night = 0;
  for (let k = 0; k < 8; k++) {
    day += n(50.03, 8.57, NOON + k * 9e5);
    night += n(50.03, 8.57, NOON + 12 * 36e5 + k * 9e5);
  }
  expect(night).toBeLessThan(day * 0.8);
  const ask = () => JSON.stringify(TRAFFIC.create().near(50.03, 8.57, NOON, AIR));
  expect(ask()).toBe(ask());
});

test('they fly smoothly, at levels of their own, on the right side for their course, and keep clear of us', () => {
  const { TRAFFIC, NAV } = P(),
    W = TRAFFIC.create(),
    was = new Map();
  let fast = 0,
    near = 99,
    wrong = 0,
    seen = 0;
  for (let s = 0; s < 1800; s += 2) {
    const L = W.near(48 + s * 0.0015, 2 + s * 0.002, NOON + s * 1000, AIR);
    for (const t of L) {
      const w = was.get(t.id);
      if (w && t.kind === 'over') fast = Math.max(fast, NAV.dist(w[0], w[1], t.lat, t.lon) * 1800);
      was.set(t.id, [t.lat, t.lon]);
      if (Math.abs(t.alt - AIR.alt) < 850) near = Math.min(near, t.nm);
      if (t.kind === 'over') {
        seen++;
        if (t.alt === 35000) wrong++;
      }
    }
  }
  expect(seen).toBeGreaterThan(1000);
  // (round a corner of an airway it is a little less than its speed, never a jump)
  expect(fast).toBeLessThan(470);
  expect(near).toBeGreaterThanOrEqual(2.6);
  expect(wrong).toBe(0);
});

test('at an airport they land on the runway in use, one after another, and leave the runway to us in time', () => {
  const { TRAFFIC, NAV } = P(),
    a = NAV.find('EGLL'),
    e = a.ends.find(e => e.id === '27R'),
    W = TRAFFIC.create(),
    ours = NOON + 30 * 6e4,
    ends = [{ icao: 'EGLL', rwy: '27R', at: ours }],
    down = new Set();
  let off = 0,
    busy = 0;
  for (let s = 0; s < 3600; s += 5) {
    const ms = NOON + s * 1000;
    for (const t of W.near(a.lat, a.lon, ms, { alt: 0, air: false, ends })) {
      if (t.apt !== 'EGLL') continue;
      expect(t.rwy).toBe('27R');
      if (t.kind === 'arr' && t.left > 0.1 && t.left < 2) {
        // on the glide path: beside the line, over the ground
        off = Math.max(off, Math.abs(NAV.offWay(t.lat, t.lon, e.lat, e.lon, e.other.lat, e.other.lon)[0]));
        expect(t.alt - a.elev).toBeLessThan(1700);
      }
      if (t.kind === 'arr' && Math.abs(t.left) < 0.1) down.add(t.id);
      if (Math.abs(ms - ours) < 60e3 && t.kind === 'arr' && Math.abs(t.left) < 1) busy++;
    }
  }
  expect(off).toBeLessThan(0.2);
  expect(down.size).toBeGreaterThan(7);
  expect(busy).toBe(0);
});

test('a flight heard: the others are spoken to as they fly, our own words are never cut into', () => {
  const { TRAFFIC, NAV, FLIGHT, ATC } = P(),
    f = FLIGHT.create({ at: 'EGLL', ms: NOON, seed: 3, wait: 0, often: 'never', pack: 1 }),
    atc = ATC.create({ call: 'TANGENT 417' }),
    W = TRAFFIC.create(),
    lines = [];
  f.st.auto = false;
  f.go('LFPG');
  for (let i = 0; i < 9000 && !(f.st.phase === 'PARK' && !f.st.to); i++) {
    f.step(1);
    const r = f.st.to ? f.st.route : null,
      list = W.near(f.st.lat, f.st.lon, f.st.ms, {
        alt: f.S.alt,
        air: f.S.ra > 0,
        level: r ? r.level : 0,
        ends: r
          ? [
              { icao: r.from, rwy: r.dep },
              { icao: r.to, rwy: r.arr },
            ]
          : [],
      });
    for (const e of f.events.splice(0)) atc.hear(e, f);
    const q = atc.st.q.length;
    atc.others(f, list);
    // (only while nobody of ours has anything to say)
    if (q) expect(atc.st.q.length).toBe(q);
    lines.push(...atc.tick(f));
  }
  const oth = lines.filter(l => l.who === 'oth'),
    otr = lines.filter(l => l.who === 'otr');
  expect(oth.length).toBeGreaterThan(12);
  expect(otr.length).toBe(oth.length);
  for (const l of oth) expect(l.text).toMatch(/^[A-Z]+ \d{3}, [A-Z0-9 .,/'-]+$/);
  // each is answered by the one spoken to, at once
  lines.forEach((l, i) => {
    if (l.who === 'oth') expect(lines[i + 1].text.endsWith(', ' + /\d{3}/.exec(l.text)[0])).toBe(true);
  });
  // our own talk is all there
  for (const t of ['CLEARED TO LAND', 'CLEARED FOR TAKE-OFF'])
    expect(
      lines.some(l => l.who === 'atc' && l.text.startsWith('TANGENT 417') && l.text.includes(t)),
      t
    ).toBe(true);
  for (const l of lines.filter(l => /O'CLOCK/.test(l.text)))
    expect(l.text).toMatch(/^TANGENT 417, TRAFFIC (1[0-2]|[1-3]|9) O'CLOCK, \d MILES, .+, \d000 FEET (ABOVE|BELOW)$/);
  // all of it can be said aloud
  for (const l of [...oth, ...otr]) expect(ATC.aloud(l.text), l.text).toMatch(/^[a-zILSQNHVORF ,.'?!-]+$/);
});

test('on the map with its button, on the page a setting: none, the map alone, the radio too', async ({ wp }) => {
  await wp.boot({ query: 'from=EGLL&to=LIRF&seed=3&ahead=1500' });
  const r = await wp.eval(() => {
    const out = {},
      ink = () => {
        ND.draw(FLY.S, DESK);
        const d = ND.g.getImageData(0, 150, ND.W, ND.H - 150).data;
        let n = 0;
        for (let i = 0; i < d.length; i += 4) if (d[i] > 200 && d[i + 1] > 200 && d[i + 2] > 200) n++;
        return n;
      };
    DESK.ndRange = 3;
    DESK.ndSet = DESK.band;
    __t.sim(3);
    while (ND.job) ND.work(1e9);
    out.n = TFC.list.length;
    const on = ink();
    HAND.press('ndTFC');
    out.less = ink() < on;
    HAND.press('ndTFC');
    out.again = ink() === on;
    DESK.press('fnSETUP');
    for (let i = 0; i < 3; i++) DESK.press('fnNEXT');
    __t.sim(0.2);
    const says = () => PAGES.ALL.SETUP.show().rows[0].l;
    out.says = [says()];
    for (let i = 0; i < 2; i++) {
      DESK.press('lskL1');
      __t.sim(1.2);
      out.says.push(says());
      if (CFG.traffic === 'none') out.none = TFC.list.length;
    }
    return out;
  });
  expect(r.n).toBeGreaterThan(3);
  expect(r).toMatchObject({ less: true, again: true, none: 0, says: ['<MAP AND RADIO', '<NONE', '<ON THE MAP'] });
});
