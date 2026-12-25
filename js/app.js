'use strict';
/* The page as an app (the user, 2026-12-25; Fishy's way): on the web only, so that Wallpaper Engine and a page opened from the disk have
   nothing of it. The manifest, the touch icon and the service worker (sw.js) are named from here. Not under automation nor on this
   machine's own server (a worker there would give an old page), unless the address says ?app; ?app=0: never. The browser's offer to
   install is kept (`ask`) and made by the drawer's button (js/settings.js); `told` is how that hears of it. */
const APP = {
  ask: null,
  told: null,
  web:
    !CFG.we &&
    /^https?:$/.test(location.protocol) &&
    URLQ.get('app') !== '0' &&
    (URLQ.has('app') || (!navigator.webdriver && !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname))),
  init() {
    if (!this.web) return;
    const add = (tag, a) => document.head.append(Object.assign(document.createElement(tag), a));
    add('link', { rel: 'manifest', href: 'manifest.webmanifest' });
    add('link', { rel: 'apple-touch-icon', href: 'icons/icon-192.png' });
    add('meta', { name: 'theme-color', content: '#030504' });
    addEventListener('beforeinstallprompt', e => {
      e.preventDefault();
      this.offer(e);
    });
    addEventListener('appinstalled', () => this.offer(null));
    // (when all is loaded: the worker is not to compete with the start)
    if ('serviceWorker' in navigator) addEventListener('load', () => this.keep());
  },
  offer(e) {
    this.ask = e;
    if (this.told) this.told();
  },
  async keep() {
    try {
      const first = !navigator.serviceWorker.controller;
      await navigator.serviceWorker.register('sw.js');
      const w = await navigator.serviceWorker.ready;
      if (!first || !w.active) return;
      const files = [...document.querySelectorAll('script[src], link[href]')].map(e => e.src || e.href);
      w.active.postMessage({ warm: [[location.href, true], ...files.map(u => [u, false])] });
    } catch (e) {
      // no worker (a private window): the page is as it was
    }
  },
  /* the browser's question; it may be put once */
  install() {
    const e = this.ask;
    if (!e) return;
    this.offer(null);
    Promise.resolve(e.prompt()).catch(() => {});
  },
};
APP.init();
