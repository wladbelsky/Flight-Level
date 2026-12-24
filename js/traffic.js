'use strict';
/* The other aeroplanes. PURE. `TRAFFIC.create()` → a watch: `near(lat, lon, ms, o)` → those there are round a place now:
   { id, call, kind, lat, lon, alt (ft), vs (ft/min), trk, gs, apt, rwy }, kind: 'over' (along an airway), 'arr' / 'dep' (into and out
   of an airport). Like the weather they follow from place and time alone: whoever asks sees the same ones, after a reload as well.
   Along the airways runs a stream either way, thinned out to what the region and the hour of the day are like; at an airport one lands
   every few minutes and one leaves in between, on the runway in use. All airlines are made up. */
const TRAFFIC = (() => {
  const RAD = Math.PI / 180,
    LINES =
      'NORDVIK CALDERA SILVERPINE OSTREL BRAMBLE TOLMIN VESPERA QUILLON AMBERLINE MISTRALIS KORUND LARKSPUR DUNMORE PALOMIR ORLANTA STENFJORD TARKANA VELUNA ISOLDE HALCYR'.split(
        ' '
      ),
    REACH = 90, // nm: farther off nobody asks
    KT = 455, // the speed along the airways
    T = 19, // minutes between two of a stream, before it is thinned out
    hold = (x, a, b) => (x < a ? a : x > b ? b : x);
  function hash(...a) {
    let h = 2166136261;
    for (const v of a) {
      const s = String(v);
      for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
      h = Math.imul(h ^ (h >>> 15), 2246822507);
    }
    return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
  }
  const name = id => {
    const h = hash(id, 'call');
    return `${LINES[Math.floor(h * LINES.length)]} ${100 + Math.floor(hash(id, 'no') * 899)}`;
  };

  /* ---------- the airways as lines ---------- */
  const N = NAV.net;
  let edges = null; // way → its segments
  const lines = new Map(); // way → [{ p: points, s: miles to each }]
  function paths(w) {
    if (!edges) {
      edges = new Map();
      for (let e = 0; e < N.E; e++) {
        if (!N.high(e)) continue;
        if (!edges.has(N.ew[e])) edges.set(N.ew[e], []);
        edges.get(N.ew[e]).push(e);
      }
    }
    if (lines.has(w)) return lines.get(w);
    const mine = edges.get(w) || [],
      at = new Map(),
      free = new Set(mine),
      out = [];
    for (const e of mine)
      for (const p of [N.ea[e], N.eb[e]]) {
        if (!at.has(p)) at.set(p, []);
        at.get(p).push(e);
      }
    // from an end along till it ends; what is left over (a ring, a branch) from anywhere
    const starts = [...at.keys()].filter(p => at.get(p).length === 1).concat([...at.keys()]);
    for (const from of starts) {
      const p = [from],
        s = [0];
      for (let q = from; ;) {
        const e = at.get(q).find(e => free.has(e));
        if (e === undefined) break;
        free.delete(e);
        q = N.ea[e] === q ? N.eb[e] : N.ea[e];
        p.push(q);
        s.push(s[s.length - 1] + N.len[e]);
      }
      if (p.length > 1) out.push({ p, s });
    }
    lines.set(w, out);
    return out;
  }

  /* the runway in use: ours where we go, else by the wind, looked at every twenty minutes */
  const used = new Map();
  function runway(a, ms, own) {
    if (own && own.icao === a.icao) {
      const e = a.ends.find(e => e.id === own.rwy);
      if (e) return e;
    }
    const k = a.icao + Math.floor(ms / 12e5);
    if (!used.has(k)) {
      if (used.size > 200) used.clear();
      used.set(k, ROUTE.runway(a, AIR.wind(a.lat, a.lon, a.elev, ms)));
    }
    return used.get(k);
  }
  /* minutes between two landings */
  const every = a => (a.sched === 2 ? 4.5 : a.sched ? 15 : 0);

  function create() {
    let cell = '', // what is known of the airways round here
      here = null;
    const kept = new Map(); // id → its level: who is seen once is not lost again by a count that has changed
    function region(lat, lon) {
      const key = Math.round(lat / 2) + ',' + Math.round(lon / 2);
      if (key === cell) return here;
      cell = key;
      const la = hold(Math.round(lat / 2) * 2, -88, 88),
        lo = Math.round(lon / 2) * 2,
        R = REACH + 110,
        ways = new Set(),
        streams = [];
      for (const [i] of NAV.nearPoints(la, lo, R))
        for (let k = N.head[i]; k < N.head[i + 1]; k++) if (N.high(N.link[k])) ways.add(N.ew[N.link[k]]);
      let miles = 0;
      for (const w of ways)
        paths(w).forEach((l, j) => {
          // the part of it that lies near
          let a = Infinity,
            b = -Infinity;
          l.p.forEach((p, i) => {
            if (NAV.dist(la, lo, N.lat[p], N.lon[p]) > R) return;
            a = Math.min(a, l.s[Math.max(0, i - 1)]);
            b = Math.max(b, l.s[Math.min(l.s.length - 1, i + 1)]);
          });
          if (b <= a) return;
          miles += b - a;
          for (const way of [1, -1]) streams.push({ id: `${w}.${j}.${way}`, l, way, a, b, len: l.s[l.s.length - 1] });
        });
      const big = NAV.nearAirports(la, lo, 260).filter(([i]) => NAV.airports[i].sched === 2).length;
      // how many there should be within `R`, against how many the streams would give
      here = { streams, share: (5 + Math.min(70, big * 1.7)) / Math.max(1, ((2 * miles) / KT) * (60 / T)) };
      return here;
    }

    function over(out, lat, lon, ms, o) {
      const { streams, share } = region(lat, lon),
        // (few fly by night)
        hour = (((ms / 3600e3 + lon / 15) % 24) + 24) % 24,
        busy = hour > 6 && hour < 22 ? 1 : 0.4,
        min = ms / 6e4;
      for (const q of streams) {
        // which of the stream are on the part that lies near now
        const from = q.way > 0 ? q.a : q.len - q.b,
          to = q.way > 0 ? q.b : q.len - q.a,
          first = Math.floor((min - (to / KT) * 60) / T) - 1,
          last = Math.ceil((min - (from / KT) * 60) / T);
        for (let n = first; n <= last; n++) {
          const id = `${q.id}.${n}`;
          if (!kept.has(id) && hash(id) > share * busy) continue;
          const s = ((min - (n + 0.8 * hash(id, 'late')) * T) / 60) * KT;
          if (s < from || s > to) continue;
          const d = q.way > 0 ? s : q.len - s,
            S = q.l.s;
          let i = 1;
          while (i < S.length - 1 && S[i] < d) i++;
          const [a, b] = [q.l.p[i - 1], q.l.p[i]],
            brg = NAV.bearing(N.lat[a], N.lon[a], N.lat[b], N.lon[b]),
            [la, lo] = NAV.onward(N.lat[a], N.lon[a], brg, d - S[i - 1]);
          if (NAV.dist(lat, lon, la, lo) > REACH) continue;
          const trk = q.way > 0 ? brg : (brg + 180) % 360;
          if (!kept.has(id)) {
            // eastward the odd levels, westward the even ones; never ours
            const low = hash(id, 'low') < 0.18;
            let fl = (low ? 17 : 29) + 2 * Math.floor(hash(id, 'fl') * (low ? 5 : 6)) + (trk < 180 ? 0 : 1);
            if (o.level && Math.abs(fl * 10 - o.level) < 9) fl += 2;
            if (kept.size > 400) for (const k of [...kept.keys()].slice(0, 200)) kept.delete(k);
            kept.set(id, fl * 1000);
          }
          out.push({ id, call: name(id), kind: 'over', lat: la, lon: lo, alt: kept.get(id), vs: 0, trk, gs: KT });
        }
      }
    }

    /* into and out of an airport: by the minutes to the touchdown or since the start of the run */
    function port(out, a, ms, o) {
      const mine = (o.ends || []).some(e => e.icao === a.icao),
        gap = every(a) || (mine ? 22 : 0);
      if (!gap) return;
      const own = (o.ends || []).find(e => e.icao === a.icao),
        e = runway(a, ms, own),
        min = ms / 6e4,
        hour = (((min / 60 + a.lon / 15) % 24) + 24) % 24;
      if (!e) return;
      const quiet = hour < 6 ? 0.35 : 0.85,
        along = m => NAV.onward(e.lat, e.lon, e.brg, m);
      for (let n = Math.floor((min - 13) / gap); n <= Math.ceil((min + 15) / gap); n++) {
        // ---- landing
        const id = `${a.icao}.a.${n}`,
          t = (n + 0.3 * hash(id, 'late')) * gap,
          left = t - min; // minutes to the touchdown
        // (nobody lands while we do, or while we stand on the runway)
        const ours = own && own.at && Math.abs(t - own.at / 6e4) < 2.6;
        if (hash(id) < quiet && !ours && left < 13 && left > -0.75) {
          const d = left <= 0 ? 0 : left < 2.2 ? left * 2.35 : 5.17 + (left - 2.2) * (3.1 + Math.min(1.6, left * 0.12)),
            side = hash(id, 'side') < 0.5 ? -1 : 1,
            off = side * (35 + 95 * hash(id, 'from')),
            fin = 9.5;
          let p,
            trk = e.brg;
          if (left <= 0) p = along(0.25 + 0.75 * (1 - Math.pow(1 + left / 0.75, 2)));
          else if (d <= fin) p = along(-d + 0.17);
          else {
            const q = along(-fin + 0.17);
            p = NAV.onward(q[0], q[1], e.brg + 180 + off, d - fin);
            trk = (e.brg + off + 360) % 360;
          }
          const high = a.elev + Math.min(318 * d, 3000 + 230 * Math.max(0, d - fin), 12000);
          out.push({
            id,
            call: name(id),
            kind: 'arr',
            lat: p[0],
            lon: p[1],
            alt: high,
            vs: left <= 0 ? 0 : d < fin ? -750 : high < a.elev + 12000 ? -1100 : 0,
            trk,
            gs: left <= 0 ? 60 : d < 5 ? 140 : 210,
            apt: a.icao,
            rwy: e.id,
            left,
          });
        }
        // ---- taking off, between two landings
        const id2 = `${a.icao}.d.${n}`,
          t2 = (n + 0.62) * gap,
          gone = min - t2;
        if (hash(id2) < quiet && gone > 0 && gone < 12 && !(own && own.at && Math.abs(t2 - own.at / 6e4) < 2.6)) {
          const run = 0.6,
            d = gone < run ? 1.05 * Math.pow(gone / run, 2) : 1.05 + (gone - run) * (2.7 + Math.min(2.6, gone * 0.3)),
            straight = 4.5,
            out_ = (e.brg + (hash(id2, 'to') * 2 - 1) * 130 + 360) % 360,
            q = along(Math.min(d, straight)),
            p = d > straight ? NAV.onward(q[0], q[1], out_, d - straight) : q;
          out.push({
            id: id2,
            call: name(id2),
            kind: 'dep',
            lat: p[0],
            lon: p[1],
            alt: a.elev + Math.max(0, gone - run) * 2300,
            vs: gone > run ? 2300 : 0,
            trk: d > straight ? out_ : e.brg,
            gs: gone < run ? 90 : 160 + Math.min(200, gone * 28),
            apt: a.icao,
            rwy: e.id,
            left: -gone,
          });
        }
      }
    }

    /* `o`: { alt, air: are we flying, level: our cruising level (FL), ends: [{ icao, rwy, at }]: our airports, their runways, and when (ms)
       the runway is ours } */
    function near(lat, lon, ms, o = {}) {
      const out = [];
      over(out, lat, lon, ms, o);
      for (const [i] of NAV.nearAirports(lat, lon, 55)) {
        const a = NAV.airports[i];
        if (a.sched || (o.ends || []).some(e => e.icao === a.icao)) port(out, a, ms, o);
      }
      for (const t of out) t.nm = NAV.dist(lat, lon, t.lat, t.lon);
      // (the controllers keep them clear of us: whoever would come too near is not there)
      return out
        .filter(t => t.nm <= REACH && !(o.air && t.nm < 2.6 && Math.abs(t.alt - o.alt) < 850))
        .sort((a, b) => a.nm - b.nm);
    }
    return { near };
  }
  return { create, REACH, LINES };
})();
