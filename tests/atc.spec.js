// What the controllers say: in order, complete, with real frequencies, on flights all over the world. In Node, no page
const { test, expect } = require('@playwright/test');
const load = require('./support/pure');
const { NAV, FLIGHT, ATC } = load('data/nav', 'navdb', 'route', 'air', 'plane', 'taxi', 'flight', 'atc');

function listen(from, to, seed = 3) {
  const f = FLIGHT.create({ at: from, ms: Date.UTC(2026, 11, 24, 6), seed, auto: false, wait: 1, quick: true }),
    w = ATC.create({ call: 'TANGENT 417' }),
    out = [];
  expect(f.go(to)).toBe('');
  for (let t = 0; t < 18 * 3600; t++) {
    f.step(1);
    for (const e of f.events.splice(0)) w.hear(e, f);
    out.push(...w.tick(f));
    if (f.st.phase === 'PARK' && !f.st.to) break;
  }
  return out;
}

for (const [from, to] of [
  ['UAAA', 'UACC'],
  ['EGLL', 'KJFK'],
  ['LSGG', 'LIMC'],
  ['RJTT', 'YSSY'],
  ['SBGR', 'SCEL'],
])
  test(`${from} – ${to}: every clearance is given, in its order`, () => {
    const L = listen(from, to),
      text = L.map(l => l.text),
      r = l => text.findIndex(t => l.test(t));
    const order = [
      /CLEARED TO .* SQUAWK [0-7]{4}/,
      /PUSH AND START APPROVED/,
      /TAXI TO HOLDING POINT \w+ RWY \d\d\w?/,
      /CONTACT .* TOWER/,
      /LINE UP AND WAIT/,
      /CLEARED FOR TAKE-OFF/,
      /V1, ROTATE/,
      /IDENTIFIED, CLIMB/,
      /RADAR CONTACT/,
      /LEVEL AT FL/,
      /EXPECT ILS RWY/,
      /CLEARED ILS APPROACH/,
      /CLEARED TO LAND/,
      /TOUCHDOWN -\d+ FPM/,
      /TAXI TO STAND/,
      /WELCOME TO/,
      // (a hop is over before the area control has it)
    ]
      .filter(l => from !== 'LSGG' || !/RADAR CONTACT/.test(l.source))
      .map(r);
    expect(
      order.every(i => i >= 0),
      JSON.stringify(order)
    ).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    // nobody speaks before the last has done, no word is missing
    for (let i = 1; i < L.length; i++) expect(L[i].ms).toBeGreaterThan(L[i - 1].ms);
    expect(text.filter(t => /undefined|NaN|null|  /.test(t))).toEqual([]);
    // (what is said has no colon; a written report may)
    expect(L.filter(l => !(l.who === 'note' ? /^[A-Z0-9 .,:'\-]+$/ : /^[A-Z0-9 .,'\-]+$/).test(l.text))).toEqual([]);
    // a voice frequency is one of the air band; far out over the sea it is short wave
    for (const l of L.filter(l => l.who === 'head')) {
      const [, mhz, hf] = /([\d.]+)( HF)?$/.exec(l.text);
      expect(+mhz, l.text).toBeGreaterThanOrEqual(hf ? 5 : 118);
      expect(+mhz, l.text).toBeLessThan(137);
    }
  });

test('the tower’s frequency is the airport’s own', () => {
  const L = listen('UAAA', 'UACC').map(l => l.text);
  expect(L).toContain('ALMATY TOWER ' + NAV.find('UAAA').freq.T.toFixed(3));
});

test('cities are called by plain names, whole', () => {
  expect(ATC.city(NAV.find('EDDF'))).toBe('FRANKFURT');
  expect(ATC.city(NAV.find('KJFK'))).toBe('NEW YORK');
  // (whole names: these were cut in the middle once)
  for (const [k, name] of [
    ['ULLI', 'ST. PETERSBURG'],
    ['KFLL', 'FORT LAUDERDALE'],
    ['SBGL', 'RIO DE JANEIRO'],
    ['LEPA', 'PALMA DE MALLORCA'],
    ['KSLC', 'SALT LAKE CITY'],
    ['UWGG', 'NIZHNY NOVGOROD'],
    ['VVTS', 'HO CHI MINH CITY'],
    ['EGNT', 'NEWCASTLE'],
    ['KDFW', 'DALLAS-FORT WORTH'],
    ['LFRN', 'SAINT-JACQUES'],
    ['BIEG', 'EGILSSTADIR'],
  ])
    expect(ATC.city(NAV.find(k)), k).toBe(name);
  // nothing ends in a word that wants another after it
  const torn = NAV.airports
    .map(a => ATC.city(a))
    .filter(c => /( |^)(ST\.?|SAINT|SAN|SANTA|SAO|LA|LE|EL|AL|DE|DEL|DA|DO|DOS|FORT|PORT|NEW|AIR|BASE)$/.test(c));
  expect(torn.filter(c => !/^VIEUX FORT$/.test(c))).toEqual([]);
  const odd = NAV.airports.filter(a => !/^[A-Z0-9.' -]{2,16}$/.test(ATC.city(a)));
  // (a handful of long single words)
  expect(odd.map(a => ATC.city(a)).filter(c => c.length > 24 || c.length < 2)).toEqual([]);
});
