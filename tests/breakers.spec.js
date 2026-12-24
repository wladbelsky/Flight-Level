// Circuit breakers that work (js/breakers.js): what is dead is not seen or heard, the flight itself goes on
const { test, expect } = require('./support/harness');

const FLY_ON = 'from=EGLL&to=LIRF&seed=3&ahead=2600';

test('a click on one beside the panel pulls it, another puts it in; its collar shows', async ({ wp, page }) => {
  await page.setViewportSize({ width: 1720, height: 720 });
  await wp.boot({ query: FLY_ON });
  const spot = await wp.eval(() => {
    const h = DECK.hits.find(h => h.id === 'cb:RADIO|VHF 1'),
      v = new THREE.Vector3(h.x, h.y, h.z).project(camera);
    return [((v.x + 1) / 2) * innerWidth, ((1 - v.y) / 2) * innerHeight];
  });
  // (the systems come again farther out, for the widest of screens: both stand out)
  const state = () => wp.eval(() => [[...CB.out], PANEL.BREAKERS.rings.count - 1, LOG.lines.at(-1).text]);
  await page.mouse.click(...spot);
  expect(await state()).toEqual([['RADIO|VHF 1'], 2, 'NOTHING HEARD ON VHF 1']);
  await page.mouse.click(...spot);
  expect(await state()).toEqual([[], 0, 'VHF 1 BREAKER IN AGAIN']);
});

test('the first one that springs out makes nothing anew: no frame waits for it', async ({ wp }) => {
  await wp.boot({ query: FLY_ON });
  const r = await wp.eval(() => {
    const geo = () => (__t.render(), renderer.info.memory.geometries),
      was = geo();
    CB.push('INSTRUMENTS|CLOCK');
    __t.sim(1);
    const one = geo();
    CB.push('INSTRUMENTS|CLOCK');
    __t.sim(1);
    return [one - was, geo() - was];
  });
  expect(r).toEqual([0, 0]);
});

test('every name in the lists is one there is; the flight is the same without those it does not feel', async ({
  wp,
}) => {
  await wp.boot({ query: FLY_ON });
  const r = await wp.eval(() => {
    const all = CB.all,
      out = {
        mute: Object.values(CB.DOES)
          .flatMap(d => d.split(' '))
          .filter(k => !CB.WORDS[k]),
        ghosts: Object.keys(CB.DOES).filter(k => !all.some(b => b.name === k || b.sys + ' ' + b.name === k)),
        trips: CB.TRIPS.filter(id => !all.some(b => b.id === id) || !(CB.does(id).length || CB.feels(id).length)),
        twice: all.length - new Set(all.map(b => b.id)).size,
        most: Math.max(...Object.values(PANEL.BREAKERS.SYSTEMS).map(s => s.split('|').length)),
      },
      twin = FLIGHT.create({ st: JSON.parse(JSON.stringify(FLY.st)), ground: CHART.smooth });
    for (const b of all) if (!CB.feels(b.id).length) CB.press(b.id);
    out.strangers = Object.values(CB.CUTS)
      .flat(2)
      .filter(id => !all.some(b => b.id === id));
    __t.sim(60);
    for (let i = 0; i < 1200; i++) twin.step(0.05);
    out.same = ['lat', 'lon', 'alt', 'tas', 'fuel'].map(k => Math.abs(FLY.st[k] - twin.st[k]) < 1e-6);
    __t.render();
    return out;
  });
  expect(r).toEqual({
    strangers: [],
    mute: [],
    ghosts: [],
    trips: [],
    twice: 0,
    most: 18,
    same: [true, true, true, true, true],
  });
});

