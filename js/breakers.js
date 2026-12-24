'use strict';
/* The circuit breakers at work (the user, 2026-12-24). Pressed, one springs out and what it protects is dead; pressed again it is in.
   Now and then one trips by itself (js/events.js BREAKER). Those beside the panel (js/panel.js SYSTEMS: their names) come into sight on a
   wide screen only; the terminal's page CB lists them all, for every screen.
   **Only what is shown, heard and said is touched, never the flight**: `apply(S)` gives the panel another picture of the same state,
   the hands run down in a second. An id is 'SYSTEM|NAME'. */
const CB = {
  out: new Set(),
  ease: {}, // what is dead → 0 … 1: how far it has run down
  held: {}, // what stands still where it was
  since: {}, // id → when it came out (T)
  /* what a name (its first words) does: a key of DEAD, or several */
  DOES: {
    'ADI CAPT': 'adi',
    'HSI CAPT': 'hsi',
    'COMPASS 1': 'hsi',
    'AIR DATA 1': 'air alt vs',
    'ALTIM CAPT': 'alt',
    'RADIO ALT': 'ra',
    'VERT SPEED': 'vs',
    'TURN & SLIP': 'turn',
    CLOCK: 'clock',
    'MAP DISPLAY': 'map',
    'WX RADAR': 'wxr',
    TCAS: 'tfc',
    'VHF 1': 'vhf',
    'VOR 1': 'vor',
    'ILS 1': 'ils',
    'XPDR 1': 'xpdr',
    'AUDIO CAPT': 'audio',
    'A/P CMD A': 'ap',
    'A/P SERVO': 'ap',
    'AUTO THROTTLE': 'at',
    'YAW DAMP': 'yaw',
    'FLT DIR 1': 'fd',
    TERMINAL: 'cdu',
    KEYBOARD: 'keys',
    'N1 IND': 'n1',
    'EGT IND': 'egt',
    'FLOW 1': 'ff0',
    'FLOW 2': 'ff1',
    'FUEL QTY IND': 'qty',
    'GEAR IND': 'gear',
    'FLAP IND': 'flap',
    'PUMP A': 'hyd',
    'PUMP B': 'hyd',
    'STBY BUS': 'adi hsi air alt vs ra turn clock',
    'SEAT BELTS': 'belts',
    'MASTER CAUT': 'warn',
    'DOOR WARN': 'doors',
    'CONFIG WARN': 'config',
    'ALT ALERT': 'altalert',
    'ICE DET': 'ice',
    GPWS: 'gpws',
    'LANDING L': 'landlt',
    'LANDING R': 'landlt',
    'PANEL CAPT': 'back',
    FLOOD: 'flood',
  },
  /* … and in words, for the terminal's page */
  WORDS: {
    adi: 'HORIZON',
    hsi: 'COMPASS',
    air: 'SPEED',
    alt: 'ALTITUDE',
    vs: 'VERT SPEED',
    ra: 'RADIO HEIGHT',
    turn: 'TURN, SLIP',
    clock: 'CLOCK',
    map: 'MAP',
    wxr: 'STORMS ON THE MAP',
    tfc: 'TRAFFIC ON THE MAP',
    vhf: 'ALL RADIO TALK',
    vor: 'RECEIVER',
    ils: 'GLIDE PATH',
    xpdr: 'SEEN BY RADAR',
    audio: 'RADIO SOUND',
    ap: 'AUTOPILOT',
    at: 'SPEED HOLD',
    yaw: 'QUIET TAIL',
    fd: 'DIRECTOR BARS',
    cdu: 'THIS SCREEN',
    keys: 'KEYBOARD',
    n1: 'N1',
    egt: 'EGT',
    ff0: 'FUEL FLOW 1',
    ff1: 'FUEL FLOW 2',
    qty: 'FUEL TOTAL',
    gear: 'GEAR LAMPS',
    flap: 'FLAPS HAND',
    hyd: 'HYD LAMP',
    belts: 'SEAT BELT SIGN',
    warn: 'ALL WARNINGS',
    doors: 'DOOR LAMP',
    config: 'CONFIG LAMP',
    altalert: 'ALTITUDE ALERT',
    ice: 'ICE LAMP',
    gpws: 'HEIGHTS CALLED',
    landlt: 'LANDING LIGHTS',
    back: 'PANEL LIGHTING',
    flood: 'FLOOD LIGHT',
  },
  tells(id) {
    const d = this.does(id);
    return d.length > 3 ? 'MOST INSTRUMENTS' : d.length > 1 ? 'SPEED, ALTITUDE' : this.WORDS[d[0]] || '';
  },
  /* those that trip by themselves: something is seen of them, and nothing is spoilt */
  TRIPS: [
    'INSTRUMENTS|CLOCK',
    'INSTRUMENTS|VERT SPEED',
    'INSTRUMENTS|TURN & SLIP',
    'INSTRUMENTS|MAP DISPLAY',
    'INSTRUMENTS|RADIO ALT',
    'INSTRUMENTS|ADI CAPT',
    'INSTRUMENTS|WX RADAR',
    'RADIO|VHF 1',
    'RADIO|XPDR 1',
    'ENGINES|N1 IND',
    'ENGINES|EGT IND',
    'FUEL|FLOW 1',
    'FUEL|QTY IND',
    'GEAR & FLAPS|FLAP IND',
    'AUTOPILOT|FLT DIR 1',
    'LIGHTS|PANEL CAPT',
  ],
  /* all of them: [{ id, sys, name, amps }], as the panel letters them */
  get all() {
    return (
      this._all ||
      (this._all = Object.entries(PANEL.BREAKERS.SYSTEMS).flatMap(([sys, s]) =>
        s.split('|').map(t => {
          const [, name, amps] = /^(.*) (\S+)$/.exec(t);
          return { id: sys + '|' + name, sys, name, amps };
        })
      ))
    );
  },
  does(id) {
    const [sys, name] = id.split('|');
    // (two of the name QTY IND: the fuel's is the one with a window)
    return (this.DOES[name] || this.DOES[sys + ' ' + name] || '').split(' ').filter(Boolean);
  },
  _dead: new Set(),
  dead(k) {
    return this._dead.has(k);
  },
  press(id) {
    const was = this.out.has(id);
    if (was) this.out.delete(id);
    else {
      this.out.add(id);
      this.since[id] = T;
    }
    this.changed();
    SOUND.breaker(!was);
    return !was;
  },
  changed() {
    this._dead = new Set([...this.out].flatMap(id => this.does(id)));
    // (hours are flown before there is a panel: js/save.js)
    if (!ready) return;
    PANEL.BREAKERS.place();
    DESK.cduDirty = DESK.ndDirty = DECK.still = true;
    LIGHT.glow();
  },
  say(text) {
    LOG.add({ ms: FLY.st.ms, who: 'crew', text });
  },
  /* a hand on one */
  push(id) {
    const name = id.split('|')[1],
      out = this.press(id);
    this.say(`${name} BREAKER ${out ? 'PULLED' : 'IN AGAIN'}`);
    if (out && this.does(id).includes('vhf')) this.say('NOTHING HEARD ON VHF 1');
  },
  /* what an event of the flight means here */
  tripped: '',
  hear(e) {
    if (e.what !== 'BREAKER') return;
    if (e.k === 'FAULT') {
      this.tripped = this.trip(e.x || 0);
      if (this.tripped) this.say(`${this.tripped.replace('|', ': ')} BREAKER TRIPPED`);
    } else if (this.tripped && this.reset([this.tripped])) this.say(`${this.tripped.split('|')[1]} BREAKER BACK IN`);
  },
  flew: false,
  asked: 0,
  /* each frame: what the crew does about it */
  tick(S) {
    if (S.ra > 0) this.flew = true;
    if (!this.out.size) return;
    // (without a terminal or its keys nobody could put anything back: the crew does)
    for (const id of this.out)
      if (/^(cdu|keys)$/.test(this.does(id)[0]) && Math.abs(T - (this.since[id] ?? -99)) > 60 && this.reset([id]))
        this.say(`${id.split('|')[1]} BREAKER BACK IN`);
    if (this.flew && S.phase === 'PARK') {
      this.flew = false;
      if (this.reset()) this.say('BREAKERS CHECKED, ALL IN');
    }
    // a flight that is not seen on the radar is asked about
    if (this.dead('xpdr') && S.ra > 3000 && !this.dead('vhf') && T - this.asked > 400) {
      const id = 'RADIO|XPDR 1';
      if (Math.abs(T - (this.since[id] ?? T)) > 40) {
        this.asked = T;
        ATIS.remark(FLY.st.ms, 'TRANSPONDER NOT RECEIVED, CHECK', 'CHECKING TRANSPONDER');
      }
    }
  },
  /* the lamps that have no current, and those that say so */
  lamps(S) {
    const all = [
      'altalert',
      'seatbelt',
      'turb',
      'ice',
      'landlt',
      'doors',
      'engfail',
      'ap',
      'config',
      'fuellow',
      'hyd',
      'brakes',
    ];
    if (this.dead('ap') && S.ra > 0) LAMPS.set('ap', T % 0.7 < 0.42 ? 0.95 : 0);
    if (this.dead('hyd')) LAMPS.set('hyd', 0.7);
    for (const id of all)
      if (this.dead('warn') || this.dead(id === 'seatbelt' ? 'belts' : id === 'ap' || id === 'hyd' ? '-' : id))
        LAMPS.set(id, 0);
  },
  /* one springs out by itself: which, by the dice */
  trip(x) {
    const id = this.TRIPS[Math.floor(x * this.TRIPS.length) % this.TRIPS.length];
    if (this.out.has(id)) return '';
    this.press(id);
    return id;
  },
  /* the crew goes over them on the stand, and puts back one that tripped if nobody else does */
  reset(ids = [...this.out]) {
    let n = 0;
    for (const id of ids) if (this.out.delete(id)) n++;
    if (n) {
      this.changed();
      SOUND.breaker(false);
    }
    return n;
  },
  keep() {
    return [...this.out];
  },
  take(L) {
    this.out = new Set((Array.isArray(L) ? L : []).filter(id => this.all.some(b => b.id === id)));
    this._dead = new Set([...this.out].flatMap(id => this.does(id)));
  },

  /* the state as the panel shows it, with what is dead run down or standing still */
  apply(S, dt) {
    let any = false;
    for (const k of this._dead) if (!(k in this.ease)) this.ease[k] = 0;
    for (const k in this.ease) {
      this.ease[k] = clamp(this.ease[k] + (this.dead(k) ? dt : -dt) / 0.9, 0, 1);
      if (this.ease[k] <= 0 && !this.dead(k)) {
        delete this.ease[k];
        delete this.held[k];
      } else any = true;
    }
    if (!any) return S;
    const V = { ...S },
      e = k => {
        const x = this.ease[k] || 0;
        return x * x * (3 - 2 * x);
      },
      down = (k, name, to = 0) => {
        if (k in this.ease) V[name] = lerp(S[name], to, e(k));
      },
      still = (k, ...names) => {
        if (!(k in this.ease)) return;
        const h = this.held[k] || (this.held[k] = Object.fromEntries(names.map(n => [n, S[n]])));
        for (const n of names) V[n] = lerp(S[n], h[n], this.dead(k) ? 1 : e(k));
      };
    // a gyro that runs down topples
    down('adi', 'roll', 38);
    down('adi', 'pitch', -13);
    if ('hsi' in this.ease) {
      const h = this.held.hsi ?? (this.held.hsi = S.hdg);
      V.hdg = wrap(S.hdg + NAV.turn(S.hdg, h) * (this.dead('hsi') ? 1 : e('hsi')), 360);
      down('hsi', 'dev');
    }
    down('air', 'ias');
    down('air', 'mach');
    down('vs', 'vs');
    still('alt', 'alt');
    down('ra', 'ra', 9000);
    down('turn', 'turn');
    down('turn', 'slip');
    still('clock', 'utc');
    down('fd', 'fdRoll');
    down('fd', 'fdPitch');
    down('ils', 'loc');
    down('ils', 'gsDev');
    down('flap', 'flap');
    for (const [k, name] of [
      ['n1', 'n1'],
      ['egt', 'egt'],
    ])
      if (k in this.ease) V[name] = S[name].map(v => lerp(v, 0, e(k)));
    if (this.dead('gear')) V.gear = [0, 0, 0];
    return V;
  },
};
