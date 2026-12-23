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
  layers: { ARPT: true, STA: true, WPT: true, AWY: false, WXR: false, TERR: true },
  on: { autothr: 1, vnav: 1, lnav: 1, cmd: 1 },
  autoNext: true,
  pad: '',
  note: '',
  page: 'LOG',
  leaf: 0, // which leaf of it
  pend: null, // what waits for EXEC: { say, run }
  cduDirty: true,
  wrote: -9,
  ndDirty: true,
  LIGHT: [0.35, 0.55, 0.75, 0.88, 1, 1.15, 1.35],
  /* which modes put one another out */
  GROUPS: [
    ['lnav', 'hdghold', 'loc', 'app'],
    ['vnav', 'flch', 'vshold', 'althold', 'app'],
  ],

  /* Till one's own numbers steer (stage 7) the crew sets them: what one has turned stands for `MINE` s, then the crew
     sets it back */
  mine: {},
  MINE: 60,
  crew(S, dt) {
    for (const k in this.mine) if ((this.mine[k] -= dt) <= 0) delete this.mine[k];
    const set = (k, v) => {
      if (k in this.mine || this[k] === v) return;
      this[k] = v;
      this.ndDirty = true;
    };
    const air = S.phase === 'TAKEOFF' || S.ra > 0;
    set('spd', Math.round(S.want || 0) || 110);
    set('alt', S.level || 0);
    set('hdg', Math.round(S.hdg) || 360);
    if (S.crs !== undefined) set('crs', Math.round(S.crs) || 360);
    set('qnh', S.qnh);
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
    const app = S.phase === 'APPROACH' && S.near,
      on = {
        autothr: air,
        cmd: air && S.ra > 400,
        lnav: air && !app,
        vnav: air && S.ra > 400 && !app,
        app: app || S.phase === 'FLARE',
      },
      key = JSON.stringify(on);
    if (key !== this.was) {
      this.was = key;
      for (const k of ['autothr', 'vnav', 'flch', 'lnav', 'hdghold', 'vshold', 'althold', 'loc', 'app', 'cmd'])
        this.on[k] = on[k] ? 1 : 0;
      this.vsOn = false;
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
    const ring = (v, n) => clamp(v + d, 0, n - 1);
    if (id === 'spd') this.spd = clamp(this.spd + d, 100, 350);
    else if (id === 'hdg') this.hdg = wrap(this.hdg - 1 + d, 360) + 1;
    else if (id === 'crs') this.crs = wrap(this.crs - 1 + d, 360) + 1;
    else if (id === 'alt') this.alt = clamp(this.alt + 100 * d, 0, 43000);
    else if (id === 'vs') this.vs = clamp(this.vs + 100 * d, -6000, 6000);
    else if (id === 'baro') this.qnh = clamp(Math.round(this.qnh) + d, 940, 1060);
    else if (id === 'dh') this.dh = clamp(this.dh + 10 * d, 0, 1000);
    else if (id === 'nav') this.nav = clamp(+(this.nav + 0.05 * d).toFixed(2), 108, 117.95);
    else if (id === 'chr') this.chrPress();
    else if (id === 'light') KNOBS.to(id, (this.lightAt = ring(this.lightAt, 7)));
    else if (id === 'ndmode') KNOBS.to(id, (this.ndMode = ring(this.ndMode, ND.MODES.length)));
    else if (id === 'ndrange') {
      KNOBS.to(id, (this.ndRange = ring(this.ndRange, ND.RANGES.length)));
      this.ndSet = this.band;
    } else return;
    if (['spd', 'hdg', 'crs', 'alt', 'vs'].includes(id)) this.mine[id] = this.MINE;
    if (id === 'baro') this.mine.qnh = this.MINE;
    if (id === 'light') LIGHT.glow();
    this.ndDirty = true;
    KNOBS.nudge(id, d);
  },
  chrPress() {
    this.chr = (this.chr + 1) % 3;
    if (!this.chr) this.chrono = 0;
  },
  press(id) {
    // (the lever is the crew's: stage 7)
    if (id === 'gear') return;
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
        this.leaf = clamp(this.leaf + on, 0, n - 1);
      } else {
        this.page = fn[1];
        this.leaf = 0;
        this.pend = null;
        this.note = '';
      }
    } else if (lsk) {
      const P = PAGES.ALL[this.page];
      if (P.key && +lsk[2] <= PAGES.LEAF) P.key(lsk[1], +lsk[2] - 1);
    } else if (id === 'EXEC') this.exec();
    else if (['cmd', 'autothr'].includes(id)) this.on[id] = this.on[id] ? 0 : 1;
    else {
      const G = this.GROUPS.filter(g => g.includes(id));
      if (!G.length) return;
      const v = this.on[id] ? 0 : 1;
      if (v) for (const g of G) for (const m of g) this.on[m] = 0;
      this.on[id] = v;
      this.vsOn = !!this.on.vshold;
    }
    this.lamps();
    this.cduDirty = this.ndDirty = true;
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
      const p = this.page === 'DIR' || this.page === 'LEGS' ? FLY.legs().find(p => p.name === s) : null;
      why = p ? FLY.direct(p.i) : FLY.go(s);
      this.pad = '';
    }
    this.note = why || '';
    // (the answer is heard in the log)
    if (!why) {
      this.page = 'LOG';
      this.leaf = 0;
    }
  },
  PAD: 22, // the most that is typed
  type(c) {
    this.note = '';
    this.pend = null;
    if (c === 'CLR') this.pad = this.pad.slice(0, -1);
    else if (c === 'DEL') this.pad = '';
    else if (c === '±')
      this.pad = /[-+]$/.test(this.pad) ? this.pad.slice(0, -1) + (this.pad.endsWith('-') ? '+' : '-') : this.pad + '-';
    else if (this.pad.length < this.PAD) this.pad += c === 'SP' ? ' ' : c;
  },
  lamps() {
    for (const id of ['autothr', 'vnav', 'flch', 'lnav', 'hdghold', 'vshold', 'althold', 'loc', 'app', 'cmd'])
      LAMPS.set(id, this.on[id] ? 1 : 0);
    for (const l in this.layers) LAMPS.set('nd' + l, this.layers[l] ? 1 : 0);
    LAMPS.set('AUTONEXT', this.autoNext ? 1 : 0);
    LAMPS.set('EXEC', this.pad || this.pend ? 0.8 : 0);
  },
  /* what is kept of it (js/save.js) */
  KEPT: ['dh', 'nav', 'lightAt', 'ndMode', 'layers', 'page'],
  keep() {
    const o = {};
    for (const k of this.KEPT) o[k] = this[k];
    return o;
  },
  take(o) {
    if (!o) return;
    for (const k of this.KEPT) if (typeof o[k] === typeof this[k] && k !== 'layers') this[k] = o[k];
    for (const l in this.layers) if (o.layers && typeof o.layers[l] === 'boolean') this.layers[l] = o.layers[l];
    this.lightAt = clamp(this.lightAt | 0, 0, 6);
    this.ndMode = clamp(this.ndMode | 0, 0, 3);
    if (!PAGES.ALL[this.page]) this.page = 'LOG';
  },
  step(dt) {
    if (this.chr === 1) this.chrono += dt;
  },
};
