'use strict';
/* Start-up, Wallpaper Engine properties, the renderer and its warm-up, the frame loop, how fast it runs. */

let T = 0; // sim time, advanced only in step()
let paused = false,
  ready = false,
  shadersReady = false;
let renderer, scene, camera;
let codeGiven = ''; // a save code that came before the page was ready
let dirty = true; // something on the picture has changed: a frame that would be the same is not drawn

/* ---------- Wallpaper Engine properties ---------- */
const PROP = {
  schemecolor: () => {},
  here: () => {}, // (`OWNER`)
  light: v => {
    CFG.light = clamp(+v, 0, 150);
    if (ready) {
      LIGHT.glow();
      DECK.still = true;
    }
  },
  bottom: v => {
    CFG.bottom = clamp(+v || 0, 0, 200);
    if (ready) resize();
  },
  timescale: v => {
    CFG.pack = clamp(+v || 1, 1, 60);
  },
  autonext: v => {
    DESK.autoNext = !!v;
    if (ready) DESK.lamps();
  },
  nextspan: v => {
    CFG.span = PAGES.SPAN[v] ? v : 'medium';
  },
  maxaway: v => {
    CFG.maxAway = clamp(+v || 0, 0, 72);
  },
  callsign: v => {
    CFG.call = (
      String(v || '')
        .toUpperCase()
        .replace(/[^A-Z0-9 ]/g, '')
        .replace(/\s+/g, ' ')
        .trim() || CALLSIGN
    ).slice(0, 16);
    if (ATIS) ATIS.call = CFG.call;
  },
  units: v => {
    CFG.metric = v === 'm';
    if (ready) DESK.ndDirty = true;
  },
  handback: v => {
    CFG.handBack = clamp(+v || 0, 0, 120) * 60;
  },
  turnround: v => {
    CFG.rest = clamp(+v || 10, 1, 120) * 60;
    // (a shorter pause counts at once)
    if (FLY && FLY.S.rest !== null) FLY.st.wait = Math.min(FLY.st.wait, CFG.rest);
  },
  events: v => {
    if (!URLQ.has('events')) CFG.often = v in EVENTS.OFTEN ? v : 'usual';
  },
  faults: v => {
    CFG.faults = v !== false;
  },
  checks: v => {
    CFG.checks = ['log', 'none'].includes(v) ? v : 'screen';
  },
  music: v => {
    CFG.music = !!v;
  },
  bass: v => {
    CFG.bass = !!v;
  },
  traffic: v => {
    CFG.traffic = ['none', 'map'].includes(v) ? v : 'all';
    TFC.at = -9;
  },
  weather: v => {
    WEATHER.mood = ['calm', 'stormy'].includes(v) ? v : 'climate';
  },
  daytime: v => {
    // (an hour in the address goes before it)
    if (!URLQ.has('hour')) CFG.hour = { day: 13, evening: 18.35, night: 1 }[v] ?? null;
  },
  /* another screen's book and flight (js/transfer.js): the listener is called before the page is ready, a code waits */
  savecode: v => {
    if (ready) CARRY.offer(v);
    else codeGiven = v;
  },
  parallax: v => {
    CFG.parallax = !!v;
  },
  quality: v => {
    const q = v === 'low' || v === 'high' ? v : 'auto';
    if (URLQ.has('q') || q === (STORE.get('quality') || 'auto')) return;
    STORE.set('quality', q);
    location.reload();
  },
};
/* Who sets the flight (the user, 2026-12-24)? What stands on the terminal's SETUP is a property of Wallpaper Engine as well, but a page
   cannot change what is seen there: two places, two numbers. So only one of them counts. The property `here` is off: the panel sets
   them (kept in 'panel'), Wallpaper Engine hides them (project.json `condition`) and what it sends of them all the same is passed over.
   On: they are Wallpaper Engine's, and SETUP only shows them. What is not on SETUP (graphics, light, the task bar) is always its own. In
   a browser the drawer and SETUP are one and the same */
const OWNER = {
  BOTH: new Set(Object.keys(WE_PROPERTIES).filter(k => WE_PROPERTIES[k].condition)),
  get locked() {
    return CFG.we && CFG.here;
  },
  /* all of them as whoever counts has them */
  settle() {
    const from = CFG.here ? STORE.get('we') || {} : STORE.get('panel') || {};
    for (const k of this.BOTH) {
      const v = CFG.here ? from[k] && from[k].value : from[k];
      PROP[k](v === undefined ? WE_PROPERTIES[k].value : v);
    }
  },
};
function applyUserProperties(p) {
  const ok = k => PROP[k] && p[k] && 'value' in p[k];
  if (CFG.we && ok('here')) {
    CFG.here = !!p.here.value;
    OWNER.settle();
  }
  for (const k in p) if (ok(k) && k !== 'here' && (!CFG.we || CFG.here || !OWNER.BOTH.has(k))) PROP[k](p[k].value);
  DESK.cduDirty = true;
  dirty = true;
}
/* a setting changed on the panel */
function choose(k, v) {
  if (OWNER.locked) return void (DESK.note = 'SET IN WALLPAPER ENGINE');
  if (!CFG.we) return SETTINGS.set(k, v);
  const mine = STORE.get('panel') || {};
  mine[k] = v;
  STORE.set('panel', mine);
  PROP[k](v);
  DESK.cduDirty = true;
}
/* WE hands its properties over once: a reloaded page gets none, so the last ones are kept and replayed at start */
window.wallpaperPropertyListener = {
  applyUserProperties(p) {
    const keep = STORE.get('we') || {};
    // (a save code is loaded once and not kept here as well)
    for (const k in p) if (p[k] && 'value' in p[k] && k !== 'savecode') keep[k] = { value: p[k].value };
    STORE.set('we', keep);
    applyUserProperties(p);
  },
  applyGeneralProperties(p) {
    if (p.fps) VSYNC.we = p.fps;
  },
  setPaused(p) {
    paused = p;
    if (p) SAVE.put();
  },
};

/* ---------- the renderer ---------- */
function initRenderer() {
  renderer = new THREE.WebGPURenderer({
    canvas: document.getElementById('c'),
    antialias: false,
    powerPreference: 'high-performance',
    forceWebGL: WATCH.webgl,
    trackTimestamp: GPU.timing,
  });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, CFG.dpr));
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  WATCH.attach(renderer);
  scene = new THREE.Scene();

  renderer.setClearColor(0x000000, 0);
  camera = new THREE.PerspectiveCamera(CAM.FOV, 16 / 9, 20, 600);
  CAM.still = camera.clone();
  CAM.live = camera.clone();
  CAM.still.layers.set(KIT.STILL);
  CAM.live.layers.set(KIT.LIVE);
}
/* Two pictures of one scene: the still layer, drawn anew only when something in it, the light or the view has changed,
   and the live one, drawn every frame and laid over it by its alpha (but under the glass: KIT's `pane`). On a panel that fills the screen most pixels never
   change: that is what an integrated card is spared. */
