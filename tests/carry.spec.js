// The logbook and the flight carried to another screen by a code (js/transfer.js)
const { test, expect } = require('./support/harness');

const up = page =>
  page.waitForFunction(() => typeof shadersReady !== 'undefined' && shadersReady, null, { timeout: 120000 });
/* a flight in the book, another under way */
const fly = () => {
  FLY.st.auto = false;
  const land = () => {
    for (let i = 0; i < 40000 && !(FLY.st.phase === 'PARK' && !FLY.st.to); i++) {
      FLY.step(1);
      LOG.take();
    }
  };
  FLY.go('UACC');
  land();
  FLY.go('UAAA');
  for (let i = 0; i < 40000 && FLY.st.phase !== 'CRUISE'; i++) {
    FLY.step(1);
    LOG.take();
  }
  return { n: BOOK.st.n, at: FLY.st.at, to: FLY.st.to, lat: FLY.st.lat };
};

test('a code takes the book and the flight along; the property loads it once', async ({ wp, page }) => {
  await wp.boot();
  const was = await wp.eval(fly),
    code = await wp.eval(() => CARRY.code());
  expect(was.n).toBe(1);
  expect(code).toMatch(/^FLIGHT1-[A-Za-z0-9_-]+$/);
  // another screen: nothing is kept there
  await wp.eval(() => {
    SAVE.off = true;
    localStorage.clear();
  });
  await page.reload();
  await up(page);
  expect(await wp.eval(() => [BOOK.st.n, FLY.st.to])).toEqual([0, null]);
  // (as it comes through a chat: broken into lines)
  const loaded = page.waitForEvent('load');
  await page.evaluate(c => void __t.props({ savecode: `my save: ${c.slice(0, 40)}\n${c.slice(40)} ` }), code);
  await loaded;
  await up(page);
  const now = await wp.eval(() => ({ n: BOOK.st.n, at: FLY.st.at, to: FLY.st.to, lat: FLY.st.lat }));
  expect(now).toMatchObject({ n: 1, at: was.at, to: was.to });
  expect(Math.abs(now.lat - was.lat)).toBeLessThan(0.5);
  // the same property at the next start: nothing happens
  const again = await page.evaluate(async c => {
    BOOK.st.n = 7;
    __t.props({ savecode: c });
    await new Promise(r => setTimeout(r, 1500));
    return BOOK.st.n;
  }, code);
  expect(again).toBe(7);
  expect(await wp.eval(() => !!STORE.get('before') && !JSON.stringify(STORE.get('we') || {}).includes('FLIGHT1'))).toBe(
    true
  );
});

test('what is no code changes nothing', async ({ wp }) => {
  await wp.boot();
  const r = await wp.eval(async () => {
    SAVE.put();
    const c = await CARRY.code(),
      out = [];
    for (const t of [
      '',
      'hello',
      'FLIGHT1-abc',
      c.slice(0, -1),
      c.slice(0, 60) + 'x' + c.slice(61),
      c.replace('FLIGHT1', 'FLIGHT0'),
    ])
      out.push(await CARRY.load(t));
    return out;
  });
  expect(r).toEqual([false, false, false, false, false, false]);
});

test('SETUP copies it, and says so', async ({ wp, page }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await wp.boot();
  await wp.eval(() => {
    SAVE.put();
    DESK.press('fnSETUP');
    DESK.press('fnNEXT');
    DESK.press('lskL5');
  });
  await page.waitForFunction(() => DESK.note === 'SAVE CODE COPIED');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/^FLIGHT1-/);
});
