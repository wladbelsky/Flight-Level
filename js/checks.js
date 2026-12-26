'use strict';
/* The checklists (the user, 2026-12-24): before the start, before take-off, before landing the crew goes through five things each.
   **Every answer is read off the panel as it stands**, so a list notices what a hand has set wrong or pulled: it is said, not put
   right. A thing that is not done yet (the wheels, the flaps) is waited for. The flight never waits for a list.
   CHECKS is PURE (no DOM); CHECK is what the page does with it: the terminal's page, the crew's lines in the log.
   What a list is asked with, x: { st, S: the flight; D: the panel's settings; out: breakers out; dead(k); squawk } */
const CHECKS = (() => {
  const mb = q => String(Math.round(q)),
    three = d => String(Math.round(d) % 360 || 360).padStart(3, '0');
  const altimeter = [
    'ALTIMETER',
    x => 'QNH ' + mb(x.S.qnh),
    x =>
      x.dead('alt')
        ? { say: 'NO POWER', bad: 'ALTIMETER HAS NO POWER' }
        : Math.abs(x.D.qnh - x.S.qnh) > 1.5
          ? { say: mb(x.D.qnh), bad: `ALTIMETER ${mb(x.D.qnh)}, QNH IS ${mb(x.S.qnh)}` }
          : { say: mb(x.D.qnh) },
  ];
  /* a thing: [its name, what it is held against, → { say, bad: what is wrong with it } or null: not yet] */
  const LISTS = {
    start: {
      title: 'BEFORE START',
      // a hand may begin, the crew does
      open: x => ['PARK', 'PUSH'].includes(x.st.phase),
      auto: x => x.st.phase === 'PUSH' || x.st.wait < 23,
      items: [
        [
          'BREAKERS',
          () => 'ALL OF THEM',
          x => (x.out ? { say: x.out + ' OUT', bad: `${x.out} BREAKER${x.out > 1 ? 'S' : ''} OUT` } : { say: 'IN' }),
        ],
        [
          'FUEL',
          x => (Math.max(x.st.load || 0, x.st.fuel) / 1000).toFixed(1) + ' T WANTED',
          x =>
            x.st.load > x.st.fuel
              ? null
              : x.dead('qty')
                ? { say: 'NO GAUGE', bad: 'FUEL GAUGE DARK' }
                : { say: (x.st.fuel / 1000).toFixed(1) + ' T' },
        ],
        ['ROUTE', x => Math.round(x.st.route.nm) + ' NM', x => ({ say: `${x.st.route.from}-${x.st.route.to}` })],
        ['DOORS', () => 'ALL OF THEM', x => (shut(x) ? { say: 'CLOSED' } : null)],
        [
          'SEAT BELTS',
          () => 'SIGN',
          x =>
            !shut(x)
              ? null
              : x.dead('belts') || x.dead('warn')
                ? { say: 'DARK', bad: 'SEAT BELT SIGN DARK' }
                : { say: 'ON' },
        ],
      ],
    },
    takeoff: {
      title: 'BEFORE TAKE-OFF',
      open: x => ['TAXI', 'HOLD', 'LINEUP'].includes(x.st.phase),
      auto: x => x.st.phase !== 'TAXI' || x.st.t > 25,
      items: [
        ['FLAPS', () => '15 WANTED', x => (x.S.flap < 14.5 ? null : { say: '15' })],
        [
          'V1  VR  V2',
          x => ((x.st.kg + x.st.fuel) / 1000).toFixed(0) + ' T',
          x => {
            const s = PLANE.speeds(x.st.kg + x.st.fuel);
            return { say: [s.vr - 4, s.vr, s.v2].map(Math.round).join(' ') };
          },
        ],
        altimeter,
        [
          'TRANSPONDER',
          () => 'SQUAWK',
          x => (x.dead('xpdr') ? { say: 'NO POWER', bad: 'TRANSPONDER HAS NO POWER' } : { say: x.squawk }),
        ],
        ['RUNWAY', x => `WIND ${three(x.S.wind[0])}°/${x.S.wind[1]}`, x => ({ say: x.st.route.dep })],
      ],
    },
    landing: {
      title: 'LANDING',
      open: x => x.st.phase === 'APPROACH' && x.st.togo < 14 && x.S.ra > 250,
      auto: x => x.st.togo < 9.5,
      items: [
        altimeter,
        [
          'RECEIVER',
          x => (x.S.navWant ? 'ILS ' + x.S.navWant.toFixed(2) : 'NO ILS'),
          x =>
            x.dead('vor') || x.dead('ils')
              ? { say: 'NO POWER', bad: 'NO GLIDE PATH, BREAKER OUT' }
              : x.S.navWant && Math.abs(x.D.nav - x.S.navWant) > 0.02
                ? { say: x.D.nav.toFixed(2), bad: `RECEIVER ${x.D.nav.toFixed(2)}, ILS IS ${x.S.navWant.toFixed(2)}` }
                : { say: x.D.nav.toFixed(2) },
        ],
        [
          'MINIMUMS',
          () => 'RADIO HEIGHT',
          x => (x.dead('ra') ? { say: 'NO HEIGHT', bad: 'NO RADIO HEIGHT FOR THE MINIMUMS' } : { say: x.D.dh + ' FT' }),
        ],
        [
          'LANDING GEAR',
          () => 'THREE GREEN',
          x =>
            !x.S.gear.every(g => g >= 1)
              ? null
              : x.dead('gear')
                ? { say: 'LAMPS DARK', bad: 'GEAR LAMPS DARK' }
                : { say: 'DOWN' },
        ],
        [
          'FLAPS',
          () => '30 WANTED',
          x =>
            x.S.flap > 29.5
              ? { say: '30' }
              : x.S.flap > 14.5 && (x.S.cut || []).includes('flap')
                ? { say: '15', bad: 'LANDING WITH FLAPS 15' }
                : x.S.bad.includes('FLAPS') && x.S.flap > 19.5
                  ? { say: '20', bad: 'LANDING WITH FLAPS 20' }
                  : null,
        ],
      ],
    },
  };
  /* (as the lamp DOORS says it: js/main.js) */
  const shut = x => x.st.phase !== 'PARK' || (x.st.wait <= 8 && !(x.st.load > x.st.fuel));
  const PACE = 3; // s from one thing to the next

  /* `over`: which lists have been gone through, by the flight they were for */
  function create(over = {}) {
    const me = {
      over: {},
      now: null, // the list under way
      done: [], // of it, or of the last one: { say, bad } or nothing
      last: '',
      wait: 0,
    };
    for (const k in LISTS) if (over && typeof over[k] === 'string') me.over[k] = over[k];
    // (after a landing broken off it is gone through again)
    const key = (k, x) => x.st.trip + '/' + (k === 'landing' ? x.st.miss || 0 : x.st.to);
    /* which list the page shows: the one under way, else the one for this part of the flight */
    me.which = x =>
      me.now || (['PARK', 'PUSH'].includes(x.st.phase) ? 'start' : LISTS.takeoff.open(x) ? 'takeoff' : 'landing');
    /* what is ticked of it, and whether all of it has been gone through */
    me.ticks = (k, x) => (me.last === k + key(k, x) ? me.done : []);
    me.ready = (k, x) => me.over[k] === key(k, x);
    const begin = (k, x) => {
      me.now = k;
      me.last = k + key(k, x);
      me.done = [];
      me.wait = PACE;
    };
    /* one thing is ticked: → what happened */
    function tick(k, i, x) {
      const a = LISTS[k].items[i][2](x);
      if (!a) return [];
      me.done[i] = a;
      const out = [{ k: 'TICK', list: k, i, ...a }];
      if (LISTS[k].items.every((_, j) => me.done[j])) {
        me.over[k] = key(k, x);
        me.now = null;
        out.push({ k: 'DONE', list: k });
      }
      return out;
    }
    /* a hand on one: → what happened, or null: it is not time for it */
    me.hand = (k, i, x) => {
      const L = LISTS[k];
      if (!x.st.to || !x.st.route || !L.items[i]) return null;
      if (me.ticks(k, x)[i]) return [];
      if (me.ready(k, x) || !L.open(x) || !L.items[i][2](x)) return null;
      const out = [];
      if (me.now !== k) {
        begin(k, x);
        out.push({ k: 'BEGIN', list: k });
      }
      me.wait = PACE;
      return out.concat(tick(k, i, x));
    };
    /* → what happened: { k: 'BEGIN' | 'TICK' | 'DONE' | 'CUT', list, … } */
    me.step = (dt, x) => {
      if (me.now && (!x.st.to || !x.st.route || !LISTS[me.now].open(x) || me.last !== me.now + key(me.now, x))) {
        const list = me.now,
          left = LISTS[list].items.filter((_, i) => !me.done[i]).map(q => q[0]);
        me.now = null;
        return [{ k: 'CUT', list, left }];
      }
      if (!x.st.to || !x.st.route) return [];
      if (!me.now) {
        const k = Object.keys(LISTS).find(k => LISTS[k].open(x) && LISTS[k].auto(x) && !me.ready(k, x));
        if (!k) return [];
        begin(k, x);
        return [{ k: 'BEGIN', list: k }];
      }
      if (!LISTS[me.now].auto(x) || (me.wait -= dt) > 0) return [];
      // one after another: what is not done yet holds up the rest
      const out = tick(
        me.now,
        LISTS[me.now].items.findIndex((_, i) => !me.done[i]),
        x
      );
      me.wait = out.length ? PACE : 0.5;
      return out;
    };
    return me;
  }
  return { LISTS, PACE, create };
})();