const PIPE = { rp: null, still: null, live: null, stale: true, drawn: 0 };
function initPipeline() {
  const { pass, vec4, clamp: hold } = THREE.TSL;
  PIPE.still = pass(scene, CAM.still, { samples: CFG.samples });
  PIPE.live = pass(scene, CAM.live, { samples: CFG.samples });
  const draw = PIPE.still.updateBefore.bind(PIPE.still);
  PIPE.still.updateBefore = f => {
    if (!PIPE.stale) return;
    PIPE.stale = false;
    PIPE.drawn++;
    draw(f);
  };
  PIPE.rp = new THREE.RenderPipeline(renderer);
  let out = vec4(PIPE.live.rgb.add(PIPE.still.rgb.mul(hold(PIPE.live.a, 0, 1).mul(PIPE.still.a).oneMinus())), 1);
  // the glow round lit things: a lamp, a screen by night
  PIPE.glow = !CFG.low && CFG.perf.bloom !== false && !WATCH.noBloom;
  if (PIPE.glow) out = out.add(THREE.bloom(out, 0.16, 0.5, 0.75));
  PIPE.rp.outputNode = out;
}
/* the only place a frame is drawn (the tests' harness uses it too) */
function renderFrame() {
  if (DECK.still) {
    DECK.still = false;
    PIPE.stale = true;
    LIGHT.sun.shadow.needsUpdate = LIGHT.sun.intensity > 0;
  }
  if (CFG.perf.cache === false) PIPE.stale = true;
  PIPE.rp.render();
}
async function warm() {
  await PIPE.still.compileAsync(renderer);
  await PIPE.live.compileAsync(renderer);
  PIPE.stale = true;
  // (its shadows as well, whether it shines or not: made only when it comes out, they would hold up a frame)
  LIGHT.sun.shadow.needsUpdate = true;
  DECK.still = false;
  // what is hidden so far (the music's needle, the compass's TO, breakers out of sight) is drawn this once: compiled only when
  // it is first shown, it would hold up a frame. (Nothing is awaited between, so nobody else can have shown or hidden it)
  const hidden = [];
  scene.traverse(o => o.visible || hidden.push(o));
  for (const o of hidden) o.visible = true;
  renderFrame();
  for (const o of hidden) o.visible = false;
  DECK.still = true;
}

/* the camera looks straight at the panel through a long lens; it leans a little after the pointer */
const CAM = {
  FOV: 14,
  px: 0,
  py: 0,
  x: 0,
  y: 0,
  LEAN: [2.6, 1.5], // cm
  scale: 1,
  resize(w, h) {
    // (the lowest strip may lie under the task bar: the panel stands above it)
    const V = PANEL.VIEW,
      free = clamp(1 - CFG.bottom / h, 0.6, 1),
      high = Math.max(V.H / free, V.W / (w / h));
    this.d = high / 2 / Math.tan((this.FOV / 2) * DEG);
    this.y0 = V.y - (high * (1 - free)) / 2;
    for (const c of [camera, this.still, this.live]) {
      c.aspect = w / h;
      c.near = this.d - 30;
      c.far = this.d + 60;
    }
    // (turned on its side, a telephone has another view)
    const was = this.w > 0 && this.shape();
    this.w = w;
    this.h = h;
    if (was !== this.shape()) this.take();

    PANEL.BREAKERS.fit((high * (w / h)) / 2);
    // on a large screen the paint's fine crinkle is no more to be seen: from 1920 x 1080 on a coarser one comes up over it,
    // whole at 2560 x 1440 (the user, 2026-12-26). The page's own points tell how large a screen is, not its pixels; but a
    // screen set to 125 % is no smaller
    KIT.U.coarse.value = clamp(((h / high) * clamp(devicePixelRatio || 1, 1, 1.25) - 24.5) / 8.2, 0, 1.4) * KIT.COARSE;
    this.crop();
    this.place();
  },
  /* A part of the picture made larger (in a browser: fingers, the wheel): `k` times, its middle at u, v of the whole.
     A crop, not a step nearer: nothing is seen from another side, and a click finds its way by the same matrices */
  k: 1,
  u: 0.5,
  v: 0.5,
  MOST: 6,
  crop() {
    const { w, h } = this,
      half = 0.5 / this.k;
    this.u = clamp(this.u, half, 1 - half);
    this.v = clamp(this.v, half, 1 - half);
    for (const c of [camera, this.still, this.live]) {
      if (this.k > 1.001) c.setViewOffset(w, h, (this.u - half) * w, (this.v - half) * h, w / this.k, h / this.k);
      else c.clearViewOffset();
      c.updateProjectionMatrix();
    }
    PIPE.stale = dirty = true;
  },
  /* `k` times, so that what lay under the page's point x0, y0 comes to lie under x, y */
  zoom(k, x0, y0, x = x0, y = y0) {
    const { w, h } = this,
      u = this.u + (x0 / w - 0.5) / this.k,
      v = this.v + (y0 / h - 0.5) / this.k;
    this.k = clamp(k, 1, this.MOST);
    this.u = u - (x / w - 0.5) / this.k;
    this.v = v - (y / h - 0.5) / this.k;
    this.crop();
  },
  /* the part looked at is kept, for this shape of the window */
  shape: () => (CAM.w > CAM.h ? 'viewWide' : 'viewTall'),
  keep() {
    if (!CFG.we && !SAVE.off) STORE.set(this.shape(), { k: this.k, u: this.u, v: this.v });
  },
  take() {
    const o = CFG.we || SAVE.off ? null : STORE.get(this.shape()),
      ok = o && [o.k, o.u, o.v].every(Number.isFinite);
    [this.k, this.u, this.v] = ok ? [clamp(o.k, 1, this.MOST), o.u, o.v] : [1, 0.5, 0.5];
  },
  place() {
    for (const c of [camera, this.still, this.live]) {
      c.position.set(this.x, this.y0 + this.y, this.d);
      c.lookAt(this.x * 0.12, this.y0 + this.y * 0.12, 0);
      c.updateMatrixWorld();
    }
    PIPE.stale = true;
  },
  update(dt) {
    const on = CFG.parallax && !CFG.low ? 1 : 0,
      k = 1 - Math.exp(-dt * 3.2),
      // (on the low preset the view stands: leaning, both layers are drawn every frame)
      gx = this.px * this.LEAN[0] * on,
      gy = this.py * this.LEAN[1] * on;
    if (Math.abs(gx - this.x) + Math.abs(gy - this.y) < 0.002) return false;
    this.x += (gx - this.x) * k;
    this.y += (gy - this.y) * k;
    this.place();
    return true;
  },
  /* a place of the page → where its ray goes through the panel's plane z */
  ray: new THREE.Raycaster(),
  through(cx, cy) {
    this.ray.setFromCamera(new THREE.Vector2((cx / innerWidth) * 2 - 1, 1 - (cy / innerHeight) * 2), camera);
    const o = this.ray.ray.origin,
      d = this.ray.ray.direction;
    return z => {
      const t = (z - o.z) / d.z;
      return [o.x + d.x * t, o.y + d.y * t];
    };
  },
};
function resize() {
  const de = document.documentElement,
    w = de.clientWidth || innerWidth,
    h = de.clientHeight || innerHeight;
  // a window of no size: the last good one is kept
  if (!(w > 0 && h > 0)) return;
  // (a window of another shape: the other arrangement)
  const L = PANEL.pick(w / h);
  if (L !== PANEL.name) {
    if (PANEL.name) PANEL.clear();
    PANEL.build(L);
    DESK.init();
    if (ready) PANEL.show(FLY.S, DESK);
  }
  renderer.setSize(w, h, false);
  CAM.resize(w, h);
  DECK.still = true;
  dirty = true;
}

