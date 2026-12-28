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

  /* a flight as a timer: minutes, the least and the most */
  const SPANS = { SHORT: 25, LONG: 600 };
  /* the miles before the threshold at which that profile comes to a height */
  function topOf(ft, e) {
    const cap = e + OVER + GLIDE * ROUTE.GLIDE,
      [d1, g] = gate(e);
    if (ft <= cap) return ROUTE.GLIDE;
    if (ft <= g) return 10 + (ft - cap) / 300;
    return ft <= g + 50 * LEVEL ? d1 + (ft - g) / 50 : d1 + LEVEL + (ft - g - 50 * LEVEL) / 325;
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
      often: o.often || 'never', // how often something happens (js/events.js)
      fate: [], // what will, on this flight
      bad: [], // the faults there are now: { k, left (s), i }
      due: null, // ms: a flight that is to touch down then (`timer`)
      had: [], // what has happened, for the logbook
      miss: 0, // landings broken off here
    };
    // (a flight kept before there were such things)
    for (const k of ['fate', 'bad', 'had']) if (!Array.isArray(st[k])) st[k] = [];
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
      st.stuck = null;
      if (p === 'APPROACH') st.min = false;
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
    /* what has no current: the page says it (js/breakers.js `CUTS`) */
    const cut = k => !!st.cut && st.cut.includes(k);
    /* The flight waits for something that has none: it is said after a while, and how long it has been so is told (the crew looks for the
       breaker: js/breakers.js) */
    function stuck(dt, k, i = 0) {
      if (!k) return void (st.stuck = null);
      if (!st.stuck || st.stuck.k !== k || st.stuck.i !== i) st.stuck = { k, i, t: 0 };
      const was = st.stuck.t;
      st.stuck.t += dt;
      if (was < 20 && st.stuck.t >= 20) say('STUCK', { why: k, i });
    }
    /* ---------- how long it takes ---------- */
    /* how far ahead the cruise ends */
    function cruiseLeft() {
      const h = laps(),
        P = st.route.pts,
        down = high() - topOf(st.route.level * 100, ends().arr.elev);
      return h ? Math.min(down, st.togo - (P[P.length - 1].nm - P[h.a - 1].nm)) : down;
    }
    /* A flight that is to land in its minute (`st.due`): what is still amiss is made good a little at a time, where nobody sees it;
       `st.k`: how many times as far as it flies the ground goes by just now. On every other flight 1 */
    function trimmed(dt) {
      if (!st.due || st.miss || st.ap || !(st.togo > FINE)) return 1;
      if (![...AIRBORNE, 'APPROACH'].includes(st.phase)) return 1;
      const k = st.k || 1,
        want = st.phase === 'CRUISE' ? hold(st.trim || 1, 0.87, 1.15) : hold(st.trim || 1, 0.8, 1.6);
      return k + (want - k) * Math.min(1, dt / 8);
    }
    /* The winds on the way still ahead, as they will be when it comes there, against its course: knots gained over the ground.
       { x, tail }: at cruise, from mile x of the route on; `up`: in the climb, `rise`: its steps. `down`: the speeds over the ground on the way
       down, every `DROP` miles from the runway back. Reckoned anew every minute, or when the way is another one. `V`: its
       speed at cruise */
    const STRETCH = 60, // nm
      DROP = 4,
      // the last miles: how far to go, knots on the dial (measured, sixty flights in still air: all alike)
      LAST = [
        [0, 139],
        [5, 142],
        [7, 152],
        [9, 156],
        [11, 165],
        [15, 181],
        [19, 202],
        [21, 221],
        [25, 246],
      ];
    /* what the dial shows on the way down, `d` miles to go, at that height, to a runway so high */
    function falling(d, ft, e) {
      if (d < 25) {
        const i = LAST.findIndex(p => p[0] > d),
          [a, v] = LAST[i - 1],
          [b, w] = LAST[i];
        return v + ((w - v) * (d - a)) / (b - a);
      }
      // (it slows down to 250 knots over the level stretch, some three miles long)
      const fast = schedule(Math.max(10001, ft)),
        slow = gate(e)[0] + LEVEL + 1.5;
      return Math.min(fast, 246 + (Math.max(0, d - slow) / 3.5) * 45);
    }
    /* the climb from here, step by step: [height, seconds, miles through the air till there], as its mass and its thrust allow
       (a heavy one takes twice as long) */
    function rising(top) {
      const air = S.ra > 0,
        kg = st.kg + (air ? st.fuel : Math.max(st.fuel, st.load || 0)),
        out = [[st.alt, 0, 0]];
      let h = st.alt,
        v = air ? Math.max(st.tas, 130) : AIR.tas(PLANE.speeds(kg).v2 + 14, h),
        sec = 0,
        nm = 0;
      while (h < top) {
        const to = Math.min(top, h + 2000),
          mid = (h + to) / 2,
          w = AIR.tas(schedule(to), to),
          u = (v + w) / 2,
          { rho, a } = AIR.at(mid),
          gain = ((PLANE.thrust(rho, u / a) * PLANE.climb(mid) - PLANE.drag(kg, u, rho, u / a)) / kg) * u * KT,
          work = G * (to - h) * FT + ((w * KT) ** 2 - (v * KT) ** 2) / 2;
        // (no steeper and no flatter than `fly` lets it)
        const s = hold(work / Math.max(1, gain), (to - h) / 70, (to - h) / 4);
        sec += s;
        nm += (u * s) / 3600;
        out.push([to, sec, nm]);
        h = to;
        v = w;
      }
      return out;
    }
    let aloft = null;
    function winds(V) {
      const P = st.route.pts,
        end = P[P.length - 1].nm,
        top = st.route.level * 100,
        F = aloft;
      if (F && F.P === P && F.n === P.length && F.end === end && F.top === top && Math.abs(st.ms - F.ms) < 60e3)
        return F;
      const here = Math.max(0, end - st.togo),
        e = ends().arr.elev;
      let i = 1;
      const tail = (x, ft) => {
        while (i < P.length - 1 && P[i].nm < x) i++;
        while (i > 1 && P[i - 1].nm > x) i--;
        const a = P[i - 1],
          b = P[i],
          part = hold((x - a.nm) / Math.max(0.01, b.nm - a.nm), 0, 1),
          [lat, lon] = NAV.onward(a.lat, a.lon, NAV.bearing(a.lat, a.lon, b.lat, b.lon), (b.nm - a.nm) * part),
          // (near the point itself the course to it says nothing)
          brg = part < 0.9 ? NAV.bearing(lat, lon, b.lat, b.lon) : NAV.bearing(b.lat, b.lon, a.lat, a.lon) + 180,
          w = AIR.wind(lat, lon, ft, st.ms + (Math.max(0, x - here) / V) * 3600e3),
          off = (w.dir - brg) * RAD;
        return -w.kt * Math.cos(off) - (w.kt * Math.sin(off)) ** 2 / (2 * V);
      };
      const climb = Math.max(0, top - st.alt),
        rise = climb ? rising(top) : null,
        x = [],
        out = [];
      for (let a = here; a < end || !x.length; a += STRETCH) {
        x.push(a);
        out.push(tail(Math.min(end, a + STRETCH / 2), top));
      }
      aloft = {
        P,
        n: P.length,
        end,
        top,
        ms: st.ms,
        x,
        tail: out,
        rise,
        up: climb ? tail(Math.min(end, here + rise[rise.length - 1][2] / 2), top - climb * 0.4) : 0,
        down: Array.from({ length: Math.ceil(Math.max(0, topOf(top, e) + 8) / DROP) }, (_, k) => {
          const d = (k + 0.5) * DROP,
            ft = Math.min(top, profile(d, e)),
            v = falling(d, ft, e);
          return Math.max(90, AIR.tas(top < 10000 ? Math.min(250, v) : v, ft) + tail(Math.max(0, end - d), ft));
        }),
      };
      return aloft;
    }
    /* what is left of a climb: seconds, miles through the air */
    function toTop(rise) {
      const i = Math.max(
          1,
          rise.findIndex(r => r[0] > st.alt)
        ),
        [h, s, n] = rise[i - 1],
        [H, Z, N] = rise[i],
        f = hold((st.alt - h) / Math.max(1, H - h), 0, 1),
        end = rise[rise.length - 1];
      return st.alt >= end[0] ? [0, 0] : [end[1] - s - (Z - s) * f, end[2] - n - (N - n) * f];
    }
    /* so many miles from here: how long, hours. The climb, the cruise, the way down at the speeds usual there,
       all with the winds of the places */
    function lasts(nm) {
      const top = st.route.level * 100,
        air = S.ra > 0,
        climbing = !air || st.phase === 'CLIMB',
        cruising = climbing || st.phase === 'CRUISE',
        // (the speed it is making for, not the one it has: after the climb it takes some minutes to gain it)
        plain = climbing || (cruising && !st.miss && !(st.ap && st.ap.spd)),
        V = plain ? AIR.tas(Math.min(AIR.ias(0.8, top), top < 10000 ? 250 : 300), top) : Math.max(120, st.tas),
        F = winds(V),
        left = high(),
        [sec, miles] = climbing && F.rise ? toTop(F.rise) : [0, 0],
        rise = sec ? Math.max(120, (miles / sec) * 3600 + F.up) : 1,
        up = Math.min(nm, (rise * sec) / 3600),
        end = cruising ? cruiseLeft() : 0,
        level = Math.max(0, Math.min(nm, end) - up);
      let t = up / rise;
      if (level > 0) {
        const from = F.end - st.togo + up,
          to = from + level,
          n = F.x.length;
        for (let i = 0; i < n; i++) {
          const a = i ? Math.max(from, F.x[i]) : from,
            b = i < n - 1 ? Math.min(to, F.x[i + 1]) : to;
          if (b > a) t += (b - a) / Math.max(120, V + F.tail[i]);
          if (b === to) break;
        }
      }
      // down: from so far out to so near
      const a = Math.max(0, left - up - level);
      let b = Math.max(0, left - nm);
      // (a hand or another round has made it slower than usual)
      const cap = plain || !(st.miss || st.ap) ? 1e3 : Math.max(V, 150);
      for (let i = Math.floor(b / DROP); a > b; i++) {
        const last = i >= F.down.length - 1,
          c = last ? a : Math.min(a, (i + 1) * DROP);
        t += (c - b) / Math.min(cap, F.down[Math.min(i, F.down.length - 1)]);
        b = c;
      }
      return t;
    }

    /* ---------- a flight as a timer (the user, 2026-12-24) ---------- */
    /* `st.due`: the minute (ms) in which the wheels are to touch; null: no such flight. An airport is
       chosen that is as far as that takes; `st.trim`: how much the ground is hurried by for what is still amiss (the wind, a long taxi) */
    const FINE = 13, // nm before the runway from where all is as it is
      GROUND = 8.2 / 60, // h from the push back to the wheels' leaving the ground
      { SHORT, LONG } = SPANS;
    const HOME = ['ROLLOUT', 'TAXIIN', 'SHUTDOWN'];
    /* minutes that can be saved of so many miles by `st.trim`: of the climb and the descent, and a little of the cruise */
    const quick = nm => {
      const all = lasts(nm) * 60;
      return Math.max(0, Math.min(all, 42) - 5.7) * (1 - 1 / 1.38) + Math.max(0, all - 42) * (1 - 1 / 1.1);
    };
    /* a time that fits: chosen by the miles so that there is something to give and to take */
    function timer(min) {
      if (!(min >= SHORT)) return `AT LEAST ${SHORT} MINUTES`;
      if (min > LONG) return `AT MOST ${LONG / 60} HOURS`;
      const was = { due: st.due, mins: st.mins },
        set = () => {
          st.due = st.ms + min * 60e3;
          st.mins = min;
          st.trim = 1;
          st.fate = [];
        };
      if (AIRBORNE.includes(st.phase)) {
        if (st.phase === 'DESCENT') return 'TOO LATE FOR A TIMER';
        const least = Math.ceil(lasts(high()) * 60 - quick(high()) + 1),
          most = Math.floor(lasts(high()) * 60 * 1.08);
        if (min < least) return `AT LEAST ${least} MINUTES`;
        if (min > most) return `AT MOST ${most} MINUTES`;
        set();
        say('TIMER', { min, to: st.to, due: st.due });
        return '';
      }
      // (this flight is over: the next one's, chosen on the stand)
      if (HOME.includes(st.phase)) {
        st.back = st.goal = st.tried = st.then = null;
        st.later = { due: st.ms + min * 60e3, min };
        say('LATER', { ...st.later });
        return '';
      }
      if (st.phase !== 'PARK') return 'SET TIMER AFTER TAKE-OFF';
      const nm = Math.max(55, (min - 18) * 7.2),
        r = stream(st.seed * 977 + (st.trip + 1) * 389 + min),
        { trip } = st,
        said = events.length,
        tried = new Set(),
        /* minutes from now to the touchdown */
        takes = () => (GROUND + lasts(st.route.nm)) * 60 + st.wait / 60,
        /* at the quickest: the climb and the descent hurried as well, but for the last miles */
        least = () => takes() - quick(st.route.nm);
      let best = null,
        why = 'NO SUITABLE AIRPORT';
      const attempt = b => {
        st.trip = trip;
        events.length = said;
        st.to = null;
        set();
        return plan(b);
      };
      // (a short flight: any airfield near by will do, whether airliners call there or not)
      // (those as far as it should be, first of all)
      const near =
        min < 50
          ? NAV.nearAirports(A().lat, A().lon, 450)
              .filter(([, d]) => d > 42)
              .sort((a, b) => Math.abs(a[1] - nm) - Math.abs(b[1] - nm))
              .slice(0, 18)
          : [];
      for (let i = 0; i < 18; i++) {
        const wide = 0.12 + i * 0.04,
          b = near.length
            ? NAV.airports[near.splice(Math.floor(r() * near.length), 1)[0][0]]
            : ROUTE.pickNext(A(), r, new Set(st.seen), [nm * (1 - wide * 0.7), nm * (1 + wide)]);
        if (tried.has(b)) continue;
        tried.add(b);
        const no = attempt(b);
        if (no) continue;
        // as long as that takes, or a little less (then it waits on the stand)
        const over = takes() - min,
          miss = Math.max(0, least() + 0.8 - min) * 3 + Math.max(0, over) + Math.max(0, -over - min * 0.06);
        if (!best || miss < best.miss) best = { b, miss };
        if (!miss) break;
      }
      // (some minutes too early is no harm: it waits on the stand; too late is)
      if (best) why = attempt(best.b);
      if (!why && least() > min + 0.5) why = `AT LEAST ${Math.ceil(least())} MINUTES FROM HERE`;
      else if (!why && best.miss >= 40) why = 'NO SUITABLE AIRPORT';
      if (why) {
        events.length = said;
        Object.assign(st, was, { to: null, route: null, trip, fate: [] });
        return why;
      }
      st.back = st.goal = st.tried = st.then = null;
      // (told first of all, before the clearance)
      events.splice(said, 0, { k: 'TIMER', ms: st.ms, min, to: st.to, due: st.due });
      return '';
    }
    /* what is left till then, against what the way takes */
    let aimed = 0;
    function aim() {
      if (Math.abs(st.ms - aimed) < 3000) return;
      aimed = st.ms;
      if (st.miss) return void late('AROUND');
      const left = (st.due - st.ms) / 3600e3,
        nm = high();
      // (all but the last miles can be trimmed)
      const all = lasts(nm),
        fixed = all - lasts(Math.max(0, nm - FINE));
      st.trim = hold((all - fixed) / Math.max(0.01, left - fixed), 0.7, 1.7);
    }
    /* it cannot be kept: `why` NEW (another airport was chosen), AROUND, ELSEWHERE */
    function late(why) {
      if (!st.due) return;
      st.due = null;
      say('TIMEOFF', { why, min: st.mins });
    }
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
          a = pts[i - 1],
          p = pts[i],
          // (the place itself, not the leg's end: a leg may be an ocean wide)
          [lat, lon] = NAV.onward(a.lat, a.lon, NAV.bearing(a.lat, a.lon, p.lat, p.lon), Math.max(0, f * nm - a.nm)),
          w = AIR.wind(lat, lon, level * 100, st.ms);
        tail -= (w.kt * Math.cos((w.dir - NAV.bearing(lat, lon, p.lat, p.lon)) * RAD)) / 5;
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
      // (another airport: the time chosen before does not hold for it)
      if (st.due && st.phase !== 'APPROACH') late('NEW');
      if (AIRBORNE.includes(st.phase)) {
        const why = reroute(b);
        if (!why) st.back = st.goal = null;
        return why;
      }
      if (['PARK', 'PUSH', 'TAXI'].includes(st.phase)) {
        const why = plan(b);
        if (!why) st.back = st.goal = st.tried = null;
        return why;
      }
      if (NAV.dist(ends().b.lat, ends().b.lon, b.lat, b.lon) < 40) return 'TOO NEAR';
      // (said now, it goes before where it was bound for)
      st.back = st.later = null;
      st.then = b.icao;
      say('THEN', { to: b.icao });
      return '';
    }
    /* where to after this flight; nothing: whatever comes by itself → '' or why not */
    function queue(code) {
      if (!code) {
        st.then = st.later = null;
        return '';
      }
      const b = apt(code),
        a = st.to ? apt(st.to) : A();
      if (!b) return 'NOT IN DATA BASE';
      if (b === a) return 'THIS FLIGHT GOES THERE';
      const gc = NAV.dist(a.lat, a.lon, b.lat, b.lon);
      if (gc < 40) return 'TOO NEAR';
      if (PLANE.fuelFor(gc * 1.04) > PLANE.TANKS) return 'BEYOND RANGE';
      st.later = null;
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
        // (nothing happens on a flight that is to be in time)
        st.fate = st.due ? [] : EVENTS.plan(stream(st.seed * 6151 + st.trip * 3571), st.often, r.nm);
        st.bad = [];
        st.had = [];
        st.miss = 0;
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
      // (the ground under it from here on: from what it is now to the airport's)
      Object.assign(st.route, { mid: true, nm, pts: slim(pts), low: st.ground }, change);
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
    /* seconds till the wheels leave the ground (measured over the flights: `GROUND`) */
    function rolling() {
      if (st.phase === 'PARK') return GROUND * 3600 + Math.max(0, st.wait);
      if (st.phase === 'PUSH') return GROUND * 3600 - Math.min(st.t, 125);
      if (st.phase === 'TAXI') {
        const P = way().out;
        return 95 + st.pause + (P[P.length - 1].s - st.s) / 7;
      }
      return { HOLD: 70 + st.pause, LINEUP: 60 - Math.min(st.t, 19), TAKEOFF: 38 - Math.min(st.t, 34) }[st.phase] || 0;
    }
    /* the route's points still ahead: { i, name, via, crs (magnetic), nm (from the one before), togo, ft, ms } */
    function legs() {
      if (!st.route || !st.to || HOME.includes(st.phase)) return [];
      const P = st.route.pts,
        air = S.ra > 0,
        from = air ? st.leg : 1,
        done = air ? st.route.nm - st.togo : 0,
        // (a climb as steep as it is now, or as usual)
        up = air && st.vs > 300 ? (st.vs * 60) / st.gs : 210,
        off = st.ms + (air ? 0 : rolling() * 1000),
        // (a timer: it will be made to land in its minute)
        fit = st.due > off ? (st.due - off) / (lasts(air ? st.togo : st.route.nm) * 3600e3) : 1;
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
          ft: p.kind === 'land' ? e : Math.min(profile(low(i), e), st.route.level * 100, st.alt + ahead * up),
          ms: off + lasts(ahead) * 3600e3 * fit,
        };
      });
    }

    /* ---------- on the ground ---------- */
    const way = () => {
      if (W) return W;
      if (st.phase === 'ROLLOUT' || st.phase === 'TAXIIN')
        W = TAXI.arrival(ends().b, ends().arr, st.down[0], st.down[1], st.stand, st.down[2]);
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
        const n = PLANE.IDLE.ground * r;
        st.n1[i] = st.n1[i] > n + 1 ? st.n1[i] + (n - st.n1[i]) * (1 - Math.exp(-dt / 4)) : n;
        return;
      }
      // (too hot: it is not asked for so much)
      const hot = amiss('HOT');
      if (hot && hot.i === i) want = Math.min(want, 78);
      // (so high up an engine cannot draw its fuel without the pumps in the tank)
      if (cut('fuel' + i) && st.alt > 25000) want = Math.min(want, 62);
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
        if (c.kind === 'lap' && b.kind !== 'lap') say('INHOLD', { name: b.name });
        if (c.kind === 'lap' && P[st.leg + 1].kind !== 'lap') say('LEAVE', { name: c.name, next: P[st.leg + 1].name });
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
    /* (on the way up no slower than lets the flaps come in, a notch at a time: it once climbed to the top with them out) */
    const chosen = (vt, sp) => {
      if (!st.ap || st.ap.spd === null) return vt;
      const up = st.phase !== 'DESCENT' && st.alt - st.ground > 1500,
        flap = up ? [0, 1, 5, 15].findLast(f => f < st.flapSet) || 0 : st.flapSet;
      return hold(st.ap.spd, sp.least[flap] ?? sp.least[0], Math.min(S.vmo - 6, st.flap > 0.5 ? 240 : 400));
    };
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
      if (high() < 34) return 'ON APPROACH';
      if (scarce()) return 'LOW FUEL';
      const ap = st.ap || (st.ap = { hdg: null, vert: null, alt: 0, vs: 0, spd: null, t: 0 });
      ap.t = 0;
      if (what === 'hdg') ap.hdg = v;
      if (what === 'spd') ap.spd = v;
      if (what === 'alt') [ap.vert, ap.alt] = ['flch', hold(v, 1000, 43000)];
      if (what === 'vs') [ap.vert, ap.vs, ap.alt] = ['vs', hold(v.vs, -6000, 6000), hold(v.alt, 1000, 43000)];
      if (what === 'hold') [ap.vert, ap.alt] = ['alt', Math.round((st.alt + st.vs * 0.08) / 100) * 100];
      // (a level it can reach again: the next that it cannot is told anew)
      if (ap.heavy && ap.vert && ap.alt < st.alt + 700) ap.heavy = 0;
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
        Object.assign(st.route, { mid: true, nm, pts: slim(pts), low: st.ground });
        st.leg = 1;
        st.togo = nm;
        return;
      }
    }
    /* up, level or down: whichever the plan wants from here */
    function level() {
      const e = ends().arr.elev;
      if (profile(high(), e) < st.alt - 3500) stretch();
      if (st.alt > st.route.level * 100 + 300) st.route.level = Math.min(430, Math.ceil(st.alt / 1000) * 10);
      const top = st.route.level * 100;
      phase(profile(high(), e) < st.alt + 300 ? 'DESCENT' : st.alt < top - 300 ? 'CLIMB' : 'CRUISE');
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
      if ((st.ap && (st.ap.hdg !== null || st.ap.vert)) || high() < 75 || st.route.pts.some(p => p.kind === 'lap'))
        return;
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

    /* ---------- in the hold ---------- */
    /* Round and round at a point of the route: laps of four corners (kind `lap`), each turned in by a quarter, so that a
       racetrack comes of it. While they last the height is that of the point: they do not count as miles to come down in.
       → { a, z }: the first and last of the corners still ahead, or null */
    function laps() {
      const P = st.route.pts;
      let a = -1,
        z = -1;
      for (let i = st.leg; i < P.length; i++)
        if (P[i].kind === 'lap') {
          if (a < 0) a = i;
          z = i;
        }
      return a < 0 ? null : { a, z };
    }
    /* the miles to go that count for the height: here, and at the route's point i */
    function high() {
      const h = st.route && laps(),
        P = st.route && st.route.pts;
      if (!h) return st.togo;
      return P[st.leg].kind === 'lap' ? P[P.length - 1].nm - P[h.z].nm : st.togo - (P[h.z].nm - P[h.a - 1].nm);
    }
    function low(i) {
      const h = laps(),
        P = st.route.pts,
        d = P[P.length - 1].nm - P[i].nm;
      if (!h || i > h.z) return d;
      return i >= h.a ? P[P.length - 1].nm - P[h.z].nm : d - (P[h.z].nm - P[h.a - 1].nm);
    }
    /* slow enough for it: in it and some miles before */
    function lapping() {
      const P = st.route.pts,
        p = P[st.leg];
      return (
        p.kind === 'lap' ||
        (P[st.leg + 1] && P[st.leg + 1].kind === 'lap' && st.togo - (P[P.length - 1].nm - p.nm) < 14)
      );
    }
    const lapSpeed = ft => (ft < 14000 ? 230 : 255);
    /* sent into it, `n` times round: at the last good point before the approach, else 42 miles before the runway */
    function holding(n) {
      const P = st.route.pts,
        end = P[P.length - 1].nm,
        done = end - st.togo,
        e = ends().arr.elev;
      if (laps()) return false;
      let k = -1,
        best = 16;
      for (let i = st.leg; i < P.length - 3; i++) {
        const off = Math.abs(end - P[i].nm - 47);
        if (P[i].kind === 'way' && P[i].nm - done > 14 && off < best) [k, best] = [i, off];
      }
      const pts = P.map(p => ({ ...p }));
      if (k < 0) {
        const i = P.findIndex(p => ['downwind', 'final'].includes(p.kind)),
          at = Math.min(end - 42, P[i].nm - 4);
        k = P.findIndex(p => p.nm > at);
        if (k < st.leg || at - done < 14) return false;
        const a = P[k - 1],
          [lat, lon] = NAV.onward(a.lat, a.lon, NAV.bearing(a.lat, a.lon, P[k].lat, P[k].lon), at - a.nm);
        pts.splice(k, 0, { name: 'D' + Math.round(end - at), lat, lon, via: '', kind: 'way', nm: at });
      }
      const f = pts[k],
        a = pts[k - 1],
        crs = (NAV.bearing(f.lat, f.lon, a.lat, a.lon) + 180) % 360,
        ft = Math.min(profile(pts[pts.length - 1].nm - f.nm, e), st.route.level * 100),
        tas = AIR.tas(lapSpeed(ft), ft) * 1.06,
        r = (tas * KT) ** 2 / (G * Math.tan(BANK * 0.85 * RAD)) / NM,
        long = 2 * r + tas / 65,
        to = (p, brg, nm) => {
          const [lat, lon] = NAV.onward(p.lat, p.lon, brg, nm);
          return { name: f.name, lat, lon, via: 'HOLD', kind: 'lap' };
        },
        A = to(f, crs + 90, 2 * r),
        B = to(A, crs + 180, long),
        C = to(f, crs + 180, long),
        round = 4 * r + 2 * long,
        more = [];
      if (PLANE.fuelFor(st.togo + n * round) - 6500 > st.fuel) return false;
      for (let i = 0; i < n; i++) more.push(A, B, C, { ...f, via: 'HOLD', kind: 'lap' });
      pts.splice(k + 1, 0, ...more.map(p => ({ ...p })));
      let nm = pts[k].nm;
      for (let i = k + 1; i < pts.length; i++)
        pts[i].nm = nm += NAV.dist(pts[i - 1].lat, pts[i - 1].lon, pts[i].lat, pts[i].lon);
      Object.assign(st.route, { nm, pts: slim(pts), turn: r });
      st.togo = nm - done;
      // (the corners are cut)
      say('HOLDING', { name: f.name, till: st.ms + ((f.nm - done) / 330 + (n * (round - 1.7 * r)) / tas) * 3600e3 });
      return true;
    }

    /* ---------- another airport than was meant ---------- */
    const fog = a => EVENTS.sight(WEATHER.sky(a.lat, a.lon, st.ms));
    /* those that would do, the best first, looked for round a place */
    const others = (lat, lon, nm = 450) =>
      NAV.nearAirports(lat, lon, nm)
        .map(([i, d]) => [NAV.airports[i], d])
        .filter(([a]) => a.sched && a.icao !== st.to && fog(a) > Math.max(500, st.dh ?? 0))
        .map(([a, d]) => [a, (d + 25) * (a.sched === 2 ? 1 : 1.35)])
        .sort((a, b) => a[1] - b[1])
        .map(([a]) => a);
    /* the airport it would go to if it could not land where it is going */
    function alternate() {
      if (!st.to) return '';
      const b = apt(st.to),
        a = others(b.lat, b.lon).find(a => NAV.dist(a.lat, a.lon, b.lat, b.lon) > 40);
      return a ? a.icao : '';
    }
    function divert(why, lat = st.lat, lon = st.lon) {
      const goal = st.to;
      late('ELSEWHERE');
      for (const a of others(lat, lon).slice(0, 14)) {
        if (reroute(a, null, '')) continue;
        st.ap = null;
        st.miss = 0;
        // from there it goes on to where it was going, but no third time into the same fog; one's own choice goes before
        st.goal = st.goal || goal;
        // (what is queued for later comes after it)
        st.back = why === 'FOG' && st.tried === st.goal ? null : st.goal;
        // (so near that it is as good as there)
        const g = st.back && apt(st.back);
        if (g && NAV.dist(a.lat, a.lon, g.lat, g.lon) < 60) st.back = null;
        st.had.push(why);
        say('ALTERNATE', { why, to: a.icao, goal, name: st.route.pts[1].name, arr: st.route.arr });
        if (!AIRBORNE.includes(st.phase)) phase('CLIMB');
        return true;
      }
      return false;
    }

    /* ---------- once more round ---------- */
    /* the landing broken off: straight on and up, round, and in again; after the second time in fog, elsewhere */
    function goround(why) {
      const { b, arr: e } = ends(),
        lvl = Math.ceil((e.elev + 2800) / 1000) * 10,
        [lat, lon] = NAV.onward(e.other.lat, e.other.lon, e.brg, 4),
        fin = st.route.pts[st.route.pts.length - 1];
      st.miss++;
      st.had.push('AROUND');
      st.flapSet = Math.min(st.flapSet, 15);
      st.brake = 0;
      const last = why === 'FOG' && st.miss > 1 && others(b.lat, b.lon).length > 0;
      say('MISSED', { why, ft: lvl * 100, last });
      if (last && divert('FOG', b.lat, b.lon)) return;
      const pts = through([
          { name: 'MA' + e.id, lat, lon, via: '', kind: 'missed' },
          ...ROUTE.approach(e, lat, lon),
          { ...fin },
        ]),
        nm = pts[pts.length - 1].nm;
      Object.assign(st.route, { mid: true, nm, pts: slim(pts), level: lvl, low: b.elev });
      st.ap = null;
      st.leg = 1;
      st.togo = nm;
      phase('CLIMB');
    }
    /* by one's own word: → '' or why not */
    function again() {
      if (st.phase !== 'APPROACH' || S.ra < 80) return 'ONLY ON APPROACH';
      // (a round takes some 700 kg: enough for that, and for one more that is not of one's own choice)
      if (st.fuel < 4500) return 'LOW FUEL';
      goround('CREW');
      return '';
    }
    /* on the way down to the runway: is there a reason not to land? */
    function doubt(vt) {
      const f = k => st.fate.find(f => f.k === k),
        live = st.often !== 'never',
        d = st.togo;
      if (live && f('GEAR') && st.gear >= 1 && d < 7) strike(f('GEAR'));
      if (st.miss < 2 && S.ra > 120) {
        for (const [k, a, b] of [
          ['TRAFFIC', 260, 700],
          ['SHEAR', 300, 500],
        ]) {
          const q = live && f(k);
          if (!q || S.ra > a + b * q.x) continue;
          st.fate.splice(st.fate.indexOf(q), 1);
          return goround(k);
        }
        if (amiss('GEAR') && S.ra < 1000) return goround('GEAR');
        if (
          S.ra < 500 &&
          (Math.abs(st.xtk) > 0.12 || S.ias > vt + 28 || Math.abs(st.alt - profile(d, ends().arr.elev)) > 230)
        )
          return goround('UNSTABLE');
      }
      // the height at which the runway must be seen (the bug of the radio altimeter)
      const dh = st.dh ?? 200;
      if (dh > 0 && S.ra <= dh && S.ra > 56 && !st.min) {
        st.min = true;
        const see = !live || fog(ends().b) >= dh;
        say('MINIMUMS', { see: see || st.miss > 1 });
        if (!see && st.miss < 2) goround('FOG');
      }
    }

    /* ---------- what goes wrong ---------- */
    function strike(f) {
      const i = st.fate.indexOf(f);
      if (i >= 0) st.fate.splice(i, 1);
      st.bad.push({ k: f.k, left: f.sec, i: f.i });
      st.had.push(f.k);
      say('FAULT', { what: f.k, i: f.i, x: f.x });
    }
    /* has the time of any of it come? (every few seconds in the air) */
    function luck() {
      if (st.often === 'never' || !st.fate.length || (st.ap && (st.ap.hdg !== null || st.ap.vert))) return;
      const up = st.alt - st.ground,
        d = high(),
        level = st.phase === 'CRUISE' && st.t > 60 && !st.miss,
        // (somewhere in the middle of the way)
        now = f => level && d < st.route.nm * (0.35 + 0.45 * f.x);
      for (const f of [...st.fate]) {
        const out = () => st.fate.splice(st.fate.indexOf(f), 1);
        if (f.k === 'DOORS' && st.phase === 'CLIMB' && up > 2500 + 6000 * f.x) strike(f);
        else if (f.k === 'HOT' && ['CLIMB', 'CRUISE'].includes(st.phase) && up > 9000 + 9000 * f.x) strike(f);
        else if (['FLAME', 'AP', 'HYD', 'BREAKER'].includes(f.k) && now(f)) strike(f);
        else if (f.k === 'ILL' && now(f)) {
          out();
          const near = others(st.lat, st.lon, 300)[0];
          if (d > 260 && near && NAV.dist(st.lat, st.lon, near.lat, near.lon) < d * 0.6) divert('ILL');
        } else if (f.k === 'CLOSED' && d < 110 + 110 * f.x && d > 50 && !st.miss) {
          out();
          divert('CLOSED', ends().b.lat, ends().b.lon);
        } else if (f.k === 'HOLDING' && d < 118 && !st.miss) {
          out();
          if (holding(1 + Math.floor(f.x * 2.6))) st.had.push('HOLDING');
        }
      }
    }
    const amiss = k => st.bad.find(b => b.k === k) || null;
    /* somebody has seen to it (js/trouble.js): it is over soon */
    function mend(k) {
      const b = amiss(k);
      if (b) b.left = Math.min(b.left, k === 'FLAME' ? 36 : 2);
    }
    function faults(dt) {
      for (const b of [...st.bad]) {
        b.left -= dt;
        if (b.k === 'FLAME') {
          // it runs down, turned by the wind; in the last half minute it is lit again
          const r = st.run[b.i];
          st.run[b.i] = b.left > 34 ? Math.max(0.3, r - dt / 9) : Math.min(1, r + dt / 46);
          if (b.left <= 0) st.run[b.i] = 1;
        }
        // (let down once more, the nose wheel locks)
        if (b.k === 'GEAR' && st.gear < 0.05) b.left = 0;
        if (b.left > 0) continue;
        st.bad.splice(st.bad.indexOf(b), 1);
        say('FIXED', { what: b.k, i: b.i });
      }
    }

    /* No more fuel than it takes to get there and hold a little, with the wind there is and the climb that is still to be made: nothing
       that costs more is done from here on, by whatever hand (the user, 2026-12-27) */
    let behind = { ms: -1e12 };
    function scarce() {
      const { route: r } = st;
      if (Math.abs(st.ms - behind.ms) > 60e3 || behind.r !== r.pts) {
        const pts = through(r.pts.slice(st.leg));
        behind = { ms: st.ms, r: r.pts, tail: tailwind(pts, pts[pts.length - 1].nm, r.level) };
      }
      const climb = high() > 90 ? Math.max(0, r.level * 100 - st.alt) * 0.05 : 0;
      return PLANE.fuelFor(st.togo, behind.tail) - 5000 + climb > st.fuel;
    }
    /* what takes the hand off the knobs */
    function guard(dt) {
      const ap = st.ap;
      ap.t += dt;
      let why = '';
      if (ap.hdg !== null || ap.vert) {
        // the ground here and ahead; what is farther off may be higher by as much as it can climb till there (the user, 2026-12-27: held low
        // out of Santiago it met the Andes)
        let top = st.ground;
        if (o.ground)
          for (const d of [0, 2, 4, 7, 11, 16, 22, 30])
            top = Math.max(
              top,
              o.ground(...NAV.onward(st.lat, st.lon, st.track ?? st.hdg, d)) - 220 * Math.max(0, d - 7)
            );
        if (st.alt < top + 1500 && st.vs < 300) {
          st.route.level = Math.max(st.route.level, Math.ceil((top + 3000) / 1000) * 10);
          why = 'TERRAIN';
        } else if (high() < 33) why = 'APPROACH';
      }
      if (!why && scarce()) why = 'FUEL';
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
        on = [0, 1].map(i => +(st.run[i] >= 1)),
        T = (most / 2) * (PLANE.partOf(st.n1[0]) * on[0] + PLANE.partOf(st.n1[1]) * on[1]);
      let part, climb;
      // so heavy, so high, that it cannot hold the least speed there: it goes no higher, or sinks to where it can (the user, 2026-12-27)
      // (not near the ground: off a runway as high as La Paz it leaves slower than that, and has to climb)
      const least = st.alt < 10000 || st.alt - st.ground < 1500 ? 0 : (PLANE.speeds(kg).least[st.flapSet] ?? 0) - 4,
        ceil = ias < least ? (ias - least) * 90 : Infinity;
      if (open !== null) {
        const a = hold((vt - ias) * 0.055, -0.35, 0.5);
        // (too fast still, after a dive: the thrust waits till the climb has taken the speed off)
        part = open * hold(1 - (ias - vt - 6) / 14, 0, 1);
        // (`sink`: down with the engines idling, as steep as the speed asks)
        climb = (((T - D) / kg - a) / G) * V * (60 / FT);
        climb = sink ? hold(climb, -4200, -300) : hold(climb, st.alt - st.ground < 1500 ? 700 : 250, 4200);
        climb = Math.min(climb, ceil);
        st.brake = near(st.brake, 0, dt);
      } else {
        const a = hold((vt - ias) * 0.09, -0.9, 0.7);
        climb = Math.min(vs, ceil);
        part = (D + kg * (a + (G * climb * (FT / 60)) / V)) / most;
        // (no steeper than the engines can hold the speed)
        const can = ((PLANE.climb(st.alt) + 0.06) * (on[0] + on[1])) / 2;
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
      if (ceil < Infinity) heavy();
      // (one engine does the work of two, as far as it can)
      if (on[0] + on[1] === 1 && open === null) part *= 2;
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
    /* told once, when the knob has come to rest; and the plan is content with the level it has */
    function heavy() {
      const ap = st.ap;
      if (ap && ap.vert) {
        if (ap.heavy || ap.t < 3 || ap.alt < st.alt + 700) return;
        ap.heavy = 1;
        say('HEAVY', { ft: ap.alt });
      } else if (st.phase === 'CRUISE' && st.route.level * 100 > st.alt + 1200)
        st.route.level = Math.floor(st.alt / 1000) * 10;
    }
    function travel(dt) {
      const w = (wind.dir + 180) * RAD,
        x = st.tas * Math.sin(st.hdg * RAD) + wind.kt * Math.sin(w),
        y = st.tas * Math.cos(st.hdg * RAD) + wind.kt * Math.cos(w);
      st.gs = Math.hypot(x, y);
      st.track = (Math.atan2(x, y) / RAD + 360) % 360;
      const nm = (st.gs * dt) / 3600,
        more = nm * ((st.k || 1) - 1);
      [st.lat, st.lon] = NAV.onward(st.lat, st.lon, st.track, nm);
      if (more !== 0) {
        // the miles that are left out: along the route's line, and nearer to it
        const a = st.route.pts[st.leg - 1],
          b = st.route.pts[st.leg],
          [x, al] = NAV.offWay(st.lat, st.lon, a.lat, a.lon, b.lat, b.lon),
          [la, lo] = NAV.onward(
            a.lat,
            a.lon,
            NAV.bearing(a.lat, a.lon, b.lat, b.lon),
            Math.max(0, Math.min(al + more, b.nm - a.nm))
          ),
          off = x * Math.exp(-Math.max(0, more) / 6),
          along = NAV.bearing(la, lo, b.lat, b.lon);
        [st.lat, st.lon] =
          Math.abs(off) > 0.01 && b.nm - a.nm - al - more > 0.5
            ? NAV.onward(la, lo, along + 90 * Math.sign(off), Math.abs(off))
            : [la, lo];
      }
      if (st.flown) st.flown.nm += nm + more;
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
          !st.later &&
          (st.auto || st.back) &&
          ((st.t <= dt + 1e-9 && st.wait > 90) || (st.wait > 60 && st.wait - dt <= 60))
        )
          say('REST', { sec: st.wait, to: st.back || '' });
        st.wait -= dt;
        for (const i of [0, 1]) {
          st.run[i] = Math.max(0, st.run[i] - dt / 22);
          st.n1[i] = PLANE.IDLE.ground * st.run[i];
        }
        if (st.wait > 0 || (st.to && st.load > st.fuel)) return;
        // (it would be there too early: it waits here)
        if (st.due && st.to && st.ms + (GROUND + lasts(st.route.nm)) * 3600e3 < st.due) return;
        // the time that was typed on the way in: from then on, or if that has become too short, from now
        if (!st.to && st.later) {
          const { due, min } = st.later,
            left = (due - st.ms) / 60e3;
          st.later = null;
          if (left >= SHORT && !timer(left)) {
            st.due = due;
            st.mins = min;
            return;
          }
          const why = timer(min);
          if (why) say('REFUSED', { to: 'TIMER', why });
          return;
        }
        if (!st.to && st.then && !st.back) {
          const to = st.then,
            why = plan(apt(to));
          st.then = null;
          if (why) say('REFUSED', { to, why });
          return;
        }
        // on to where it could not land
        if (!st.to && st.back) {
          const to = st.back,
            why = plan(apt(to));
          st.back = st.goal = null;
          st.tried = to;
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
        st.flown = { t0: st.ms, fuel: st.fuel, nm: 0 };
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
        // (a starter's breaker trips as it is wanted: js/breakers.js)
        const trip = st.often !== 'never' && st.fate.find(f => f.k === 'BREAKER' && f.x < 0.25);
        if (trip && st.t > 6) strike(trip);
        // the engines are started one after the other, the right one first
        // (the starter turns it, then the fuel is lit; once it burns it needs neither)
        const lacks = i => (st.run[i] >= 0.35 ? '' : ['start', 'spar', 'fuel', 'ign'].find(k => cut(k + i)) || '');
        for (const i of [1, 0]) {
          if (st.t <= (i ? 14 : 62)) continue;
          const k = lacks(i);
          if (!k) st.run[i] = Math.min(1, st.run[i] + dt / 38);
          else st.run[i] = near(st.run[i], k === 'start' ? 0 : 0.3, dt / 30);
        }
        const dead = st.t > 14 && lacks(1) ? 1 : st.t > 62 && lacks(0) ? 0 : -1;
        stuck(dt, dead < 0 ? '' : lacks(dead), dead);
        for (const i of [0, 1]) spool(i, PLANE.IDLE.ground, dt);
        if (st.s >= P[P.length - 1].s - 0.05 && st.run[0] >= 1 && st.run[1] >= 1 && st.t > 118) {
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
        // (never without the flaps)
        const low = st.flap < 14.5;
        stuck(dt, low && cut('flap') ? 'flap' : '');
        if (st.pause <= 0 && !low) {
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
            if (st.flown) st.flown.off = st.ms;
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
        const legs = cut('gear') && !st.gearSet && st.gear > 0.02;
        stuck(dt, legs ? 'gear' : '');
        if (legs) vt = Math.min(vt, 240);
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
        if (st.alt > profile(high(), ends().arr.elev) - 200 && up > 1500) phase('DESCENT');
      },
      CRUISE(dt) {
        const top = st.route.level * 100,
          sp = PLANE.speeds(mass());
        lateral(dt);
        cleanUp(sp);
        let vt = Math.min(AIR.ias(0.8, top), top < 10000 ? 250 : 300);
        if (lapping()) vt = Math.min(vt, lapSpeed(st.alt));
        // (round for another approach)
        if (st.miss && st.togo < 48) vt = Math.max(220, sp.least[0]);
        vt = chosen(vt, sp);
        if (byHand(dt, vt)) return;
        // (in a hurry if it cannot stay so high: `lid`)
        fly(dt, { vt, vs: hold((top - st.alt) * 5, st.lid ? -4200 : -600, 600) });
        if (st.miss && st.togo < 24) {
          st.ap = null;
          phase('APPROACH');
        } else if (profile(high() - (laps() ? 0 : st.gs / 240), ends().arr.elev) < top) phase('DESCENT');
      },
      DESCENT(dt) {
        lateral(dt);
        const slow = high() < gate(ends().arr.elev)[0] + LEVEL + 1.5,
          most = lapping() ? lapSpeed(st.alt) : 400,
          vt = chosen(Math.min(most, slow ? 245 : schedule(Math.max(10001, st.alt))), PLANE.speeds(mass()));
        if (byHand(dt, vt)) return;
        down(dt, vt);
        if (high() < 24) {
          st.ap = null;
          phase('APPROACH');
        }
      },
      APPROACH(dt) {
        const sp = PLANE.speeds(mass()),
          d = st.togo;
        steer(dt);
        // flaps and wheels by the distance
        let f = d > 20 ? 0 : d > 16 ? 1 : d > 11.5 ? 5 : d > 8.6 ? 15 : d > 6 ? 20 : 30;
        if (f > 20) {
          const jam = st.often !== 'never' && st.fate.find(f => f.k === 'FLAPS');
          if (jam) strike(jam);
          if (amiss('FLAPS')) f = 20;
        }
        // (by the spare drive, slowly, and no farther)
        if (cut('flap')) f = Math.min(f, 15);
        if (f > st.flapSet && S.ias < { 1: 250, 5: 230, 15: 212, 20: 205, 30: 185 }[f]) st.flapSet = f;
        if (d < 8 && st.flap > 10) st.gearSet = 1;
        const vt = Math.max(sp.vref + 5, Math.min(d > 20 ? 230 : 210, sp.least[st.flapSet] ?? 200));
        down(dt, vt);
        if (S.ra < 54 && d < 1) {
          st.sink = st.vs;
          phase('FLARE');
        } else if (d < 8) doubt(vt);
      },
      FLARE(dt) {
        const e = ends().arr,
          // (a runway may fall away under it: it sinks with the ground)
          fall = ((e.other.elev - e.elev) / (e.len * FT)) * st.gs * KT * 60;
        steer(dt);
        // the sink is taken out as the ground comes nearer
        // (one landing is not like another: the hand, and the gusts)
        const hand = 95 + 170 * rnd(40 + st.miss) ** 2 + 100 * sky.rough,
          want = fall - hand - 590 * hold((S.ra - 6) / 48, 0, 1);
        fly(dt, { vt: PLANE.speeds(mass()).vref - 6 + (st.flap < 25 ? 12 : 0) + S.ra * 0.2, vs: want });
        const at = NAV.offWay(st.lat, st.lon, e.lat, e.lon, e.other.lat, e.other.lon)[1] * NM,
          f = hold(at / (e.len * FT), 0, 1),
          g = e.elev + (e.other.elev - e.elev) * f;
        st.ground = g;
        if (st.alt <= g) {
          st.alt = g;
          // (and how well it will brake: m/s² without haste)
          const soft =
            1.7 -
            0.15 * (cut('rev0') + cut('rev1')) -
            0.2 * (cut('skid0') + cut('skid1')) -
            0.25 * cut('autobrake') -
            0.3 * cut('spoiler');
          st.down = [Math.max(60, at), st.gs, soft];
          // (against the runway, which may rise or fall)
          st.land = {
            fpm: Math.round(Math.min(-10, st.vs - fall)),
            u: Math.round(at),
            off: Math.round(st.xtk * NM),
            kt: Math.round(S.ias),
          };
          // (a flight begun before there was a logbook: about as long as its way takes)
          if (!st.flown || !st.flown.off) {
            const off = st.ms - (st.route.nm / 430 + 0.2) * 3600e3;
            st.flown = { t0: off - 9 * 60e3, off, fuel: st.fuel + PLANE.fuelFor(st.route.nm) * 0.8, nm: st.route.nm };
          }
          st.flown.on = st.ms;
          say('DOWN', { ...st.land, soft });
          if (st.due) say('TIMEUP', { min: st.mins, late: Math.round((st.ms - st.due) / 1000) });
          st.rang = st.due ? st.ms : 0;
          st.due = null;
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
        for (const i of [0, 1]) spool(i, st.tas > 70 && st.t > 1.5 && !cut('rev' + i) ? 68 : PLANE.IDLE.ground, dt);
        if (b.s >= w.clear) {
          st.flapSet = 0;
          say('CLEAR', { exit: w.exit.name, via: w.via, stand: w.stand.name });
          booked();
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
          booked();
          st.goal = null;
          st.fate = [];
          st.bad = [];
          st.lid = null;
          st.miss = 0;
          st.at = st.to;
          st.to = null;
          if (!st.seen.includes(st.at)) st.seen.push(st.at);
          st.wait = o.quick ? 2 : st.then || st.later ? 45 : (st.rest ?? TURNROUND);
          st.gs = 0;
          park();
          phase('PARK');
        }
      },
    };
    /* The flight told for the logbook: as soon as the runway is left (the user, 2026-12-24, looked right after a landing and found
       the book empty: it was written only on the stand) */
    function booked() {
      const w = st.flown,
        L = st.land;
      if (w && w.off && w.on && L)
        say('FLOWN', {
          ...w,
          t1: st.ms,
          from: st.route.from,
          to: st.to,
          goal: st.goal || '',
          fuel: w.fuel - st.fuel,
          fpm: L.fpm,
          u: L.u,
          off0: L.off,
          kt: L.kt,
          had: [...st.had],
        });
      st.flown = null;
    }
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
        d = high(),
        h = profile(d, e),
        level = st.route.pts[st.leg].kind === 'lap',
        slope = level ? 0 : (profile(d + 0.15, e) - profile(Math.max(0, d - 0.15), e)) / 0.3,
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
          a = st.route.low ?? ends().a.elev,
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
          : 372 + 400 * Math.pow(PLANE.partOf(n), 0.8) + (i ? 6 : 0) + (amiss('HOT') && amiss('HOT').i === i ? 190 : 0);
      });
      S.fuel = st.fuel;
      S.flap = st.flap;
      S.lever = st.gearSet ? 0 : 1;
      S.gear = [0, 1, 2].map(i => (st.gear >= 1 ? 1 : hold(st.gear * 1.08 - i * 0.04, 0, 0.99)));
      if (amiss('GEAR')) S.gear[0] = Math.min(S.gear[0], 0.9);
      S.bad = st.bad.map(b => b.k);
      S.cut = st.cut || [];
      S.stuck = st.stuck;
      S.cabin = st.cabin;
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
      S.rest =
        st.phase === 'PARK' && !st.to && !st.then && !st.later && (st.auto || st.back) ? Math.max(0, st.wait) : null;
      // the height it goes to: the cruise, then where the glide path is met

      S.level =
        !st.to || !st.route
          ? 0
          : ['DESCENT', 'APPROACH', 'FLARE'].includes(st.phase)
            ? Math.round(profile(st.route.pts[st.leg].kind === 'lap' ? high() : 9, ends().arr.elev) / 100) * 100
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
        S.nextMs = st.ms + lasts(d) * 3600e3;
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

    /* ---------- too high for what still works ---------- */
    /* the height the air in the cabin is as thin as at */
    function breathe(dt) {
      const leaks = cut('press'),
        want = leaks ? st.alt : Math.min(st.alt, 800 + st.alt * 0.17);
      st.cabin = st.cabin === undefined ? want : near(st.cabin, want, ((leaks ? 2500 : 1500) / 60) * dt);
    }
    /* Without air in the cabin it goes down to 10 000 feet, without the pumps in the tanks to 24 000, or as low as the ground lets it; with
       too little fuel for that, to an airport nearer by. When all is well again it climbs back. st.lid: { k: 'CABIN' | 'PUMPS', was } */
    function lid() {
      const L = st.lid,
        level = st.route.level,
        hands = st.ap && st.ap.vert;
      let k = '';
      if (cut('press') && (st.cabin > 9500 || (L && L.k === 'CABIN'))) k = 'CABIN';
      else if ((cut('fuel0') || cut('fuel1')) && (st.alt > 23000 || L)) k = 'PUMPS';
      const free = ['CLIMB', 'CRUISE'].includes(st.phase) && !st.miss;
      if (!k) {
        if (!L) return;
        st.lid = null;
        if (!free || high() < 90 || level >= L.was) return;
        st.route.level = L.was;
        say('LIDOFF', { why: L.k, ft: L.was * 100 });
        if (!hands) st.phase = 'CLIMB';
        return;
      }
      if (!free) return;
      let top = k === 'CABIN' ? 100 : 240;
      if (o.ground)
        for (const d of [0, 8, 16, 26, 38, 50])
          top = Math.max(
            top,
            Math.ceil((o.ground(...NAV.onward(st.lat, st.lon, st.track ?? st.hdg, d)) + 2000) / 1000) * 10
          );
      const fresh = !L || L.k !== k;
      if (fresh) {
        st.lid = { k, was: L ? L.was : level };
        if (hands) give('vert');
      } else if (hands) return;
      top = Math.min(top, st.lid.was);
      st.route.level = top;
      // (not announced as a climb's or a cruise's beginning)
      if (st.alt > top * 100 - 60) st.phase = 'CRUISE';
      else if (st.alt < top * 100 - 700) st.phase = 'CLIMB';
      if (!fresh) return;
      say('LID', { why: k, ft: top * 100, down: st.alt > top * 100 + 500 });
      const far = PLANE.fuelFor(st.togo) * (k === 'CABIN' ? 1.75 : 1.15) - 2500 > st.fuel;
      if (!far || !divert(k)) st.had.push(k);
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
          luck();
          lid();
          // (wheels that hang out for hours cost half as much again)
          if (st.gearSet && high() > 40 && scarce()) st.gearSet = 0;
        }
      }
      if (st.ap) guard(dt);
      if (st.bad.length) faults(dt);
      if (st.due && (S.ra > 0 || st.phase === 'CLIMB')) aim();
      st.k = trimmed(dt);
      DO[st.phase](dt);
      const pumps = +cut('hydA') + +cut('hydB'),
        weak = amiss('HYD') || pumps > 1 ? 0.45 : pumps ? 0.7 : 1;
      // (without its current the lever moves nothing: in the air the spare drive does, on the ground they wait)
      if (!cut('flap')) st.flap = near(st.flap, st.flapSet, (st.flap < 5 ? 0.55 : 1.0) * weak * dt);
      else if (AIRBORNE.includes(st.phase) || ['APPROACH', 'FLARE'].includes(st.phase))
        st.flap = near(st.flap, st.flapSet, 0.45 * dt);
      // (the wheels fall down by their weight, but do not come up)
      if (!cut('gear')) st.gear = near(st.gear, st.gearSet, (weak * dt) / 11);
      else if (st.gearSet) st.gear = near(st.gear, 1, dt / 26);
      breathe(dt);
      show();
      st.fuel = Math.max(0, st.fuel - ((S.ff[0] + S.ff[1]) / 3600) * dt * Math.max(1, st.k || 1));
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
      // (the page shakes and sways what is shown: the flight goes on from what is)
      show();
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
      // (laps of a hold lie between: they do not count for the height)
      const h = laps(),
        P = st.route.pts,
        down = st.route.nm - d - (h && d > st.route.nm - P[h.z].nm ? P[h.z].nm - P[h.a - 1].nm : 0);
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
      timer,
      direct,
      land,
      legs,
      hand,
      give,
      again,
      mend,
      queue,
      alternate,
      get st() {
        return st;
      },
      get way() {
        return ['PUSH', 'TAXI', 'HOLD', 'LINEUP', 'ROLLOUT', 'TAXIIN'].includes(st.phase) ? way() : null;
      },
    };
  }
  return { create, profile, ...SPANS };
})();
