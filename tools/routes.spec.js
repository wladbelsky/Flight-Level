// A sheet of routes drawn on maps: tools/test.ps1 -c tools/preview.config.js -g routes → review/routes.png
const fs = require('fs'),
  path = require('path');
const { test } = require('@playwright/test');
const load = require('../tests/support/pure');
const js = f => fs.readFileSync(path.resolve(__dirname, '..', 'js', f), 'utf8');

const SHOWN = [
  ['UAAA', 'UACC'],
  ['UAAA', 'UUEE'],
  ['UUEE', 'UHPP'],
  ['EGLL', 'KJFK'],
  ['KLAX', 'RJTT'],
  ['EDDF', 'WSSS'],
];
test('routes', async ({ page }) => {
  const { ROUTE, NAV } = load('data/nav', 'navdb', 'route'),
    maps = SHOWN.map(([a, b]) => {
      const r = ROUTE.build(NAV.find(a), NAV.find(b), {});
      return {
        title: `${a} ${NAV.find(a).city} → ${b} ${NAV.find(b).city}`,
        sub: `FL${r.level}   ${r.nm.toFixed(0)} NM   great circle +${((r.nm / r.gc - 1) * 100).toFixed(1)} %   ${r.pts.length} points`,
        text: r.text,
        pts: r.pts.map(p => [p.lat, p.lon, p.name, p.via, p.kind]),
      };
    });
  await page.setViewportSize({ width: 1920, height: 1320 });
  await page.setContent(
    '<body style="margin:0;background:#0b0b0a"><canvas width="1920" height="1320"></canvas></body>'
  );
  await page.addScriptTag({ content: js('data/land.js') });
  await page.evaluate(maps => {
    const g = document.querySelector('canvas').getContext('2d'),
      RAD = Math.PI / 180,
      W = 640,
      H = 660;
    maps.forEach((m, n) => {
      const X = (n % 3) * W,
        Y = Math.floor(n / 3) * H,
        // the middle of the way: the map is drawn round it, as the cockpit's is
        v = m.pts.reduce(
          (a, [la, lo]) => [
            a[0] + Math.cos(la * RAD) * Math.cos(lo * RAD),
            a[1] + Math.cos(la * RAD) * Math.sin(lo * RAD),
            a[2] + Math.sin(la * RAD),
          ],
          [0, 0, 0]
        ),
        la0 = Math.atan2(v[2], Math.hypot(v[0], v[1])),
        lo0 = Math.atan2(v[1], v[0]),
        flat = (la, lo) => {
          const p = la * RAD,
            d = lo * RAD - lo0,
            c = Math.acos(
              Math.max(-1, Math.min(1, Math.sin(la0) * Math.sin(p) + Math.cos(la0) * Math.cos(p) * Math.cos(d)))
            ),
            k = c < 1e-9 ? 1 : c / Math.sin(c);
          return c > 1.75
            ? null
            : [
                k * Math.cos(p) * Math.sin(d),
                k * (Math.cos(la0) * Math.sin(p) - Math.sin(la0) * Math.cos(p) * Math.cos(d)),
              ];
        },
        q = m.pts.map(p => flat(p[0], p[1])),
        far = Math.max(...q.map(([x, y]) => Math.max(Math.abs(x), Math.abs(y) * 1.15))) * 1.14,
        s = (W / 2 - 20) / far,
        at = ([x, y]) => [X + W / 2 + x * s, Y + 330 - y * s];
      g.save();
      g.beginPath();
      g.rect(X + 6, Y + 6, W - 12, H - 12);
      g.clip();
      g.fillStyle = '#04100f';
      g.fillRect(X, Y, W, H);
      for (const kind of ['border', 'lakes', 'coast']) {
        const raw = atob(DATA_LAND[kind]),
          b = Uint8Array.from(raw, c => c.charCodeAt(0)),
          v = new DataView(b.buffer);
        g.strokeStyle = kind === 'border' ? '#2c3a30' : '#4f8f86';
        g.lineWidth = 0.8;
        for (let o = 0; o < b.length;) {
          let la = v.getInt32(o, true),
            lo = v.getInt32(o + 4, true),
            pen = false;
          const n = v.getInt32(o + 8, true);
          o += 12;
          g.beginPath();
          for (let i = 0; i < n; i++) {
            if (i) {
              la += v.getInt16(o, true);
              lo += v.getInt16(o + 2, true);
              o += 4;
            }
            if (i % 4 && i < n - 1) continue;
            const p = flat(la / 1000, lo / 1000);
            if (p) g[pen ? 'lineTo' : 'moveTo'](...at(p));
            pen = !!p;
          }
          g.stroke();
        }
      }
      g.lineWidth = 2.5;
      m.pts.forEach((p, i) => {
        if (!i) return;
        g.strokeStyle = p[3] ? '#ff5ad0' : '#5fe6ff';
        g.beginPath();
        g.moveTo(...at(q[i - 1]));
        g.lineTo(...at(q[i]));
        g.stroke();
      });
      g.font = '11px monospace';
      let last = null;
      m.pts.forEach((p, i) => {
        const [x, y] = at(q[i]);
        g.fillStyle = '#e8ecea';
        g.fillRect(x - 1.5, y - 1.5, 3, 3);
        if (last && Math.hypot(x - last[0], y - last[1]) < 34) return;
        last = [x, y];
        g.fillText(p[2], x + 5, y - 4);
      });
      g.fillStyle = 'rgba(4,16,15,.85)';
      g.fillRect(X, Y, W, 62);
      g.fillRect(X, Y + H - 74, W, 74);
      g.fillStyle = '#fff';
      g.font = '700 19px sans-serif';
      g.fillText(m.title, X + 18, Y + 30);
      g.fillStyle = '#5dff8b';
      g.font = '14px monospace';
      g.fillText(m.sub, X + 18, Y + 52);
      g.fillStyle = '#ffc14d';
      const words = m.text.split(' ');
      let line = '',
        k = 0;
      for (const w of [...words, null]) {
        if (w === null || (line + ' ' + w).length > 72) {
          g.fillText(line, X + 18, Y + H - 52 + 18 * k++);
          line = w || '';
        } else line += (line ? ' ' : '') + w;
      }
      g.restore();
    });
  }, maps);
  const out = path.resolve(__dirname, '..', 'review');
  fs.mkdirSync(out, { recursive: true });
  await page.screenshot({ path: path.join(out, 'routes.png') });
});
