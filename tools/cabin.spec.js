/* js/data/cabin.js: what is real in the cockpit's sound, cut out of free recordings (whose: CREDITS.md) that lie in
   data_src/audio (not in the repository):
     tools/test.ps1 -c tools/preview.config.js -g "cabin sounds"
   Loops: a loop's end runs into its beginning. Words somebody says are taken out (`mute`). Creaks: single ones, faded at both ends.
   All are kept as IMA ADPCM (4 bits a sample: no padding at the ends, as an mp3 has it; js/sound.js opens it). */
const fs = require('fs'),
  path = require('path');
const { test } = require('@playwright/test');
const root = path.resolve(__dirname, '..');

const SRC = {
    b737: 'commons/737-3.ogg',
    a320: 'freesound/cabin-a320-flight__438972.ogg',
    berlin: 'freesound/cabin-takeoff__334039.ogg',
    takeoff: 'freesound/cabin-takeoff-cruise__616884.ogg',
    small: 'freesound/cabin-rattle-takeoff__450588.ogg',
    submarine: 'freesound/hull-submarine__soundbible1625.wav',
    door: 'freesound/metallic-groan__496836.ogg',
    nozzle: 'freesound/fuel-nozzle-cutoff__117419.ogg',
  },
  /* the engines idling; the take-off; the cruise; gear and flaps out; what is loose in the cabin (over 300 Hz only) */
  LOOPS = {
    idle: ['berlin', 176],
    thrust: ['takeoff', 20],
    cruise: ['a320', 213],
    dirty: ['b737', 340],
    rattle: ['small', 10, 300],
    fuel: ['nozzle', 16],
  },
  /* [recording, from, seconds]: the four the user kept of twelve (2026-12-24) */
  CREAKS = [
    ['submarine', 0.9, 2.1],
    ['submarine', 2.1, 1.35],
    ['submarine', 5.5, 3.4],
    ['door', 0.2, 1.3],
  ],
  // (the last of these pieces is no creak: the valve that shuts when a tank is full)
  CUTOFF = ['nozzle', 38.8, 1.5];