/* ---------- the pointer ---------- */
/* Wallpaper Engine passes clicks and movement; a browser has the wheel and the keyboard as well */
const HAND = {
  held: null, // what is pressed: { hit, d, t, n }
  AFTER: 0.45, // s held before a knob goes on by itself
  EVERY: 0.09,
  init() {
    const el = document.getElementById('c');
    addEventListener('pointermove', e => {
      if (e.pointerType !== 'touch') {
        CAM.px = clamp((e.clientX / innerWidth) * 2 - 1, -1, 1);
        CAM.py = clamp(1 - (e.clientY / innerHeight) * 2, -1, 1);
      }
      if (this.move(e)) return;
      el.style.cursor = DECK.find(CAM.through(e.clientX, e.clientY)) ? 'pointer' : 'default';
    });
    el.addEventListener('pointerdown', e => {
      if (e.button) return;
      const at = CAM.through(e.clientX, e.clientY),
        hit = DECK.find(at),
        touch = e.pointerType === 'touch' && !CFG.we;
      if (!CFG.we) this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY });
      if (this.fingers.size > 1) {
        // two fingers: the picture is taken hold of, nothing is pressed
        this.drag = true;
        this.let();
        return;
      }
      this.drag = false;
      if (!hit) return;
      const d = hit.kind === 'knob' ? (at(hit.z)[0] < hit.x ? -1 : 1) : 0;
      // (a finger may be about to drag: what it touches is pressed when it is lifted, or a knob when it stays)
      this.held = { hit, d, t: 0, n: 0, wait: touch };
      if (hit.kind === 'key') hit.it.goal = 1;
      if (!touch) this.act(this.held);
    });
    const up = e => {
      const h = this.held,
        f = e && this.fingers.get(e.pointerId);
      if (h && h.wait && f && !this.drag && e.type === 'pointerup') this.act(h);
      // two taps on nothing: near, and back
      if (f && !h && !this.drag && e.type === 'pointerup') {
        const t = performance.now();
        if (t - this.tap < 350) CAM.zoom(CAM.k > 1.2 ? 1 : 2.6, e.clientX, e.clientY);
        this.tap = t - this.tap < 350 ? -1e9 : t;
      }
      if (e && e.pointerId !== undefined) this.fingers.delete(e.pointerId);
      else this.fingers.clear();
      this.let();
      if (f && this.drag) CAM.keep();
    };
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
    addEventListener('blur', up);
    if (CFG.we) return;
    el.addEventListener(
      'wheel',
      e => {
        const hit = DECK.find(CAM.through(e.clientX, e.clientY));
        e.preventDefault();
        // over a knob it turns it, anywhere else (and with Ctrl: a touchpad's pinch) it brings the panel nearer
        if (hit && hit.kind === 'knob' && !e.ctrlKey) return void this.act({ hit, d: e.deltaY < 0 ? 1 : -1 });
        CAM.zoom(CAM.k * Math.exp(-clamp(e.deltaY, -120, 120) * (e.ctrlKey ? 0.01 : 0.0018)), e.clientX, e.clientY);
        CAM.keep();
      },
      { passive: false }
    );
    const NAMED = { Backspace: 'CLR', Delete: 'DEL', ' ': 'SP', '-': '±', Enter: 'EXEC' };
    addEventListener('keydown', e => {
      if (e.ctrlKey || e.altKey || e.metaKey || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
      const c = NAMED[e.key] || e.key.toUpperCase(),
        k = KEYS.byId['k' + c] || (c === 'EXEC' && KEYS.byId.EXEC);
      if (!k) return;
      e.preventDefault();
      k.goal = 1;
      setTimeout(() => {
        k.goal = 0;
        SOUND.key(false);
      }, 90);
      this.press(k.id);
    });
  },
  fingers: new Map(), // the pointers that are down in a browser: id → { x, y, x0, y0 }
  drag: false,
  tap: -1e9,
  act({ hit, d }) {
    if (hit.kind === 'knob') {
      DESK.turn(hit.id, d);
      SOUND.knob();
    } else this.press(hit.id);
  },
  press(id) {
    if (id.startsWith('cb:')) return CB.push(id.slice(3));
    if (id.startsWith('paper:')) {
      DESK.touched = T;
      return Object.assign(DESK, { page: 'BOOK', view: 'tech', leaf: 0, pend: null, note: '', cduDirty: true });
    }
    if (id === 'mwarn' || id === 'mcaut') {
      SOUND.key();
      return ALARM.press(id);
    }
    // (the gear lever sounds as it moves: js/sound.js)
    if (id !== 'gear') SOUND.key();
    DESK.press(id);
    if (id === 'EXEC' && DESK.note) SOUND.no();
  },
  let() {
    if (this.held && this.held.hit.kind === 'key') {
      this.held.hit.it.goal = 0;
      if (!this.held.wait && this.held.hit.id !== 'gear') SOUND.key(false);
    }
    this.held = null;
  },
  /* a finger, two, or the mouse on an empty place move the picture; → do they */
  FREE: 9, // px a finger may tremble
  move(e) {
    const f = this.fingers.get(e.pointerId);
    if (!f) return false;
    const { x, y } = f,
      far = Math.hypot(e.clientX - f.x0, e.clientY - f.y0) > this.FREE;
    if (!this.drag) {
      if (!far || (this.held && !this.held.wait)) return false;
      this.drag = true;
      this.let();
    }
    f.x = e.clientX;
    f.y = e.clientY;
    if (this.fingers.size === 2) {
      const o = [...this.fingers.values()].find(q => q !== f),
        was = Math.hypot(x - o.x, y - o.y),
        now = Math.hypot(f.x - o.x, f.y - o.y);
      CAM.zoom(
        (CAM.k * Math.max(20, now)) / Math.max(20, was),
        (x + o.x) / 2,
        (y + o.y) / 2,
        (f.x + o.x) / 2,
        (f.y + o.y) / 2
      );
    } else if (this.fingers.size === 1) CAM.zoom(CAM.k, x, y, f.x, f.y);
    return true;
  },
  /* a knob held goes on, quicker and quicker */
  step(dt) {
    const h = this.held;
    if (!h || h.hit.kind !== 'knob' || h.hit.it.stops) return;
    h.t += dt;
    // (a finger that has stayed: it turns after all)
    if (h.t > this.AFTER) h.wait = false;

    while (h.t > this.AFTER + h.n * this.EVERY) {
      h.n++;
      for (let i = h.n > 60 ? 10 : h.n > 20 ? 3 : 1; i--;) DESK.turn(h.hit.id, h.d);
      SOUND.knob();
    }
  },
};

