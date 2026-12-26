// What keeps the picture steady over hours: nothing piles up, no material is made anew, no frame waits for the map
const { test, expect } = require('./support/harness');

test('the sun coming, going and the room it lights make no material anew', async ({ wp }) => {
  await wp.boot({ query: 'hour=12&rel=110&q=low' });
  const r = await wp.eval(() => {
    let made = 0;
    const b = renderer.backend,
      f = b.createNodeBuilder.bind(b);
    b.createNodeBuilder = (...a) => (made++, f(...a));
    const at = (el, rel) => {
      LIGHT.set({ el, rel, veil: 0 });
      DECK.still = true;
      __t.render();
      return LIGHT.sun.intensity;
    };
    const shines = [at(40, 120), at(-20, 120), at(35, 200), at(20, 0), at(30, 250)];
    return { made, shines: shines.map(x => x > 0), tex: renderer.info.memory.textures };
  });
  expect(r.shines).toEqual([true, false, true, false, true]);
  expect(r.made).toBe(0);
});

test('nothing is compiled after the start, not even for what is hidden so far', async ({ wp }) => {
  await wp.boot({ query: 'from=EGLL&to=LFPG&seed=4&hour=17&q=low' });
  const r = await wp.eval(() => {
    const made = [],
      hidden = [],
      b = renderer.backend,
      f = b.createNodeBuilder.bind(b);
    b.createNodeBuilder = (o, ...a) => {
      made.push(`${o.material && o.material.type} ${(o.object || o).name || ''}`);
      return f(o, ...a);
    };
    scene.traverse(o => {
      if (!o.visible) hidden.push(o);
    });
    for (const o of hidden) o.visible = true;
    DECK.still = true;
    __t.render();
    __t.render();
    return { made, hidden: hidden.length };
  });
  expect(r.made).toEqual([]);
});

test('another range of the map: the old ground serves till the new one is there', async ({ wp }) => {
  await wp.boot({ query: 'from=UAAA&to=UACC&seed=3&ahead=2400' });
  const r = await wp.eval(() => {
    const set = i => {
      DESK.ndRange = i;
      ND.draw(FLY.S, DESK);
    };
    set(3);
    while (ND.job) ND.work(1e9);
    const was = ND.base,
      px = was.px;
    set(4);
    const kept = ND.base === was && !!ND.job;
    // chosen and taken back: nothing is left to do
    set(3);
    const back = ND.base === was && !ND.job;
    set(5);
    let n = 0;
    while (ND.job && n++ < 5000) ND.work(0);
    return { kept, back, n, smaller: ND.base.px < px, right: ND.base.key.split(',')[0] };
  });
  expect(r).toMatchObject({ kept: true, back: true, smaller: true, right: '160' });
  expect(r.n).toBeGreaterThan(5);
});

test('five days of flying: nothing that is kept grows without end', async ({ wp }) => {
  await wp.boot({ query: 'q=low' });
  const size = () =>
      wp.eval(() => ({
        flight: JSON.stringify(FLY.st).length,
        book: JSON.stringify(BOOK.st).length,
        atc: JSON.stringify(ATIS.st).length,
        log: LOG.lines.length,
        events: FLY.events.length,
        n: BOOK.st.n,
        tex: renderer.info.memory.textures,
        geo: renderer.info.memory.geometries,
      })),
    days = d =>
      wp.eval(d => {
        CFG.span = 'short';
        CFG.often = 'often';
        CFG.rest = 120;
        for (let i = 0; i < d * 86400; i += 2) {
          FLY.step(2);
          LOG.take();
          if (i % 1800 === 0) step(0.05);
          if (i % 21600 === 0) __t.render();
        }
      }, d);
  await days(1);
  const a = await size();
  for (let k = 0; k < 4; k++) await days(1);
  const b = await size();
  expect(b.n).toBeGreaterThan(a.n + 40);
  expect(b.log).toBeLessThanOrEqual(400);
  expect(b.events).toBe(0);
  // (a route of many points or few: twice the size is still no growth)
  expect(b.flight).toBeLessThan(Math.max(60000, a.flight * 2));
  expect(b.atc).toBeLessThan(4000);
  expect(b.book).toBeLessThan(120000);
  expect([b.tex, b.geo]).toEqual([a.tex, a.geo]);
});
