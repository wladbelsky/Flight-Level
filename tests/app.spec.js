// The page as an app (js/app.js, sw.js): installable in a browser, opens without a network, nothing of it in Wallpaper Engine
const { test, expect } = require('./support/harness');

const parts = () => [
  APP.web,
  !!document.querySelector('link[rel="manifest"]'),
  !!document.querySelector('link[rel="apple-touch-icon"]'),
];

test('Wallpaper Engine has nothing of the app, nor has a local server', async ({ wp, page }) => {
  await wp.boot({ we: true, query: 'app' });
  expect(await wp.eval(parts)).toEqual([false, false, false]);
  await page.goto('/index.html?noloop&gl=webgl2');
  expect(await wp.eval(parts)).toEqual([false, false, false]);
  expect(await wp.eval(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(0);
});

test('the manifest is whole, its icons are what it says', async ({ wp }) => {
  await wp.boot({ query: 'app' });
  expect(await wp.eval(parts)).toEqual([true, true, true]);
  const r = await wp.eval(async () => {
    const l = document.querySelector('link[rel="manifest"]').href,
      m = await (await fetch(l)).json(),
      icons = [];
    for (const i of m.icons) {
      const b = await createImageBitmap(await (await fetch(new URL(i.src, l))).blob());
      icons.push([`${b.width}x${b.height}` === i.sizes, i.sizes, i.purpose]);
    }
    return { name: m.name, start: new URL(m.start_url, l).pathname, display: m.display, icons };
  });
  expect(r).toEqual({
    name: 'Flight Level',
    start: '/',
    display: 'standalone',
    icons: [
      [true, '192x192', 'any'],
      [true, '512x512', 'any'],
      [true, '192x192', 'maskable'],
      [true, '512x512', 'maskable'],
    ],
  });
});

test('after one visit it opens without a network; a new version of a file puts the old one out', async ({
  wp,
  page,
  context,
}) => {
  await wp.boot({ query: 'app' });
  const need = await wp.eval(() => document.querySelectorAll('script[src]').length);
  const kept = () =>
    page.evaluate(async () =>
      (await (await caches.open('flightlevel')).keys()).map(k => k.url.replace(location.origin, ''))
    );
  await expect.poll(async () => (await kept()).filter(u => u.startsWith('/js/')).length, { timeout: 60000 }).toBe(need);
  await expect.poll(async () => (await kept()).includes('/')).toBe(true);
  await context.setOffline(true);
  await page.goto('/?app&noloop&gl=webgl2&hour=12');
  await page.waitForFunction(() => typeof shadersReady !== 'undefined' && shadersReady, null, { timeout: 120000 });
  expect(await wp.eval(() => !!FLY.st.at || !!FLY.st.phase)).toBe(true);
  await context.setOffline(false);
  await wp.eval(() => fetch('js/sun.js?v=99999').then(r => r.text()));
  await expect.poll(async () => (await kept()).filter(u => u.startsWith('/js/sun.js'))).toEqual(['/js/sun.js?v=99999']);
});

test('the drawer has the button while the browser offers the install, and it asks once', async ({ wp, page }) => {
  await wp.boot({ query: 'app' });
  await page.click('#gear');
  await expect(page.locator('#app-install')).toBeHidden();
  await wp.eval(() => {
    window.asked = 0;
    dispatchEvent(Object.assign(new Event('beforeinstallprompt'), { prompt: async () => void window.asked++ }));
  });
  await page.click('#app-install');
  await expect(page.locator('#app-install')).toBeHidden();
  expect(await wp.eval(() => window.asked)).toBe(1);
});
