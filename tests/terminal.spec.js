// The terminal: its pages and keys; the flight kept, and flown on while nobody looks
const { test, expect } = require('./support/harness');

const press = (wp, ...ids) =>
  wp.eval(ids => {
    for (const id of ids) DESK.press(id);
  }, ids);
const page = wp =>
  wp.eval(() => {
    const p = PAGES.ALL[DESK.page].show();
    return {
      title: p.title,
      n: p.n,
      rows: p.rows.map(r => (p.plain ? r[0] : [r.l, r.r].filter(Boolean).join(' | '))),
      note: DESK.note,
      ask: DESK.pend && DESK.pend.say,
    };
  });

test('every page opens, on the stand without a route and in flight; no line is wider than the screen', async ({
  wp,
}) => {
  await wp.boot({ query: 'from=UAAA' });
  const all = () =>
    wp.eval(() => {
      const out = [];
      for (const k in PAGES.ALL) {
        DESK.press('fn' + k);
        for (let leaf = 0; leaf < 30; leaf++) {
          const p = PAGES.ALL[k].show();
          DESK.cduDirty = true;
          __t.sim(0.05);
          const long = p.rows.filter(r => (p.plain ? r[0].length : (r.l || '').length + (r.r || '').length) > CDU.COLS);
          if (long.length) out.push(k + ': ' + JSON.stringify(long));
          if (/undefined|NaN/.test(JSON.stringify(p.rows))) out.push(k + ': ' + JSON.stringify(p.rows));
          if (DESK.leaf >= p.n - 1) break;
          DESK.leaf++;
        }
      }
      return out;
    });
  expect(await all()).toEqual([]);
  await wp.eval(() => {
    FLY.go('EGLL');
    for (let i = 0; i < 4000; i++) {
      FLY.step(1);
      LOG.take();
    }
  });
  expect(await all()).toEqual([]);
});

test('LEGS: a point chosen, EXEC, and it flies straight there', async ({ wp }) => {
  await wp.boot({ query: 'from=UAAA&to=UACC&seed=3&ahead=2000' });
  await press(wp, 'fnLEGS');
  const want = (await page(wp)).rows[2].split(' | ')[0];
  await press(wp, 'lskL3');
  expect((await page(wp)).ask).toBe('DIRECT TO ' + want);
  // CLR forgets it
  await press(wp, 'kCLR', 'EXEC');
  expect(await wp.eval(() => FLY.st.route.mid)).toBeFalsy();
  await press(wp, 'lskR3', 'EXEC');
  expect(await wp.eval(() => [FLY.st.route.pts[0].name, FLY.st.route.pts[1].name, DESK.page])).toEqual([
    'PPOS',
    want,
    'LOG',
  ]);
});

test('the arrival’s runway is chosen on its page', async ({ wp }) => {
  await wp.boot({ query: 'from=UAAA&to=UACC&seed=3&ahead=2000' });
  await press(wp, 'fnDEPARR');
  const was = await wp.eval(() => FLY.st.route.arr),
    p = await page(wp),
    i = p.rows.findIndex(r => !r.includes('<SEL>'));
  await press(wp, 'lskL' + (i + 1), 'EXEC');
  const now = await wp.eval(() => FLY.st.route.arr);
  expect(now).not.toBe(was);
  expect(p.rows[i]).toContain('ILS ' + now);
});

test('the log is paged backwards, the newest first', async ({ wp }) => {
  await wp.boot({ query: 'from=UAAA&to=UACC&seed=3&ahead=2000' });
  const new1 = (await page(wp)).rows;
  await press(wp, 'fnPREV');
  const old = (await page(wp)).rows;
  expect(old).not.toEqual(new1);
  await press(wp, 'fnPREV', 'fnPREV', 'fnPREV', 'fnPREV', 'fnPREV', 'fnPREV', 'fnPREV', 'fnPREV');
  // (the tanks are filled first)
  expect((await page(wp)).rows[0]).toMatch(/FUELLING TO/);
});

