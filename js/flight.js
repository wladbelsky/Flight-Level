'use strict';
/* The flight, from stand to stand. PURE: time comes in as steps and one starting moment; nothing here knows of the
   panel. `FLIGHT.create({ at, ms, seed })` → a flight: `st` (all there is to keep: plain data), `S` (what the
   instruments show), `step(dt)`, `go(code)`, `events` (what has happened since they were last taken).
   Phases: PARK → PUSH → TAXI → HOLD → LINEUP → TAKEOFF → CLIMB → CRUISE → DESCENT → APPROACH → FLARE → ROLLOUT →
   TAXIIN → SHUTDOWN → PARK.
   The aeroplane is a point with a mass: thrust, drag and climb share its energy; it banks to turn. Along the ground it
   follows a drawn way (js/taxi.js). */

const FLIGHT = (() => {
  const { G, KT } = PLANE,
    FT = 0.3048,
    NM = 1852,
    RAD = Math.PI / 180;
  const GLIDE = Math.tan(3 * RAD) * (NM / FT), // ft to a mile on the glide path
    OVER = 50, // ft over the threshold
    BANK = 25,
    SPARE = 11000, // kg of fuel beyond what the flight needs
    HANDS = 600, // s: a hand's number stands so long untouched, then the plan is flown again
    TURNROUND = 600, // s on the stand before the next flight is chosen by itself (`st.rest`: another time)
    RADAR = 110; // nm: how far ahead storms are looked for
  const near = (x, y, d) => (x < y ? Math.min(y, x + d) : Math.max(y, x - d)),
    hold = (x, a, b) => (x < a ? a : x > b ? b : x),
    stream = seed => () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };

  /* where the descent flattens to slow down to 250 knots: miles before the threshold, its two ends */
  const LEVEL = 8;
  function gate(e) {
    const g = Math.max(10000, e + 6000);
    return [10 + (g - (e + OVER + GLIDE * ROUTE.GLIDE)) / 300, g];
  }
  /* how high to be, so many miles before the threshold (whose height is `e`): the glide path; a level stretch to meet
     it on; down at 300 feet a mile; slowing to 250 knots about 10 000 feet; above it steeper */
  function profile(d, e) {
    const cap = e + OVER + GLIDE * ROUTE.GLIDE;
    if (d <= ROUTE.GLIDE) return e + OVER + GLIDE * d;
    if (d <= 10) return cap;
    const [d1, g] = gate(e);
    if (d <= d1) return cap + (d - 10) * 300;
    if (d <= d1 + LEVEL) return g + (d - d1) * 50;
    return g + 50 * LEVEL + (d - d1 - LEVEL) * 325;
  }

  function create(o = {}) {
    const events = [],
      say = (k, data = {}) => events.push({ k, ms: st.ms, ...data });
    let st = o.st || {
      phase: 'PARK',
      t: 0, // s in this phase
      ms: o.ms || 0,
      seed: o.seed || 1,
      trip: 0,
      at: o.at || 'UAAA', // the airport it stands at or came from
      to: null,
      stand: 4,
      seen: [],
      wait: o.wait ?? 20,
      auto: o.auto ?? true,
      fuel: 14000,
      kg: PLANE.EMPTY + PLANE.LOAD, // without fuel
      n1: [0, 0],
      run: [0, 0], // how far each engine has come to life, 0 … 1
      flap: 0,
      flapSet: 0,
      gear: 1,
      gearSet: 1,
      brake: 0,
      roll: 0,
      pitch: 0,
      vs: 0,
      tas: 0,
      s: 0, // metres along the way on the ground
      pause: 0,
      stop: 0,
    };
    const S = {};
    let W = null, // the way on the ground, made again from `st` when it is not there
      R = null, // the route's airports and runways' ends
      turnRate = 0,
      fd = [0, 0],
      wind = { dir: 0, kt: 0 },
      lastWind = -1e12,
      sky = { veil: 0, wet: 0, ice: 0, rough: 0, near: null };
    const apt = code => NAV.find(code),
      A = () => apt(st.at),
      rnd = k => stream(st.seed * 7919 + st.trip * 104729 + k * 31)();
    const phase = p => {
      st.phase = p;
      st.t = 0;
      say(p);
    };
    const ends = () => {
      const key = [st.trip, st.route.from, st.route.to, st.route.dep, st.route.arr].join();
      if (!R || R.key !== key) {
        const a = apt(st.route.from),
          b = apt(st.route.to);
        R = {
          key,
          a,
          b,
          dep: a && a.ends.find(e => e.id === st.route.dep),
          arr: b.ends.find(e => e.id === st.route.arr),
        };
      }
      return R;
    };
    const mass = () => st.kg + st.fuel;

    /* the stand it is parked at: its place */
    function park() {
      const g = TAXI.field(A()),
        m = g.main,
        s = g.stands[st.stand],
        [x, y] = m.at(s.u, m.side * 372),
        [p, q] = m.at(s.u, m.side * 300);
      [st.lat, st.lon] = g.F.from(x, y);
      st.hdg = (Math.atan2(x - p, y - q) / RAD + 360) % 360;
      st.alt = A().elev;
      st.tas = st.vs = st.roll = st.pitch = 0;
      W = null;
    }

    /* ---------- where to ---------- */
    /* the wind behind it along a route, on the whole, knots */
    function tailwind(pts, nm, level) {
      let tail = 0;
      for (const f of [0.15, 0.35, 0.5, 0.65, 0.85]) {
        const i = Math.max(
            1,
            pts.findIndex(p => p.nm >= f * nm)
          ),
          p = pts[i],
          w = AIR.wind(p.lat, p.lon, level * 100, st.ms);
        tail -= (w.kt * Math.cos((w.dir - NAV.bearing(pts[i - 1].lat, pts[i - 1].lon, p.lat, p.lon)) * RAD)) / 5;
      }
      return tail;
    }
    const slim = pts => pts.map(({ name, lat, lon, via, kind, nm }) => ({ name, lat, lon, via, kind, nm })),
      AIRBORNE = ['CLIMB', 'CRUISE', 'DESCENT'];
    /* A new destination: → '' or why not. On the stand and while it taxies the flight is planned anew (from the runway it
       is going to), in the air the way goes on from here; when it is too late for either it is the flight after this one */
    function go(code) {
      const b = apt(code);
      if (!b) return 'NOT IN DATA BASE';
      if (st.to === b.icao) return 'ALREADY GOING THERE';
      if (AIRBORNE.includes(st.phase)) return reroute(b);
      if (['PARK', 'PUSH', 'TAXI'].includes(st.phase)) return plan(b);
      if (NAV.dist(ends().b.lat, ends().b.lon, b.lat, b.lon) < 40) return 'TOO NEAR';
      st.then = b.icao;
      say('THEN', { to: b.icao });
      return '';
    }
    function plan(b, arrEnd = null) {
      if (b === A()) return 'ALREADY THERE';
      const a = A(),
        gc = NAV.dist(a.lat, a.lon, b.lat, b.lon),
        moving = st.phase !== 'PARK';
      if (gc < 40) return 'TOO NEAR';
      if (PLANE.fuelFor(gc * 1.04) > PLANE.TANKS) return 'BEYOND RANGE';
      const r = ROUTE.build(a, b, {
        windFrom: AIR.wind(a.lat, a.lon, a.elev, st.ms),
        windTo: AIR.wind(b.lat, b.lon, b.elev, st.ms),
        depEnd: moving ? ends().dep : null,
        arrEnd,
      });
      if (!r) return 'NO RUNWAY';
      const fuel = PLANE.fuelFor(r.nm, tailwind(r.pts, r.nm, r.level));
      if (fuel > PLANE.TANKS) return 'BEYOND RANGE';
      if (moving && fuel - 1500 > st.fuel) return 'NOT ENOUGH FUEL';
      const same = st.to === b.icao;
      st.to = b.icao;
      if (!moving && !same) st.trip++;
      st.route = {
        from: a.icao,
        to: b.icao,
        dep: r.dep.id,
        arr: r.arr.id,
        level: r.level,
        nm: r.nm,
        gc: r.gc,
        text: r.text,
        pts: slim(r.pts),
      };
      st.leg = 1;
      st.togo = r.nm;
      if (!moving) {
        // (and some more, for a change of mind on the way; what is in the tanks already stays there)
        st.load = Math.max(st.fuel, 9000, Math.min(PLANE.TANKS, PLANE.MOST - st.kg, fuel + SPARE));
        // it runs in faster than at a real stand: in some forty seconds
        const need = st.load - st.fuel;
        st.pump = Math.max(250, need / 40);
        if (o.quick) st.fuel = st.load;
        st.wait = o.quick ? Math.min(st.wait, 1) : Math.max(25, need / st.pump + 12);
        if (need > 100) say('FUEL', { kg: st.load });
      }
      say(moving ? 'CHANGE' : 'ROUTE', { to: b.icao, text: r.text });
      return '';
    }
    /* from where it flies now */
    function reroute(b, arrEnd = null, what = 'DIVERT') {
      const gc = NAV.dist(st.lat, st.lon, b.lat, b.lon);
      if (gc < 35) return 'TOO NEAR';
      let level = st.route.level;
      if (st.phase !== 'CRUISE') {
        // (in the climb and the descent the level is chosen again, never under the height it has)
        const course = NAV.magnetic(NAV.bearing(st.lat, st.lon, b.lat, b.lon), st.lat, st.lon);
        level = Math.max(ROUTE.level(gc + st.alt / 330, course), Math.ceil(st.alt / 1000) * 10);
      }
      const r = ROUTE.build({ lat: st.lat, lon: st.lon, brg: st.track }, b, {
        windTo: AIR.wind(b.lat, b.lon, b.elev, st.ms),
        level,
        arrEnd,
      });
      if (!r) return 'NO RUNWAY';
      return onward(r.pts, { to: b.icao, arr: r.arr.id, level, gc: r.gc, text: r.text }, what);
    }
    /* go on along these points instead, if height and fuel allow */
    function onward(pts, change, what) {
      const nm = pts[pts.length - 1].nm,
        to = apt(change.to || st.to),
        level = change.level || st.route.level;
      if (profile(nm, to.elev) < st.alt - 3500) return 'TOO HIGH, TOO NEAR';
      if (PLANE.fuelFor(nm, tailwind(pts, nm, level)) - 4000 > st.fuel) return 'NOT ENOUGH FUEL';
      Object.assign(st.route, { mid: true, nm, pts: slim(pts) }, change);
      st.to = st.route.to;
      st.leg = 1;
      st.togo = nm;
      if (what && st.ap) st.ap.hdg = null;
      if (st.phase === 'DESCENT' && profile(nm, to.elev) > st.alt + 3000 && level * 100 > st.alt + 2000) phase('CLIMB');
      if (what) say(what, { to: st.to, name: pts[1].name, arr: st.route.arr });
      return '';
    }
    /* straight to a point of the route (its number in `route.pts`), leaving out those before it */
    function direct(i) {
      if (!AIRBORNE.includes(st.phase)) return 'ONLY IN FLIGHT';
      const P = st.route.pts;
      if (!(i >= st.leg && i < P.length - 2)) return 'NOT ON ROUTE';
      if (i === st.leg && P[i - 1].kind === 'here') return 'ALREADY DIRECT';
      return onward(through(P.slice(i)), {}, 'DIRECT');
    }
    /* another runway to land on */
    function land(id) {
      if (!st.to) return 'NO ROUTE';
      const b = ends().b,
        e = b.ends.find(e => e.id === id);
      if (!e) return 'NOT IN DATA BASE';
      if (id === st.route.arr) return 'ALREADY SET';
      let why = 'TOO LATE';
      if (AIRBORNE.includes(st.phase)) why = st.togo < 40 ? why : reroute(b, e);
      else if (['PARK', 'PUSH', 'TAXI'].includes(st.phase)) why = plan(b, e);
      // (one's own choice stands, whatever the wind does)
      if (!why) st.route.picked = true;
      return why;
    }
    /* the route's points still ahead: { i, name, via, crs (magnetic), nm (from the one before), togo, ft, ms } */
    function legs() {
      if (!st.route || !st.to) return [];
      const P = st.route.pts,
        air = S.ra > 0,
        from = air ? st.leg : 1,
        done = air ? st.route.nm - st.togo : 0,
        gs = Math.max(air ? st.gs : 0, 250),
        // (a climb as steep as it is now, or as usual)
        up = air && st.vs > 300 ? (st.vs * 60) / st.gs : 210;
      return P.slice(from).map((p, k) => {
        const i = from + k,
          q = air && !k ? st : P[i - 1],
          ahead = p.nm - done,
          e = ends().arr.elev;
        return {
          i,
          name: p.name,
          via: p.via,
          kind: p.kind,
          crs: Math.round(NAV.magnetic(NAV.bearing(q.lat, q.lon, p.lat, p.lon), q.lat, q.lon)) || 360,
          nm: air && !k ? ahead : p.nm - P[i - 1].nm,
          togo: ahead,
          ft:
            p.kind === 'land' ? e : Math.min(profile(st.route.nm - p.nm, e), st.route.level * 100, st.alt + ahead * up),
          ms: st.ms + (ahead / gs) * 3600e3 + (air ? 0 : 900e3),
        };
      });
    }

    /* ---------- on the ground ---------- */
    const way = () => {
      if (W) return W;
      if (st.phase === 'ROLLOUT' || st.phase === 'TAXIIN')
        W = TAXI.arrival(ends().b, ends().arr, st.down[0], st.down[1], st.stand);
      else W = TAXI.departure(ends().a, ends().dep, st.stand);
      return W;
    };
    /* `dt` seconds along a way; `sign` −1: backwards (pushed) */
    function roll(P, dt, { up = 0.32, down = 0.7 } = {}) {
      const a = TAXI.along(P, st.s),
        want = Math.max(st.s < P[P.length - 1].s - 0.3 && a.v < 1 && !st.pause ? 1.2 : 0, a.v);
      // (a stop is held by `pause`)
      const v0 = st.tas * KT,
        v = near(v0, st.pause > 0 ? 0 : want * KT, (st.pause > 0 || want * KT < v0 ? down : up) * dt);
      st.s = Math.min(P[P.length - 1].s, st.s + ((v0 + v) / 2) * dt);
      st.tas = v / KT;
      const b = TAXI.along(P, st.s),
        g = way().g;
      turnRate = NAV.turn(st.hdg, b.h) / dt;
      st.hdg = b.h;
      [st.lat, st.lon] = g.F.from(b.x, b.y);
      return b;
    }
    /* the engines on the ground: a push to get going, then little more than idle */
    function taxiPower(dt, want) {
      const push = st.pause > 0 ? 0 : st.tas < 3 && want > 4 ? 13 : want - st.tas > 2 ? 6 : want > 14 ? 1.5 : 0;
      for (const i of [0, 1]) spool(i, PLANE.IDLE.ground + push, dt);
    }
    function spool(i, want, dt) {
      const r = st.run[i];
      if (r < 1) {
        // coming to life, or running down
        st.n1[i] = PLANE.IDLE.ground * r;
        return;
      }
      const slow = st.n1[i] < 45 ? 2.6 : 1.1;
      st.n1[i] += hold((want - st.n1[i]) * (1 - Math.exp(-dt / slow)), -14 * dt, 11 * dt);
    }

    /* ---------- in the air ---------- */
    function steer(dt) {
      const P = st.route.pts;
      let a = P[st.leg - 1],
        b = P[st.leg];
      const gs = st.gs || st.tas;
      let [x, al] = NAV.offWay(st.lat, st.lon, a.lat, a.lon, b.lat, b.lon),
        len = b.nm - a.nm;
      // on to the next leg in time to turn on to it
      while (st.leg < P.length - 1) {
        const c = P[st.leg + 1],
          bend = Math.abs(NAV.turn(NAV.bearing(st.lat, st.lon, b.lat, b.lon), NAV.bearing(b.lat, b.lon, c.lat, c.lon))),
          r = (gs * KT) ** 2 / (G * Math.tan(BANK * 0.85 * RAD)) / NM,
          lead = Math.min(r * Math.tan(Math.min(bend, 130) * 0.5 * RAD) + gs / 900, (c.nm - b.nm) * 0.6 + 0.3, 11);
        if (len - al > lead) break;
        st.leg++;
        say('PASS', { name: b.name });
        if (b.kind === 'round') say('WXCLEAR', { name: c.name });
        [a, b] = [b, c];
        [x, al] = NAV.offWay(st.lat, st.lon, a.lat, a.lon, b.lat, b.lon);
        len = b.nm - a.nm;
      }
      st.togo = P[P.length - 1].nm - b.nm + Math.max(0, len - al);
      st.xtk = x;
      // it looks at a place on the line some way ahead
      const final = st.leg >= P.length - 2,
        look = Math.max(0.35, (gs * (final ? 14 : 22)) / 3600),
        q = NAV.onward(a.lat, a.lon, NAV.bearing(a.lat, a.lon, b.lat, b.lon), Math.max(0, al) + look),
        off = NAV.turn(st.track ?? st.hdg, NAV.bearing(st.lat, st.lon, ...q)),
        most = S.ra < 400 ? 8 : st.phase === 'CRUISE' ? 22 : BANK,
        want = hold(off * (final ? 1.9 : 1.5), -most, most);
      fd[0] = want - st.roll;
      st.roll += hold((want - st.roll) * 0.9, -5.5, 5.5) * dt;
      return off;
    }
    /* ---------- the hand on the autopilot's knobs ---------- */
    /* st.ap: { hdg (magnetic) or null, vert null | 'alt' | 'vs' | 'flch', alt, vs, spd or null, t (s since it was last
       touched) }. What is null is flown as planned. */
    const lateral = dt => (st.ap && st.ap.hdg !== null ? heading(dt, st.ap.hdg) : steer(dt));
    const chosen = (vt, sp) =>
      st.ap && st.ap.spd !== null
        ? hold(st.ap.spd, sp.least[st.flapSet] ?? sp.least[0], Math.min(S.vmo - 6, st.flap > 0.5 ? 240 : 400))
        : vt;
    function heading(dt, mag) {
      const P = st.route.pts,
        goal = (mag + NAV.variation(st.lat, st.lon) + 360) % 360,
        want = hold(NAV.turn(st.hdg, goal) * 1.3, -BANK, BANK);
      fd[0] = want - st.roll;
      st.roll += hold((want - st.roll) * 0.9, -5.5, 5.5) * dt;
      // which of the route's points lies before it now, and how far it would be over that one
      while (
        st.leg < P.length - 4 &&
        NAV.dist(st.lat, st.lon, P[st.leg + 1].lat, P[st.leg + 1].lon) < P[st.leg + 1].nm - P[st.leg].nm
      )
        st.leg++;
      const a = P[st.leg - 1],
        b = P[st.leg];
      st.xtk = NAV.offWay(st.lat, st.lon, a.lat, a.lon, b.lat, b.lon)[0];
      st.togo = P[P.length - 1].nm - b.nm + NAV.dist(st.lat, st.lon, b.lat, b.lon);
    }
    /* the height by hand: → was it */
    function byHand(dt, vt) {
      const ap = st.ap;
      if (!ap || !ap.vert) return false;
      const left = ap.alt - st.alt;
      if (ap.vert !== 'alt' && Math.abs(left) < Math.max(70, Math.abs(st.vs) * 0.22)) ap.vert = 'alt';
      if (ap.vert === 'alt') fly(dt, { vt, vs: hold(left * 4.5, -2200, 2200) });
      else if (ap.vert === 'vs') fly(dt, { vt, vs: ap.vs });
      else if (left > 0) fly(dt, { vt, open: PLANE.climb(st.alt) });
      else fly(dt, { vt, open: 0, sink: true });
      return true;
    }
    /* `what`: hdg, alt (climb or descend to it), vs ({ vs, alt }), hold (this height), spd → '' or why not */
    function hand(what, v) {
      if (['APPROACH', 'FLARE'].includes(st.phase)) return 'ON APPROACH';
      if (!AIRBORNE.includes(st.phase)) return 'ONLY IN FLIGHT';
      if (st.togo < 34) return 'ON APPROACH';
      const ap = st.ap || (st.ap = { hdg: null, vert: null, alt: 0, vs: 0, spd: null, t: 0 });
      ap.t = 0;
      if (what === 'hdg') ap.hdg = v;
      if (what === 'spd') ap.spd = v;
      if (what === 'alt') [ap.vert, ap.alt] = ['flch', hold(v, 1000, 43000)];
      if (what === 'vs') [ap.vert, ap.vs, ap.alt] = ['vs', hold(v.vs, -6000, 6000), hold(v.alt, 1000, 43000)];
      if (what === 'hold') [ap.vert, ap.alt] = ['alt', Math.round((st.alt + st.vs * 0.08) / 100) * 100];
      return '';
    }
    /* back to the plan: 'lat', 'vert', 'spd' or 'all'; `why` when it is not the hand that gives it back */
    function give(what, why = '') {
      const ap = st.ap;
      if (!ap) return;
      const lat = ap.hdg !== null && (what === 'lat' || what === 'all'),
        vert = ap.vert && (what === 'vert' || what === 'all');
      if (what === 'spd' || what === 'all') ap.spd = null;
      if (lat) ap.hdg = null;
      if (vert) ap.vert = null;
      if (ap.hdg === null && !ap.vert && ap.spd === null) st.ap = null;
      if (lat) rejoin();
      if (vert) level();
      if (lat || vert || why) say('BACK', { why, name: lat ? st.route.pts[st.leg].name : '' });
    }
    /* on to the route again: straight to the first of its points that lies ahead and leaves room to come down; else the
       approach planned anew; else a longer way round, out on the runway's line */
    function rejoin() {
      const P = st.route.pts;
      for (let i = st.leg; i < P.length - 2; i++) {
        const p = P[i],
          aside = Math.abs(NAV.turn(st.track, NAV.bearing(st.lat, st.lon, p.lat, p.lon)));
        if (aside > 100 && i < P.length - 3) continue;
        if (!onward(through(P.slice(i)), {}, '')) return;
      }
      if (reroute(ends().b, ends().arr, '')) stretch();
    }
    /* these points from here, their miles reckoned */
    function through(points) {
      const pts = [{ name: 'PPOS', lat: st.lat, lon: st.lon, via: '', kind: 'here' }, ...points.map(p => ({ ...p }))];
      pts[1].via = '';
      let nm = 0;
      pts.forEach((p, k) => {
        if (k) nm += NAV.dist(pts[k - 1].lat, pts[k - 1].lon, p.lat, p.lon);
        p.nm = nm;
      });
      return pts;
    }
    function stretch() {
      const e = ends().arr,
        fin = st.route.pts.slice(-3);
      for (const out of [40, 60, 85, 115]) {
        const [lat, lon] = NAV.onward(e.lat, e.lon, e.brg + 180, out),
          pts = through([{ name: 'XF' + e.id, lat, lon, via: '', kind: 'way' }, ...fin]),
          nm = pts[pts.length - 1].nm;
        if (profile(nm, e.elev) < st.alt - 3500 && out < 115) continue;
        Object.assign(st.route, { mid: true, nm, pts: slim(pts) });
        st.leg = 1;
        st.togo = nm;
        return;
      }
    }
    /* up, level or down: whichever the plan wants from here */
    function level() {
      const e = ends().arr.elev;
      if (profile(st.togo, e) < st.alt - 3500) stretch();
      if (st.alt > st.route.level * 100 + 300) st.route.level = Math.min(430, Math.ceil(st.alt / 1000) * 10);
      const top = st.route.level * 100;
      phase(profile(st.togo, e) < st.alt + 300 ? 'DESCENT' : st.alt < top - 300 ? 'CLIMB' : 'CRUISE');
    }
    /* ---------- the weather on the way ---------- */
    const CLEAR = 8; // nm kept from a storm's edge
    /* how a way of points leads past the storms, as they will stand when it gets there:
       → { in: how many of its places (every 4 nm) lie too near one, at: the first of them, s: that storm, brg } */
    function past(pts, list, off) {
      const out = { in: 0, at: -1, s: null, brg: 0 },
        gs = Math.max(250, st.gs);
      for (let k = 1; k < pts.length; k++) {
        const a = pts[k - 1],
          b = pts[k];
        if (a.nm > RADAR) break;
        const brg = NAV.bearing(a.lat, a.lon, b.lat, b.lon);
        for (let d = Math.ceil(a.nm / 4) * 4; d < Math.min(b.nm, RADAR); d += 4) {
          const [la, lo] = NAV.onward(a.lat, a.lon, brg, d - a.nm);
          for (const s of list) {
            const [p, q] = WEATHER.place(s.s, st.ms + (d / gs) * 3600e3);
            if (NAV.dist(la, lo, p, q) > s.r + off) continue;
            if (!out.in) Object.assign(out, { at: d, s, brg, p, q });
            out.in++;
            break;
          }
        }
      }
      return out;
    }
    /* a storm on the way is flown round, on the side that costs less; with no way round it goes through */
    function around() {
      if ((st.ap && (st.ap.hdg !== null || st.ap.vert)) || st.togo < 75) return;
      if (st.alt - st.ground < 7000 || st.ms - (st.rounded || 0) < 200e3) return;
      const top = Math.max(st.alt, st.phase === 'CLIMB' ? Math.min(st.route.level * 100, st.alt + 15000) : 0),
        list = WEATHER.storms(st.lat, st.lon, RADAR + 90, st.ms).filter(s => s.force > 0.25 && s.top > top - 1500);
      if (!list.length) return;
      const P = st.route.pts,
        now = through(P.slice(st.leg)),
        hit = past(now, list, CLEAR - 4);
      if (!hit.in || hit.at < 8) return;
      const rest = P.slice(st.leg).filter(p => p.kind !== 'round'),
        nm0 = now[now.length - 1].nm;
      let best = null,
        least = hit.in * 12 * 0.75;
      for (const side of [-1, 1])
        for (const off of [0, 10, 25, 45, 70]) {
          const wide = hit.s.r + CLEAR + 3 + off,
            [lat, lon] = NAV.onward(hit.p, hit.q, hit.brg + 90 * side, wide),
            turn = Math.abs(NAV.turn(st.track, NAV.bearing(st.lat, st.lon, lat, lon)));
          if (turn > 80) continue;
          // back on to the route at the first point that is well past it (never past the approach's first)
          const far = NAV.dist(st.lat, st.lon, lat, lon) + wide * 0.7 + 8,
            i = rest.findIndex((p, k) => k >= rest.length - 3 || NAV.dist(st.lat, st.lon, p.lat, p.lon) > far),
            pts = through([{ name: side < 0 ? 'DEVL' : 'DEVR', lat, lon, via: '', kind: 'round' }, ...rest.slice(i)]),
            cost = pts[pts.length - 1].nm - nm0 + 12 * past(pts, list, CLEAR).in;
          if (cost < least) [best, least] = [{ pts, side, wide }, cost];
        }
      st.rounded = st.ms;
      if (!best || onward(best.pts, {}, '')) return;
      // how far off the way that takes it, as it is asked for: in fives
      const x = NAV.offWay(best.pts[1].lat, best.pts[1].lon, now[0].lat, now[0].lon, now[1].lat, now[1].lon)[0];
      say('AROUND', { side: best.side < 0 ? 'LEFT' : 'RIGHT', nm: Math.max(5, Math.round(Math.abs(x) / 5) * 5) });
    }
    /* the wind there may have turned since the runway was chosen: once, some way out, it is looked at again */
    function runway() {
      if (st.togo > 120 || st.togo < 60 || st.turned === st.trip || st.route.picked) return;
      if (st.ap && (st.ap.hdg !== null || st.ap.vert)) return;
      st.turned = st.trip;
      const { b, arr } = ends(),
        w = AIR.wind(b.lat, b.lon, b.elev, st.ms),
        nose = e => w.kt * Math.cos((w.dir - e.brg) * RAD),
        e = ROUTE.runway(b, w);
      if (e && e !== arr && nose(arr) < -5) reroute(b, e, 'RUNWAY');
    }

    /* what takes the hand off the knobs */
    function guard(dt) {
      const ap = st.ap;
      ap.t += dt;
      let why = '';
      if (ap.hdg !== null || ap.vert) {
        // the ground here and some miles ahead
        let top = st.ground;
        if (o.ground)
          for (const d of [0, 2, 4, 7])
            top = Math.max(top, o.ground(...NAV.onward(st.lat, st.lon, st.track ?? st.hdg, d)));
        if (st.alt < top + 1500 && st.vs < 300) {
          st.route.level = Math.max(st.route.level, Math.ceil((top + 3000) / 1000) * 10);
          why = 'TERRAIN';
        } else if (st.togo < 33) why = 'APPROACH';
        else if (PLANE.fuelFor(st.togo) - 5000 > st.fuel) why = 'FUEL';
      }
      if (!why && st.limit !== 0 && ap.t > (st.limit || HANDS)) why = 'TIME';
      if (why) give('all', why);
      if (why === 'TERRAIN') phase('CLIMB');
    }

    /* thrust, drag and climb. `open`: this much thrust, and what is over goes into climbing; else the climb is given
       (`vs`, ft/min) and the thrust holds the speed `vt` */
    function fly(dt, { vt, open = null, vs = 0, sink = false }) {
      S.want = vt;
      const air = AIR.at(st.alt),
        rho = air.rho,
        m = st.tas / air.a,
        kg = mass(),
        V = Math.max(60, st.tas * KT),
        ias = S.ias,
        x = { flap: st.flap, gear: st.gear, brake: st.brake, bank: st.roll * RAD },
        D = PLANE.drag(kg, st.tas, rho, m, x),
        most = PLANE.thrust(rho, m),
        T = (most / 2) * (PLANE.partOf(st.n1[0]) * +(st.run[0] >= 1) + PLANE.partOf(st.n1[1]) * +(st.run[1] >= 1));
      let part, climb;
      if (open !== null) {
        const a = hold((vt - ias) * 0.055, -0.35, 0.5);
        // (too fast still, after a dive: the thrust waits till the climb has taken the speed off)
        part = open * hold(1 - (ias - vt - 6) / 14, 0, 1);
        // (`sink`: down with the engines idling, as steep as the speed asks)
        climb = (((T - D) / kg - a) / G) * V * (60 / FT);
        climb = sink ? hold(climb, -4200, -300) : hold(climb, st.alt - st.ground < 1500 ? 700 : 250, 4200);
        st.brake = near(st.brake, 0, dt);
      } else {
        const a = hold((vt - ias) * 0.09, -0.9, 0.7);
        climb = vs;
        part = (D + kg * (a + (G * climb * (FT / 60)) / V)) / most;
        // (no steeper than the engines can hold the speed)
        const can = PLANE.climb(st.alt) + 0.06;
        if (climb > 0 && part > can && ias < vt - 8)
          climb = Math.min(climb, ((most * can - D) / kg / G) * V * (60 / FT));
        // too fast with the engines idling: the brakes on the wings
        const fast = ias - vt;
        st.brake = near(
          st.brake,
          st.flap < 20 && part < 0.02 && fast > 7 ? hold(fast / 22, 0.3, 1) : fast < 2 || st.flap >= 20 ? 0 : st.brake,
          dt / 2.5
        );
      }
      const n1 = hold(PLANE.n1Of(part), PLANE.IDLE.air, PLANE.n1Of(PLANE.TAKEOFF));
      for (const i of [0, 1]) spool(i, n1, dt);
      // near the fastest it may fly it goes down no steeper than its drag can bear
      if (climb < 0 && ias > S.vmo - 9) climb = Math.max(climb, ((-D / kg) * 0.85 * V * (60 / FT)) / G);
      st.vs += hold((climb - st.vs) * (1 - Math.exp(-dt / 2)), -330 * dt, 330 * dt);
      const acc = (T - D) / kg - (G * st.vs * (FT / 60)) / V;
      st.tas += (acc / KT) * dt;
      st.alt += (st.vs / 60) * dt;
      // where the nose stands: the way it goes, and the angle the wing needs
      const cl = PLANE.lift(kg, st.tas, rho, st.roll * RAD),
        gamma = Math.asin(hold((st.vs * (FT / 60)) / V, -0.3, 0.3)) / RAD,
        want = hold(gamma + (cl - PLANE.by(PLANE.CL0, st.flap)) / 0.095, -8, 17);
      fd[1] = want - st.pitch;
      st.pitch += hold((want - st.pitch) * 1.1, -2.6, 2.6) * dt;
      // the turn, and over the ground
      turnRate = ((G * Math.tan(st.roll * RAD)) / V / RAD) * 1;
      st.hdg = (st.hdg + turnRate * dt + 360) % 360;
      travel(dt);
    }
    function travel(dt) {
      const w = (wind.dir + 180) * RAD,
        x = st.tas * Math.sin(st.hdg * RAD) + wind.kt * Math.sin(w),
        y = st.tas * Math.cos(st.hdg * RAD) + wind.kt * Math.cos(w);
      st.gs = Math.hypot(x, y);
      st.track = (Math.atan2(x, y) / RAD + 360) % 360;
      [st.lat, st.lon] = NAV.onward(st.lat, st.lon, st.track, (st.gs * dt) / 3600);
    }
    /* the speed to fly in a climb or a descent, by the height: 250 to 10 000 feet, 290, then Mach 0.79 */
    const schedule = ft => Math.min(ft < 10000 ? 250 : 290, AIR.ias(0.79, ft));

    /* ---------- the phases ---------- */
    const DO = {
      PARK(dt) {
        st.tas = 0;
        // the tanks are filled while the flight is made ready
        if (st.load > st.fuel) {
          st.fuel = Math.min(st.load, st.fuel + (st.pump || 500) * dt);
          if (st.fuel >= st.load) say('FUELLED', { kg: st.fuel });
        }
        if (
          !st.to &&
          !st.then &&
          st.auto &&
          ((st.t <= dt + 1e-9 && st.wait > 90) || (st.wait > 60 && st.wait - dt <= 60))
        )
          say('REST', { sec: st.wait });
        st.wait -= dt;
        for (const i of [0, 1]) {
          st.run[i] = Math.max(0, st.run[i] - dt / 22);
          st.n1[i] = PLANE.IDLE.ground * st.run[i];
        }
        if (st.wait > 0 || (st.to && st.load > st.fuel)) return;
        if (!st.to && st.then) {
          const to = st.then,
            why = plan(apt(to));
          st.then = null;
          if (why) say('REFUSED', { to, why });
          return;
        }
        if (!st.to) {
          if (!st.auto) return void (st.wait = 5);
          const r = stream(st.seed * 131 + (st.trip + 1) * 977);
          for (let k = 0; k < 12; k++)
            if (!go(ROUTE.pickNext(A(), r, new Set(st.seen), st.span || o.span).icao)) return;
          st.wait = 60;
          return;
        }
        W = null;
        st.s = 0;
        phase('PUSH');
      },
      PUSH(dt) {
        const w = way(),
          P = w.push;
        st.pause = 0;
        if (st.t > 6) {
          const v = near(st.tas * KT, TAXI.along(P, st.s).v * KT, 0.12 * dt);
          st.tas = Math.max(st.s < P[P.length - 1].s - 0.2 ? 0.5 : 0, v / KT);
          st.s = Math.min(P[P.length - 1].s, st.s + st.tas * KT * dt);
          const b = TAXI.along(P, st.s);
          turnRate = NAV.turn(st.hdg, b.h) / dt;
          st.hdg = b.h;
          [st.lat, st.lon] = w.g.F.from(b.x, b.y);
        }
        // the engines are started one after the other, the right one first
        if (st.t > 14) st.run[1] = Math.min(1, st.run[1] + dt / 38);
        if (st.t > 62) st.run[0] = Math.min(1, st.run[0] + dt / 38);
        for (const i of [0, 1]) spool(i, PLANE.IDLE.ground, dt);
        if (st.s >= P[P.length - 1].s - 0.05 && st.run[0] >= 1 && st.t > 118) {
          st.s = 0;
          st.stop = 0;
          st.tas = 0;
          phase('TAXI');
          say('TAXIVIA', { via: w.via, run: st.route.dep });
        }
      },
      TAXI(dt) {
        const w = way();
        st.flapSet = st.t > 12 ? 15 : 0;
        if (st.pause > 0) {
          st.pause -= dt;
          if (st.pause <= 0) {
            st.pause = 0;
            st.stop++;
            say('GO', { kind: 'cross' });
          }
        }
        const q = w.stops[st.stop];
        const b = roll(w.out, dt);
        taxiPower(dt, b.v);
        if (q && !st.pause && st.s >= q.s - 1.2 && st.tas < 1.6) {
          st.tas = 0;
          if (q.kind === 'hold') {
            st.pause = 12 + rnd(3) * 30;
            phase('HOLD');
          } else {
            st.pause = 6 + rnd(10 + st.stop) * 16;
            say('STOP', { run: q.run.a.id });
          }
        }
      },
      HOLD(dt) {
        st.tas = 0;
        turnRate = 0;
        taxiPower(dt, 0);
        st.pause -= dt;
        if (st.pause <= 0) {
          st.pause = 0;
          phase('LINEUP');
        }
      },
      LINEUP(dt) {
        const P = way().out;
        if (st.s < P[P.length - 1].s - 0.4) {
          const b = roll(P, dt);
          taxiPower(dt, b.v);
          st.t = 0;
          return;
        }
        st.tas = 0;
        turnRate = 0;
        st.hdg = near(st.hdg, ends().dep.brg, 1);
        // (leave to go is given, then the engines are run up)
        if (st.t <= dt + 1e-9) say('ALIGNED');
        for (const i of [0, 1]) spool(i, st.t > 14 ? 55 : PLANE.IDLE.ground, dt);
        if (st.t > 19) {
          // metres from the threshold along the runway
          st.u = way().u0 === undefined ? 100 : startU();
          st.s = 0;
          phase('TAKEOFF');
        }
      },
      TAKEOFF(dt) {
        const e = ends().dep,
          sp = PLANE.speeds(mass()),
          air = AIR.at(st.alt),
          m = st.tas / air.a,
          T = PLANE.thrust(air.rho, m) * ((PLANE.partOf(st.n1[0]) + PLANE.partOf(st.n1[1])) / 2),
          nose = wind.kt * Math.cos((wind.dir - e.brg) * RAD);
        for (const i of [0, 1]) spool(i, PLANE.n1Of(PLANE.TAKEOFF), dt);
        // (over the ground first: the wind is already past the wings)
        st.gs =
          (st.gs || 0) +
          (((T - PLANE.drag(mass(), Math.max(1, st.tas), air.rho, m, { flap: 15, gear: 1 }) * (st.tas > 60 ? 1 : 0.3)) /
            mass() -
            0.02 * G) /
            KT) *
            dt;
        st.tas = Math.max(0, st.gs + nose);
        st.u += st.gs * KT * dt;
        [st.lat, st.lon] = NAV.onward(e.lat, e.lon, e.brg, st.u / NM);
        st.hdg = st.track = e.brg;
        turnRate = 0;
        const f = hold(st.u / (e.len * FT), 0, 1);
        st.alt = e.elev + (e.other.elev - e.elev) * f;
        if (S.ias > 80 && !st.eighty) {
          st.eighty = 1;
          say('EIGHTY');
        }
        if (S.ias >= sp.vr) {
          if (!st.rot) {
            st.rot = 1;
            say('ROTATE');
          }
          fd[1] = 11 - st.pitch;
          st.pitch = near(st.pitch, 11, 2.6 * dt);
          if (st.pitch > 7.5) {
            st.eighty = st.rot = 0;
            st.vs = 200;
            st.leg = 1;
            st.lift = st.u;
            phase('CLIMB');
          }
        }
      },
      CLIMB(dt) {
        const sp = PLANE.speeds(mass()),
          up = st.alt - st.ground,
          top = st.route.level * 100;
        lateral(dt);
        // (higher up the lever is left where it is: a hand may have moved it)
        if (st.vs > 400 && up > 120 && up < 1500) st.gearSet = 0;
        let vt = up < 1500 ? sp.v2 + 14 : schedule(st.alt);
        if (up > 1200) cleanUp(sp);
        // (no faster than the flaps bear)
        vt = Math.min(vt, st.flap > 12 ? 200 : st.flap > 3 ? 220 : 400);
        vt = chosen(vt, sp);
        if (byHand(dt, vt)) return;
        const open = up < 1500 ? PLANE.TAKEOFF : PLANE.climb(st.alt),
          left = top - st.alt;
        // near the level: over into it
        if (left < 60) phase('CRUISE');
        if (left * 4 < Math.max(300, st.vs)) fly(dt, { vt, vs: Math.max(150, left * 4) });
        else fly(dt, { vt, open });
        if (st.alt > profile(st.togo, ends().arr.elev) - 200 && up > 1500) phase('DESCENT');
      },
      CRUISE(dt) {
        const top = st.route.level * 100,
          sp = PLANE.speeds(mass());
        lateral(dt);
        cleanUp(sp);
        const vt = chosen(Math.min(AIR.ias(0.8, top), top < 10000 ? 250 : 300), sp);
        if (byHand(dt, vt)) return;
        fly(dt, { vt, vs: hold((top - st.alt) * 5, -600, 600) });
        if (profile(st.togo - st.gs / 240, ends().arr.elev) < top) phase('DESCENT');
      },
      DESCENT(dt) {
        lateral(dt);
        const slow = st.togo < gate(ends().arr.elev)[0] + LEVEL + 1.5,
          vt = chosen(slow ? 245 : schedule(Math.max(10001, st.alt)), PLANE.speeds(mass()));
        if (byHand(dt, vt)) return;
        down(dt, vt);
        if (st.togo < 24) {
          st.ap = null;
          phase('APPROACH');
        }
      },
      APPROACH(dt) {
        const sp = PLANE.speeds(mass()),
          d = st.togo;
        steer(dt);
        // flaps and wheels by the distance
        const f = d > 20 ? 0 : d > 16 ? 1 : d > 11.5 ? 5 : d > 8.6 ? 15 : d > 6 ? 20 : 30;
        if (f > st.flapSet && S.ias < { 1: 250, 5: 230, 15: 212, 20: 205, 30: 185 }[f]) st.flapSet = f;
        if (d < 8 && st.flap > 10) st.gearSet = 1;
        const vt = Math.max(sp.vref + 5, Math.min(d > 20 ? 230 : 210, sp.least[st.flapSet] ?? 200));
        down(dt, vt);
        if (S.ra < 46 && d < 1) {
          st.sink = st.vs;
          phase('FLARE');
        }
      },
      FLARE(dt) {
        const e = ends().arr,
          // (a runway may fall away under it: it sinks with the ground)
          fall = ((e.other.elev - e.elev) / (e.len * FT)) * st.gs * KT * 60;
        steer(dt);
        // the sink is taken out as the ground comes nearer
        const want = fall - 120 - 610 * hold(S.ra / 46, 0, 1);
        fly(dt, { vt: PLANE.speeds(mass()).vref - 6 + S.ra * 0.2, vs: want });
        const at = NAV.offWay(st.lat, st.lon, e.lat, e.lon, e.other.lat, e.other.lon)[1] * NM,
          f = hold(at / (e.len * FT), 0, 1),
          g = e.elev + (e.other.elev - e.elev) * f;
        st.ground = g;
        if (st.alt <= g) {
          st.alt = g;
          st.down = [Math.max(60, at), st.gs];
          st.land = { fpm: Math.round(st.vs), u: Math.round(at), off: Math.round(st.xtk * NM), kt: Math.round(S.ias) };
          say('DOWN', { ...st.land });
          st.vs = 0;
          st.s = 0;
          st.stop = 0;
          st.pause = 0;
          st.tas = st.gs;
          st.roll = 0;
          W = null;
          phase('ROLLOUT');
        }
      },
      ROLLOUT(dt) {
        const w = way();
        st.pitch = near(st.pitch, 0, 1.6 * dt);
        st.brake = near(st.brake, 1, dt);
        const b = roll(w.way, dt, { down: Math.min(3.8, w.brake * 1.25) });
        // the engines backwards while it is fast
        for (const i of [0, 1]) spool(i, st.tas > 70 && st.t > 1.5 ? 68 : PLANE.IDLE.ground, dt);
        if (b.s >= w.clear) {
          st.flapSet = 0;
          say('CLEAR', { exit: w.exit.name, via: w.via, stand: w.stand.name });
          phase('TAXIIN');
        }
        st.gs = st.tas;
      },
      TAXIIN(dt) {
        const w = way(),
          P = w.way;
        st.brake = near(st.brake, 0, dt / 3);
        if (st.pause > 0) {
          st.pause -= dt;
          if (st.pause <= 0) {
            st.pause = 0;
            st.stop++;
            say('GO', { kind: 'cross' });
          }
        }
        // (a runway may have been crossed before this one was left)
        while (w.stops[st.stop] && w.stops[st.stop].s < st.s - 6) st.stop++;
        const q = w.stops[st.stop],
          b = roll(P, dt);
        taxiPower(dt, b.v);
        if (q && !st.pause && st.s >= q.s - 1.2 && st.tas < 1.6) {
          st.tas = 0;
          st.pause = 6 + rnd(20 + st.stop) * 16;
          say('STOP', { run: q.run.a.id });
        }
        if (st.s >= P[P.length - 1].s - 0.4) {
          st.tas = 0;
          phase('SHUTDOWN');
        }
      },
      SHUTDOWN(dt) {
        turnRate = 0;
        if (st.t < 8) return void taxiPower(dt, 0);
        for (const i of [0, 1]) {
          st.run[i] = Math.max(0, st.run[i] - dt / 22);
          st.n1[i] = PLANE.IDLE.ground * st.run[i];
        }
        if (st.t > 34) {
          st.at = st.to;
          st.to = null;
          if (!st.seen.includes(st.at)) st.seen.push(st.at);
          st.wait = o.quick ? 2 : st.then ? 45 : (st.rest ?? TURNROUND);
          st.gs = 0;
          park();
          phase('PARK');
        }
      },
    };
    /* metres from the departure threshold where it stands lined up */
    function startU() {
      const e = ends().dep;
      return Math.max(20, NAV.offWay(st.lat, st.lon, e.lat, e.lon, e.other.lat, e.other.lon)[1] * NM);
    }
    /* the flaps taken in as the speed allows */
    function cleanUp(sp) {
      for (const f of [15, 5, 1, 0]) if (S.ias > sp.least[f] - (f ? 6 : 2) && f < st.flapSet) st.flapSet = f;
    }
    /* down the profile: its slope at this speed over the ground, and back to it if off it */
    function down(dt, vt) {
      const e = ends().arr.elev,
        d = st.togo,
        h = profile(d, e),
        slope = (profile(d + 0.15, e) - profile(Math.max(0, d - 0.15), e)) / 0.3,
        off = h - st.alt,
        final = d < ROUTE.GLIDE + 0.4;
      fly(dt, { vt, vs: hold(-slope * (st.gs / 60) + off * (final ? 9 : 3), final ? -1500 : -4300, final ? 300 : 0) });
    }

    /* ---------- what is shown ---------- */
    function show() {
      const P = st.route && st.route.pts,
        ground = ['PARK', 'PUSH', 'TAXI', 'HOLD', 'LINEUP', 'TAKEOFF', 'ROLLOUT', 'TAXIIN', 'SHUTDOWN'].includes(
          st.phase
        ),
        air = AIR.at(st.alt),
        m = st.tas / air.a;
      S.mach = m;
      S.ias = AIR.ias(m, st.alt);
      S.tas = st.tas;
      S.gs = ground && st.phase !== 'TAKEOFF' ? st.tas : st.gs || 0;
      S.alt = st.alt;
      S.vs = ground ? 0 : st.vs;
      S.hdg = NAV.magnetic(st.hdg, st.lat, st.lon);
      S.pitch = st.pitch;
      S.roll = st.roll;
      S.turn = turnRate;
      // on the ground a turn throws the ball outwards
      S.slip = ground ? hold((-turnRate * RAD * st.tas * KT) / G / 0.12, -1, 1) : 0;
      S.fdRoll = ground ? 0 : fd[0];
      S.fdPitch = st.phase === 'TAKEOFF' || !ground ? fd[1] : 0;
      // under it: the airport's height near one, between the two in between
      if (P && !ground) {
        const f = hold(st.togo / st.route.nm, 0, 1),
          a = ends().a.elev,
          b = ends().arr.elev;
        // (over the runway its own slope counts: FLARE)
        if (st.phase !== 'FLARE')
          st.ground = st.togo < 25 ? b : st.route.nm - st.togo < 25 && !st.route.mid ? a : b + (a - b) * f;
      } else st.ground = st.alt;
      S.ra = Math.max(0, st.alt - st.ground);
      S.vmo = Math.min(355, AIR.ias(0.86, st.alt));
      S.n1 = [...st.n1];
      const most = PLANE.thrust(air.rho, m) / 2;
      S.ff = st.n1.map((n, i) =>
        st.run[i] < 0.35 ? 0 : st.run[i] < 1 ? 260 + 300 * st.run[i] : PLANE.flow(most * PLANE.partOf(n), m, st.alt)
      );
      // a start is the hottest an engine gets while it idles
      S.egt = st.n1.map((n, i) => {
        const r = st.run[i];
        return r < 1
          ? st.phase === 'PUSH'
            ? r > 0.3
              ? 20 + 560 * Math.sin(Math.min(1, (r - 0.3) / 0.62) * Math.PI * 0.62)
              : 20
            : 20 + 360 * r
          : 372 + 400 * Math.pow(PLANE.partOf(n), 0.8) + (i ? 6 : 0);
      });
      S.fuel = st.fuel;
      S.flap = st.flap;
      S.lever = st.gearSet ? 0 : 1;
      S.gear = [0, 1, 2].map(i => (st.gear >= 1 ? 1 : hold(st.gear * 1.08 - i * 0.04, 0, 0.99)));
      S.brake = st.brake;
      // (high up everybody flies by the standard pressure)
      S.qnh = st.alt > 10000 && !ground ? 1013.25 : st.qnh;
      S.trueHdg = st.hdg;
      S.ap = st.ap;
      S.veil = sky.veil;
      S.wet = sky.wet;
      S.ice = sky.ice;
      S.rough = sky.rough;
      S.storm = sky.near;
      // s till the next flight is chosen by itself (null: it is not)
      S.rest = st.phase === 'PARK' && !st.to && !st.then && st.auto ? Math.max(0, st.wait) : null;
      // the height it goes to: the cruise, then where the glide path is met

      S.level =
        !st.to || !st.route
          ? 0
          : ['DESCENT', 'APPROACH', 'FLARE'].includes(st.phase)
            ? Math.round(profile(9, ends().arr.elev) / 100) * 100
            : st.route.level * 100;
      S.utc = (st.ms / 1000) % 86400;
      S.wind = [Math.round(wind.dir) || 360, Math.round(wind.kt)];
      S.phase = st.phase;
      S.dev = 0;
      S.loc = 0;
      S.gsDev = 0;
      S.to = 1;
      if (P && !ground) {
        const b = P[st.leg],
          d = NAV.dist(st.lat, st.lon, b.lat, b.lon);
        S.next = b.name;
        S.nextNm = d;
        S.nextMs = st.ms + (d / Math.max(80, st.gs)) * 3600e3;
        S.crs = NAV.magnetic(NAV.bearing(st.lat, st.lon, b.lat, b.lon), st.lat, st.lon);
        S.dev = hold(-st.xtk / 1.5, -2.5, 2.5);
        if (st.togo < ROUTE.FINAL + 1) {
          // the beam of the runway: it narrows as one comes nearer
          S.loc = hold((-Math.atan2(st.xtk, st.togo + 1.6) / RAD) * 0.9, -2.5, 2.5);
          S.gsDev = hold(
            (profile(Math.min(st.togo, 60), ends().arr.elev) - st.alt) / Math.max(20, st.togo * 45),
            -2.5,
            2.5
          );
        }
      } else if (P && st.to) {
        // on the way out the runway's course and the safe climb's speed are set, on the way in what was flown last
        const out = !['ROLLOUT', 'TAXIIN', 'SHUTDOWN'].includes(st.phase);
        if (out && ends().dep) {
          S.crs = NAV.magnetic(ends().dep.brg, st.lat, st.lon);
          S.want = PLANE.speeds(mass()).v2;
        }
        S.next = P[1].name;
        S.nextNm = NAV.dist(st.lat, st.lon, P[1].lat, P[1].lon);
        S.nextMs = 0;
      } else {
        S.next = '----';
        S.nextNm = 0;
        S.nextMs = 0;
      }
      return S;
    }

    /* one step, no longer than half a second */
    function tick(dt) {
      st.t += dt;
      st.ms += dt * 1000;
      // (the clock may have been set back: js/main.js)
      if (Math.abs(st.ms - lastWind) > 4000) {
        lastWind = st.ms;
        wind = AIR.wind(st.lat, st.lon, st.alt, st.ms);
        // the pressure at the airport it is nearest to
        const a = st.route && st.togo !== undefined && st.togo < st.route.nm / 2 && st.to ? ends().b : A();
        st.qnh = AIR.qnh(a.lat, a.lon, st.ms);
        sky = WEATHER.here(st.lat, st.lon, st.alt, st.ms, st.ground ?? st.alt);
        if (AIRBORNE.includes(st.phase)) {
          if (sky.rough > 0.42 && !(st.ms - st.bumped < 900e3)) {
            st.bumped = st.ms;
            say('ROUGH', { how: sky.rough });
          }
          if (!(Math.abs(st.ms - st.watched) < 30e3)) {
            st.watched = st.ms;
            around();
            runway();
          }
        }
      }
      if (st.ap) guard(dt);
      DO[st.phase](dt);
      st.flap = near(st.flap, st.flapSet, (st.flap < 5 ? 0.55 : 1.0) * dt);
      st.gear = near(st.gear, st.gearSet, dt / 11);
      show();
      st.fuel = Math.max(0, st.fuel - ((S.ff[0] + S.ff[1]) / 3600) * dt);
    }
    /* how long a step may be: short where things happen quickly */
    const fine = () =>
      st.phase === 'CRUISE'
        ? 0.5
        : st.phase === 'PARK'
          ? 0.5
          : st.phase === 'CLIMB' || st.phase === 'DESCENT'
            ? 0.25
            : 0.1;
    function step(dt) {
      while (dt > 1e-9) {
        const h = Math.min(dt, fine());
        tick(h);
        dt -= h;
      }
    }
    if (!o.st) park();
    wind = AIR.wind(st.lat, st.lon, st.alt, st.ms);
    sky = WEATHER.here(st.lat, st.lon, st.alt, st.ms, st.ground ?? st.alt);
    st.qnh = st.qnh || AIR.qnh(st.lat, st.lon, st.ms);
    show();
    /* miles along the route: where it will be level, where it will go down → [[name, nm], …] still ahead */
    function marks() {
      if (!st.route || !st.to) return [];
      const top = st.route.level * 100,
        e = ends().arr.elev,
        now = st.route.nm - (st.togo ?? st.route.nm),
        out = [];
      let d = 10;
      while (d < st.route.nm && profile(d, e) < top) d += 0.5;
      const down = st.route.nm - d;
      if (st.phase === 'CLIMB' && st.vs > 300) {
        const up = now + ((top - st.alt) / Math.max(700, st.vs * 0.72) / 60) * st.gs;
        if (up < down) out.push(['T/C', up]);
      }
      if (['CLIMB', 'CRUISE'].includes(st.phase) && down > now) out.push(['T/D', down]);
      return out;
    }
    return {
      S,
      events,
      marks,
      step,
      go,
      direct,
      land,
      legs,
      hand,
      give,
      get st() {
        return st;
      },
      get way() {
        return ['PUSH', 'TAXI', 'HOLD', 'LINEUP', 'ROLLOUT', 'TAXIIN'].includes(st.phase) ? way() : null;
      },
    };
  }
  return { create, profile };
})();
