'use strict';
/* What is set on the panel by hand: the autopilot's numbers and modes, the map, the pressure, the light, what is typed.
   `turn(id, d)`: a knob a step on (d 1) or back (−1), `press(id)`: a key. Flying itself does not live here. */

const DESK = {
  spd: 280,
  hdg: 274,
  vs: 1800,
  vsOn: false,
  alt: 35000,
  crs: 52,
  qnh: 1013.25,
  dh: 200,
  nav: 113.4,
  chrono: 0,
  chr: 0, // 0 stopped at nought, 1 running, 2 stopped
  lightAt: 4, // the light knob's stop
  ndMode: 2,
  ndRange: 0,
  ndSet: null, // the phase of flight in which one chose the range oneself
  layers: { ARPT: true, STA: true, WPT: true, AWY: false, WXR: true, TERR: true, TFC: true },
  on: {}, // the lamps of the autopilot's strip
  navBy: 'crew', // who tunes the receiver: crew | hand (hand: never the crew)
  baroBy: 'crew', // … and sets the altimeter
  gearBy: 0, // s for which the lever stays where a hand has put it
  autoNext: true,
  pad: '',
  note: '',
  page: 'LOG',
  leaf: 0, // which leaf of it
  view: '', // what of the logbook is open: '' the sums, 'flights', 'airports', or a flight's number in the list
  pend: null, // what waits for EXEC: { say, run }
  cduDirty: true,
  wrote: -9,
  touched: -99, // when a hand was last on it (T)
  ndDirty: true,
  LIGHT: [0.35, 0.55, 0.75, 0.88, 1, 1.15, 1.35],
  /* What stands in the windows: one's own number while it steers (FLY.st.ap) or has just been turned (`mine`, `MINE` s),
     else what the crew flies by */
  mine: {},
  MINE: 45,
  TUNED: [600, 120], // s a frequency of one's own stays on NAV 1: on the way, near the runway (the user, 2026-12-27)
  crew(S, dt) {
    for (const k in this.mine) if ((this.mine[k] -= dt) <= 0) delete this.mine[k];
    const ap = S.ap || {},
      own = {
        hdg: ap.hdg ?? null,
        spd: ap.spd ?? null,
        alt: ap.vert ? ap.alt : null,
        vs: ap.vert === 'vs' ? ap.vs : null,
      };
    const set = (k, v) => {
      if (k in this.mine) return;
      if (own[k] != null) v = own[k];
      if (this[k] === v) return;
      this[k] = v;
      this.ndDirty = true;
    };
    const air = S.phase === 'TAKEOFF' || S.ra > 0;
    set('spd', Math.round(S.want || 0) || 110);
    set('alt', S.level || 0);
    // (the heading's window does not flicker between two numbers)
    if (Math.abs(NAV.turn(this.hdg, S.hdg)) > 0.8) set('hdg', Math.round(S.hdg) || 360);
    set('vs', Math.round(S.vs / 100) * 100);
    if (S.crsWant !== undefined) set('crs', Math.round(S.crsWant) || 360);
    if (this.baroBy === 'crew') set('qnh', S.qnh);
    // (as the runway's beam comes within reach the crew tunes to it at once)
    if (S.navIls && !this.beam) delete this.mine.nav;
    this.beam = !!S.navIls;
    if (this.navBy === 'crew' && S.navWant) set('nav', S.navWant);
    // the map's range, till one chooses it: wide high up, close near the ground; one's own stands till the phase changes
    const band = S.ra <= 0 ? 'GND' : S.phase === 'CRUISE' ? 'CRUISE' : S.near ? 'NEAR' : S.ra < 9000 ? 'LOW' : 'HIGH';
    if (this.ndSet !== band) {
      this.ndSet = null;
      const i = { GND: 0, NEAR: 1, LOW: 2, HIGH: 4, CRUISE: 5 }[band];
      if (i !== this.ndRange) {
        KNOBS.to('ndrange', (this.ndRange = i));
        this.ndDirty = true;
      }
    }
    this.band = band;
    // what the autopilot is doing
    const app = S.phase === 'FLARE' || (S.phase === 'APPROACH' && S.near),
      up = air && S.ra > 400,
      on = {
        autothr: air && !CB.dead('at'),
        cmd: (up || S.phase === 'FLARE') && !S.bad.includes('AP') && !CB.dead('ap'),
        lnav: air && !app && own.hdg === null,
        hdghold: own.hdg !== null,
        vnav: up && !app && !ap.vert,
        flch: ap.vert === 'flch',
        vshold: ap.vert === 'vs',
        althold: ap.vert === 'alt',
        app,
      };
    this.vsOn = on.vshold || 'vs' in this.mine;
    const key = JSON.stringify(on);
    if (key !== this.was) {
      this.was = key;
      for (const k in on) this.on[k] = on[k] ? 1 : 0;
      this.lamps();
    }
  },
  /* the knobs put where the settings are (after the panel is built) */
  init() {
    KNOBS.to('light', this.lightAt);
    KNOBS.to('ndmode', this.ndMode);
    KNOBS.to('ndrange', this.ndRange);
    for (const id in KNOBS.byId) KNOBS.byId[id].a = KNOBS.byId[id].goal + 0.01;
    this.lamps();
    this.cduDirty = this.ndDirty = true;
  },
  turn(id, d) {
    this.touched = T;
    const ring = (v, n) => clamp(v + d, 0, n - 1);
    if (id === 'spd') this.spd = clamp(this.spd + d, 100, 350);
    else if (id === 'hdg') this.hdg = wrap(this.hdg - 1 + d, 360) + 1;
    else if (id === 'crs') this.crs = wrap(this.crs - 1 + d, 360) + 1;
    else if (id === 'alt') this.alt = clamp(this.alt + 100 * d, 0, 43000);
    else if (id === 'vs') this.vs = clamp(this.vs + 100 * d, -6000, 6000);
    else if (id === 'baro') this.qnh = clamp(Math.round(this.qnh) + d, 940, 1060);
    else if (id === 'dh') this.dh = clamp(this.dh + 10 * d, 0, 1000);
    else if (id === 'nav') this.nav = clamp(+(this.nav + 0.05 * d).toFixed(2), 108, 117.95);
    else if (id === 'light') KNOBS.to(id, (this.lightAt = ring(this.lightAt, 7)));
    else if (id === 'ndmode') KNOBS.to(id, (this.ndMode = ring(this.ndMode, ND.MODES.length)));
    else if (id === 'ndrange') {
      KNOBS.to(id, (this.ndRange = ring(this.ndRange, ND.RANGES.length)));
      this.ndSet = this.band;
    } else return;
    if (['spd', 'hdg', 'crs', 'alt', 'vs'].includes(id)) this.mine[id] = this.MINE;
    if (id === 'baro') this.mine.qnh = this.MINE;
    if (id === 'nav') this.mine.nav = this.TUNED[this.beam ? 1 : 0];
    // a number that steers already steers on as it is turned
    const ap = FLY.st.ap;
    if (ap) {
      if (id === 'hdg' && ap.hdg !== null) FLY.hand('hdg', this.hdg);
      if (id === 'spd' && ap.spd !== null) FLY.hand('spd', this.spd);
      if (id === 'vs' && ap.vert === 'vs') FLY.hand('vs', { vs: this.vs, alt: this.alt });
      if (id === 'alt' && (ap.vert === 'flch' || ap.vert === 'vs'))
        FLY.hand(ap.vert === 'vs' ? 'vs' : 'alt', ap.vert === 'vs' ? { vs: ap.vs, alt: this.alt } : this.alt);
    }
    if (id === 'light') LIGHT.glow();
    this.ndDirty = true;
    KNOBS.nudge(id, d);
  },
  /* the clock's button: the stopwatch goes, stops, is set back to nought */
  chrPress() {
    if (CB.dead('clock')) return;
    this.chr = (this.chr + 1) % 3;
    if (!this.chr) this.chrono = 0;
  },
  press(id) {
    this.touched = T;
    if (id === 'gear') return this.lever();
    const nd = /^nd(.+)$/.exec(id),
      key = /^k(.+)$/.exec(id),
      fn = /^fn(.+)$/.exec(id),
      lsk = /^lsk(.)(.)$/.exec(id);
    if (nd) this.layers[nd[1]] = !this.layers[nd[1]];
    else if (key) this.type(key[1]);
    else if (fn) {
      if (fn[1] === 'AUTONEXT') choose('autonext', !this.autoNext);
      else if (fn[1] === 'PREV' || fn[1] === 'NEXT') {
        // (the log is read backwards: its first leaf is the newest)
        const n = PAGES.ALL[this.page].show().n,
          on = (fn[1] === 'NEXT') !== (this.page === 'LOG') ? 1 : -1;
        if ((this.page === 'CB' || this.view === 'tech') && this.view && on < 0 && !this.leaf) this.view = '';
        else this.leaf = clamp(this.leaf + on, 0, n - 1);
      } else {
        this.page = fn[1];
        this.leaf = 0;
        this.view = '';
        this.pend = null;
        this.note = '';
      }
    } else if (lsk) {
      const P = PAGES.ALL[this.page];
      if (P.key && +lsk[2] <= PAGES.LEAF) P.key(lsk[1], +lsk[2] - 1);
    } else if (id === 'EXEC') this.exec();
    else if (id === 'navtest') this.ident();
    else if (id === 'chr') this.chrPress();
    else this.mode(id);
    this.lamps();
    this.cduDirty = this.ndDirty = true;
  },
  /* a button of the autopilot's strip: what it holds is flown by hand, pressed again (or LNAV, VNAV, LOC, APP) it is
     the plan's again */
  mode(id) {
    const ap = FLY.st.ap || {};
    let why = '';
    if (id === 'hdghold') why = ap.hdg != null ? FLY.give('lat') : FLY.hand('hdg', this.hdg);
    // (on the approach, "climb" can only mean: once more round)
    else if (id === 'flch' && FLY.st.phase === 'APPROACH') why = FLY.again();
    else if (id === 'flch') why = ap.vert === 'flch' ? FLY.give('vert') : FLY.hand('alt', this.alt);
    else if (id === 'vshold')
      why = ap.vert === 'vs' ? FLY.give('vert') : FLY.hand('vs', { vs: this.vs, alt: this.alt });
    else if (id === 'althold') why = ap.vert === 'alt' ? FLY.give('vert') : FLY.hand('hold');
    else if (id === 'autothr') why = ap.spd != null ? FLY.give('spd') : FLY.hand('spd', this.spd);
    else if (id === 'lnav') FLY.give('lat');
    else if (id === 'vnav') FLY.give('vert');
    else if (id === 'loc' || id === 'app' || id === 'cmd') FLY.give('all');
    if (why) this.note = why;
    // (the windows are the crew's again at once)
    if (!FLY.st.ap) for (const k of ['hdg', 'spd', 'alt', 'vs']) delete this.mine[k];
  },
  /* the gear lever: moved by hand in the air, at a speed the legs bear; the crew sets it right after a while */
  lever() {
    const S = FLY.S,
      st = FLY.st;
    if (!(S.ra > 50)) this.note = 'WEIGHT ON WHEELS';
    else if (!st.gearSet && S.ias > 270) this.note = 'TOO FAST FOR THE GEAR';
    else {
      st.gearSet = st.gearSet ? 0 : 1;
      this.gearBy = this.MINE;
      return;
    }
    this.cduDirty = true;
  },
  /* IDENT: what the receiver hears */
  ident() {
    const n = FLY.S.nav;
    this.note = n
      ? `${n.id} ${n.kind} ${n.nm.toFixed(n.nm < 100 ? 1 : 0)} NM ${n.kind === 'ILS' ? '' : 'R-' + String(Math.round(n.radial) || 360).padStart(3, '0')}`.trim()
      : this.nav.toFixed(2) + ' NO SIGNAL';
  },
  /* what was chosen or typed, done: an airport to fly to, or a point of the route to go straight to */
  exec() {
    let why = '';
    if (this.pend) {
      why = this.pend.run();
      this.pend = null;
    } else {
      const s = this.pad.trim();
      if (!s) return;
      const min = this.minutes(s),
        p = this.page === 'DIR' || this.page === 'LEGS' ? FLY.legs().find(p => p.name === s) : null;
      why = p ? FLY.direct(p.i) : min !== null ? FLY.timer(min) : FLY.go(s);
      this.pad = '';
    }
    this.note = why || '';
    // (the answer is heard in the log)
    if (!why) {
      this.page = 'LOG';
      this.leaf = 0;
    }
  },
  /* a number is no airport: so many minutes, or hours.minutes, till the landing (js/flight.js `timer`); else null */
  minutes(s) {
    const t = /^(\d{1,3})$|^(\d{1,2})\.([0-5]\d)$/.exec(s.trim());
    return t ? (t[1] ? +t[1] : 60 * t[2] + +t[3]) : null;
  },
  /* what the number being typed will do, said beside it before EXEC is pressed (the user, 2026-12-24: so the timer is found) */
  hint() {
    const min =
      this.pend || !['PARK', 'CLIMB', 'CRUISE', 'ROLLOUT', 'TAXIIN', 'SHUTDOWN'].includes(FLY.st.phase)
        ? null
        : this.minutes(this.pad);
    if (min === null) return null;
    if (min < FLIGHT.SHORT) return [`AT LEAST ${FLIGHT.SHORT} MIN`, 'a'];
    if (min > FLIGHT.LONG) return [`AT MOST ${FLIGHT.LONG / 60} H`, 'a'];
    const h = Math.floor(min / 60),
      m = min % 60;
    return [`LAND IN ${h ? h + ' H' + (m ? ' ' : '') : ''}${m ? m + ' MIN' : ''} ?`, 'c'];
  },
  PAD: 22, // the most that is typed
  type(c) {
    if (CB.dead('keys')) return void (this.note = 'KEYBOARD BREAKER IS OUT');
    this.note = '';
    this.pend = null;
    if (c === 'CLR') this.pad = this.pad.slice(0, -1);
    else if (c === 'DEL') this.pad = '';
    else if (c === '±')
      this.pad = /[-+]$/.test(this.pad) ? this.pad.slice(0, -1) + (this.pad.endsWith('-') ? '+' : '-') : this.pad + '-';
    else if (this.pad.length < this.PAD) this.pad += c === 'SP' ? ' ' : c;
  },
  lamps() {
    for (const id of ['autothr', 'vnav', 'flch', 'lnav', 'hdghold', 'vshold', 'althold', 'app', 'cmd'])
      LAMPS.set(id, this.on[id] ? 1 : 0);
    // (chosen, but the radar or the TCAS is dead: no light)
    for (const l in this.layers) LAMPS.set('nd' + l, this.layers[l] && !CB.dead(ND.FROM[l]) ? 1 : 0);
    LAMPS.set('AUTONEXT', this.autoNext ? 1 : 0);
    LAMPS.set('EXEC', this.pad || this.pend ? 0.8 : 0);
  },
  /* what is kept of it (js/save.js) */
  KEPT: ['dh', 'nav', 'navBy', 'qnh', 'baroBy', 'lightAt', 'ndMode', 'layers', 'page'],
  keep() {
    const o = {};
    for (const k of this.KEPT) o[k] = this[k];
    // (before stage 8 the radar's button did nothing: what was kept of it then does not count)
    o.wxr = 1;
    // (and till v=76 a turn of the knob alone left the receiver to the hand for good)
    o.tune = 1;
    // (a page the crew has opened is the log's again)
    if (CHECK.lent) o.page = 'LOG';
    o.checks = CHECK.it.over;
    return o;
  },
  take(o) {
    if (!o) return;
    for (const k of this.KEPT) if (typeof o[k] === typeof this[k] && k !== 'layers') this[k] = o[k];
    if (!o.tune) this.navBy = 'crew';
    for (const l in this.layers)
      if (o.layers && typeof o.layers[l] === 'boolean' && (l !== 'WXR' || o.wxr)) this.layers[l] = o.layers[l];
    this.lightAt = clamp(this.lightAt | 0, 0, 6);
    this.ndMode = clamp(this.ndMode | 0, 0, 3);
    CHECK.it = CHECKS.create(o.checks);
    if (!PAGES.ALL[this.page]) this.page = 'LOG';
  },
  step(dt) {
    if (this.chr === 1 && !CB.dead('clock')) this.chrono += dt;
    if (this.gearBy > 0 && (this.gearBy -= dt) <= 0 && FLY.st.phase !== 'APPROACH') FLY.st.gearSet = 0;
  },
};