test('SETUP’s settings are the panel’s; with the switch in Wallpaper Engine on they are its own, and SETUP only shows them', async ({
  wp,
  page: p,
}) => {
  const again = async () => {
      await p.reload();
      await p.waitForFunction(() => typeof shadersReady !== 'undefined' && shadersReady, null, { timeout: 120000 });
    },
    // (it sends all of them at every start, seen or not)
    all = o =>
      wp.eval(
        o => __t.props({ here: false, weather: 'stormy', autonext: true, units: 'm', bottom: 40, ...o }),
        o || {}
      ),
    is = () => wp.eval(() => [WEATHER.mood, DESK.autoNext, CFG.metric, CFG.bottom]);
  await wp.boot({ we: true });
  await all();
  // hidden there, they do not count; what only it has does
  expect(await is()).toEqual(['climate', true, false, 40]);
  await press(wp, 'fnSETUP', 'lskL2', 'fnNEXT', 'lskL1');
  expect(await is()).toEqual(['calm', false, false, 40]);
  await again();
  expect(await is()).toEqual(['calm', false, false, 40]);
  await all();
  expect(await is()).toEqual(['calm', false, false, 40]);
  // the switch on: its own at once, and SETUP cannot change them
  await wp.eval(() => __t.props({ here: true }));
  expect(await is()).toEqual(['stormy', true, true, 40]);
  await wp.eval(() => __t.props({ weather: 'climate' }));
  await press(wp, 'fnSETUP', 'lskL2');
  let s = await page(wp);
  expect([s.note, s.rows[1], (await is())[0]]).toEqual(['SET IN WALLPAPER ENGINE', ' SEASONAL', 'climate']);
  await press(wp, 'fnAUTONEXT');
  expect((await is())[1]).toBe(true);
  // (what only the panel has can still be set there)
  await press(wp, 'fnNEXT', 'fnNEXT', 'lskL2');
  expect(await wp.eval(() => DESK.baroBy)).toBe('hand');
  await again();
  expect(await is()).toEqual(['climate', true, true, 40]);
  // off again: the panel's as they were
  await wp.eval(() => __t.props({ here: false }));
  expect(await is()).toEqual(['calm', false, false, 40]);
});

test('the flight is kept, and flown on for the time it was closed', async ({ wp, page: p }) => {
  await wp.boot({ query: 'seed=3' });
  const again = async () => {
    await p.reload();
    await p.waitForFunction(() => typeof shadersReady !== 'undefined' && shadersReady, null, { timeout: 120000 });
  };
  const at = () =>
    wp.eval(() => ({
      phase: FLY.st.phase,
      trip: FLY.st.trip,
      to: FLY.st.to,
      at: FLY.st.at,
      ms: FLY.st.ms,
      now: Date.now(),
      lines: LOG.lines.length,
      seen: FLY.st.seen.length,
    }));
  await wp.eval(() => {
    FLY.go('UACC');
    for (let i = 0; i < 1800; i++) {
      FLY.step(1);
      LOG.take();
    }
    __t.clock(1800e3);
    SAVE.put();
  });
  const a = await at();
  await again();
  const b = await at();
  expect([b.phase, b.trip, b.to]).toEqual([a.phase, a.trip, 'UACC']);
  expect(b.lines).toBeGreaterThanOrEqual(a.lines - 1);
  // two hours on: it has landed, and as it chooses for itself it has gone on
  await wp.eval(() => {
    SAVE.put();
    __t.clock(2 * 3600e3);
    // (leaving the page keeps it once more, with the clock as it is: the time away is counted from the last look)
    SAVE.off = true;
  });
  await again();
  const c = await at();
  expect(c.seen).toBeGreaterThan(0);
  expect(c.trip).toBeGreaterThan(a.trip);
  expect(Math.abs(c.ms - c.now)).toBeLessThan(60e3);
  // three days: no more than eight hours of them are flown, the clock is right
  await wp.eval(() => {
    SAVE.put();
    __t.clock(72 * 3600e3);
    SAVE.off = true;
  });
  await again();
  const d = await at();
  expect(Math.abs(d.ms - d.now)).toBeLessThan(60e3);
  expect(d.trip - c.trip).toBeLessThan(9);
});

