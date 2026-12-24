/* The cockpit's sound on an offline context: `await page.evaluate(ears)` puts on the page
     hear(sec, each, { rate }) → AudioBuffer: `each(t)` 30 times a second, then SOUND.tick as the frame loop calls it;
     loud(buffer, from, to) → { db, peak, hz }: how loud in the mean, the highest, how often it goes through nought */
function ears() {
  window.hear = (sec, each, { rate = 32000 } = {}) => {
    const c = new OfflineAudioContext(2, Math.round(sec * rate), rate),
      D = 1 / 30;
    SOUND.open(c);
    SOUND.records();
    SOUND.said = SOUND.turned = -1;
    for (let i = 0; i * D < sec; i++)
      c.suspend(i * D).then(() => {
        each(i * D);
        SOUND.tick(FLY.S, D);
        c.resume();
      });
    return c.startRendering();
  };
  window.loud = (b, from, to) => {
    const [l, r] = [b.getChannelData(0), b.getChannelData(1)],
      a = Math.floor(from * b.sampleRate),
      z = Math.floor(to * b.sampleRate);
    let sum = 0,
      peak = 0,
      turns = 0;
    for (let i = a; i < z; i++) {
      const x = (l[i] + r[i]) / 2;
      sum += x * x;
      peak = Math.max(peak, Math.abs(l[i]), Math.abs(r[i]));
      if (i > a && x > 0 !== l[i - 1] + r[i - 1] > 0) turns++;
    }
    return { db: 10 * Math.log10(sum / (z - a) + 1e-12), peak, hz: turns / 2 / (to - from) };
  };
  /* a buffer of two channels as a WAV file, in base64 */
  window.wav = b => {
    const n = b.length,
      R = b.sampleRate,
      v = new DataView(new ArrayBuffer(44 + 4 * n)),
      put = (at, s) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0))),
      ch = [b.getChannelData(0), b.getChannelData(1)];
    put(0, 'RIFF');
    v.setUint32(4, 36 + 4 * n, true);
    put(8, 'WAVEfmt ');
    v.setUint32(16, 16, true);
    v.setUint16(20, 1, true);
    v.setUint16(22, 2, true);
    v.setUint32(24, R, true);
    v.setUint32(28, R * 4, true);
    v.setUint16(32, 4, true);
    v.setUint16(34, 16, true);
    put(36, 'data');
    v.setUint32(40, 4 * n, true);
    for (let i = 0; i < n; i++)
      for (const c of [0, 1]) v.setInt16(44 + 4 * i + 2 * c, clamp(ch[c][i], -1, 1) * 32767, true);
    const u = new Uint8Array(v.buffer);
    let s = '';
    for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192));
    return btoa(s);
  };
  /* the panel in such a state, everything else as on the stand with the engines off */
  window.panel = o =>
    Object.assign(
      FLY.S,
      { n1: [0, 0], ias: 0, gs: 0, ra: 0, alt: 2000, flap: 0, gear: [1, 1, 1], lever: 1, wet: 0, bad: [] },
      o
    );
}
module.exports = { ears };
