'use strict';
/* A small GIF89a writer (ours: no library): frames of RGBA bytes → one looping animation.
   One palette for all frames (median cut over a sample of their pixels, 255 colours + one transparent); a frame after
   the first keeps only the pixels that changed (the rest transparent over the frame before), which the LZW packs well.
     gif(frames, w, h, delayCs) → Buffer        frames: [Uint8Array(w * h * 4), …]; delayCs: hundredths of a second a frame */
function palette(frames, step) {
  const px = [];
  for (const f of frames) for (let i = 0; i < f.length; i += 4 * step) px.push([f[i], f[i + 1], f[i + 2]]);
  let boxes = [px];
  while (boxes.length < 255) {
    let bi = -1,
      bc = 0,
      br = 0;
    boxes.forEach((b, i) => {
      if (b.length < 2) return;
      for (let c = 0; c < 3; c++) {
        let lo = 255,
          hi = 0;
        for (const p of b) {
          if (p[c] < lo) lo = p[c];
          if (p[c] > hi) hi = p[c];
        }
        const r = (hi - lo) * Math.sqrt(b.length);
        if (r > br) {
          br = r;
          bi = i;
          bc = c;
        }
      }
    });
    if (bi < 0) break;
    const b = boxes[bi].sort((p, q) => p[bc] - q[bc]),
      m = b.length >> 1;
    boxes.splice(bi, 1, b.slice(0, m), b.slice(m));
  }
  return boxes.map(b => {
    const s = [0, 0, 0];
    for (const p of b) {
      s[0] += p[0];
      s[1] += p[1];
      s[2] += p[2];
    }
    return s.map(v => Math.round(v / Math.max(1, b.length)));
  });
}
function lzw(idx, minBits) {
  const out = [],
    clear = 1 << minBits,
    eoi = clear + 1;
  let bits = minBits + 1,
    next = eoi + 1,
    acc = 0,
    nacc = 0,
    dict = new Map();
  const put = c => {
    acc |= c << nacc;
    nacc += bits;
    while (nacc >= 8) {
      out.push(acc & 255);
      acc >>>= 8;
      nacc -= 8;
    }
  };
  put(clear);
  let cur = idx[0];
  for (let i = 1; i < idx.length; i++) {
    const k = idx[i],
      key = cur * 256 + k,
      hit = dict.get(key);
    if (hit !== undefined) {
      cur = hit;
      continue;
    }
    put(cur);
    dict.set(key, next++);
    if (next > 1 << bits && bits < 12) bits++;
    if (next >= 4095) {
      put(clear);
      dict = new Map();
      bits = minBits + 1;
      next = eoi + 1;
    }
    cur = k;
  }
  put(cur);
  put(eoi);
  if (nacc) out.push(acc & 255);
  const blocks = [];
  for (let i = 0; i < out.length; i += 255) {
    const n = Math.min(255, out.length - i);
    blocks.push(n, ...out.slice(i, i + n));
  }
  blocks.push(0);
  return blocks;
}
function gif(frames, w, h, delayCs) {
  const pal = palette(frames, 5),
    cache = new Int16Array(32768).fill(-1),
    TR = 255;
  const near = (r, g, b) => {
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    if (cache[key] >= 0) return cache[key];
    let best = 0,
      bd = 1e9;
    for (let i = 0; i < pal.length; i++) {
      const p = pal[i],
        d = (p[0] - r) * (p[0] - r) * 2 + (p[1] - g) * (p[1] - g) * 4 + (p[2] - b) * (p[2] - b) * 3;
      if (d < bd) {
        bd = d;
        best = i;
      }
    }
    return (cache[key] = best);
  };
  const le = v => [v & 255, v >> 8],
    out = [...Buffer.from('GIF89a'), ...le(w), ...le(h), 0xf7, 0, 0];
  for (let i = 0; i < 256; i++) out.push(...(pal[i] || [0, 0, 0]));
  out.push(0x21, 0xff, 11, ...Buffer.from('NETSCAPE2.0'), 3, 1, 0, 0, 0); // loop for ever
  let prev = null;
  for (const f of frames) {
    const idx = new Uint8Array(w * h),
      now = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) {
      const c = near(f[i * 4], f[i * 4 + 1], f[i * 4 + 2]);
      now[i] = c;
      idx[i] = prev && prev[i] === c ? TR : c;
    }
    out.push(
      0x21,
      0xf9,
      4,
      prev ? 0x05 : 0x04,
      ...le(delayCs),
      TR,
      0,
      0x2c,
      0,
      0,
      0,
      0,
      ...le(w),
      ...le(h),
      0,
      8,
      ...lzw(idx, 8)
    );
    prev = now;
  }
  out.push(0x3b);
  return Buffer.from(out);
}
module.exports = { gif };