test('what was kept and is broken is left alone: a new flight begins', async ({ wp, page: p }) => {
  await wp.boot();
  for (const bad of [
    '{"v":1,"st":{"at":"UAAA","lat":1,"lon":2,"fuel":3,"phase":"NOWHERE"}}',
    '{"v":1}',
    '[]',
    '7',
    '{"v":1,"st":{"at":"XXXX"}}',
  ]) {
    await wp.eval(bad => {
      SAVE.off = true;
      localStorage.setItem('flightlevel.flight', bad);
    }, bad);
    await p.reload();
    await p.waitForFunction(() => typeof shadersReady !== 'undefined' && shadersReady, null, { timeout: 120000 });
    expect(await wp.eval(() => FLY.st.phase)).toBe('PARK');
  }
});

test('a clock that ran ahead is set right on the stand, and the controllers still answer', async ({ wp }) => {
  await wp.boot({ query: 'seed=3' });
  const r = await wp.eval(() => {
    const ahead = 9 * 3600e3;
    FLY.st.ms += ahead;
    FLY.st.wait = 30;
    __t.sim(0.2);
    const off = FLY.st.ms - Date.now();
    FLY.go('UACC');
    // in the air it is left alone: the sun would jump
    const n = LOG.lines.length;
    for (let i = 0; i < 1500; i++) {
      FLY.step(1);
      LOG.take();
    }
    const phase = FLY.st.phase,
      said = LOG.lines.length - n,
      ms = FLY.st.ms;
    __t.sim(0.2);
    return { off, phase, said, kept: Math.abs(FLY.st.ms - ms) < 1000 };
  });
  expect(Math.abs(r.off)).toBeLessThan(1000);
  expect(['CLIMB', 'CRUISE']).toContain(r.phase);
  expect(r.said).toBeGreaterThan(20);
  expect(r.kept).toBe(true);
});

test('the callsign: typed on SETUP, given by the property, heard on the radio, kept', async ({ wp, page: p }) => {
  await wp.boot({ we: true, query: 'from=UAAA' });
  await press(wp, 'fnSETUP', 'lskL1');
  expect((await page(wp)).note).toBe('TYPE A CALLSIGN FIRST');
  await press(wp, ...'POLARIS'.split('').map(c => 'k' + c), 'kSP', 'k7', 'k2', 'lskL1');
  expect((await page(wp)).rows[0]).toBe('<POLARIS 72');
  await wp.eval(() => {
    FLY.go('UACC');
    for (let i = 0; i < 60; i++) {
      FLY.step(1);
      LOG.take();
    }
  });
  const said = await wp.eval(() => LOG.lines.filter(l => l.who === 'atc').map(l => l.text));
  expect(said.length).toBeGreaterThan(0);
  expect(said.every(t => t.startsWith('POLARIS 72, '))).toBe(true);
  await p.reload();
  await p.waitForFunction(() => typeof shadersReady !== 'undefined' && shadersReady, null, { timeout: 120000 });
  await wp.eval(() => __t.props({ callsign: 'TANGENT 417' }));
  expect(await wp.eval(() => CFG.call)).toBe('POLARIS 72');
  // set in Wallpaper Engine it is that one; strange letters are left out, nothing at all is the usual one
  await wp.eval(() => __t.props({ here: true, callsign: '  sky*bird   9  ' }));
  expect(await wp.eval(() => [CFG.call, ATIS.call])).toEqual(['SKYBIRD 9', 'SKYBIRD 9']);
  await wp.eval(() => __t.props({ callsign: '' }));
  expect(await wp.eval(() => CFG.call)).toBe('TANGENT 417');
});

test('the gear lever answers a hand in the air, and the crew sets it right', async ({ wp }) => {
  await wp.boot({ query: 'from=UAAA&to=UACC&seed=3' });
  await press(wp, 'gear');
  expect((await page(wp)).note).toBe('WEIGHT ON WHEELS');
  await wp.eval(() => {
    for (let i = 0; i < 9000 && !(FLY.st.phase === 'CLIMB' && FLY.S.alt > 7000); i++) FLY.step(1);
    DESK.note = '';
  });
  await press(wp, 'gear');
  await wp.sim(14);
  expect(await wp.eval(() => [FLY.st.gear, DESK.note])).toEqual([1, '']);
  await wp.sim(50);
  expect(await wp.eval(() => FLY.st.gear)).toBeLessThan(0.5);
});

