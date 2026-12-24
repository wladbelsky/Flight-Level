'use strict';
/* MASTER WARNING (red) and MASTER CAUTION (amber), the two large lamps beside the captions (the user, 2026-12-24): whenever something new
   is wrong one of them comes on, till it is pressed; the crew presses it if nobody else does. `is(S)`: what is wrong now. */
const ALARM = {
  now: {}, // what was wrong a moment ago
  lit: { warn: 0, caut: 0 }, // s it still burns by itself
  HOLD: 45,
  is(S) {
    const air = S.ra > 0,
      bad = k => S.bad.includes(k),
      cut = k => CB.cuts.includes(k),
      runs = !['PARK', 'PUSH', 'SHUTDOWN'].includes(S.phase),
      out = {};
    if (bad('AP') || (air && CB.dead('ap'))) out.ap = 'warn';
    if (bad('FLAME')) out.engine = 'warn';
    if (bad('FLAPS') || bad('GEAR')) out.config = 'warn';
    if (air && cut('press') && S.cabin > 9800) out.cabin = 'warn';
    if (bad('DOORS')) out.doors = 'caut';
    if (bad('HOT')) out.hot = 'caut';
    if (runs && (bad('HYD') || cut('hydA') || cut('hydB'))) out.hyd = 'caut';
    if (cut('fuel0') || cut('fuel1')) out.fuel = 'caut';
    if (cut('pitot')) out.pitot = 'caut';
    if (S.stuck && S.stuck.t > 8) out.stuck = 'caut';
    if (runs && FLY.st.fuel < 2600) out.low = 'caut';
    for (const id of CB.out) if (CB.matters(id)) out['cb:' + id] = 'caut';
    for (const q of TECH.bad) if (q.s === 'OPEN') out['inop:' + q.k] = 'caut';
    return out;
  },
  step(S, dt) {
    const is = this.is(S);
    for (const k of ['warn', 'caut']) this.lit[k] = Math.max(0, this.lit[k] - dt);
    for (const k in is)
      if (!this.now[k]) {
        this.lit[is[k]] = this.HOLD;
        // (the flight's own faults have their sounds: js/sound.js `watch`; a breaker's is its click)
        if (k === 'cabin') SOUND.alarm('warn');
        else if (['fuel', 'pitot', 'stuck'].includes(k)) SOUND.alarm('caut');
      }
    // (nothing of that colour is wrong any more)
    for (const k of ['warn', 'caut']) if (!Object.values(is).includes(k)) this.lit[k] = 0;
    this.now = is;
    const dark = CB.dead('warn'),
      lamp = (id, on) => LAMPS.set(id, on && !dark ? 0.95 : 0);
    lamp('mwarn', this.lit.warn);
    lamp('mcaut', this.lit.caut);
    lamp('fuelpress', is.fuel);
    lamp('cabinalt', is.cabin);
    lamp('pitot', is.pitot);
    lamp('start', S.stuck && S.phase === 'PUSH');
  },
  /* pressed */
  press(id) {
    this.lit[id === 'mwarn' ? 'warn' : 'caut'] = 0;
    // (and what to do about it: js/trouble.js)
    DESK.touched = T;
    if (TROUBLE.now) Object.assign(DESK, { page: 'CHECK', leaf: 0, pend: null, note: '', cduDirty: true });
  },
};
