'use strict';
/* What to do when something is wrong (the user, 2026-12-24): the list for it comes on the terminal's page CHECK, before the usual lists
   (js/checks.js). A step is a breaker to look at or a thing to do; a key beside it does it. The crew waits `GRACE` s and then goes through it
   itself: who finds the cause before it has that in the logbook (SOLVED). What a hand has pulled is no riddle: the crew leaves it to the
   hand (js/breakers.js `search`), and it counts for nothing.
   A step: { cb: id } | { act: what, says: how it is then, mend: a fault of the flight's this ends } */
const TROUBLE = {
  GRACE: 150,
  PACE: 5,
  SHOWN: 40, // s the page stays when it comes by itself
  now: null, // { key, title, steps, own, t, done: [how each stands], by: who found it, wait }
  over: new Set(), // gone through without an end to it
  /* the breakers of a name in a system: 'ENGINES', 'START 1', 'IGN L 1' … */
  of: (sys, ...names) => names.map(n => ({ cb: sys + '|' + n })),
  /* a list for each thing that may be wrong; `i`: which engine */
  LISTS: {
    start: i => [
      `ENGINE ${i + 1} DOES NOT START`,
      ...TROUBLE.of('ENGINES', `START ${i + 1}`, `IGN L ${i + 1}`, `IGN R ${i + 1}`),
      ...TROUBLE.of('FUEL', `SPAR VLV ${i + 1}`, `PUMP ${'LR'[i]} FWD`, `PUMP ${'LR'[i]} AFT`),
    ],
    flap: () => [
      'FLAPS DO NOT MOVE',
      ...TROUBLE.of('GEAR & FLAPS', 'FLAP CTRL', 'SLAT CTRL', 'FLAP IND'),
      ...TROUBLE.of('HYDRAULICS', 'PUMP A', 'PUMP B'),
    ],
    gear: () => [
      'GEAR DOES NOT COME UP',
      ...TROUBLE.of('GEAR & FLAPS', 'GEAR CTRL', 'AIR GND', 'GEAR IND'),
      ...TROUBLE.of('HYDRAULICS', 'PUMP A'),
    ],
    cabin: () => [
      'CABIN ALTITUDE',
      { act: 'OXYGEN MASKS', says: 'ON' },
      ...TROUBLE.of('AIR SYSTEMS', 'PACK L', 'PACK R', 'BLEED 1', 'BLEED 2', 'CABIN PRESS', 'OUTFLOW VALVE'),
    ],
    fuel: i => [
      'FUEL PRESSURE',
      ...TROUBLE.of('FUEL', `PUMP ${'LR'[i]} FWD`, `PUMP ${'LR'[i]} AFT`, `SPAR VLV ${i + 1}`),
      { act: 'CROSS FEED', says: 'OPEN' },
    ],
    hyd: () => ['HYDRAULIC PRESSURE', ...TROUBLE.of('HYDRAULICS', 'PUMP A', 'PUMP B', 'STBY PUMP', 'PRESS A')],
    pitot: () => ['PITOT HEAT', ...TROUBLE.of('ICE & RAIN', 'STATIC HEAT', 'PITOT L', 'PITOT R', 'ICE DET')],
    HYD: () => [
      'HYDRAULIC PRESSURE',
      ...TROUBLE.of('HYDRAULICS', 'PUMP A', 'PUMP B'),
      { act: 'QUANTITY', says: 'LOW IN A' },
      { act: 'STANDBY PUMP', says: 'ON', mend: 'HYD' },
    ],
    FLAME: i => [
      `ENGINE ${i + 1} FLAME OUT`,
      { act: 'THRUST LEVER', says: 'IDLE' },
      ...TROUBLE.of('ENGINES', `IGN L ${i + 1}`, `IGN R ${i + 1}`),
      { act: 'FUEL CONTROL', says: 'CUT, RUN' },
      { act: 'START IT AGAIN', says: 'LIT', mend: 'FLAME' },
    ],
    HOT: i => [
      `ENGINE ${i + 1} EGT HIGH`,
      { act: 'THRUST LEVER', says: 'BACK' },
      { act: 'BLEED AIR', says: 'OFF' },
      { act: 'EGT', says: 'FALLING', mend: 'HOT' },
    ],
    AP: () => [
      'AUTOPILOT OFF',
      { act: 'WINGS', says: 'LEVEL' },
      ...TROUBLE.of('AUTOPILOT', 'A/P CMD A', 'A/P SERVO'),
      { act: 'CMD A', says: 'ENGAGED', mend: 'AP' },
    ],
    DOORS: () => [
      'DOOR LIGHT',
      { act: 'CABIN PRESSURE', says: 'NORMAL' },
      { act: 'DOOR HANDLES', says: 'SHUT' },
      { act: 'SENSOR', says: 'RESET', mend: 'DOORS' },
    ],
    FLAPS: () => [
      'FLAPS JAMMED AT 20',
      { act: 'LANDING SPEED', says: '12 KT MORE' },
      { act: 'RUNWAY', says: 'LONG ENOUGH' },
      { act: 'AUTO BRAKE', says: 'ARMED' },
    ],
  },
  /* an instrument that is dead: its own breakers and their neighbours */
  dead(id) {
    const [sys] = id.split('|'),
      k = CB.does(id)[0],
      row = CB.all.filter(b => b.sys === sys),
      at = row.findIndex(b => b.id === id),
      from = clamp(at - (id.length % 4), 0, Math.max(0, row.length - 4)),
      ids = new Set([...CB.all.filter(b => CB.does(b.id)[0] === k), ...row.slice(from, from + 4)].map(b => b.id));
    return ['NO ' + CB.WORDS[k], ...CB.all.filter(b => ids.has(b.id)).map(b => ({ cb: b.id }))];
  },
  /* what is wrong now, the worst first: [key, own, its list's maker] */
  wrong() {
    const S = FLY.S,
      out = [],
      L = this.LISTS,
      cut = k => CB.cuts.includes(k),
      // (by a hand, all of it?)
      own = (...keys) =>
        [...CB.out].filter(id => CB.feels(id).some(k => keys.includes(k))).every(id => CB.mine.has(id));
    if (S.ra > 0 && cut('press') && S.cabin > 9500) out.push(['cabin', own('press'), L.cabin]);
    for (const b of FLY.st.bad) if (L[b.k]) out.push([b.k, false, () => L[b.k](b.i)]);
    if (S.stuck && S.stuck.t > 8) {
      const { k, i } = S.stuck,
        eng = !['flap', 'gear'].includes(k);
      out.push([eng ? 'start' + i : k, own(k, k + i), () => (eng ? L.start(i) : L[k]())]);
    }
    for (const i of [0, 1]) if (cut('fuel' + i) && S.ra > 0) out.push(['fuel' + i, own('fuel' + i), () => L.fuel(i)]);
    if ((cut('hydA') || cut('hydB')) && S.ra > 0) out.push(['hyd', own('hydA', 'hydB'), L.hyd]);
    if (cut('pitot') && S.ra > 0) out.push(['pitot', own('pitot'), L.pitot]);
    // (dead, and no breaker of its is out: the list tells so)
    for (const q of TECH.bad)
      if (q.s === 'OPEN')
        out.push(['inop:' + q.k, false, () => this.dead(CB.all.find(b => CB.does(b.id)[0] === q.k).id)]);
    for (const id of CB.out) {
      const d = CB.does(id);
      // (without the terminal there is no list to show)
      if (d.length && !CB.feels(id).length && !/^(cdu|keys)$/.test(d[0]))
        out.push(['cb:' + id, CB.mine.has(id), () => this.dead(id)]);
    }
    return out;
  },
  say(text) {
    LOG.add({ ms: FLY.st.ms, who: 'crew', text });
  },
  step(dt) {
    const L = this.wrong(),
      keys = new Set(L.map(q => q[0]));
    for (const k of this.over) if (!keys.has(k)) this.over.delete(k);
    if (this.now && !keys.has(this.now.key)) this.close();
    if (!this.now) {
      const q = L.find(q => !this.over.has(q[0]));
      if (!q) return;
      const [title, ...steps] = q[2]();
      this.now = { key: q[0], title, steps, own: q[1], t: 0, done: [], by: '', wait: this.PACE };
      if (!q[1] || FLY.S.stuck) this.show();
      DESK.cduDirty = true;
    }
    const n = this.now;
    n.t += dt;
    if (n.own || n.t < this.GRACE || (n.wait -= dt) > 0) return;
    if (!n.done.length) this.show();
    n.wait = this.PACE;
    this.tick(
      n.steps.findIndex((_, i) => !n.done[i]),
      'crew'
    );
  },
  /* the page over the log, if nobody needs the screen */
  show() {
    if (CFG.checks !== 'screen' || !(CHECK.lent || CHECK.free())) return;
    CHECK.lent = true;
    CHECK.till = T + this.SHOWN;
    Object.assign(DESK, { page: 'CHECK', leaf: 0, cduDirty: true });
  },
  /* one step is done: → '' or why not */
  tick(i, by) {
    const n = this.now,
      s = n && n.steps[i];
    if (!s) return 'NOT NOW';
    if (n.done[i]) return '';
    if (s.mend && n.steps.some((q, j) => j !== i && !n.done[j])) return 'FIRST THE REST';
    if (s.cb) {
      const was = CB.out.has(s.cb);
      n.done[i] = was ? 'WAS OUT' : 'IN';
      if (was) {
        n.by = by;
        CB.press(s.cb);
        this.say(`${s.cb.split('|')[1]} BREAKER WAS OUT, IN AGAIN`);
      }
    } else n.done[i] = s.says;
    if (s.mend) {
      n.by = by;
      FLY.mend(s.mend);
      // (else it lasts to the end of the flight and nothing is said when it is over)
      if (s.mend === 'HYD') this.say('STANDBY PUMP ON, PRESSURE NORMAL');
    }
    if (DESK.page === 'CHECK' && by === 'crew') SOUND.key(false);
    DESK.cduDirty = true;
    // (all done, and it is as it was: nothing more can be)
    if (n.steps.every((_, j) => n.done[j]) && !n.by) {
      this.say(`${n.title}: LIST COMPLETE`);
      if (n.key.startsWith('inop:')) TECH.placard(n.key.slice(5));
      this.over.add(n.key);
      this.end();
    }
    return '';
  },
  /* it is no longer so */
  close() {
    const n = this.now;
    if (n.by === 'you' && !n.own) {
      FLY.st.had.push('SOLVED');
      this.say(`${n.title}: SOLVED, WELL DONE`);
    }
    this.end();
  },
  end() {
    this.was = this.now;
    this.now = null;
    // (its end is seen for a moment)
    this.seen = T + CHECK.AFTER;
    CHECK.till = this.seen;
    DESK.cduDirty = true;
  },
  was: null,
  seen: -99,
  /* what the page shows: the one there is, or for a moment the one that is over */
  get page() {
    return this.now || (T < this.seen ? this.was : null);
  },
};
