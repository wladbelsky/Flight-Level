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
    if (ready) LIGHT.glow();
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
  scene.background = new THREE.Color('#000000');
  camera = new THREE.PerspectiveCamera(CAM.FOV, 16 / 9, 20, 400);
}
const PIPE = { rp: null, scene: null };
function initPipeline() {
  PIPE.scene = THREE.TSL.pass(scene, camera, { samples: CFG.samples });
  PIPE.rp = new THREE.RenderPipeline(renderer);
  let out = PIPE.scene;
  // the glow round lit things: a lamp, a screen by night
  if (!CFG.low && CFG.perf.bloom !== false) out = out.add(THREE.bloom(PIPE.scene, 0.16, 0.5, 0.75));
  PIPE.rp.outputNode = out;
}
/* the only place a frame is drawn (the tests' harness uses it too) */
function renderFrame() {
  PIPE.rp.render();
}
async function warm() {
  await PIPE.scene.compileAsync(renderer);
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
    camera.aspect = w / h;
    const V = PANEL.VIEW,
      high = Math.max(V.H, V.W / camera.aspect);
    this.d = high / 2 / Math.tan((this.FOV / 2) * DEG);
    this.high = high;
    camera.near = this.d - 30;
    camera.far = this.d + 60;
    camera.updateProjectionMatrix();
    this.place();
  },
  place() {
    const y0 = PANEL.VIEW.y;
    camera.position.set(this.x, y0 + this.y, this.d);
    camera.lookAt(this.x * 0.12, y0 + this.y * 0.12, 0);
  },
  update(dt) {
    const on = CFG.parallax ? 1 : 0,
      k = 1 - Math.exp(-dt * 3.2),
      gx = this.px * this.LEAN[0] * on,
      gy = this.py * this.LEAN[1] * on;
    if (Math.abs(gx - this.x) + Math.abs(gy - this.y) < 0.002) return false;
    this.x += (gx - this.x) * k;
    this.y += (gy - this.y) * k;
    this.place();
    return true;
  },
  /* a place of the page → the panel's plane z */
  ray: new THREE.Raycaster(),
  at(cx, cy, z = 0) {
    const w = innerWidth,
      h = innerHeight;
    this.ray.setFromCamera(new THREE.Vector2((cx / w) * 2 - 1, 1 - (cy / h) * 2), camera);
    const o = this.ray.ray.origin,
      d = this.ray.ray.direction,
      t = (z - o.z) / d.z;
    return [o.x + d.x * t, o.y + d.y * t];
  },
};
function resize() {
  const de = document.documentElement,
    w = de.clientWidth || innerWidth,
    h = de.clientHeight || innerHeight;
  // a window of no size: the last good one is kept
  if (!(w > 0 && h > 0)) return;
  renderer.setSize(w, h, false);
  CAM.resize(w, h);
  dirty = true;
}

/* ---------- the pointer ---------- */
const HAND = {
  down: null,
  init() {
    const el = document.getElementById('c');
    addEventListener('pointermove', e => {
      CAM.px = clamp((e.clientX / innerWidth) * 2 - 1, -1, 1);
      CAM.py = clamp(1 - (e.clientY / innerHeight) * 2, -1, 1);
      el.style.cursor = this.find(e) ? 'pointer' : 'default';
    });
    el.addEventListener('pointerdown', e => {
      const h = this.find(e);
      if (!h) return;
      this.down = h;
      if (h.key) h.key.goal = 1;
      if (h.knob) {
        const [x] = CAM.at(e.clientX, e.clientY, 1);
        DEMO.turn(h.id, x < h.x ? -1 : 1);
      }
      if (h.key) DEMO.press(h.id);
    });
    const up = () => {
      if (this.down && this.down.key) this.down.key.goal = 0;
      this.down = null;
    };
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
  },
  // (what stands nearer the pilot is found on its own plane)
  find(e) {
    for (const z of [2.4, 1]) {
      const h = PANEL.at(...CAM.at(e.clientX, e.clientY, z));
      if (h && z > 2 === h.y > 8) return h;
    }
    return null;
  },
};

