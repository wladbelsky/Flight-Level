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
  ndRange: 3,
  layers: { ARPT: true, STA: true, WPT: true, AWY: false, WXR: false, TERR: false },
  on: { autothr: 1, vnav: 1, lnav: 1, cmd: 1 },
  autoNext: true,
  gearDown: true,
  pad: '',
  note: '',
  page: 'LOG',
  cduDirty: true,
  ndDirty: true,
  LIGHT: [0.35, 0.55, 0.75, 0.88, 1, 1.15, 1.35],
  /* which modes put one another out */
  GROUPS: [
    ['lnav', 'hdghold', 'loc', 'app'],
    ['vnav', 'flch', 'vshold', 'althold', 'app'],
  ],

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
    else if (id === 'ndrange') KNOBS.to(id, (this.ndRange = ring(this.ndRange, ND.RANGES.length)));
    else return;
    if (id === 'light') LIGHT.glow();
    this.ndDirty = true;
    KNOBS.nudge(id, d);
  },
  chrPress() {
    this.chr = (this.chr + 1) % 3;
    if (!this.chr) this.chrono = 0;
  },
  press(id) {
    if (id === 'gear') {
      this.gearDown = !this.gearDown;
      return;
    }
    const nd = /^nd(.+)$/.exec(id),
      key = /^k(.+)$/.exec(id),
      fn = /^fn(.+)$/.exec(id);
    if (nd) this.layers[nd[1]] = !this.layers[nd[1]];
    else if (key) this.type(key[1]);
    else if (fn) {
      if (fn[1] === 'AUTONEXT') this.autoNext = !this.autoNext;
      else if (fn[1] !== 'PREV' && fn[1] !== 'NEXT') this.page = fn[1];
    } else if (['cmd', 'autothr'].includes(id)) this.on[id] = this.on[id] ? 0 : 1;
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
  PAD: 22, // the most that is typed
  type(c) {
    this.note = '';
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
    LAMPS.set('EXEC', this.pad ? 0.8 : 0);
  },
  step(dt) {
    if (this.chr === 1) this.chrono += dt;
  },
};
