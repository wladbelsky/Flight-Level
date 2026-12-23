'use strict';
/* The navigation database (js/data/nav.js, baked by tools/build_nav.py) as things to ask. PURE: no DOM, no clock.
   Distances in nautical miles, angles in degrees from true north, on a sphere. */

const NAV = (() => {
  const R = 3440.065,
    RAD = Math.PI / 180;

  /* ---------- the globe ---------- */
  function dist(a, b, c, d) {
    const p = a * RAD,
      q = c * RAD,
      h = Math.sin((q - p) / 2) ** 2 + Math.cos(p) * Math.cos(q) * Math.sin(((d - b) * RAD) / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  function bearing(a, b, c, d) {
    const p = a * RAD,
      q = c * RAD,
      l = (d - b) * RAD;
    return (
      (Math.atan2(Math.sin(l) * Math.cos(q), Math.cos(p) * Math.sin(q) - Math.sin(p) * Math.cos(q) * Math.cos(l)) /
        RAD +
        360) %
      360
    );
  }
  /* the place `nm` away on a bearing → [lat, lon] */
  function onward(lat, lon, brg, nm) {
    const p = lat * RAD,
      b = brg * RAD,
      d = nm / R,
      q = Math.asin(Math.sin(p) * Math.cos(d) + Math.cos(p) * Math.sin(d) * Math.cos(b)),
      m = lon * RAD + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(p), Math.cos(d) - Math.sin(p) * Math.sin(q));
    return [q / RAD, ((((m / RAD + 180) % 360) + 360) % 360) - 180];
  }
  /* how far off the way from A to B a place is (right of it positive) and how far along it */
  function offWay(la, lo, a, b, c, d) {
    const t = dist(a, b, la, lo) / R,
      u = (bearing(a, b, la, lo) - bearing(a, b, c, d)) * RAD,
      x = Math.asin(Math.sin(t) * Math.sin(u)),
      y = Math.atan2(Math.sin(t) * Math.cos(u), Math.cos(t));
    return [x * R, y * R];
  }
  /* the smallest turn from one bearing to another, right positive */
  const turn = (a, b) => ((((b - a) % 360) + 540) % 360) - 180;

  /* ---------- the magnetic variation (east positive) ---------- */
  function variation(lat, lon) {
    const { step, deg10 } = DATA_VAR,
      y = Math.min(180 / step - 1e-6, Math.max(0, (lat + 90) / step)),
      x = Math.min(360 / step - 1e-6, Math.max(0, ((((lon + 180) % 360) + 360) % 360) / step)),
      i = Math.floor(y),
      j = Math.floor(x),
      f = y - i,
      g = x - j,
      a = deg10[i][j] / 10,
      // (near a pole it runs through 180: the four corners are taken the short way round)
      at = (p, q) => a + turn(a, deg10[p][q] / 10),
      v = (a * (1 - g) + at(i, j + 1) * g) * (1 - f) + (at(i + 1, j) * (1 - g) + at(i + 1, j + 1) * g) * f;
    return ((((v + 180) % 360) + 360) % 360) - 180;
  }
  const magnetic = (brg, lat, lon) => (((brg - variation(lat, lon)) % 360) + 360) % 360;

  /* ---------- airports ---------- */
  /* a runway's end: `id` the name at the threshold where one lands or starts, `brg` the way one runs from it */
  const airports = DATA_APT.map(([icao, iata, name, city, cc, lat, lon, elev, sched, runs, freq], i) => {
    const a = { i, icao, iata, name, city, cc, lat, lon, elev, sched, freq, ends: [] };
    a.runways = runs.map(([le, he, len, p, q, r, s, e, f]) => {
      const w = { len, a: null, b: null },
        brg = bearing(p, q, r, s),
        back = bearing(r, s, p, q);
      w.a = { apt: a, run: w, id: le, lat: p, lon: q, elev: e, brg, len };
      w.b = { apt: a, run: w, id: he, lat: r, lon: s, elev: f, brg: back, len };
      w.a.other = w.b;
      w.b.other = w.a;
      a.ends.push(w.a, w.b);
      return w;
    });
    return a;
  });
  const byCode = new Map();
  for (const a of airports) if (a.iata) byCode.set(a.iata, a);
  for (const a of airports) byCode.set(a.icao, a);
  const find = code => byCode.get(String(code).trim().toUpperCase()) || null;
  const country = cc => DATA_COUNTRY[cc] || cc;

  /* ---------- radio beacons as they are today ---------- */
  const beacons = DATA_NAVAID.map(([id, name, kind, freq, lat, lon]) => ({
    id,
    name,
    kind: kind[0], // V a VOR, N an NDB, D a DME alone
    dme: kind[0] === 'D' || kind.endsWith('+'),
    freq,
    lat,
    lon,
  }));

  /* ---------- the airways: points and the segments between them ---------- */
  const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)),
    A = DATA_AWY,
    names = A.names.split(' '),
    N = names.length,
    deg = s => Float64Array.from(new Int32Array(bytes(s).buffer), v => v / 1e4),
    lat = deg(A.lat),
    lon = deg(A.lon),
    ea = new Uint16Array(bytes(A.a).buffer),
    eb = new Uint16Array(bytes(A.b).buffer),
    lo = bytes(A.lo),
    hi = bytes(A.hi),
    ew = new Uint16Array(bytes(A.w).buffer),
    ways = A.ways.split(' ').map(w => w.split('-')),
    E = ea.length;
  /* every point's segments, one after another: those of point i are link[head[i]] … link[head[i + 1] − 1] */
  const head = new Uint32Array(N + 1),
    link = new Uint32Array(2 * E),
    len = new Float32Array(E);
  for (let e = 0; e < E; e++) {
    head[ea[e] + 1]++;
    head[eb[e] + 1]++;
    len[e] = dist(lat[ea[e]], lon[ea[e]], lat[eb[e]], lon[eb[e]]);
  }
  for (let i = 0; i < N; i++) head[i + 1] += head[i];
  {
    const at = head.slice();
    for (let e = 0; e < E; e++) {
      link[at[ea[e]]++] = e;
      link[at[eb[e]]++] = e;
    }
  }
  const radio = new Map(A.radio.map(([i, kind, freq, name]) => [i, { kind, freq, name }]));
  const net = {
    N,
    E,
    names,
    lat,
    lon,
    ea,
    eb,
    ew,
    ways,
    len,
    head,
    link,
    radio,
    base: e => (lo[e] & 127) * 5,
    top: e => hi[e] * 5,
    high: e => lo[e] >> 7 === 1,
  };

  /* ---------- what lies near ---------- */
  /* things with a place, in cells of `CELL` degrees */
  const CELL = 2;
  function grid(n, la, ln) {
    const cells = new Map(),
      W = 360 / CELL;
    for (let i = 0; i < n; i++) {
      // (180° is −180°)
      const k = Math.floor((la(i) + 90) / CELL) * 1000 + (Math.floor((ln(i) + 180) / CELL) % W);
      if (!cells.has(k)) cells.set(k, []);
      cells.get(k).push(i);
    }
    /* → [[index, nm], …] within `nm`, the nearest first */
    return (p, q, nm) => {
      const out = [],
        dy = nm / 60,
        far = Math.min(89.9, Math.abs(p) + dy),
        dx = far > 88 ? 180 : Math.min(180, dy / Math.cos(far * RAD)),
        y0 = Math.floor((Math.max(-90, p - dy) + 90) / CELL),
        y1 = Math.floor((Math.min(90, p + dy) + 90) / CELL),
        x0 = Math.floor((q - dx + 180) / CELL),
        n = Math.min(W, Math.floor((q + dx + 180) / CELL) - x0 + 1);
      for (let y = y0; y <= y1; y++)
        for (let j = 0; j < n; j++)
          for (const i of cells.get(y * 1000 + ((((x0 + j) % W) + W) % W)) || []) {
            const d = dist(p, q, la(i), ln(i));
            if (d <= nm) out.push([i, d]);
          }
      return out.sort((a, b) => a[1] - b[1]);
    };
  }
  const nearPoints = grid(
      N,
      i => lat[i],
      i => lon[i]
    ),
    nearAirports = grid(
      airports.length,
      i => airports[i].lat,
      i => airports[i].lon
    ),
    nearBeacons = grid(
      beacons.length,
      i => beacons[i].lat,
      i => beacons[i].lon
    );

  return {
    R,
    dist,
    bearing,
    onward,
    offWay,
    turn,
    variation,
    magnetic,
    airports,
    find,
    country,
    beacons,
    net,
    nearPoints,
    nearAirports,
    nearBeacons,
  };
})();