/* in the page */
async function cut({ loops, creaks }) {
  const RATE = 24000,
    SEC = 11,
    FADE = 1.2,
    LOUD = 0.1; // rms
  const open = async rate =>
      new OfflineAudioContext(2, 1, rate).decodeAudioData(await (await fetch('/recording')).arrayBuffer()),
    out = { loops: {}, creaks: {} };
  if (loops.length) {
    const b = await open(RATE);
    for (const [name, [, at, over]] of loops) {
      const n = SEC * RATE,
        x = Math.round(FADE * RATE),
        ch = [];
      for (const c of [0, 1]) {
        const from = Math.max(0, Math.round((at - 4) * RATE)),
          d = mute(
            b.getChannelData(Math.min(c, b.numberOfChannels - 1)).slice(from, from + (SEC + 9) * RATE),
            RATE,
            over || 0
          ),
          s = Math.round(at * RATE) - from,
          o = new Float32Array(n);
        // (what comes after the end is laid over the beginning)
        for (let i = 0; i < n; i++) {
          const k = i < x ? i / x : 1;
          o[i] = d[s + i] * Math.sqrt(k) + (i < x ? d[s + n + i] * Math.sqrt(1 - k) : 0);
        }
        ch.push(o);
      }
      even(ch);
      let sum = 0;
      for (const o of ch) for (const v of o) sum += v * v;
      const g = LOUD / Math.sqrt(sum / (2 * n));
      // (packed twice: the second time from where the first one ended, as it goes round)
      out.loops[name] = ch.map(o => {
        const { p, q } = adpcm(o, g, 0, 0),
          { u } = adpcm(o, g, p, q);
        return [text(u), p, q];
      });
    }
  }
  if (creaks.length) {
    const R = 16000,
      b = await open(R),
      l = b.getChannelData(0),
      r = b.getChannelData(b.numberOfChannels - 1);
    for (const [i, [, at, sec]] of creaks) {
      const n = Math.round(sec * R),
        s = Math.round(at * R),
        o = new Float32Array(n);
      let top = 0,
        sum = 0;
      for (let j = 0; j < n; j++) {
        o[j] = ((l[s + j] + r[s + j]) / 2) * Math.min(1, j / (0.03 * R)) * Math.min(1, (n - 1 - j) / (0.4 * R));
        top = Math.max(top, Math.abs(o[j]));
        sum += o[j] * o[j];
      }
      const { u } = adpcm(o, Math.min(0.9 / top, 0.16 / Math.sqrt(sum / n)), 0, 0);
      out.creaks[i] = [text(u), 0, 0];
    }
  }
  return out;

  function text(u) {
    let s = '';
    for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192));
    return btoa(s);
  }
  /* IMA ADPCM, two samples a byte, from the state p, q → { u: the bytes, p, q: the state after them } */
  function adpcm(d, g, p, q) {
    const STEP = Array.from({ length: 89 }, (_, i) => Math.min(32767, Math.floor(7 * Math.pow(1.1, i)))),
      TURN = [-1, -1, -1, -1, 2, 4, 6, 8],
      u = new Uint8Array(d.length >> 1);
    for (let i = 0; i < u.length * 2; i++) {
      const v = Math.max(-32768, Math.min(32767, Math.round(d[i] * g * 32767))),
        s = STEP[q];
      let e = v - p,
        c = 0;
      if (e < 0) {
        c = 8;
        e = -e;
      }
      c |= Math.min(7, Math.floor((e * 4) / s));
      const m = (s * (2 * (c & 7) + 1)) >> 3;
      p = Math.max(-32768, Math.min(32767, p + (c & 8 ? -m : m)));
      q = Math.max(0, Math.min(88, q + TURN[c & 7]));
      u[i >> 1] |= i & 1 ? c << 4 : c;
    }
    return { u, p, q };
  }
  /* as loud all along, round and round: else a loop would be heard to breathe */
  function even(ch) {
    const n = ch[0].length,
      parts = 22,
      len = n / parts,
      loud = Array.from({ length: parts }, (_, k) => {
        let sum = 0;
        for (const o of ch) for (let i = Math.floor(k * len); i < (k + 1) * len; i++) sum += o[i] * o[i];
        return Math.sqrt(sum / len);
      }),
      soft = loud.map((_, k) => [-2, -1, 0, 1, 2].reduce((a, j) => a + loud[(k + j + parts) % parts], 0) / 5);
    for (const o of ch)
      for (let i = 0; i < n; i++) {
        const x = (i / len - 0.5 + parts) % parts,
          k = Math.floor(x);
        o[i] /= soft[k] + (soft[(k + 1) % parts] - soft[k]) * (x - k);
      }
  }
  /* The hum of a cabin is even, a voice stands out of it: whatever between 180 and 5000 Hz is more than 2.3 times as loud as
     that pitch is in the middle of these twenty seconds is brought down to it. `over`: nothing under this pitch is kept */
  function mute(d, R, over) {
    const N = 2048,
      H = 512,
      F = Math.floor((d.length - N) / H) + 1,
      w = Float32Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N)),
      re = [],
      im = [],
      hz = R / N;
    for (let f = 0; f < F; f++) {
      const a = new Float64Array(N),
        b = new Float64Array(N);
      for (let i = 0; i < N; i++) a[i] = d[f * H + i] * w[i];
      fft(a, b);
      re.push(a);
      im.push(b);
    }
    for (let k = 1; k < N / 2; k++) {
      const m = re.map((a, f) => Math.hypot(a[k], im[f][k])),
        mid = [...m].sort((x, y) => x - y)[F >> 1],
        low = over ? Math.min(1, Math.pow((k * hz) / over, 3)) : 1;
      for (let f = 0; f < F; f++) {
        let g = low;
        if (!over && k * hz > 180 && k * hz < 5000 && m[f] > 2.3 * mid) g = mid / m[f];
        if (g === 1) continue;
        for (const [j, z] of [
          [k, re[f]],
          [k, im[f]],
          [N - k, re[f]],
          [N - k, im[f]],
        ])
          z[j] *= g;
      }
    }
    const o = new Float32Array(d.length);
    for (let f = 0; f < F; f++) {
      // (back again: the same way with the signs of `im` turned; Hann twice over a step of a quarter sums to 1.5)
      for (let i = 0; i < N; i++) im[f][i] = -im[f][i];
      fft(re[f], im[f]);
      for (let i = 0; i < N; i++) o[f * H + i] += ((re[f][i] / N) * w[i]) / 1.5;
    }
    return o;
  }
  function fft(re, im) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
      let b = n >> 1;
      for (; j & b; b >>= 1) j ^= b;
      j ^= b;
      if (i < j) {
        [re[i], re[j]] = [re[j], re[i]];
        [im[i], im[j]] = [im[j], im[i]];
      }
    }
    for (let l = 2; l <= n; l <<= 1) {
      const a = (-2 * Math.PI) / l,
        wr = Math.cos(a),
        wi = Math.sin(a);
      for (let i = 0; i < n; i += l) {
        let cr = 1,
          ci = 0;
        for (let k = 0; k < l / 2; k++) {
          const u = i + k,
            v = u + l / 2,
            xr = re[v] * cr - im[v] * ci,
            xi = re[v] * ci + im[v] * cr;
          re[v] = re[u] - xr;
          im[v] = im[u] - xi;
          re[u] += xr;
          im[u] += xi;
          [cr, ci] = [cr * wr - ci * wi, cr * wi + ci * wr];
        }
      }
    }
  }
}

test('cabin sounds', async ({ page }) => {
  const file = k => path.join(root, 'data_src', 'audio', SRC[k]);
  test.skip(!Object.keys(SRC).every(k => fs.existsSync(file(k))), 'the recordings are not here');
  await page.goto('/style.css');
  const loops = {},
    creaks = [];
  for (const k in SRC) {
    await page.route('**/recording', r => r.fulfill({ body: fs.readFileSync(file(k)), contentType: 'audio/ogg' }));
    const o = await page.evaluate(cut, {
      loops: Object.entries(LOOPS).filter(l => l[1][0] === k),
      creaks: [...[...CREAKS, CUTOFF].entries()].filter(c => c[1][0] === k),
    });
    Object.assign(loops, o.loops);
    for (const i in o.creaks) creaks[i] = o.creaks[i];
    await page.unroute('**/recording');
  }
  const sorted = Object.fromEntries(Object.keys(LOOPS).map(k => [k, loops[k]])),
    js =
      "'use strict';\n/* Generated by tools/cabin.spec.js: do not edit. Out of free recordings; whose they are: CREDITS.md */\n" +
      `const DATA_CABIN = ${JSON.stringify({ rate: 24000, loops: sorted, creakRate: 16000, creaks: creaks.slice(0, -1), cutoff: creaks.at(-1) })};\n`;
  fs.writeFileSync(path.join(root, 'js', 'data', 'cabin.js'), js);
  console.log(Object.keys(sorted).join(), creaks.length - 1, 'creaks', (js.length / 1e6).toFixed(2), 'MB');
});