/* ---------- the flight, and what is said of it ---------- */
let FLY = null,
  BOOK = null, // (the logbook: js/logbook.js)
  ATIS = null; // (the controllers: js/atc.js)
const LOG = {
  lines: [], // { ms, who, text }, the newest last
  MOST: 400,
  // (oth, otr: the controller to somebody else, and that one's answer)
  COLOR: { adf: 'm', head: 'c', atc: 'g', us: 'w', crew: 'a', note: 'a', oth: 'd', otr: 'd' },
  cut: null,
  /* the lines as they stand on the screen: [text, colour] */
  wrapped() {
    if (this.cut) return this.cut;
    const out = [];
    for (const { ms, who, text } of this.lines) {
      const c = this.COLOR[who] || 'g';
      let line =
        who === 'head' || who === 'crew' || who === 'note' || who === 'adf'
          ? PAGES.hhmm(ms)
          : who === 'us' || who === 'otr'
            ? ' -'
            : '';
      for (const w of text.split(' ')) {
        if (line && line.length + 1 + w.length > CDU.COLS) {
          out.push([line, c]);
          line = '  ';
        }
        line += (line ? ' ' : '') + w;
      }
      out.push([line, c]);
    }
    return (this.cut = out);
  },
  add(l) {
    // (the set is dead: neither they nor we are heard)
    if (CB.dead('vhf') && ['atc', 'us', 'oth', 'otr', 'head'].includes(l.who)) return;
    this.lines.push(l);
    if (!CB.dead('audio') && !SOUND.talk(l.who, l.text, ATIS && ATIS.st.on)) SOUND.radio(l.who);
    if (this.lines.length > this.MOST) this.lines.splice(0, 50);
    this.cut = null;
    if (DESK.page === 'LOG') DESK.cduDirty = true;
  },
  take() {
    for (const e of FLY.events.splice(0)) {
      if (e.k === 'FLOWN') {
        const f = BOOK.add(e);
        if (f) {
          e.mark = f.mark;
          e.word = LOGBOOK.word(f.mark);
          if (!SAVE.off) STORE.set('book', BOOK.st);
        }
      }
      if (e.k === 'MINIMUMS') SOUND.minimums();
      if (e.k === 'TIMEUP') SOUND.ring();
      if (e.k === 'FAULT' || e.k === 'FIXED') CB.hear(e);
      TECH.hear(e);
      ATIS.hear(e, FLY);
    }
    TECH.tick();
    for (const l of ATIS.tick(FLY)) this.add(l);
  },
};
/* the other aeroplanes (js/traffic.js), looked for once a second: for the map and for the controllers */
const TFC = {
  list: [],
  at: -9,
  watch: null,
  end: { at: -99, ms: 0 },
  tick() {
    if (T - this.at < 1 && T >= this.at) return;
    this.at = T;
    if (CFG.traffic === 'none') return void (this.list = []);
    const st = FLY.st,
      S = FLY.S,
      r = st.to && st.route,
      ends = [
        {
          icao: r ? r.from : st.at,
          rwy: r ? r.dep : '',
          at: ['HOLD', 'LINEUP', 'TAKEOFF'].includes(st.phase) ? st.ms : 0,
        },
      ];
    if (r) {
      // (when we shall need the runway ourselves)
      if (S.ra > 0 && st.togo < 90 && Math.abs(T - this.end.at) > 5)
        this.end = { at: T, ms: FLY.legs().at(-1)?.ms || 0 };
      const down = ['FLARE', 'ROLLOUT'].includes(st.phase) ? st.ms : S.ra > 0 && st.togo < 90 ? this.end.ms : 0;
      ends.push({ icao: st.to, rwy: r.arr, at: down });
    }
    this.watch = this.watch || TRAFFIC.create();
    this.list = this.watch.near(st.lat, st.lon, st.ms, { alt: S.alt, air: S.ra > 0, level: r ? r.level : 0, ends });
    if (CFG.traffic === 'all') ATIS.others(FLY, this.list);
  },
};
/* on the stand, before a flight is chosen by itself: how long still, on the terminal's lowest line */
function countdown() {
  // (a flight as a timer: how long still; and for some minutes that it is over)
  const { due, rang, ms, mins } = FLY.st;
  if (due) return `LANDING IN ${Math.max(0, Math.ceil((due - ms) / 60e3))} MIN`;
  if (rang && ms - rang < 240e3) return `TIME IS UP: ${mins} MIN`;
  const s = FLY.S.rest;
  if (s === null || s === undefined) return '';
  return (
    (FLY.st.back ? `ON TO ${FLY.st.back} IN ` : 'AUTO FLIGHT IN ') +
    (s >= 60 ? `${Math.ceil(s / 60)} MIN` : `${Math.ceil(s)} S`)
  );
}
function startFlight() {
  // ?from=UAAA&to=UACC&ahead=900: the flight so many seconds on (tests, review sheets); nothing is kept of it
  SAVE.off = URLQ.has('from') || URLQ.has('to');
  if (SAVE.off && !URLQ.has('events')) CFG.often = 'never';
  const kept = SAVE.take();
  BOOK = LOGBOOK.create(SAVE.off ? null : STORE.get('book'));
  // (what was visited before there was a book)
  if (kept) {
    const { seen } = kept.flight.st;
    BOOK.known(seen);
    // (three landings and an empty book: the user, 2026-12-24)
    const way = (a, b) => {
      const [p, q] = [NAV.find(a), NAV.find(b)];
      return p && q ? NAV.dist(p.lat, p.lon, q.lat, q.lon) * 1.06 : 0;
    };
    if (BOOK.past(seen, way, 'UAAA')) {
      if (!SAVE.off) STORE.set('book', BOOK.st);
    }
  }
  if (kept) {
    FLY = kept.flight;
    ATIS = kept.atc;
    ATIS.lasts = (who, text) => SOUND.lasts(who, text);
    FLY.st.often = CFG.often;
    FLY.st.pack = CFG.pack;
    LOG.take();
    if (kept.away > 5) SAVE.away(kept.away);
    // (one that tripped meanwhile)
    if (CB.reset()) CB.say('BREAKERS CHECKED, ALL IN');
    return;
  }
  const from = NAV.find(URLQ.get('from') || 'UAAA');
  FLY = FLIGHT.create({
    ground: CHART.smooth,
    at: from ? from.icao : 'UAAA',
    ms: Date.now(),
    often: CFG.often,
    pack: CFG.pack,
    // (the very first flight waits as long as every other: the user, 2026-12-24)
    wait: SAVE.off ? 20 : CFG.rest,
    seed: +URLQ.get('seed') || Math.floor(Date.now() / 1000) % 1e6,
  });
  ATIS = ATC.create({ call: CFG.call });
  ATIS.lasts = (who, text) => SOUND.lasts(who, text);
  if (URLQ.has('to')) FLY.go(URLQ.get('to'));
  if (URLQ.has('ahead'))
    for (let t = +URLQ.get('ahead'); t > 0; t--) {
      FLY.step(1);
      LOG.take();
    }
  LOG.take();
}
/* what the receiver hears, what the crew would tune it to, and which of all this the compass shows: the runway's beam near
   it, the tuned VOR with the map at VOR, else the route */
