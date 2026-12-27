'use strict';
/* The logbook. PURE: `LOGBOOK.create(kept)` → a book: `add(flight)` (what js/flight.js tells of a flight that is over:
   FLOWN), `st` (plain data, all there is to keep: `flightlevel.book`), `sums()`. What is read is checked: a broken book is
   an empty one. The flights themselves are the last MOST; the sums are of all. */

const LOGBOOK = (() => {
  const MOST = 300,
    TECH = 60; // entries of the technical log (js/techlog.js)
  const hold = (x, a, b) => (x < a ? a : x > b ? b : x);
  /* a landing, 0 … 100: how softly, how near the place to touch down on (some 450 m in), how near the middle */
  function mark({ fpm, u, off }) {
    const sink = -fpm,
      soft = Math.max(0, sink - 130) * 0.26 + Math.max(0, 70 - sink) * 0.15,
      place = Math.max(0, Math.abs(u - 480) - 120) * 0.06,
      side = Math.max(0, Math.abs(off) - 2) * 2.5;
    return Math.round(hold(100 - soft - place - side, 0, 100));
  }
  const word = n => (n >= 92 ? 'VERY SMOOTH' : n >= 80 ? 'SMOOTH' : n >= 62 ? 'GOOD' : n >= 42 ? 'FIRM' : 'HARD');

  // (`bare`: how many of the flights have no mark)
  const NUM = ['n', 'sec', 'nm', 'fuel', 'around', 'away', 'marks', 'bare', 'solved'],
    blank = () => ({
      v: 1,
      n: 0,
      sec: 0,
      nm: 0,
      fuel: 0,
      around: 0,
      away: 0,
      marks: 0,
      bare: 0,
      solved: 0,
      ap: {},
      best: null,
      list: [],
      tech: { n: 0, trip: -1, at: 0, list: [] },
    });
  const code = s => typeof s === 'string' && /^[A-Z0-9]{3,4}$/.test(s),
    right = f =>
      f &&
      code(f.from) &&
      code(f.to) &&
      ['off', 'on', 'nm', 'fpm', 'u', 'off0', 'mark'].every(k => Number.isFinite(f[k])) &&
      Array.isArray(f.had);
  function read(o) {
    const st = blank();
    if (!o || o.v !== 1 || typeof o !== 'object') return st;
    for (const k of NUM) if (Number.isFinite(o[k]) && o[k] >= 0) st[k] = o[k];
    for (const k in o.ap || {}) if (code(k) && Number.isFinite(o.ap[k]) && o.ap[k] >= 0) st.ap[k] = o.ap[k];
    if (Array.isArray(o.list)) st.list = o.list.filter(right).slice(-MOST);
    if (right(o.best)) st.best = o.best;
    const t = o.tech;
    if (t && typeof t === 'object' && Array.isArray(t.list)) {
      for (const k of ['n', 'trip', 'at']) if (Number.isFinite(t[k])) st.tech[k] = t[k];
      const word = s => typeof s === 'string' && /^[A-Z0-9 /&,.#-]{1,40}$/.test(s),
        key = s => s === undefined || (typeof s === 'string' && /^\w{1,12}$/.test(s)),
        num = x => x === undefined || Number.isFinite(x);
      if (key(t.next)) st.tech.next = t.next;
      st.tech.list = t.list
        .filter(
          q =>
            q &&
            Number.isFinite(q.no) &&
            Number.isFinite(q.ms) &&
            word(q.t) &&
            word(q.way) &&
            ['OPEN', 'INOP', 'DONE'].includes(q.s) &&
            key(q.k) &&
            key(q.f) &&
            num(q.left) &&
            num(q.by) &&
            (q.end === undefined || word(q.end))
        )
        .slice(-TECH)
        // (what was written before the words were changed, 2026-12-27)
        .map(q => (q.end === 'MENDED' ? { ...q, end: 'REPAIRED' } : q));
    }
    return st;
  }

  function create(kept) {
    const st = read(kept);
    /* e: { from, to, goal (where it was to go, if elsewhere), t0, off, on, t1 (ms: off the stand, the ground, on it, on the
       stand), nm, fuel (kg), fpm, u, off0 (m beside the middle), kt, had: [what happened] } → the entry */
    function add(e) {
      const f = {
        from: e.from,
        to: e.to,
        ...(e.goal && e.goal !== e.to ? { goal: e.goal } : {}),
        t0: Math.round(e.t0),
        off: Math.round(e.off),
        on: Math.round(e.on),
        t1: Math.round(e.t1),
        nm: Math.round(e.nm),
        fuel: Math.round(e.fuel),
        fpm: e.fpm,
        u: e.u,
        off0: e.off0,
        kt: e.kt,
        had: [...(e.had || [])],
      };
      f.mark = mark({ fpm: f.fpm, u: f.u, off: f.off0 });
      if (!right(f)) return null;
      st.n++;
      st.sec += Math.max(0, (f.on - f.off) / 1000);
      st.nm += f.nm;
      st.fuel += Math.max(0, f.fuel || 0);
      st.marks += f.mark;
      st.around += f.had.filter(k => k === 'AROUND').length;
      st.solved += f.had.filter(k => k === 'SOLVED').length;
      if (f.goal) st.away++;
      st.ap[f.to] = (st.ap[f.to] || 0) + 1;
      if (!(f.from in st.ap)) st.ap[f.from] = 0;
      if (!st.best || f.mark > st.best.mark || (f.mark === st.best.mark && f.fpm > st.best.fpm)) st.best = f;
      st.list.push(f);
      if (st.list.length > MOST) st.list.splice(0, st.list.length - MOST);
      return f;
    }
    /* airports known before there was a book */
    function known(codes) {
      for (const c of codes || []) if (code(c) && !st.ap[c]) st.ap[c] = 1;
    }
    /* Flights made before there was a book: all that is known of them is where it landed, one after another. Way and hours are
       reckoned (`way(a, b)`: miles; `home`: where the first set out), marks there are none. Only into an empty book; → whether anything was written */
    function past(codes, way, home = null) {
      if (st.n || !codes || !codes.length) return false;
      let from = home;
      for (const c of codes) {
        if (!code(c)) continue;
        const nm = from && from !== c ? way(from, c) : 0;
        st.n++;
        st.bare++;
        if (nm > 0) {
          st.nm += Math.round(nm);
          st.sec += (nm / 430 + 0.2) * 3600;
          st.fuel += 2600 + nm * 10.5;
        }
        from = c;
      }
      return st.n > 0;
    }
    /* what the landings with a mark come to */
    const mean = () => (st.n > st.bare ? st.marks / (st.n - st.bare) : 0);
    /* the airports, the oftenest landed at first: [[code, how often], …] (0: only set out from) */
    const airports = () => Object.entries(st.ap).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
    return { st, add, known, past, mean, airports };
  }
  return { create, mark, word, MOST, TECH };
})();