const CHECK = {
  it: CHECKS.create(),
  lent: false, // the crew has opened the page, and closes it
  till: 0,
  QUIET: 20, // s without a hand on the panel before the crew takes the screen
  AFTER: 5, // s it stays when all is done
  /* the panel as it stands */
  x() {
    return {
      st: FLY.st,
      S: FLY.S,
      D: DESK,
      out: CB.out.size,
      dead: k => CB.dead(k),
      squawk: FLY.st.route ? ATC.squawk(FLY.st) : '',
    };
  },
  step(dt) {
    if (CFG.checks === 'none') this.it.now = null;
    else this.take(this.it.step(dt, this.x()));
    if (this.lent && DESK.page !== 'CHECK') this.lent = false;
    if (this.lent && !this.it.now && T > this.till) {
      this.lent = false;
      Object.assign(DESK, { page: 'LOG', leaf: 0, cduDirty: true });
    }
  },
  take(events) {
    const say = text => LOG.add({ ms: FLY.st.ms, who: 'crew', text });
    for (const e of events) {
      const title = CHECKS.LISTS[e.list].title;
      if (e.k === 'BEGIN' && CFG.checks === 'screen' && this.free()) {
        this.lent = true;
        Object.assign(DESK, { page: 'CHECK', leaf: 0 });
      }
      if (e.k === 'TICK') {
        if (DESK.page === 'CHECK') SOUND.key(false);
        if (e.bad) say(e.bad);
      }
      if (e.k === 'DONE') {
        say(title + ' CHECKLIST COMPLETE');
        this.till = T + this.AFTER;
      }
      if (e.k === 'CUT') say(`${title} CHECKLIST NOT FINISHED: ${e.left.join(', ')}`);
      DESK.cduDirty = true;
    }
  },
  /* does nobody need the screen? */
  free() {
    return DESK.page === 'LOG' && !DESK.leaf && !DESK.pad && !DESK.pend && Math.abs(T - DESK.touched) > this.QUIET;
  },
};