const TUNE = { at: -99 };
function receive(S, st) {
  st.dh = DESK.dh;
  st.limit = CFG.handBack;
  if (T - TUNE.at > 20 || T < TUNE.at || TUNE.phase !== S.phase) {
    TUNE.at = T;
    TUNE.phase = S.phase;
    const e = st.to && st.togo < 45 && S.ra > 0 && NAV.find(st.to).ends.find(e => e.id === st.route.arr),
      b = e ? null : RADIO.best(st.lat, st.lon, st.track ?? st.hdg, Math.max(3000, S.alt));
    TUNE.want = e ? RADIO.ils(e) : b ? b.freq : 0;
  }
  S.navWant = TUNE.want;
  const n = (S.nav = CB.dead('vor') ? null : RADIO.read(DESK.nav, DESK.crs, st.lat, st.lon, Math.max(1500, S.alt)));
  S.crsWant = S.crs;
  S.src = 'LNAV';
  const mode = ND.MODES[DESK.ndMode];
  if (mode === 'VOR' && n && n.kind === 'VOR') {
    S.src = 'VOR';
    // (the crew flies to it, whatever course that is)
    S.crsWant = 'crs' in DESK.mine ? DESK.crs : n.to;
    S.dev = n.dev;
    S.to = n.way;
  } else if (n && n.kind === 'ILS' && (mode === 'APP' || S.near)) {
    S.src = 'ILS';
    S.crsWant = NAV.magnetic(n.end.brg, st.lat, st.lon);
    S.dev = n.dev;
    S.to = 1;
  }
}
/* the cockpit's clock may be ahead (the PC's was set back; before 2026-12-24 a flight could run faster than time): on the
   stand it is set right */
