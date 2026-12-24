'use strict';
/* What the map is drawn from: coasts, lakes, borders (js/data/land.js) and the ground's heights (js/data/terrain.js), cut
   into pieces that can be asked for by place. `CHART.lines(kind, lat, lon, nm)`, `CHART.height(lat, lon)` in feet. */

const CHART = (() => {
  const PIECE = 48; // points to a piece
  const kinds = {};
  /* a kind's blob → its points and its pieces, each with a middle and how far it reaches */
  function open(kind) {
    if (kinds[kind]) return kinds[kind];
    const raw = atob(DATA_LAND[kind]),
      b = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) b[i] = raw.charCodeAt(i);
    const v = new DataView(b.buffer),
      P = [],
      list = [];
    let at = 0;
    while (at < b.length) {
      let la = v.getInt32(at, true),
        lo = v.getInt32(at + 4, true);
      const n = v.getInt32(at + 8, true);
      at += 12;
      let start = P.length / 2;
      P.push(la / 1000, lo / 1000);
      for (let i = 1; i < n; i++, at += 4) {
        la += v.getInt16(at, true);
        lo += v.getInt16(at + 2, true);
        P.push(la / 1000, lo / 1000);
        if (P.length / 2 - start > PIECE || i === n - 1) {
          list.push([start, P.length / 2]);
          // (the next piece begins where this one ends)
          start = P.length / 2 - 1;
        }
      }
    }
    const pts = Float32Array.from(P),
      m = list.length,
      from = new Uint32Array(m),
      to = new Uint32Array(m),
      lat = new Float32Array(m),
      lon = new Float32Array(m),
      size = new Float32Array(m),
      rows = Array.from({ length: 180 }, () => []);
    list.forEach(([a, z], i) => {
      from[i] = a;
      to[i] = z;
      const c = (a + z) >> 1;
      lat[i] = pts[2 * c];
      lon[i] = pts[2 * c + 1];
      let far = 0;
      for (let k = a; k < z; k++) far = Math.max(far, NAV.dist(lat[i], lon[i], pts[2 * k], pts[2 * k + 1]));
      size[i] = far;
      rows[Math.min(179, Math.max(0, Math.floor(lat[i] + 90)))].push(i);
    });
    return (kinds[kind] = { pts, from, to, lat, lon, size, rows });
  }
  /* the pieces that come within `nm` of a place: `draw(pts, from, to)` for each */
  function lines(kind, la, lo, nm, draw) {
    const K = open(kind),
      reach = nm / 60 + 4,
      a = Math.max(0, Math.floor(la - reach + 90)),
      b = Math.min(179, Math.floor(la + reach + 90));
    for (let r = a; r <= b; r++)
      for (const i of K.rows[r])
        if (NAV.dist(la, lo, K.lat[i], K.lon[i]) - K.size[i] < nm) draw(K.pts, K.from[i], K.to[i]);
  }

  /* ---------- the ground ---------- */
  let ground = null,
    W = 0,
    H = 0;
  async function load() {
    // (unpacked now, not in the middle of a flight)
    for (const k in DATA_LAND) open(k);
    const img = new Image();
    img.src = 'data:image/png;base64,' + DATA_TERRAIN.png;
    await img.decode();
    W = img.width;
    H = img.height;
    const cv = document.createElement('canvas'),
      // (read in strips: the whole of it at once would be 26 MB)
      S = 100;
    cv.width = W;
    cv.height = S;
    const g = cv.getContext('2d', { willReadFrequently: true });
    ground = new Uint8Array(W * H);
    for (let y = 0; y < H; y += S) {
      g.drawImage(img, 0, -y);
      const d = g.getImageData(0, 0, W, S).data;
      for (let i = 0, n = Math.min(S, H - y) * W; i < n; i++) ground[y * W + i] = d[4 * i];
    }
  }
  /* the highest ground about a place, feet */
  function height(la, lo) {
    if (!ground) return 0;
    const y = Math.min(H - 1, Math.max(0, Math.floor((90 - la) * DATA_TERRAIN.step))),
      x = Math.floor((((lo + 180) % 360) + 360) * DATA_TERRAIN.step) % W;
    return ground[y * W + x] * 100;
  }
  /* smooth between the cells' middles */
  function smooth(la, lo) {
    if (!ground) return 0;
    const s = DATA_TERRAIN.step,
      y = Math.min(H - 1.001, Math.max(0, (90 - la) * s - 0.5)),
      x = (((((lo + 180) % 360) + 360) % 360) * s - 0.5 + W) % W,
      i = Math.floor(y),
      j = Math.floor(x),
      f = y - i,
      g = x - j,
      k = (j + 1) % W,
      a = ground[i * W + j],
      b = ground[i * W + k],
      c = ground[(i + 1) * W + j],
      d = ground[(i + 1) * W + k];
    return (a + (b - a) * g + (c + (d - c) * g - a - (b - a) * g) * f) * 100;
  }
  return { open, lines, load, height, smooth, ready: () => !!ground };
})();
