'use strict';
/* The way from one airport to another. PURE.
   The runway in use by the wind → a few miles straight out → on to the airways (A* over the real network, by the level
   flown) → off them near the other airport → round on to the final approach. Where no airway goes, straight: over an
   ocean by points of whole degrees on the great circle, as such flights are filed.
   Points that are ours, not the world's, are named as a flight computer names those it makes itself: CF05L where the
   final course is met, FF05L where the descent on it begins. */

const ROUTE = (() => {
  const { dist, bearing, onward, turn } = NAV,
    net = NAV.net;
  const NEED = 5900, // ft of runway
    OUT = 5, // nm straight on after take-off
    FINAL = 15, // nm from the threshold: where the final course is met
    GLIDE = 6.5, // … where the glide path is taken down
    WIDE = 7, // nm to the side: the downwind leg
    REACH = 130, // nm round an airport in which the airways are joined or left
    CLIMB = 140, // nm from either end: there any airway will do, whatever its levels
    CHANGE = 5, // nm: what going over to another airway counts for
    DIRECT = 1.12, // a mile straight, off the airways, counts for so many …
    OCEAN = 1.06, // … one along the chain over an ocean …
    LAND = 1.22, // … and over country that has airways
    THICK = 100, // nm: airways this near on every side: such country
    AWAY = 1.5; // a mile on an airway not open at the level flown

  /* the end of a runway to use in a wind { dir (from), kt }: the most of it on the nose, the longer of two alike */
  function runway(apt, wind = { dir: 0, kt: 0 }, need = NEED) {
    let best = null,
      most = -Infinity;
    for (const e of apt.ends) {
      if (e.len < need) continue;
      const nose = wind.kt * Math.cos(((wind.dir - e.brg) * Math.PI) / 180),
        // (a calm wind leaves it to the length)
        v = nose + Math.min(4, e.len / 4000);
      if (v > most + 1e-9) {
        most = v;
        best = e;
      }
    }
    return best;
  }

  /* the level for a flight of so many miles on a course (degrees magnetic): eastward odd thousands, westward even */
  function level(nm, course) {
    const want = nm < 90 ? 90 : nm < 160 ? 160 : nm < 260 ? 240 : nm < 420 ? 310 : nm < 2600 ? 360 : 340,
      east = course < 180;
    let best = 0;
    for (let f = 50; f <= 410; f += 10) {
      if ((f / 10) % 2 !== (east ? 1 : 0)) continue;
      if (Math.abs(f - want) < Math.abs(best - want)) best = f;
    }
    return best;
  }

  const pad = (v, n) => String(Math.abs(Math.round(v))).padStart(n, '0'),
    /* a point of whole degrees: N50W030 */
    degrees = (la, lo) => (la < 0 ? 'S' : 'N') + pad(la, 2) + (lo < 0 ? 'W' : 'E') + pad(lo, 3);

  /* the points of whole degrees along the great circle: every ten degrees of longitude, or five of latitude where the
     way runs north or south */
  function chain(a, b) {
    const total = dist(a.lat, a.lon, b.lat, b.lon),
      out = [];
    if (total < 500) return out;
    const n = Math.ceil(total / 10);
    let was = null;
    for (let i = 1; i < n; i++) {
      const f = i / n,
        d = total / NAV.R,
        A = Math.sin((1 - f) * d) / Math.sin(d),
        B = Math.sin(f * d) / Math.sin(d),
        r = Math.PI / 180,
        x = A * Math.cos(a.lat * r) * Math.cos(a.lon * r) + B * Math.cos(b.lat * r) * Math.cos(b.lon * r),
        y = A * Math.cos(a.lat * r) * Math.sin(a.lon * r) + B * Math.cos(b.lat * r) * Math.sin(b.lon * r),
        z = A * Math.sin(a.lat * r) + B * Math.sin(b.lat * r),
        la = Math.atan2(z, Math.hypot(x, y)) / r,
        lo = Math.atan2(y, x) / r;
      const cur = { la, lo, x: Math.floor(lo / 10), y: Math.floor(la / 5) };
      if (was) {
        const steep = Math.abs(la - was.la) * 1.0 > Math.abs(turn(was.lo, lo)) * Math.cos(la * r) * 1.4;
        if (steep ? cur.y !== was.y : cur.x !== was.x) {
          const p = steep
            ? { lat: Math.max(cur.y, was.y) * 5, lon: Math.round(lo) }
            : { lat: Math.round(la), lon: Math.abs(cur.x - was.x) > 5 ? 180 : Math.max(cur.x, was.x) * 10 };
          if (p.lon === -180) p.lon = 180;
          const q = out[out.length - 1];
          if (!q || dist(q.lat, q.lon, p.lat, p.lon) > 120) out.push(p);
        }
      }
      was = cur;
    }
    return out.filter(p => dist(a.lat, a.lon, p.lat, p.lon) > 150 && dist(b.lat, b.lon, p.lat, p.lon) > 150);
  }

  /* a heap of [cost, node] */
  class Heap {
    constructor() {
      this.k = [];
      this.v = [];
    }
    push(k, v) {
      const { k: K, v: V } = this;
      let i = K.length;
      K.push(k);
      V.push(v);
      while (i) {
        const p = (i - 1) >> 1;
        if (K[p] <= k) break;
        K[i] = K[p];
        V[i] = V[p];
        i = p;
      }
      K[i] = k;
      V[i] = v;
    }
    pop() {
      const { k: K, v: V } = this,
        top = V[0],
        k = K.pop(),
        v = V.pop(),
        n = K.length;
      if (n) {
        let i = 0;
        for (;;) {
          let c = 2 * i + 1;
          if (c >= n) break;
          if (c + 1 < n && K[c + 1] < K[c]) c++;
          if (K[c] >= k) break;
          K[i] = K[c];
          V[i] = V[c];
          i = c;
        }
        K[i] = k;
        V[i] = v;
      }
      return top;
    }
    get size() {
      return this.k.length;
    }
  }

  /* the cheapest way over the network from S { lat, lon } to T, at level FL: → [{ name, lat, lon, via, node }], both
     ends left out; `via`: the airway that leads to the point, '' straight. `away(la, lo)`: a place not to be flown
     through (a storm): how many miles it counts for */
  function across(S, T, FL, away = null) {
    const N = net.N,
      far = chain(S, T),
      M = N + far.length,
      iT = M,
      total = dist(S.lat, S.lon, T.lat, T.lon),
      limit = total * 1.22 + 160,
      la = i => (i === iT ? T.lat : i < N ? net.lat[i] : far[i - N].lat),
      lo = i => (i === iT ? T.lon : i < N ? net.lon[i] : far[i - N].lon),
      cost = new Float64Array(M + 1).fill(Infinity),
      from = new Int32Array(M + 1).fill(-1),
      by = new Array(M + 1),
      done = new Uint8Array(M + 1),
      heap = new Heap(),
      // the miles from the start and to the end, reckoned once a point
      F = new Float64Array(M + 1).fill(-1),
      G = new Float64Array(M + 1).fill(-1),
      h = i => (F[i] < 0 ? (F[i] = dist(la(i), lo(i), T.lat, T.lon)) : F[i]),
      s = i => (G[i] < 0 ? (G[i] = dist(S.lat, S.lon, la(i), lo(i))) : G[i]),
      // … the bearing one comes to it on
      IN = new Float64Array(M + 1),
      over = new Map(),
      reach = Math.min(REACH, Math.max(25, total * 0.45));
    // where the airways may be left for the airport: how far it is from there
    const exits = new Map(NAV.nearPoints(T.lat, T.lon, reach)),
      // the points of the network near each of the ocean's
      hop = far.map((p, i) => {
        const near = NAV.nearPoints(p.lat, p.lon, 260).filter(([, d]) => d > 25);
        // (points on every side, not a coast on one)
        const four = new Set(
          near.filter(([, d]) => d < THICK).map(([n]) => Math.floor(bearing(p.lat, p.lon, net.lat[n], net.lon[n]) / 90))
        );
        p.k = four.size > 2 ? LAND : 0;
        const some = near.filter((_, j) => j < 10 || j % Math.ceil(near.length / 14) === 0);
        for (const [n] of some) {
          if (!over.has(n)) over.set(n, []);
          over.get(n).push(N + i);
        }
        return some;
      });
    function relax(i, j, nm, factor, way, extra = 0) {
      if (done[j]) return;
      const least = (i < 0 ? 0 : cost[i]) + nm * factor + extra;
      if (least >= cost[j] || s(j) + h(j) > limit) return;
      // a sharp turn costs as much as the miles it takes
      const b = i < 0 ? S.brg : IN[i],
        to = bearing(i < 0 ? S.lat : la(i), i < 0 ? S.lon : lo(i), la(j), lo(j));
      let bend = 0;
      if (b !== undefined && b !== null) {
        const t = Math.abs(turn(b, to));
        // (leaving an airport one may turn right round)
        bend = i < 0 ? (t / 180) * 12 : t > 25 ? ((t - 25) / 65) ** 2 * 14 : 0;
        if (i >= 0 && t > 115) return;
      }
      const c = least + bend + (away ? away(la(j), lo(j)) : 0);
      if (c >= cost[j]) return;
      cost[j] = c;
      from[j] = i;
      by[j] = way;
      // (as it is on arriving, not on leaving: over a long leg the two differ)
      IN[j] = (bearing(la(j), lo(j), i < 0 ? S.lat : la(i), i < 0 ? S.lon : lo(i)) + 180) % 360;
      heap.push(c + h(j), j);
    }
    // straight there, if it is near or nothing else leads there
    relax(-1, iT, total, total < 60 ? 1 : 1.35, '');
    for (const [n, d] of NAV.nearPoints(S.lat, S.lon, reach)) if (d > 4) relax(-1, n, d, 1.04, '');
    far.forEach((p, i) => relax(-1, N + i, dist(S.lat, S.lon, p.lat, p.lon), (p.k || DIRECT) + 0.08, ''));
    while (heap.size) {
      const i = heap.pop();
      if (i === iT) break;
      if (done[i]) continue;
      done[i] = 1;
      if (i < N) {
        const was = by[i],
          near = Math.min(h(i), s(i)) < CLIMB;
        for (let k = net.head[i]; k < net.head[i + 1]; k++) {
          const e = net.link[k],
            j = net.ea[e] === i ? net.eb[e] : net.ea[e],
            W = net.ways[net.ew[e]],
            stay = W.includes(was),
            open = near || (FL >= net.base(e) && FL <= net.top(e));
          relax(i, j, net.len[e], open ? 1 : AWAY, stay ? was : W[0], stay ? 0 : CHANGE);
        }
        if (exits.has(i)) relax(i, iT, exits.get(i), 1.04, '');
        for (const j of over.get(i) || []) relax(i, j, dist(la(i), lo(i), la(j), lo(j)), far[j - N].k || DIRECT, '');
      } else {
        const k = i - N;
        if (k + 1 < far.length)
          relax(
            i,
            i + 1,
            dist(far[k].lat, far[k].lon, far[k + 1].lat, far[k + 1].lon),
            Math.max(far[k].k, far[k + 1].k) || OCEAN,
            ''
          );
        for (const [n, d] of hop[k]) relax(i, n, d, far[k].k || DIRECT, '');
        relax(i, iT, h(i), (far[k].k || DIRECT) + 0.08, '');
      }
    }
    const out = [];
    for (let i = from[iT]; i >= 0; i = from[i])
      out.unshift({
        name: i < N ? net.names[i] : degrees(la(i), lo(i)),
        lat: la(i),
        lon: lo(i),
        via: by[i],
        node: i < N ? i : -1,
      });
    return out;
  }

  /* the points of an approach to a runway's end, coming from a place */
  function approach(end, lat, lon) {
    const back = (end.brg + 180) % 360,
      at = nm => onward(end.lat, end.lon, back, nm),
      P = (name, [la, lo], kind) => ({ name, lat: la, lon: lo, via: '', kind }),
      cf = at(FINAL),
      list = [P('CF' + end.id, cf, 'final'), P('FF' + end.id, at(GLIDE), 'glide')],
      t = turn(bearing(lat, lon, ...cf), end.brg);
    // coming from ahead of the runway: past it on a downwind leg, and a base leg
    if (Math.abs(t) > 95) {
      const off = NAV.offWay(lat, lon, end.lat, end.lon, ...onward(end.lat, end.lon, end.brg, 60))[0],
        side = (end.brg + (off >= 0 ? 90 : -90) + 360) % 360;
      list.unshift(
        P('DW' + end.id, onward(...at(1), side, WIDE), 'downwind'),
        P('BL' + end.id, onward(...at(FINAL + 2), side, WIDE), 'base')
      );
    }
    return list;
  }

  /* The whole way. `from`: an airport, or where the aeroplane is now ({ lat, lon, brg, level }). `o`: { windFrom, windTo
     ({ dir, kt }), depEnd, arrEnd (runways' ends, if already given), level, away }.
     → { from, to, dep, arr, level, pts, nm, gc, text } or null; pts from the start to the threshold, each { name, lat,
     lon, via, kind, nm (from the start) } */
  function build(from, to, o = {}) {
    const onGround = !!from.icao,
      dep = onGround ? o.depEnd || runway(from, o.windFrom) : null,
      arr = o.arrEnd || runway(to, o.windTo);
    if (!arr || (onGround && !dep)) return null;
    const gc = dist(from.lat, from.lon, to.lat, to.lon),
      course = NAV.magnetic(bearing(from.lat, from.lon, to.lat, to.lon), from.lat, from.lon),
      FL = o.level || level(gc, course),
      head = [];
    let S;
    if (onGround) {
      const off = onward(dep.other.lat, dep.other.lon, dep.brg, OUT);
      head.push({ name: 'RW' + dep.id, lat: dep.lat, lon: dep.lon, via: '', kind: 'takeoff' });
      head.push({
        name: 'D' + String(Math.round(NAV.magnetic(dep.brg, dep.lat, dep.lon)) || 360).padStart(3, '0') + pad(OUT, 1),
        lat: off[0],
        lon: off[1],
        via: '',
        kind: 'out',
      });
      S = { lat: off[0], lon: off[1], brg: dep.brg };
    } else {
      head.push({ name: 'PPOS', lat: from.lat, lon: from.lon, via: '', kind: 'here' });
      S = from;
    }
    // the airways are left for the place where the approach begins; which that is depends on where one comes from
    let app = approach(arr, S.lat, S.lon),
      mid = across(S, app[0], FL, o.away);
    const last = mid[mid.length - 1];
    if (last) {
      app = approach(arr, last.lat, last.lon);
      // (a point so near the approach that the turn would not be made is left out)
      while (mid.length && dist(mid[mid.length - 1].lat, mid[mid.length - 1].lon, app[0].lat, app[0].lon) < 8)
        mid.pop();
    }
    const pts = [
      ...head,
      ...mid.map(p => ({ ...p, kind: 'way' })),
      ...app,
      { name: 'RW' + arr.id, lat: arr.lat, lon: arr.lon, via: '', kind: 'land' },
    ];
    let nm = 0;
    pts.forEach((p, i) => {
      if (i) nm += dist(pts[i - 1].lat, pts[i - 1].lon, p.lat, p.lon);
      p.nm = nm;
    });
    return { from, to, dep, arr, level: FL, pts, nm, gc, text: text(from, to, mid) };
  }

  /* as it would be filed: UAAA DCT ALM A357 AKB DCT UACC */
  function text(from, to, mid) {
    const out = [from.icao || 'PPOS'];
    mid.forEach((p, i) => {
      const next = mid[i + 1];
      if (!i || p.via !== mid[i - 1].via || !p.via) out.push(p.via && i ? p.via : 'DCT');
      // a point is named where the airway changes
      if (!next || !next.via || next.via !== p.via || !i) out.push(p.name);
      else if (!p.via) out.push(p.name);
    });
    out.push('DCT', to.icao);
    return out.join(' ');
  }

  /* the next airport chosen by itself: `rnd` a random stream, `seen` a Set of codes already visited, `span` [least,
     most] nm. Bigger ones and ones not seen likelier */
  function pickNext(here, rnd, seen = new Set(), span = [180, 1600]) {
    const cand = [];
    let sum = 0;
    for (const a of NAV.airports) {
      if (!a.sched || a === here) continue;
      const d = dist(here.lat, here.lon, a.lat, a.lon);
      if (d < span[0] || d > span[1]) continue;
      const w = (a.sched === 2 ? 5 : 1) * (seen.has(a.icao) ? 0.2 : 1);
      sum += w;
      cand.push([a, w]);
    }
    // (on an island far from everything: whatever is nearest)
    if (!cand.length) {
      let best = null,
        least = Infinity;
      for (const a of NAV.airports) {
        const d = a === here ? Infinity : dist(here.lat, here.lon, a.lat, a.lon);
        if (d > 60 && d < least) [best, least] = [a, d];
      }
      return best;
    }
    let x = rnd() * sum;
    for (const [a, w] of cand) if ((x -= w) <= 0) return a;
    return cand[cand.length - 1][0];
  }

  return { build, runway, level, approach, across, chain, pickNext, NEED, FINAL, GLIDE };
})();