function setClock() {
  if (FLY.st.phase !== 'PARK' || SAVE.off || FLY.st.ms - Date.now() < 60e3) return;
  FLY.st.ms = Date.now();
  ATIS.reset();
}
/* the panel after the flight: the crew's settings, the lamps, the little shaking of the ground */
function follow(dt) {
  const S = FLY.S,
    st = FLY.st;
  setClock();
  FLY.st.auto = DESK.autoNext;
  FLY.st.span = PAGES.SPAN[CFG.span];
  LOG.take();
  FLY.st.rest = CFG.rest;
  TFC.tick();
  // (the clock's small window runs down with it)
  if (st.due) {
    DESK.chr = 2;
    DESK.chrono = Math.max(0, (st.due - st.ms) / 1000);
  }
  FLY.st.often = CFG.often;
  FLY.st.pack = CFG.pack;
  S.near = st.togo < ROUTE.FINAL;
  shake(S, dt);
  sway(S, dt);
  if (S.gs > 4 && S.ra === 0) {
    // the joints of the concrete
    const k = Math.min(1, S.gs / 90);
    S.pitch += 0.16 * k * Math.sin(T * (7 + S.gs * 0.12)) * Math.sin(T * 1.7);
    S.roll += 0.12 * k * Math.sin(T * (6 + S.gs * 0.1) + 1);
  }
  // (flown by hand: never quite still)
  if (S.bad.includes('AP') || (CB.dead('ap') && S.ra > 0)) {
    S.roll += 2.1 * Math.sin(T * 0.61) * Math.sin(T * 0.23 + 1);
    S.pitch += 0.7 * Math.sin(T * 0.83 + 2) * Math.sin(T * 0.19);
    S.alt += 45 * Math.sin(T * 0.13);
    S.vs += 260 * Math.cos(T * 0.31);
  }
  // (without its damper the tail wags; without the autothrottle the speed wanders)
  if (CB.dead('yaw') && S.ra > 0) {
    S.slip += 0.4 * Math.sin(T * 1.15);
    S.roll += 0.9 * Math.sin(T * 1.15 + 1);
  }
  if (CB.dead('at') && S.ra > 0) S.ias += 5 * Math.sin(T * 0.09) + 2 * Math.sin(T * 0.23);
  CB.tick(S);
  S.n1 = [S.n1[0], S.n1[1] * 1.003];
  receive(S, st);
  DESK.crew(S, dt);
  const flying = S.ra > 0,
    off = Math.abs(S.alt - S.level);
  LAMPS.set('altalert', flying && S.phase === 'CLIMB' && off < 900 && off > 200 ? 0.85 : 0);
  // (on the stand once the doors are closed)
  const sat = S.phase !== 'PARK' || (st.to && st.wait <= 8 && !(st.load > st.fuel));
  LAMPS.set('seatbelt', sat && (S.alt < 10000 + st.ground || SHAKE.belts > 0) ? 0.75 : 0);
  LAMPS.set('turb', flying && SHAKE.belts > 0 ? 0.85 : 0);
  LAMPS.set('ice', flying && S.ice ? 0.85 : 0);
  LAMPS.set('landlt', (flying || S.phase === 'TAKEOFF' || S.phase === 'ROLLOUT') && S.ra < 10000 ? 0.75 : 0);
  const amiss = k => S.bad.includes(k),
    blink = T % 0.7 < 0.42 ? 0.95 : 0;
  LAMPS.set('doors', (S.phase === 'PARK' && (!st.to || st.wait > 8 || st.load > st.fuel)) || amiss('DOORS') ? 0.85 : 0);
  LAMPS.set('engfail', amiss('FLAME') ? 0.95 : 0);
  LAMPS.set('ap', amiss('AP') ? blink : 0);
  LAMPS.set('config', amiss('FLAPS') || (amiss('GEAR') && st.gear >= 1) ? 0.95 : 0);
  LAMPS.set('fuellow', st.fuel < 2600 ? 0.85 : 0);
  LAMPS.set('hyd', st.run[0] + st.run[1] === 0 || amiss('HYD') ? 0.7 : 0);
  LAMPS.set('brakes', S.phase === 'TAKEOFF' || S.phase === 'FLARE' ? 0.8 : 0);
  CB.lamps(S);
  ALARM.step(S, dt);
  TROUBLE.step(dt);
  MUSIC.step(dt);
  MUSIC.shake(S);
  CHECK.step(dt);
  // (a page of numbers is written anew every second or two; what is typed at once)
  const counts = S.rest !== null || !!st.due || (st.rang && st.ms - st.rang < 250e3);
  if ((DESK.page !== 'LOG' || counts || DESK.counted) && T - DESK.wrote > 1.5) {
    DESK.counted = counts;
    DESK.cduDirty = true;
  }
  if (DESK.cduDirty) {
    DESK.cduDirty = false;
    DESK.wrote = T;
    DESK.lamps();
    const p = PAGES.ALL[DESK.page].show();
    DESK.leaf = clamp(DESK.leaf, 0, p.n - 1);
    CDU.draw({
      ...p,
      page: DESK.leaf + 1 + '/' + p.n,
      pad: DESK.pad,
      note: DESK.note || (DESK.pad || DESK.pend ? '' : countdown()),
      ask: DESK.pend && DESK.pend.say,
      hint: DESK.hint(),
    });
  }
}

/* Rough air: the aeroplane rocks, the needles tremble. Only what is shown shakes: the flight itself is flown smoothly,
   so that a step of any length ends in the same place. */
const SHAKE = { k: 0, belts: 0 };
function shake(S, dt) {
  const want = S.ra > 0 ? S.rough : 0;
  SHAKE.k += (want - SHAKE.k) * (1 - Math.exp(-dt / 2.5));
  // (the signs stay on some minutes after the last bump)
  SHAKE.belts = want > 0.42 ? 240 : Math.max(0, SHAKE.belts - dt);
  // it comes in gusts
  const k = Math.max(0, SHAKE.k - 0.06) * (0.45 + 0.55 * Math.sin(T * 0.37) * Math.sin(T * 0.23 + 1)),
    n = (a, b) => Math.sin(T * a + b) * 0.6 + Math.sin(T * a * 1.73 + b * 2.1) * 0.4;
  if (Math.abs(k) < 0.004) return;
  S.roll += 7.5 * k * n(1.35, 0);
  S.pitch += 2.6 * k * n(1.9, 2);
  S.ias = Math.max(0, S.ias + 11 * k * n(1.1, 4) + 3 * k * n(6.1, 1));
  S.vs += 1250 * k * n(1.5, 3);
  S.alt += 38 * k * n(0.8, 5);
  S.slip += 0.6 * k * n(2.3, 1);
  S.turn += 1.3 * k * n(1.35, 1.2);
}
/* No air is quite still and no autopilot holds a number to the dot: high up in calm air too the hands wander a little
   (the user, 2026-12-24). Only shown, like the shaking, and one thing follows from another, as it does in an aeroplane: it
   sinks some feet, the vertical speed is that movement's own, the nose goes with it, a little height is a little speed;
   the thrust answers the speed late, the exhaust and the fuel follow the thrust; it banks and the heading drifts
   after the bank. Now it lies quieter, now livelier, over minutes. */