test('on the stand the terminal counts down to the flight it chooses itself', async ({ wp }) => {
  await wp.boot({ we: true, query: 'from=UAAA' });
  await wp.eval(() => {
    choose('turnround', '20');
    DESK.autoNext = FLY.st.auto = true;
    FLY.st.wait = 754;
  });
  const note = () => wp.eval(() => (__t.sim(2), CDU.last.note));
  expect(await note()).toBe('NEXT FLIGHT IN 13 MIN');
  await wp.eval(() => (FLY.st.wait = 42));
  expect(await note()).toMatch(/^NEXT FLIGHT IN 4[01] S$/);
  expect(await wp.eval(() => FLY.st.rest)).toBe(1200);
  // typed over it, what is typed stands there; without AUTO NEXT there is nothing to count
  await press(wp, 'kU');
  expect(await note()).toBe('');
  await press(wp, 'kDEL', 'fnAUTONEXT');
  expect(await note()).toBe('');
});

test('weather and light are set on SETUP; the weather is told on PROG', async ({ wp }) => {
  await wp.boot({ query: 'from=UAAA&to=UACC&seed=3&ahead=2400' });
  await press(wp, 'fnSETUP', 'lskL2');
  expect(await wp.eval(() => WEATHER.mood)).toBe('calm');
  await press(wp, 'lskL2');
  expect(await wp.eval(() => WEATHER.mood)).toBe('stormy');
  await press(wp, 'fnPROG', 'fnNEXT');
  const p = await page(wp);
  expect(p.rows.length).toBe(5);
  expect(p.rows.join(' ')).not.toMatch(/undefined|NaN/);
});

test('PROG says how long it still takes: as measured by the clock; nothing once it has landed', async ({ wp }) => {
  await wp.boot({ query: 'from=EGLL&to=EHAM&seed=4' });
  const r = await wp.eval(() => {
    const out = [],
      told = () => {
        const m = PAGES.ALL.PROG.show().rows[2].m.match(/^([\d.]+) NM  (\d+):(\d\d)$/);
        return m ? +m[2] * 60 + +m[3] : NaN;
      };
    let was = '';
    for (let i = 0; i < 90000 && was !== 'ROLLOUT'; i++) {
      FLY.step(0.1);
      if (FLY.st.phase === was) continue;
      was = FLY.st.phase;
      out.push([was, FLY.st.ms, was === 'ROLLOUT' ? 0 : told()]);
    }
    const end = out[out.length - 1][1];
    return { off: out.map(([p, ms, m]) => [p, Math.abs(m - (end - ms) / 60e3)]), left: FLY.legs().length };
  });
  expect(r.off.map(([p]) => p)).toEqual(expect.arrayContaining(['TAXI', 'CLIMB', 'DESCENT', 'APPROACH', 'ROLLOUT']));
  for (const [p, off] of r.off) expect(off, p).toBeLessThan(6);
  expect(r.left).toBe(0);
});

test('the very first flight waits as long as every other; a shorter pause counts at once', async ({ wp }) => {
  await wp.boot({ query: 'seed=3' });
  await wp.sim(2);
  expect(await wp.eval(() => [FLY.st.phase, FLY.st.to, Math.round(FLY.S.rest), CDU.last.note])).toEqual([
    'PARK',
    null,
    598,
    'NEXT FLIGHT IN 10 MIN',
  ]);
  await wp.eval(() => choose('turnround', '2'));
  await wp.sim(2);
  expect(await wp.eval(() => Math.round(FLY.S.rest))).toBe(118);
});