/* ---------- stage 1: the instruments shown at work, nothing flown yet ---------- */
const DEMO = {
  alt: 11640,
  hdg: 274,
  spd: 280,
  sel: 35000,
  pad: '',
  on: { lnav: 1, vnav: 1, cmd: 1, autothr: 1 },
  drawn: '',
  step(dt) {
    this.alt += dt * 28;
    const t = T,
      roll = 14 * Math.sin(t * 0.13) + 1.2 * Math.sin(t * 0.7),
      pitch = 5 + 2.4 * Math.sin(t * 0.19) + 0.3 * Math.sin(t * 1.1);
    PANEL.alt.set({ alt: this.alt, qnh: 1013.25 });
    PANEL.adi.set({
      roll,
      pitch,
      fdRoll: 9 * Math.sin(t * 0.13 + 0.4) - roll * 0.6,
      fdPitch: 2.2 * Math.sin(t * 0.19 + 0.5),
      gs: 1.2 * Math.sin(t * 0.11),
      loc: 0.9 * Math.cos(t * 0.09),
    });
    const o = PANEL.out;
    o.spd(this.spd);
    o.hdg(String(this.hdg).padStart(3, '0'));
    o.alt(this.sel);
    for (const k in this.on) PANEL.LAMPS.set(k, this.on[k] ? 1 : 0);
    for (const k of ['gearN', 'gearL', 'gearR']) PANEL.LAMPS.set(k, 0.9);
    PANEL.LAMPS.set('altn', 0.85);
    PANEL.LAMPS.set('exec', this.pad ? 0.8 : 0);
    if (this.drawn !== this.pad + '|') this.screen();
  },
  turn(id, d) {
    if (id === 'hdg') this.hdg = wrap(this.hdg - 1 + d, 360) + 1;
    if (id === 'spd') this.spd = clamp(this.spd + d, 100, 340);
    if (id === 'alt') this.sel = clamp(this.sel + 100 * d, 1000, 41000);
    PANEL.out[id + 'Knob'].rotation.z -= d * 0.26;
    LIGHT.sun.shadow.needsUpdate = true;
  },
  press(id) {
    if (id in PANEL.LAMPS.byId && id !== 'EXEC') this.on[id] = this.on[id] ? 0 : 1;
    const m = /^k(.+)$/.exec(id);
    if (!m) return;
    if (m[1] === 'CLR' || m[1] === 'DEL') this.pad = m[1] === 'CLR' ? this.pad.slice(0, -1) : '';
    else if (this.pad.length < 22) this.pad += m[1] === 'SP' ? ' ' : m[1];
  },
  screen() {
    this.drawn = this.pad + '|';
    const { cv, g, tex } = PANEL.out.cdu,
      W = cv.width,
      H = cv.height,
      G = '#5dff8b',
      C = '#8fe9ff',
      A = '#ffc14d',
      line = (s, y, col = G, x = 40, size = 40, al = 'left') => {
        g.font = `400 ${size}px "B612 Mono"`;
        g.textAlign = al;
        g.fillStyle = col;
        g.fillText(s, x, y);
      };
    g.fillStyle = '#04110a';
    g.fillRect(0, 0, W, H);
    g.textBaseline = 'alphabetic';
    line('ATC LOG', 62, '#ffffff', W / 2, 46, 'center');
    line('1/3', 62, G, W - 40, 32, 'right');
    [
      ['1402 ALMATY TWR 119.4', C],
      ['WIND 230/08 RWY 23R', G],
      ['CLEARED FOR TAKE-OFF', G],
      ['1404 ALMATY APP 131.6', C],
      ['CLIMB FL 350', G],
      ['DIRECT TO ALM', G],
      ['1409 CLIMB FL350, DCT ALM', A],
    ].forEach(([s, c], i) => line(s, 138 + i * 66, c));
    g.fillStyle = '#1d6b39';
    g.fillRect(40, H - 124, W - 80, 3);
    line('TO', H - 48, '#ffffff', 40, 40);
    line(this.pad || '----', H - 48, this.pad ? '#ffffff' : '#2f9d58', 130, 50);
    tex.needsUpdate = true;
    dirty = true;
  },
};

/* the light of an hour, till the sun of the real place comes (stage 8) */
function lightNow() {
  const d = new Date(),
    h = CFG.hour === null ? d.getHours() + d.getMinutes() / 60 : CFG.hour,
    el = -Math.cos(((h - 0.8) / 24) * TAU) * 52 + 8,
    rel = URLQ.has('rel') ? +URLQ.get('rel') : 122;
  if (LIGHT.set({ el, rel })) dirty = true;
}

/* ---------- the frame ---------- */
function step(dt) {
  T += dt;
  DEMO.step(dt);
  dirty = true;
  if (PANEL.KEYS.update(dt)) LIGHT.sun.shadow.needsUpdate = true;
  PANEL.LAMPS.update(dt);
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
   perfFlags({ bloom: false }) to measure without it, perfFlags({}) back to normal. ---- */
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
  const r = { frame: [], sim: [], draw: [], calls: [], tris: [], gpu: [], last: 0 };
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
    scene.add(PANEL.build());
    LIGHT.init(scene);
    lightNow();
    resize();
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