const SWAY = { on: 0, roll: 0, pitch: 0, n1: 0, hdg: 0 };
/* a wave of three that never meet again, about 1 high; → [it, how fast it changes, 1/s] */
function wave(t, sec, p) {
  let v = 0,
    d = 0;
  for (const [k, a, f] of [
    [1, 0.55, 1],
    [1.618, 0.3, 2.3],
    [0.414, 0.35, 4.1],
  ]) {
    const w = (TAU / sec) * k;
    v += a * Math.sin(w * t + p * f);
    d += a * w * Math.cos(w * t + p * f);
  }
  return [v, d];
}
function sway(S, dt) {
  const want = S.ra > 0 ? smoothstep(150, 1500, S.ra) * (S.phase === 'APPROACH' ? 0.6 : 1) : 0;
  SWAY.on += (want - SWAY.on) * (1 - Math.exp(-dt / 6));
  SWAY.roll = SWAY.pitch = 0;
  if (SWAY.on < 0.01) return;
  const k = SWAY.on * (0.75 + 0.4 * wave(T, 310, 1)[0]),
    [h, dh] = wave(T, 40, 2), // the height
    v = 3.1 * wave(T, 61, 3)[0] - 0.6 * h, // the speed, knots
    bank = 1.25 * wave(T, 13, 4)[0] + 0.75 * wave(T, 41, 5)[0],
    small = wave(T, 3.1, 6)[0];
  S.alt += 23 * k * h;
  S.vs += 23 * 60 * k * dh;
  SWAY.pitch = k * (3.2 * dh + 0.1 * small);
  SWAY.roll = k * bank;
  S.pitch += SWAY.pitch;
  S.roll += SWAY.roll;
  S.ias += k * v;
  S.mach *= 1 + (k * v) / Math.max(120, S.ias);
  // (the heading: after the bank, and back again)
  SWAY.hdg += (bank * 0.09 - SWAY.hdg * 0.07) * dt;
  S.hdg = wrap(S.hdg + k * SWAY.hdg, 360);
  S.turn += k * 0.16 * bank;
  S.slip += k * (0.05 * wave(T, 9, 7)[0] + 0.02 * small);
  // the autothrottle, some seconds late; an engine that stands does not answer
  SWAY.n1 += (-0.38 * v - SWAY.n1) * (1 - Math.exp(-dt / 5));
  S.n1.forEach((n, i) => {
    if (n < 30) return;
    const d = k * (SWAY.n1 + 0.12 * wave(T, 23, 8 + i)[0]);
    S.n1[i] = n + d;
    S.egt[i] += 5.5 * d;
    S.ff[i] *= 1 + 0.021 * d;
  });
}
/* a thunderstorm not far off by night: now and then its light falls in by a side window, in two or three strokes */
const BOLTS = { next: 4, t: 9, side: 1, k: 1 };
function lightning(dt) {
  const s = FLY.S.storm,
    b = BOLTS;
  b.t += dt;
  if (s && s.nm < 40 && s.force > 0.3 && (b.next -= dt) < 0) {
    b.next = 2 + Math.random() * 16 * (1.3 - s.force) + s.nm * 0.15;
    b.t = 0;
    b.side = Math.sin((NAV.bearing(FLY.st.lat, FLY.st.lon, s.lat, s.lon) - FLY.st.hdg) * DEG) < 0 ? -1 : 1;
    b.k = clamp(1.2 - s.nm / 45, 0.2, 1) * (0.5 + 0.5 * Math.random());
    SOUND.thunder(b.k, s.nm, b.side);
  }
  const t = b.t,
    f = (at, len) => (t < at || t > at + len ? 0 : 1 - (t - at) / len),
    k = t > 0.8 ? 0 : b.k * Math.max(f(0, 0.1), 0.7 * f(0.16, 0.08), f(0.3, 0.34));
  if (LIGHT.flash(k, b.side)) dirty = DECK.still = true;
}

/* the light: the sun as it stands where the aeroplane is, on its heading; ?hour=, ?rel= hold it (tests, sheets) */
const VEIL = { k: null };
function lightNow(dt = 0) {
  let el, rel;
  const S = FLY.S;
  if (CFG.hour === null) {
    const s = SUN.at(FLY.st.ms, FLY.st.lat, FLY.st.lon);
    // (from high up one sees beyond the horizon: the sun sets later)
    el = s.el + 0.0177 * Math.sqrt(Math.max(0, S.alt));
    rel = wrap(s.az - FLY.st.hdg, 360);
  } else {
    el = -Math.cos(((CFG.hour - 0.8) / 24) * TAU) * 52 + 8;
    rel = URLQ.has('rel') ? +URLQ.get('rel') : 122;
  }
  // the clouds come and go within some seconds
  VEIL.k = VEIL.k === null || !dt ? S.veil : VEIL.k + (S.veil - VEIL.k) * (1 - Math.exp(-dt / 5));
  // (on the low preset the light does not follow so small a swaying: each move of it draws the still layer)
  const calm = CFG.low ? 1 : 0;
  if (
    LIGHT.set({
      el,
      rel,
      roll: S.ra > 0 ? S.roll - calm * SWAY.roll : 0,
      pitch: S.ra > 0 ? S.pitch - calm * SWAY.pitch : 0,
      veil: VEIL.k,
    })
  )
    dirty = DECK.still = true;
}

/* ---------- the frame ---------- */
function step(dt) {
  T += dt;
  HAND.step(dt);
  DESK.step(dt);
  FLY.step(dt);
  follow(dt);
  PANEL.show(CB.apply(FLY.S, dt), DESK);
  KEYS.update(dt);
  KNOBS.update(dt);
  LAMPS.update(dt);
  dirty = true;
}
/* the hands of the dials move all the time: their shadows are drawn anew as often as this (s) */
const SHADOW = { every: 1 / 15, at: 0 },
  SUNNY = { at: 0 };

/* The frame limit: Wallpaper Engine's own, else 60 — 30 on the low preset — and ?fps= to measure (0: none). In a
   browser a whole number of the screen's frames when that is near the limit (the frames stay even). From Fishy. */
const VSYNC = {
  we: 0,
  last: 0,
  d: [],
  hz: 60,
  due: 0,
  get limit() {
    return URLQ.has('fps') ? +URLQ.get('fps') : Math.min(this.we || 60, CFG.low ? 30 : 60);
  },
  tick(ms) {
    const d = ms - this.last;
    this.last = ms;
    if (d > 2 && d < 50) {
      this.d.push(d);
      if (this.d.length >= 90) {
        const m = [...this.d].sort((a, b) => a - b)[this.d.length >> 1],
          u = this.d.filter(x => Math.abs(x - m) < m * 0.25);
        this.hz = 1000 / (u.reduce((a, x) => a + x, 0) / u.length);
        this.d = [];
      }
    }
  },
  skip(ms) {
    if (!(this.limit > 0)) return false;
    const vs = 1000 / this.hz,
      want = 1000 / this.limit,
      snap = Math.max(1, Math.round(want / vs)) * vs,
      whole = !CFG.we && snap >= want * 0.95 && snap <= want * 1.25;
    if (ms < this.due - vs * 0.5) return true;
    if (whole) {
      this.due = ms + snap;
      return false;
    }
    this.due += want;
    if (this.due <= ms) this.due = ms + want;
    return false;
  },
};

