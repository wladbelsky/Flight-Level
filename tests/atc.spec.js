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
    expect(text.filter(t => /undefined|NaN|null|  |(MAINTAIN|CLIMB|DESCEND)$/.test(t))).toEqual([]);
    // (what is said has no colon; a written report may)
    expect(L.filter(l => !(l.who === 'note' ? /^[A-Z0-9 .,:'\-]+$/ : /^[A-Z0-9 .,'\-]+$/).test(l.text))).toEqual([]);
    // a voice frequency is one of the air band; far out over the sea it is short wave
    for (const l of L.filter(l => l.who === 'head')) {
      const [, mhz, hf] = /([\d.]+)( HF)?$/.exec(l.text);
      expect(+mhz, l.text).toBeGreaterThanOrEqual(hf ? 5 : 118);
      expect(+mhz, l.text).toBeLessThan(137);
    }
  });

/* a sector further on the level is always said, whichever way it is going (the user, 2026-12-27: "RADAR CONTACT, MAINTAIN" and no more) */
test('the next control says which level to hold, to climb or to descend to', () => {
  const next = o => {
    const f = FLIGHT.create({ at: 'EGLL', ms: Date.UTC(2026, 11, 24, 6), seed: 3, auto: false, wait: 1, quick: true }),
      w = ATC.create({ call: 'TANGENT 417' });
    expect(f.go('LIRF')).toBe('');
    for (let t = 0; t < 9000 && !(f.st.phase === 'CRUISE' && f.st.t > 60); t++) f.step(1);
    f.events.length = 0;
    const st = { ...f.st, phase: o.phase || 'CRUISE', ap: o.ap || null, route: { ...f.st.route, level: 350 } };
    const L = w.tick({ st, S: { ...f.S, alt: o.alt } });
    // (what waits its turn is said a little later)
    st.ms += 60e3;
    L.push(...w.tick({ st, S: { ...f.S, alt: o.alt } }));
    return L.map(l => l.text).filter(t => /FL|FEET/.test(t));
  };
  const vert = alt => ({ hdg: null, spd: null, vert: 'flch', alt });
  for (const [o, hello, say] of [
    [{ alt: 35010 }, 'FL 350', 'MAINTAIN FL 350'],
    [{ alt: 34100, phase: 'CLIMB' }, 'FL 341', 'MAINTAIN FL 350'],
    [{ alt: 21000, phase: 'CLIMB' }, 'CLIMBING FL 240', 'CLIMB FL 350'],
    [{ alt: 28000, phase: 'DESCENT' }, 'FL 280', 'DESCEND FL 100'],
    // (no cabin air: the level has been taken down)
    [{ alt: 39000 }, 'FL 390', 'DESCEND FL 350'],
    [{ alt: 35000, ap: vert(29000) }, 'FL 350', 'DESCEND FL 290'],
    [{ alt: 29000, ap: vert(29000) }, 'FL 290', 'MAINTAIN FL 290'],
    [{ alt: 29000, ap: vert(37000) }, 'CLIMBING FL 370', 'CLIMB FL 370'],
  ]) {
    const [a, b, c] = next(o);
    expect([a.split(', ').at(-1), b, c], JSON.stringify(o)).toEqual([
      hello,
      `TANGENT 417, RADAR CONTACT, ${say}`,
      `${say}, 417`,
    ]);
  }
});

test('the tower’s frequency is the airport’s own', () => {
  const L = listen('UAAA', 'UACC').map(l => l.text);
  expect(L).toContain('ALMATY TOWER ' + NAV.find('UAAA').freq.T.toFixed(3));
});

test('a line of the log as it is spoken', () => {
  for (const [line, said] of [
    [
      'TANGENT 417, TAXI TO HOLDING POINT C6 RWY 27R VIA B N C',
      'tangent four one seven, taxi to holding point charlie six runway two seven right via bravo november charlie',
    ],
    [
      'ST. PETERSBURG GROUND, TANGENT 417, RUNWAY VACATED A5',
      'saint petersburg ground, tangent four one seven, runway vacated alpha five',
    ],
    [
      'TANGENT 417, CONTACT PARIS CONTROL 134.575',
      'tangent four one seven, contact paris control one three four decimal five seven five',
    ],
    ['121.700, 417', 'one two one decimal seven, four one seven'],
    ['CLIMB FL 350, 417', 'climb flight level three five zero, four one seven'],
    ['DESCEND TO 3000 FEET, QNH 1019', 'descend to three thousand feet, Q N H one zero one niner'],
    ['GO AROUND, I SAY AGAIN, GO AROUND', 'go around, i say again, go around'],
    ['INFORMATION ALFA, FACING EAST', 'information alpha, facing east'],
    [
      "TRAFFIC 3 O'CLOCK, SAME DIRECTION, CONTACT SYLT TOWER",
      "traffic three o'clock, same direction, contact sylt tower",
    ],
    ['REROUTE TO UACC, SQUAWK 4513', 'reroute to uniform alpha charlie charlie, squawk four five one three'],
  ])
    expect(ATC.aloud(line)).toBe(said);
  // the callsign: three letters by their names and three figures, whatever it is
  for (const [call, line, said] of [
    [
      'TANGENT 417',
      'TANGENT 417, CLIMB FL 350',
      'tango alpha november four one seven, climb flight level three five zero',
    ],
    ['TANGENT 417', 'CLEARED TO LAND 23R, 417', 'cleared to land two three right, four one seven'],
    [
      'TANGENT 417',
      'ST. PETERSBURG TOWER, TANGENT 417, ESTABLISHED ILS 10R',
      'saint petersburg tower, tango alpha november four one seven, established I L S one zero right',
    ],
    ['KLM 1023', 'KLM 1023, SQUAWK 1023', 'kilo lima mike one zero two, squawk one zero two three'],
    ['BLUE BIRD', 'ROGER, BIRD', 'roger, bravo lima uniform'],
    ['77', '77, WIND 230', 'seven seven, wind two three zero'],
  ])
    expect(ATC.aloud(line, call), line).toBe(said);
  // all that is said on a flight can be said: nothing but letters and a few signs, no word spelt for want of small ones
  for (const l of listen('UAAA', 'UACC').filter(l => l.who === 'atc' || l.who === 'us'))
    expect(ATC.aloud(l.text), l.text).toMatch(/^[a-zILSQNHVORF ,.'?!-]+$/);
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