test('what loses its current runs down, and comes back', async ({ wp }) => {
  await wp.boot({ query: FLY_ON });
  const r = await wp.eval(() => {
    const out = {},
      ink = m => {
        const d = m.g.getImageData(0, 0, m.W, m.H).data;
        let n = 0;
        for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 240) n++;
        return n;
      },
      off = (id, f) => {
        CB.press(id);
        __t.sim(1.5);
        const dead = f();
        CB.press(id);
        __t.sim(1.5);
        return [dead, f()];
      },
      V = k => () => Math.round(CB.apply(FLY.S, 0)[k]);
    __t.sim(1);
    out.speed = off('INSTRUMENTS|AIR DATA 1', V('ias'));
    out.map = off('INSTRUMENTS|MAP DISPLAY', () => ink(ND) > 500);
    out.screen = off('AUTOPILOT|TERMINAL', () => {
      DESK.cduDirty = true;
      __t.sim(0.1);
      return ink(CDU) > 500;
    });
    out.cmd = off('AUTOPILOT|A/P CMD A', () => !!DESK.on.cmd);
    out.n1 = off('ENGINES|N1 IND', () => CB.apply(FLY.S, 0).n1[0] > 50);
    out.light = off('LIGHTS|PANEL CAPT', () => KIT.U.back.value.r > 0);
    // the radio: nothing gets into the log
    CB.press('RADIO|VHF 1');
    const n = LOG.lines.length;
    LOG.add({ ms: 1, who: 'atc', text: 'X' });
    out.heard = LOG.lines.length - n;
    CB.press('RADIO|VHF 1');
    // the keys
    CB.press('AUTOPILOT|KEYBOARD');
    HAND.press('kA');
    out.typed = [DESK.pad, DESK.note];
    // (nobody could put that back without them: the crew does)
    __t.sim(63);
    out.back = CB.out.size;
    return out;
  });
  expect(r.speed[0]).toBe(0);
  expect(r.speed[1]).toBeGreaterThan(200);
  for (const k of ['map', 'screen', 'cmd', 'n1', 'light']) expect(r[k], k).toEqual([false, true]);
  expect(r.heard).toBe(0);
  expect(r.typed).toEqual(['', 'KEYBOARD BREAKER IS OUT']);
  expect(r.back).toBe(0);
});

test('the terminal lists them: a system, a breaker, back to the list; after a reload all are in', async ({
  wp,
  page,
}) => {
  await wp.boot();
  const show = () =>
    wp.eval(() => {
      const p = PAGES.ALL[DESK.page].show();
      return [p.title, p.n, p.rows.map(r => r.l + ' ' + (r.r || ''))];
    });
  const press = (...ids) => wp.eval(ids => ids.forEach(id => DESK.press(id)), ids);
  await press('fnSETUP', 'fnNEXT', 'fnNEXT', 'fnNEXT', 'lskL2');
  expect(await show()).toEqual([
    'CIRCUIT BREAKERS',
    3,
    ['<RADIO ', '<INSTRUMENTS ', '<AUTOPILOT ', '<ENGINES ', '<FUEL '],
  ]);
  await press('lskL2', 'fnNEXT', 'lskL2');
  expect((await show())[2][1]).toBe('<AIR DATA 1 OUT');
  await press('fnPREV', 'fnPREV');
  expect((await show())[2][0]).toBe('<INSTRUMENTS 1 OUT');
  await wp.eval(() => SAVE.put());
  await page.reload();
  await page.waitForFunction(() => typeof shadersReady !== 'undefined' && shadersReady, null, { timeout: 120000 });
  expect(await wp.eval(() => [[...CB.out], CB.dead('air')])).toEqual([[], false]);
});

test('one that trips is told and put back by the crew; after a flight all are in', async ({ wp }) => {
  await wp.boot({ query: 'from=UAAA&to=UACC&seed=3' });
  const r = await wp.eval(() => {
    const till = f => {
      for (let i = 0; i < 60000 && !f(); i++) {
        FLY.step(0.5);
        LOG.take();
        CB.tick(FLY.S);
      }
    };
    till(() => FLY.st.phase === 'TAXI');
    FLY.st.often = 'usual';
    FLY.st.fate = [{ k: 'BREAKER', x: 0.3, i: 0, sec: 200 }];
    till(() => CB.out.size);
    const out = { id: [...CB.out][0], said: LOG.lines.filter(l => l.who === 'crew').at(-1).text };
    out.what = CB.tells(out.id);
    till(() => !CB.out.size);
    out.back = LOG.lines.filter(l => l.who === 'crew').at(-1).text;
    CB.push('FUEL|QTY IND');
    till(() => FLY.st.phase === 'PARK');
    CB.tick(FLY.S);
    out.after = CB.out.size;
    out.had = BOOK.st.list[0].had;
    return out;
  });
  expect(r.id).toMatch(/\|/);
  // (which one it is one has to find)
  expect(r.said).toBe(`NO ${r.what}, A BREAKER HAS TRIPPED`);
  expect(r.back).toBe(`${r.id.split('|')[1]} BREAKER BACK IN`);
  expect(r.after).toBe(0);
  expect(r.had).toContain('BREAKER');
});
