/* Test harness: a `wp` fixture that boots the wallpaper deterministically and drives it.
   - Math.random is a seeded PRNG (SEED env, default 1), installed before the wallpaper's scripts run;
   - Date is fixed (21 June 2026, 12:00 UTC unless the test moves it with __t.clock);
   - the wallpaper's frame loop is off (?noloop): time only advances through __t.sim(sec) (step(0.05) per tick), frames
     are drawn by __t.render() (three's own waits for compiled shaders still get their animation frames);
   - localStorage is cleared on the first load of a page (a reload keeps it — persistence tests);
   - { we: true } boots as Wallpaper Engine would (wallpaperRegisterAudioListener defined).
   - { page: 'models.html' } boots the showroom instead (the same globals: renderer, step, renderFrame).
   Every test using `wp` fails if the page logged an error or threw. */
const base = require('@playwright/test');

const SEED = Number(process.env.SEED || 1);
if (!Number.isInteger(SEED)) throw new Error(`SEED must be an integer, got '${process.env.SEED}'`);

function initScript({ seed, we, now }) {
  let s = seed >>> 0;
  Math.random = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  try {
    if (!sessionStorage.getItem('__t_boot')) {
      localStorage.clear();
      sessionStorage.setItem('__t_boot', '1');
    }
  } catch (e) {
    /* no storage */
  }
  // a clock the tests move: Date.now() and new Date() read it
  const RealDate = Date;
  let clock = Number(sessionStorage.getItem('__t_clock') || now);
  window.Date = class extends RealDate {
    constructor(...a) {
      super(...(a.length ? a : [clock]));
    }
    static now() {
      return clock;
    }
  };
  if (we) window.wallpaperRegisterAudioListener = cb => (window.__audio = cb);
  window.__t = {
    sim(sec) {
      const n = Math.round(sec / 0.05);
      for (let i = 0; i < n; i++) step(0.05);
      return { steps: n, t: T };
    },
    /* move the wall clock (persistence, time away); it survives a reload */
    clock(ms) {
      clock += ms;
      sessionStorage.setItem('__t_clock', String(clock));
      return clock;
    },
    /* one frame as three's animation loop would draw it, and waited for (a test's frames must not pile up) */
    render() {
      renderer.info.reset();
      renderer._nodes.nodeFrame.update();
      renderFrame();
      const g =
        this._g ||
        (this._g = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', {
          willReadFrequently: true,
        }));
      g.drawImage(renderer.domElement, 0, 0, 1, 1);
      g.getImageData(0, 0, 1, 1);
    },
    /* the frame sampled 160 × 90: mean colour of its top rows (the sky) and its bottom third, and how much it varies */
    stats() {
      this.render();
      const cv = Object.assign(document.createElement('canvas'), { width: 160, height: 90 }),
        g = cv.getContext('2d', { willReadFrequently: true });
      g.drawImage(renderer.domElement, 0, 0, 160, 90);
      const b = g.getImageData(0, 0, 160, 90).data,
        top = [0, 0, 0],
        bot = [0, 0, 0];
      let lo = 255,
        hi = 0;
      for (let i = 0; i < b.length; i += 4) {
        const row = Math.floor(i / 4 / 160),
          part = row < 12 ? top : row >= 60 ? bot : null,
          l = (b[i] + b[i + 1] + b[i + 2]) / 3;
        if (part) for (let c = 0; c < 3; c++) part[c] += b[i + c] / (160 * (part === top ? 12 : 30));
        lo = Math.min(lo, l);
        hi = Math.max(hi, l);
      }
      return { top, bottom: bot, spread: hi - lo };
    },
    props(o) {
      const p = {};
      for (const k in o) p[k] = { value: o[k] };
      window.wallpaperPropertyListener.applyUserProperties(p);
    },
  };
}

const test = base.test.extend({
  wp: async ({ page }, use) => {
    const errors = [];
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => m.type() === 'error' && errors.push(m.text()));
    const wp = {
      page,
      async boot(opts = {}) {
        await page.addInitScript(initScript, {
          seed: SEED,
          we: !!opts.we,
          now: Date.UTC(2026, 5, 21, 12, 0, 0),
        });
        // the WebGL 2 backend (headless Chromium drops a presented WebGPU canvas's device)
        const q =
          'gl=webgl2&noloop&' +
          (/(^|&)hour=/.test(opts.query || '') ? '' : 'hour=12') +
          (opts.query ? '&' + opts.query : '');
        await page.goto('/' + (opts.page || 'index.html') + '?' + q, { timeout: 120000 });
        await page.waitForFunction(() => typeof shadersReady !== 'undefined' && shadersReady, null, {
          timeout: 120000,
          polling: 50,
        });
        await page.evaluate(() => {
          const s = document.getElementById('splash');
          if (s) s.style.display = 'none';
        });
        return wp;
      },
      eval: (f, a) => page.evaluate(f, a),
      sim: sec => page.evaluate(s => __t.sim(s), sec),
    };
    await use(wp);
    base.expect(errors, 'page errors').toEqual([]);
  },
});

module.exports = { test, expect: base.expect, SEED };
