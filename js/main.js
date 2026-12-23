'use strict';
/* Start-up, Wallpaper Engine properties, the renderer and its warm-up, the frame loop, how fast it runs. */

let T = 0; // sim time, advanced only in step()
let paused = false,
  ready = false,
  shadersReady = false;
let renderer, scene, camera;
let dirty = true; // something on the picture has changed: a frame that would be the same is not drawn

/* ---------- Wallpaper Engine properties ---------- */
const PROP = {
  schemecolor: () => {},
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
function applyUserProperties(p) {
  for (const k in p) if (PROP[k] && p[k] && 'value' in p[k]) PROP[k](p[k].value);
  dirty = true;
}
/* WE hands its properties over once: a reloaded page gets none, so the last ones are kept and replayed at start */
window.wallpaperPropertyListener = {
  applyUserProperties(p) {
    const keep = STORE.get('we') || {};
    for (const k in p) if (p[k] && 'value' in p[k]) keep[k] = { value: p[k].value };
    STORE.set('we', keep);
    applyUserProperties(p);
  },
  applyGeneralProperties(p) {
    if (p.fps) VSYNC.we = p.fps;
  },
  setPaused(p) {
    paused = p;
  },
};

/* ---------- the renderer ---------- */
function initRenderer() {
  renderer = new THREE.WebGPURenderer({
    canvas: document.getElementById('c'),
    antialias: false,
    powerPreference: 'high-performance',
    forceWebGL: URLQ.get('gl') === 'webgl2',
    trackTimestamp: GPU.timing,
  });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, CFG.dpr));
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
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
  if (!CFG.low && CFG.perf.bloom !== false) out = out.add(THREE.bloom(out, 0.16, 0.5, 0.75));
  PIPE.rp.outputNode = out;
}
/* the only place a frame is drawn (the tests' harness uses it too) */
function renderFrame() {
  if (DECK.still) {
    DECK.still = false;
    PIPE.stale = true;
    LIGHT.sun.shadow.needsUpdate = true;
  }
  if (CFG.perf.cache === false) PIPE.stale = true;
  PIPE.rp.render();
}
async function warm() {
  await PIPE.still.compileAsync(renderer);
  await PIPE.live.compileAsync(renderer);
  PIPE.stale = true;
  renderFrame();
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
      c.updateProjectionMatrix();
    }
    PANEL.BREAKERS.fit((high * (w / h)) / 2);
    this.place();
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
    if (ready) PANEL.show(DEMO.S, DESK);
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
      CAM.px = clamp((e.clientX / innerWidth) * 2 - 1, -1, 1);
      CAM.py = clamp(1 - (e.clientY / innerHeight) * 2, -1, 1);
      el.style.cursor = DECK.find(CAM.through(e.clientX, e.clientY)) ? 'pointer' : 'default';
    });
    el.addEventListener('pointerdown', e => {
      if (e.button) return;
      const at = CAM.through(e.clientX, e.clientY),
        hit = DECK.find(at);
      if (!hit) return;
      const d = hit.kind === 'knob' ? (at(hit.z)[0] < hit.x ? -1 : 1) : 0;
      this.held = { hit, d, t: 0, n: 0 };
      if (hit.kind === 'key') hit.it.goal = 1;
      if (hit.kind === 'knob') DESK.turn(hit.id, d);
      else DESK.press(hit.id);
    });
    const up = () => {
      if (this.held && this.held.hit.kind === 'key') this.held.hit.it.goal = 0;
      this.held = null;
    };
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
    addEventListener('blur', up);
    if (CFG.we) return;
    el.addEventListener(
      'wheel',
      e => {
        const hit = DECK.find(CAM.through(e.clientX, e.clientY));
        if (!hit || hit.kind !== 'knob') return;
        e.preventDefault();
        DESK.turn(hit.id, e.deltaY < 0 ? 1 : -1);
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
      setTimeout(() => (k.goal = 0), 90);
      DESK.press(k.id);
    });
  },
  /* a knob held goes on, quicker and quicker */
  step(dt) {
    const h = this.held;
    if (!h || h.hit.kind !== 'knob' || h.hit.it.stops) return;
    h.t += dt;
    while (h.t > this.AFTER + h.n * this.EVERY) {
      h.n++;
      for (let i = h.n > 60 ? 10 : h.n > 20 ? 3 : 1; i--;) DESK.turn(h.hit.id, h.d);
    }
  },
};