test('a landing is in the logbook as soon as the runway is left, one begun before there was a book as well', async ({
  wp,
}) => {
  await wp.boot({ query: 'from=UAAA&to=UACC&seed=3' });
  const r = await wp.eval(() => {
    const out = [],
      till = f => {
        for (let i = 0; i < 40000 && !f(); i++) {
          FLY.step(0.5);
          LOG.take();
        }
      };
    for (const old of [false, true]) {
      if (old) FLY.go('UAAA');
      till(() => FLY.st.phase === 'CRUISE');
      if (old) FLY.st.flown = undefined;
      till(() => FLY.st.phase === 'ROLLOUT');
      const before = BOOK.st.n;
      till(() => FLY.st.phase === 'TAXIIN');
      out.push([before, BOOK.st.n]);
      FLY.st.auto = false;
      till(() => FLY.st.phase === 'PARK' && !FLY.st.to);
      out.push(BOOK.st.n);
    }
    const f = BOOK.st.list[1];
    DESK.press('fnBOOK');
    __t.sim(0.2);
    return { out, hours: (f.on - f.off) / 3600e3, nm: f.nm, fuel: f.fuel };
  });
  // (written once each, not a second time on the stand)
  expect(r.out).toEqual([[0, 1], 1, [1, 2], 2]);
  expect(r.hours).toBeGreaterThan(0.8);
  expect(r.hours).toBeLessThan(2.5);
  expect(r.fuel).toBeGreaterThan(1000);
});

test('the logbook: flights are written into it, opened, kept; each page of it is whole', async ({ wp, page: p }) => {
  await wp.boot({ query: 'seed=3' });
  await press(wp, 'fnBOOK');
  expect((await page(wp)).rows[4]).toBe('NO LANDINGS YET');
  const fly = to =>
    wp.eval(to => {
      choose('events', 'often');
      DESK.autoNext = false;
      follow(0);
      const why = FLY.go(to);
      for (let i = 0; i < 30000 && !(FLY.st.phase === 'PARK' && !FLY.st.to); i++) {
        FLY.step(1);
        FLY.st.auto = false;
        LOG.take();
      }
      FLY.st.back = null;
      return why;
    }, to);
  expect(await fly('UACC')).toBe('');
  await fly('UATE');
  await fly('UAAA');
  await press(wp, 'fnBOOK');
  let v = await page(wp);
  expect(v.rows[0]).toMatch(/^<3 \| \d:\d\d$/);
  expect(v.rows.join(' ')).not.toMatch(/undefined|NaN/);
  await press(wp, 'lskL1');
  v = await page(wp);
  expect(v.title).toBe('FLIGHTS');
  expect(v.rows.length).toBe(3);
  expect(v.rows[2]).toMatch(/^<UAAA \w{4} \| \d:\d\d +\d+$/);
  await press(wp, 'lskL3');
  v = await page(wp);
  expect(v.title).toMatch(/^UAAA \w{4}$/);
  expect(v.rows[2]).toMatch(/^-\d+ FPM \| \d+ KT$/);
  expect(v.rows.every(r => r.replace(' | ', '').length <= 28)).toBe(true);
  // the key itself goes back to the sums
  await press(wp, 'fnBOOK', 'lskL2');
  v = await page(wp);
  expect(v.title).toBe('AIRPORTS');
  // a key beside an airport writes it where one is typed, over what was there; EXEC would fly there; no airport, nothing
  await press(wp, 'kX', 'lskR2');
  expect(await wp.eval(() => '<' + DESK.pad)).toBe(v.rows[1].split(' | ')[0]);
  expect(await wp.eval(() => LAMPS.byId.EXEC.on)).toBeGreaterThan(0);
  await press(wp, 'lskL5', 'lskL1');
  expect(await wp.eval(() => '<' + DESK.pad)).toBe(v.rows[0].split(' | ')[0]);
  const to = await wp.eval(() =>
    BOOK.airports()
      .map(a => a[0])
      .find(c => c !== FLY.st.at && c !== 'UAAA')
  );
  await wp.eval(
    c =>
      PAGES.ALL.BOOK.key(
        'L',
        BOOK.airports().findIndex(a => a[0] === c)
      ),
    to
  );
  await press(wp, 'EXEC');
  expect(await wp.eval(() => [FLY.st.to, DESK.pad, DESK.page])).toEqual([to, '', 'LOG']);
  await press(wp, 'fnBOOK');
  expect((await page(wp)).title).toBe('LOGBOOK');
  const marks = await wp.eval(() => LOG.lines.filter(l => /^LANDING RATING \d+\/100: [A-Z ]+$/.test(l.text)).length);
  expect(marks).toBe(3);
  await p.reload();
  await p.waitForFunction(() => typeof shadersReady !== 'undefined' && shadersReady, null, { timeout: 120000 });
  expect(await wp.eval(() => BOOK.st.n)).toBe(3);
});