let lastMs = 0;
function frame(ms) {
  VSYNC.tick(ms);
  if (VSYNC.skip(ms)) return;
  if (paused) return;
  const gap = (ms - lastMs) / 1000,
    dt = Math.min(gap, 0.25);
  lastMs = ms;
  // (hidden, asleep, paused: made up at once; a hidden page that is still drawn now and then too)
  if (gap > 0.3) SAVE.away(gap - dt);
  const t0 = performance.now();
  for (let t = dt; t > 1e-6; t -= 0.05) step(Math.min(0.05, t));
  SOUND.tick(FLY.S, dt);
  // (on the low preset the sun moves in steps, so that the still layer is not drawn every frame of a turn)
  if (!CFG.low || T - SUNNY.at > 0.1 || T < SUNNY.at) {
    lightNow(T - SUNNY.at);
    SUNNY.at = T;
  }
  lightning(dt);
  if (CAM.update(dt)) dirty = true;
  if (LIGHT.sun.intensity > 0 && T - SHADOW.at > SHADOW.every) {
    SHADOW.at = T;
    LIGHT.sun.shadow.needsUpdate = LIGHT.sun.intensity > 0;
  }
  const t1 = performance.now();
  if (dirty) {
    dirty = false;
    renderFrame();
    WATCH.tick();
  }
  PERF.sample(ms, t1 - t0, performance.now() - t1);
  GPU.read(ms);
  if (RT() - SAVE.at > SAVE.EVERY) SAVE.put();
}

/* ---- How fast it runs: in Wallpaper Engine, Settings → General → "CEF devtools port", open it in Chrome, pick the
   wallpaper, then perfReport(60); perfFlags({ gputime: true }) once (+ reload) for the card's own time,
   perfFlags({ bloom: false }) or ({ cache: false }) to measure without the glow or the still layer's picture,
   perfFlags({}) back to normal. ---- */
const PERF = {
  recs: [],
  sample(ms, sim, draw) {
    const I = renderer.info.render;
    for (const r of this.recs) {
      if (r.last) r.frame.push(ms - r.last);
      r.last = ms;
      r.sim.push(sim);
      r.draw.push(draw);
      r.calls.push(I.drawCalls || 0);
      r.tris.push(I.triangles || 0);
      if (GPU.timing && GPU.ms) r.gpu.push(GPU.ms);
    }
  },
};
const GPU = {
  timing: URLQ.get('gputime') === '1' || CFG.perf.gputime === true,
  ms: 0,
  at: 0,
  read(ms) {
    if (!this.timing || ms - this.at < 500 || !renderer.backend.isWebGPUBackend) return;
    this.at = ms;
    renderer
      .resolveTimestampsAsync(THREE.TimestampQuery.RENDER)
      .then(v => {
        if (v > 0) this.ms = v;
      })
      .catch(() => {});
  },
};
function perfFlags(f) {
  STORE.set('perf', f || {});
  return 'saved — reload to apply: ' + JSON.stringify(f || {});
}
function perfReport(sec = 30) {
  const r = { frame: [], sim: [], draw: [], calls: [], tris: [], gpu: [], last: 0, stills: PIPE.drawn };
  PERF.recs.push(r);
  console.log(`perfReport: measuring ${sec} s…`);
  return new Promise(done =>
    setTimeout(() => {
      PERF.recs.splice(PERF.recs.indexOf(r), 1);
      const avg = a => (a.length ? +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(2) : null),
        p95 = a => (a.length ? +[...a].sort((x, y) => x - y)[Math.floor(a.length * 0.95)].toFixed(2) : null),
        top = a => (a.length ? +Math.max(...a).toFixed(1) : null),
        lim = VSYNC.limit;
      const out = {
        backend: renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL 2',
        preset: CFG.low ? 'low' : 'high',
        samples: CFG.samples,
        size: `${renderer.domElement.width}x${renderer.domElement.height}`,
        limit: lim,
        fps: r.frame.length ? +(1000 / avg(r.frame)).toFixed(1) : 0,
        frameMs: avg(r.frame),
        frameMsP95: p95(r.frame),
        frameMsMax: top(r.frame),
        hitches: r.frame.filter(t => t > 1500 / (lim > 0 ? lim : 60)).length,
        simMs: avg(r.sim),
        drawMs: avg(r.draw),
        drawMsP95: p95(r.draw),
        gpuMs: GPU.timing ? avg(r.gpu) : 'perfFlags({ gputime: true }) + reload',
        gpuMsP95: GPU.timing ? p95(r.gpu) : null,
        // (how often the still layer was drawn anew)
        stills: PIPE.drawn - r.stills,
        drawCalls: avg(r.calls),
        triangles: avg(r.tris),
        gpu: CFG.gpu,
      };
      console.log('perfReport ' + JSON.stringify(out));
      done(out);
    }, sec * 1000)
  );
}

async function init() {
  const we = STORE.get('we');
  if (CFG.we) applyUserProperties({ here: { value: false }, ...we });
  SETTINGS.preload();
  // what is being made ready, on the radar's lowest line (a frame is let through, or it would never be seen)
  const say = s => {
    document.querySelector('#splash .s').textContent = s;
    return new Promise(done => setTimeout(done, URLQ.has('noloop') ? 0 : 30));
  };
  try {
    await say(`CHARTS · ${NAV.airports.length} AIRPORTS`);
    await Promise.all([KIT.fonts(), CHART.load()]);
    await say('FLIGHT PLAN');
    startFlight();
    await say('DISPLAYS');
    initRenderer();
    await renderer.init();
    KIT.init();
    scene.add(DECK.root);
    LIGHT.init(scene);
    resize();
    lightNow();
    initPipeline();
    ready = true;
    step(0);
    HAND.init();
    SETTINGS.init();
    SOUND.init();
    if (codeGiven && (await CARRY.offer(codeGiven))) return;
    addEventListener('resize', resize);
    addEventListener('pagehide', () => SAVE.put());
    document.addEventListener('visibilitychange', () => document.hidden && SAVE.put());
    await say('PANEL LIGHTS');
    await warm();
    // (a refused shader: the page is on its way to WebGL 2)
    if (await WATCH.checked()) return;

    shadersReady = true;
    document.getElementById('splash').classList.add('off');
    setTimeout(() => (document.getElementById('splash').hidden = true), 1500);
    // (?noloop: the tests draw their own frames)
    if (!URLQ.has('noloop'))
      renderer.setAnimationLoop(ms => {
        if (!lastMs) lastMs = ms;
        frame(ms);
      });
  } catch (e) {
    console.error('the wallpaper could not start', e);
    if (WATCH.failed(e)) return;
    // what it was, so that it can be told: a missing WebGL 2 is only one of the reasons
    const gl = document.createElement('canvas').getContext('webgl2');
    document.querySelector('#splash .s').textContent = gl
      ? 'COULD NOT START: ' + String((e && e.message) || e).slice(0, 200)
      : 'NO WEBGPU / WEBGL 2 — CANNOT RENDER';
  }
}

init();