/* ---------- stage 2: the instruments shown at work, nothing flown yet ---------- */
const DEMO = {
  S: {
    ias: 280,
    mach: 0.62,
    tas: 402,
    gs: 431,
    vmo: 352,
    alt: 11640,
    qnh: 1013.25,
    vs: 1700,
    hdg: 38,
    pitch: 5,
    roll: 0,
    fdPitch: 0,
    fdRoll: 0,
    turn: 0,
    slip: 0,
    gsDev: 0,
    loc: 0,
    dev: 0,
    to: 1,
    ra: 3000,
    utc: 50640,
    n1: [91, 91],
    egt: [640, 652],
    ff: [3820, 3860],
    fuel: 21840,
    flap: 0,
    lever: 1,
    gear: [1, 1, 1],
    wind: [252, 34],
    next: 'LOVIT',
    nextNm: 42,
    nextEta: '1409',
  },
  LOG: [
    ['1402 ALMATY TOWER 119.4', 'c'],
    ['WIND 230/08 RWY 23R', 'g'],
    ['CLEARED FOR TAKE-OFF', 'g'],
    ['CLEARED TAKE-OFF 23R', 'w'],
    ['1404 ALMATY APP 131.6', 'c'],
    ['CLIMB FL 350', 'g'],
    ['DIRECT TO LOVIT', 'g'],
    ['CLIMB FL350 DCT LOVIT', 'w'],
    ['1409 ALTIMETER 1013', 'a'],
  ],
  step(dt) {
    const S = this.S,
      t = T;
    S.roll = 14 * Math.sin(t * 0.13) + 1.2 * Math.sin(t * 0.7);
    S.pitch = 5 + 2.4 * Math.sin(t * 0.19) + 0.3 * Math.sin(t * 1.1);
    S.turn = S.roll * 0.085;
    S.slip = 0.25 * Math.sin(t * 0.7) * Math.sin(t * 0.31);
    S.hdg = wrap(S.hdg + S.turn * dt, 360);
    S.vs = 1700 + 500 * Math.sin(t * 0.19);
    S.alt += (S.vs / 60) * dt;
    S.ias = 280 + 4 * Math.sin(t * 0.21);
    S.fdRoll = 9 * Math.sin(t * 0.13 + 0.4) - S.roll * 0.6;
    S.fdPitch = 2.2 * Math.sin(t * 0.19 + 0.5);
    S.gsDev = 1.2 * Math.sin(t * 0.11);
    S.loc = 0.9 * Math.cos(t * 0.09);
    S.dev = 1.1 * Math.sin(t * 0.07);
    S.n1 = [91.2 + 0.4 * Math.sin(t * 0.5), 91.0 + 0.4 * Math.sin(t * 0.47 + 1)];
    S.egt = [641 + 4 * Math.sin(t * 0.3), 652 + 4 * Math.sin(t * 0.33)];
    S.fuel = 21840 - t * 2.1;
    S.nextNm = Math.max(0, 42 - t * 0.12);
    S.utc += dt;
    // the lever, and the legs after it
    const go = (a, b, v) => (a < b ? Math.min(b, a + v) : Math.max(b, a - v));
    S.lever = go(S.lever, DESK.gearDown ? 0 : 1, dt * 2.5);
    S.gear = S.gear.map((g, i) => go(g, DESK.gearDown ? 1 : 0, dt / (6 + i)));
    LAMPS.set('altalert', 0.85);
    LAMPS.set('seatbelt', 0.75);
    if (DESK.cduDirty) {
      DESK.cduDirty = false;
      DESK.lamps();
      CDU.draw({ title: 'ATC ' + DESK.page, page: '1/3', rows: this.LOG, pad: DESK.pad, note: DESK.note });
    }
  },
};

/* the light of an hour, till the sun of the real place comes (stage 8) */
function lightNow() {
  const d = new Date(),
    h = CFG.hour === null ? d.getHours() + d.getMinutes() / 60 : CFG.hour,
    el = -Math.cos(((h - 0.8) / 24) * TAU) * 52 + 8,
    rel = URLQ.has('rel') ? +URLQ.get('rel') : 122;
  if (LIGHT.set({ el, rel })) dirty = DECK.still = true;
}

/* ---------- the frame ---------- */
function step(dt) {
  T += dt;
  HAND.step(dt);
  DESK.step(dt);
  DEMO.step(dt);
  PANEL.show(DEMO.S, DESK);
  KEYS.update(dt);
  KNOBS.update(dt);
  LAMPS.update(dt);
  dirty = true;
}
/* the hands of the dials move all the time: their shadows are drawn anew as often as this (s) */
const SHADOW = { every: 1 / 15, at: 0 };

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
  const dt = Math.min((ms - lastMs) / 1000, 0.25);
  lastMs = ms;
  if (paused) return;
  const t0 = performance.now();
  for (let t = dt; t > 1e-6; t -= 0.05) step(Math.min(0.05, t));
  lightNow();
  if (CAM.update(dt)) dirty = true;
  if (LIGHT.sun.visible && T - SHADOW.at > SHADOW.every) {
    SHADOW.at = T;
    LIGHT.sun.shadow.needsUpdate = true;
  }
  const t1 = performance.now();
  if (dirty) {
    dirty = false;
    renderFrame();
  }
  PERF.sample(ms, t1 - t0, performance.now() - t1);
  GPU.read(ms);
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
  if (we) for (const k in we) if (PROP[k]) PROP[k](we[k].value);
  SETTINGS.preload();
  try {
    await KIT.fonts();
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
    addEventListener('resize', resize);
    await warm();
    shadersReady = true;
    document.getElementById('splash').classList.add('off');
    // (?noloop: the tests draw their own frames)
    if (!URLQ.has('noloop'))
      renderer.setAnimationLoop(ms => {
        if (!lastMs) lastMs = ms;
        frame(ms);
      });
  } catch (e) {
    console.error('the wallpaper could not start', e);
    document.querySelector('#splash .s').textContent = 'NO WEBGPU / WEBGL 2 — CANNOT RENDER';
  }
}

init();