test('what happens is seen: lamps, the hold on the map, the alternate on RTE, FL CH goes round', async ({ wp }) => {
  await wp.boot({ query: 'from=UAAA&to=UACC&seed=3&events=usual' });
  const until = cond =>
    wp.eval(cond => {
      const f = new Function('return ' + cond);
      for (let i = 0; i < 40000 && !f(); i++) {
        FLY.step(0.5);
        LOG.take();
      }
      return !!f();
    }, cond);
  const lit = () => wp.eval(() => ['engfail', 'ap', 'config', 'hyd', 'doors'].filter(k => LAMPS.byId[k].on > 0));
  await wp.eval(() => {
    FLY.st.fate = [
      { k: 'FLAME', x: 0.5, i: 0, sec: 100 },
      { k: 'HOLDING', x: 0.5, i: 0, sec: 1 },
    ];
  });
  expect(await until("FLY.S.bad.includes('FLAME') && FLY.st.bad[0].left < 80")).toBe(true);
  await wp.sim(1);
  expect(await lit()).toEqual(['engfail']);
  await press(wp, 'fnRTE');
  expect((await page(wp)).rows[3]).toMatch(/ NM \| [A-Z]{4}$/);
  expect(await until("FLY.st.route.pts[FLY.st.leg].kind === 'lap'")).toBe(true);
  await wp.sim(1);
  await press(wp, 'fnLEGS');
  expect(await wp.eval(() => PAGES.ALL.LEGS.show().rows[0].label)).toMatch(/HOLD$/);
  expect(await until("FLY.st.phase === 'APPROACH' && FLY.st.togo < 5")).toBe(true);
  await press(wp, 'flch');
  await wp.sim(1);
  expect(await wp.eval(() => [FLY.st.phase, FLY.st.miss, DESK.note])).toEqual(['CLIMB', 1, '']);
});

test('how often things happen is set on SETUP', async ({ wp }) => {
  await wp.boot({ query: 'seed=3' });
  await press(wp, 'fnSETUP', 'fnNEXT');
  expect((await page(wp)).rows[3]).toBe('<NORMAL');
  await press(wp, 'lskL4');
  await wp.sim(0.2);
  expect(await wp.eval(() => [CFG.often, FLY.st.often])).toEqual(['often', 'often']);
  await press(wp, 'lskL4');
  expect((await page(wp)).rows[3]).toBe('<OFF');
});

test('the next flight: typed, then the key beside it on RTE; nothing typed takes it back', async ({ wp }) => {
  await wp.boot({ query: 'from=EGLL&to=LIRF&seed=3&ahead=2600' });
  const r = await wp.eval(() => {
    const out = [],
      put = s => [...s].forEach(c => DESK.press('k' + c)),
      see = () => out.push([PAGES.ALL.RTE.show().rows[4].r, FLY.st.to, DESK.pad, DESK.note]);
    DESK.press('fnRTE');
    DESK.press('lskR5');
    see();
    put('LEMD');
    DESK.press('lskR5');
    see();
    put('LIRF');
    DESK.press('lskR5');
    see();
    DESK.press('kDEL');
    DESK.press('lskR5');
    see();
    return out;
  });
  const own = r[0][0];
  expect(own).toMatch(/^(AUTO|NONE)>$/);
  expect(r).toEqual([
    [own, 'LIRF', '', 'TYPE A CODE FIRST'],
    ['LEMD>', 'LIRF', '', ''],
    ['LEMD>', 'LIRF', 'LIRF', 'THIS FLIGHT GOES THERE'],
    [own, 'LIRF', '', 'NEXT FLIGHT CANCELLED'],
  ]);
});
