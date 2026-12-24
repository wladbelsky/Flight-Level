'use strict';
/* The airfield on the ground. PURE. The runways are real; the taxiways are ours, always the same for an airport: beside
   every runway a taxiway along it, short ones between the two, an apron with its lane and stands by the main runway.
   Metres in the airport's own flat frame: x east, y north of its reference point.
   A way is a line of points a few metres apart: { x, y, h (true heading), s (metres from its start), v (the most knots
   there, by the turns ahead) }. */

const TAXI = (() => {
  const RAD = Math.PI / 180,
    M = 111194.9, // metres to a degree
    KT = 0.514444;
  const ALONG = 180, // the taxiway's middle from the runway's
    LANE = 300, // the apron's lane from the main runway's
    STAND = 372, // where the nose wheel stops
    HOLD = 95, // from the runway's middle: here one waits
    GAP = 640, // about so far apart are the short ones
    PITCH = 66, // a stand's width
    R = 42, // m: how round a turn is taken
    FAST = 19, // kt straight on
    TURN = 9, // kt in a turn
    CREEP = 5, // kt on to the stand
    SLOW = 0.55; // m/s²: how it brakes when nobody is in a hurry

  const hash = s => {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    return h >>> 0;
  };
  function frame(apt) {
    const c = Math.cos(apt.lat * RAD);
    return {
      to: (lat, lon) => [NAV.turn(apt.lon, lon) * M * c, (lat - apt.lat) * M],
      from: (x, y) => [apt.lat + y / M, ((((apt.lon + x / M / c + 180) % 360) + 360) % 360) - 180],
    };
  }

  const cache = new Map();
  /* everything on the ground there */
  function field(apt) {
    if (cache.has(apt.icao)) return cache.get(apt.icao);
    const F = frame(apt),
      runs = apt.runways.map((w, i) => {
        const a = F.to(w.a.lat, w.a.lon),
          b = F.to(w.b.lat, w.b.lon),
          L = Math.hypot(b[0] - a[0], b[1] - a[1]),
          d = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
        // u along it from its first end, v to the left of that way
        const r = { i, w, a, b, L, d, n: [-d[1], d[0]] };
        r.at = (u, v) => [a[0] + d[0] * u + r.n[0] * v, a[1] + d[1] * u + r.n[1] * v];
        r.uv = (x, y) => [(x - a[0]) * d[0] + (y - a[1]) * d[1], (x - a[0]) * r.n[0] + (y - a[1]) * r.n[1]];
        return r;
      }),
      main = runs[0],
      [ru, rv] = main.uv(0, 0),
      lean = Math.abs(rv) > 60 ? Math.sign(rv) : hash(apt.icao) % 2 ? 1 : -1;
    // the apron: near the airport's middle, where no other runway comes near it
    let uc = main.L / 2,
      most = -Infinity;
    for (const side of [lean, -lean])
      for (let k = 2; k <= 8; k++) {
        const u = (main.L * k) / 10;
        let room = 320;
        for (const r of runs.slice(1))
          for (let e = -420; e <= 420; e += 60)
            for (const v of [ALONG, LANE, STAND + 40]) {
              const [p, q] = r.uv(...main.at(u + e, side * v)),
                over = Math.max(0, -p, p - r.L);
              room = Math.min(room, Math.hypot(q, over));
            }
        const good = Math.min(room, 200) * 20 + room - Math.abs(u - ru) * 0.25 - (side === lean ? 0 : 250);
        if (good > most) {
          most = good;
          uc = u;
          main.side = side;
        }
      }
    const heart = main.at(uc, main.side * LANE);
    // the other runways' taxiways lie on the side of the apron
    const NAMES = ['A', 'C', 'D', 'E', 'F', 'G', 'H', 'J', 'K', 'M'];
    runs.forEach((r, i) => {
      if (i) r.side = Math.sign(r.uv(...heart)[1]) || 1;
      r.name = NAMES[i % NAMES.length];
      const n = Math.max(2, Math.round(r.L / GAP) + 1);
      r.exits = Array.from({ length: n }, (_, k) => ({ u: 24 + ((r.L - 48) * k) / (n - 1), name: r.name + (k + 1) }));
    });
    const stands = Array.from({ length: 9 }, (_, k) => ({
      k,
      name: String(k + 1 + (hash(apt.icao + 'g') % 3) * 10),
      u: uc + (k - 4) * PITCH,
    }));
    const g = {
      apt,
      F,
      runs,
      main,
      uc,
      stands,
      links: [uc - 360, uc + 360].map((u, i) => ({ u, name: ['L', 'N'][i] })),
    };
    cache.set(apt.icao, g);
    return g;
  }
  const runOf = (g, end) => {
    const r = g.runs.find(r => r.w === end.run);
    return { r, flip: end === end.run.b };
  };

  /* corners → a way with its turns rounded */
  function smooth(corners, radius = R) {
    const C = corners.slice(),
      out = [],
      far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    // corners too close for a turn between them are made one, and nobody turns back the way he came
    for (let i = 1; i < C.length - 1;) {
      const [a, b, c] = [C[i - 1], C[i], C[i + 1]],
        p = far(a, b),
        q = far(b, c),
        cos = ((a[0] - b[0]) * (c[0] - b[0]) + (a[1] - b[1]) * (c[1] - b[1])) / (p * q || 1);
      if (p < 30 || (q < 30 && i < C.length - 2) || cos > 0.94) {
        C.splice(i, 1);
        i = Math.max(1, i - 1);
      } else i++;
    }
    const add = (x, y) => {
      const q = out[out.length - 1];
      if (!q || Math.hypot(x - q.x, y - q.y) > 0.5) out.push({ x, y });
    };
    const line = (x0, y0, x1, y1) => {
      const n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / 8));
      for (let k = 0; k <= n; k++) add(x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n);
    };
    let [px, py] = C[0];
    for (let i = 1; i < C.length - 1; i++) {
      const [x, y] = C[i],
        a = [C[i - 1][0] - x, C[i - 1][1] - y],
        b = [C[i + 1][0] - x, C[i + 1][1] - y],
        la = Math.hypot(...a),
        lb = Math.hypot(...b),
        cos = (a[0] * b[0] + a[1] * b[1]) / la / lb,
        half = Math.acos(Math.min(1, Math.max(-1, cos))) / 2;
      if (half > 1.55) continue;
      const cut = Math.min(radius / Math.tan(half), la * 0.48, lb * 0.48),
        p = [x + (a[0] / la) * cut, y + (a[1] / la) * cut],
        q = [x + (b[0] / lb) * cut, y + (b[1] / lb) * cut];
      line(px, py, ...p);
      // a circle's arc between the two
      const r = cut * Math.tan(half),
        m = [a[0] / la + b[0] / lb, a[1] / la + b[1] / lb],
        lm = Math.hypot(...m) || 1,
        o = [x + (m[0] / lm) * (r / Math.sin(half)), y + (m[1] / lm) * (r / Math.sin(half))],
        t0 = Math.atan2(p[1] - o[1], p[0] - o[0]);
      let dt = Math.atan2(q[1] - o[1], q[0] - o[0]) - t0;
      while (dt > Math.PI) dt -= 2 * Math.PI;
      while (dt < -Math.PI) dt += 2 * Math.PI;
      const n = Math.max(3, Math.ceil((Math.abs(dt) * r) / 3));
      for (let k = 0; k <= n; k++) add(o[0] + r * Math.cos(t0 + (dt * k) / n), o[1] + r * Math.sin(t0 + (dt * k) / n));
      [px, py] = q;
    }
    line(px, py, ...C[C.length - 1]);
    let s = 0;
    out.forEach((p, i) => {
      if (i) s += Math.hypot(p.x - out[i - 1].x, p.y - out[i - 1].y);
      p.s = s;
      const a = out[Math.max(0, i - 1)],
        b = out[Math.min(out.length - 1, i + 1)];
      p.h = (Math.atan2(b.x - a.x, b.y - a.y) / RAD + 360) % 360;
    });
    return out;
  }
  /* the most speed at every point: by how it turns there, and by what comes after. `stops`: metres where it must stand;
     `runway`: up to so many metres it is still on the runway, where it may be fast and brakes harder */
  function pace(P, stops = [], { runway = 0, hard = 1.9, last = 0 } = {}) {
    const n = P.length;
    for (let i = 0; i < n; i++) {
      const a = P[Math.max(0, i - 2)],
        b = P[Math.min(n - 1, i + 2)],
        bend = Math.abs(NAV.turn(a.h, b.h)) / Math.max(4, b.s - a.s);
      P[i].v = P[i].s < runway ? (bend > 0.25 ? 14 : 200) : bend > 0.25 ? TURN : FAST;
      // (a tight turn slower still: it comes round at 8 degrees a second at most)
      if (bend > 0.25) P[i].v = Math.min(P[i].v, Math.max(2.5, 8 / bend / KT));
      if (last && P[n - 1].s - P[i].s < 38) P[i].v = Math.min(P[i].v, CREEP);
    }
    P[n - 1].v = 0;
    for (const s of stops) {
      const i = P.findIndex(p => p.s >= s);
      if (i >= 0) P[i].v = 0;
    }
    for (let i = n - 2; i >= 0; i--) {
      const a = P[i].s < runway ? hard : SLOW,
        most = Math.sqrt((P[i + 1].v * KT) ** 2 + 2 * a * (P[i + 1].s - P[i].s)) / KT;
      if (most < P[i].v) P[i].v = most;
    }
    return P;
  }
  /* where it is, `s` metres along a way */
  function along(P, s) {
    let a = 0,
      b = P.length - 1;
    if (s <= 0) return { ...P[0] };
    if (s >= P[b].s) return { ...P[b] };
    while (b - a > 1) {
      const m = (a + b) >> 1;
      if (P[m].s <= s) a = m;
      else b = m;
    }
    const f = (s - P[a].s) / (P[b].s - P[a].s || 1),
      A = P[a],
      B = P[b];
    return {
      x: A.x + (B.x - A.x) * f,
      y: A.y + (B.y - A.y) * f,
      h: (A.h + NAV.turn(A.h, B.h) * f + 360) % 360,
      s,
      v: A.v + (B.v - A.v) * f,
    };
  }

  /* where a way goes over a runway: metres at which one waits for leave. `from`, `to`: the stretch looked at (the runway
     it leads to or comes from is entered at one end of the way) */
  function crossings(g, P, from = 0, to = Infinity) {
    const out = [];
    for (const r of g.runs) {
      let was = false;
      for (const p of P) {
        if (p.s < from || p.s > to) continue;
        const [u, v] = r.uv(p.x, p.y),
          on = Math.abs(v) < 32 && u > -30 && u < r.L + 30;
        if (on && !was) {
          const back = P.filter(q => q.s < p.s && Math.abs(r.uv(q.x, q.y)[1]) >= HOLD - 1);
          out.push({ s: back.length ? back[back.length - 1].s : p.s, run: r.w });
        }
        was = on;
      }
    }
    return out.sort((a, b) => a.s - b.s);
  }

  /* the corners from the apron's lane to the taxiway beside a runway, at `u` of it; and what they are called */
  function between(g, r, u, from) {
    const m = g.main,
      lane = u0 => m.at(u0, m.side * LANE),
      taxi = u0 => m.at(u0, m.side * ALONG);
    if (r === m) {
      // the link on the way there
      const k = g.links.reduce((a, b) =>
        Math.abs(b.u - from) + Math.abs(b.u - u) < Math.abs(a.u - from) + Math.abs(a.u - u) ? b : a
      );
      return { pts: [lane(k.u), taxi(k.u), r.at(u, r.side * ALONG)], via: ['B', k.name, r.name] };
    }
    const goal = r.at(u, r.side * ALONG),
      over = m.uv(...goal)[1] * m.side < 0,
      gu = Math.min(m.L + 260, Math.max(-260, m.uv(...goal)[0])),
      k = g.links.reduce((a, b) => (Math.abs(b.u - gu) < Math.abs(a.u - gu) ? b : a)),
      pts = [lane(k.u)],
      via = ['B', k.name];
    if (over) {
      // across the main runway by the short one nearest to there
      const e = m.exits.reduce((a, b) => (Math.abs(b.u - gu) < Math.abs(a.u - gu) ? b : a));
      pts.push(taxi(k.u), taxi(e.u), m.at(e.u, -m.side * ALONG));
      via.push(m.name, e.name);
    } else pts.push(taxi(k.u));
    // on to the other's taxiway where it is nearest, then along it
    const [x, y] = pts[pts.length - 1],
      near = Math.min(r.L - 24, Math.max(24, r.uv(x, y)[0]));
    if (Math.abs(near - u) > 90) pts.push(r.at(near, r.side * ALONG));
    pts.push(goal);
    via.push(r.name);
    return { pts, via };
  }

  /* From a stand to a runway's end: { stand, push (its way backwards), out, hold (metres along `out` where one waits
     before the runway), stops, via, line: metres at which it stands lined up } */
  function departure(apt, end, stand = 4) {
    const g = field(apt),
      { r, flip } = runOf(g, end),
      m = g.main,
      st = g.stands[stand],
      e = flip ? r.exits[r.exits.length - 1] : r.exits[0],
      w = between(g, r, e.u, st.u),
      // pushed back so that it looks the way it will go
      ahead = Math.sign(m.uv(...w.pts[0])[0] - st.u) || 1,
      tail = st.u - ahead * 62,
      push = smooth([m.at(st.u, m.side * STAND), m.at(st.u, m.side * LANE), m.at(tail, m.side * LANE)], 34),
      f = flip ? -1 : 1,
      out = smooth([m.at(tail, m.side * LANE), ...w.pts, r.at(e.u, 0), r.at(e.u + f * 110, 0)]);
    // (backwards: it looks the other way than it goes)
    for (const p of push) p.h = (p.h + 180) % 360;
    const holdAt = [...out].reverse().find(p => Math.abs(r.uv(p.x, p.y)[1]) >= HOLD),
      cross = crossings(g, out, 0, holdAt.s),
      stops = [...cross.map(c => ({ s: c.s, kind: 'cross', run: c.run })), { s: holdAt.s, kind: 'hold' }];
    push.forEach(
      (p, i) =>
        (p.v = Math.min(3.2, i < push.length - 1 ? Math.sqrt(2 * 0.12 * (push[push.length - 1].s - p.s)) / KT : 0))
    );
    pace(
      out,
      stops.map(q => q.s)
    );
    return { g, r, stand: st, push, out, stops, hold: holdAt.s, via: [...w.via, e.name], u0: flip ? r.L - e.u : e.u };
  }
  /* From where it touched down (`u` metres from the threshold, `kt` fast) to a stand */
  /* `soft`: how hard it brakes without haste, m/s² */
  function arrival(apt, end, u, kt, stand = 4, soft = 1.7) {
    const g = field(apt),
      { r, flip } = runOf(g, end),
      m = g.main,
      st = g.stands[stand],
      U = x => (flip ? r.L - x : x),
      // how far it takes to be slow enough for a turn
      need = u + 90 + ((kt * KT) ** 2 - (14 * KT) ** 2) / 2 / soft,
      list = r.exits.map(e => ({ ...e, d: U(e.u) })).sort((a, b) => a.d - b.d),
      e = list.find(x => x.d >= need) || list[list.length - 1],
      w = between(g, r, e.u, st.u),
      p = [
        r.at(U(u), 0),
        r.at(e.u, 0),
        ...w.pts.slice().reverse(),
        m.at(st.u, m.side * LANE),
        m.at(st.u, m.side * STAND),
      ],
      P = smooth(p),
      clear = P.find(q => q.s > e.d - u - 60 && Math.abs(r.uv(q.x, q.y)[1]) > HOLD) || P[P.length - 1],
      off = P.find(q => q.s > e.d - u - 60 && Math.abs(r.uv(q.x, q.y)[1]) > 12) || clear,
      cross = crossings(g, P, clear.s),
      brake = Math.max(soft, ((kt * KT) ** 2 - (14 * KT) ** 2) / 2 / Math.max(120, e.d - u - 90));
    pace(
      P,
      cross.map(c => c.s),
      { runway: off.s, hard: Math.min(3.6, brake), last: 1 }
    );
    return {
      g,
      r,
      exit: e,
      stand: st,
      way: P,
      clear: clear.s,
      stops: cross.map(c => ({ s: c.s, kind: 'cross', run: c.run })),
      via: [e.name, ...w.via.slice().reverse()],
      brake,
    };
  }

  /* the taxiways as lines, for the map: [{ name, a, b }] in metres */
  function lines(g) {
    const out = [],
      m = g.main;
    for (const r of g.runs) {
      out.push({ name: r.name, a: r.at(24, r.side * ALONG), b: r.at(r.L - 24, r.side * ALONG) });
      for (const e of r.exits) out.push({ name: e.name, a: r.at(e.u, 0), b: r.at(e.u, r.side * ALONG) });
    }
    out.push({ name: 'B', a: m.at(g.uc - 420, m.side * LANE), b: m.at(g.uc + 420, m.side * LANE) });
    for (const k of g.links) out.push({ name: k.name, a: m.at(k.u, m.side * ALONG), b: m.at(k.u, m.side * LANE) });
    for (const s of g.stands) out.push({ name: '', a: m.at(s.u, m.side * LANE), b: m.at(s.u, m.side * STAND) });
    return out;
  }
  return { field, departure, arrival, along, lines, smooth, HOLD, ALONG, FAST, TURN };
})();
