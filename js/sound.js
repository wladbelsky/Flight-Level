'use strict';
/* What is heard in the cockpit. **A browser only** (`allowed`): in Wallpaper Engine a desktop that hums is not asked for;
   `?sound=1|0` is an order. Two things together: under everything lies the inside of real airliners, some loops of it, and real
   metal that creaks (js/data/cabin.js, asked for only when it is to be heard; `beds` says how much of each); over it all that must follow the
   hands is made here out of noise and a few tones. Without that file it is all made here.
   **Every sound has its cause on the panel** and follows what the hands show (`S`):
   - what goes on (`follow`): each engine by its N1 (a rumble, the shaft's buzz, the fan's whine; the two never quite
     alike, so they beat), the air by the airspeed, louder with the gear and the flaps out, the fans behind the panel, the
     wheels on the ground, rain, a rattle in rough air, the motors of gear and flaps while these move;
   - what the airframe says (`frame`; the user, 2026-12-24): it creaks as the cabin's pressure and the load on the wings change,
     in the climb, the descent, a turn, with the flaps; in rough air it takes blows, and what is loose in the cabin rattles;
   - what happens (`watch`): it compares the panel with a moment ago: a leg locks, the wheels touch, a lamp comes on;
   - what a hand does: `key`, `knob`, `lever`, called from js/main.js (HAND).
   A browser lets a page sound only after a click: till then there is no audio context at all. A hidden page is silent.
   `open(ctx)` builds it all on any context, an offline one as well: so the tests and the sound sheet hear it. */
const SOUND = {
  DEF: { on: true, hum: 55, deck: 65, voice: true, talk: true }, // engines and air; clicks and signals: %; the heights called out; the controllers speak
  set: {},
  ctx: null,
  was: null, // the panel a moment ago; null: only looked at, nothing sounds
  deaf: false, // time nobody was there is flown on: nothing of it is heard
  get allowed() {
    if (URLQ.has('sound')) return URLQ.get('sound') !== '0';
    return !CFG.we && !navigator.webdriver;
  },
  get live() {
    return !!this.ctx && this.set.on && !this.deaf;
  },

  init() {
    const o = STORE.get('sound') || {};
    for (const k in this.DEF) this.set[k] = typeof o[k] === typeof this.DEF[k] ? o[k] : this.DEF[k];
    for (const k of ['hum', 'deck']) this.set[k] = clamp(this.set[k], 0, 100);
    if (!this.allowed) return;
    // (a touch counts as a click only when the finger is lifted)
    for (const e of ['pointerdown', 'pointerup', 'keydown'])
      addEventListener(e, () => this.unlock(), { passive: true, capture: true });
    document.addEventListener('visibilitychange', () => this.wake());
  },
  change(k, v) {
    this.set[k] = v;
    STORE.set('sound', this.set);
    if (this.ctx) this.volume();
    if (!this.set.on || !this.set.voice || (k === 'talk' && !v)) this.hush();
    this.wake();
  },
  unlock() {
    const A = window.AudioContext || window.webkitAudioContext;
    if (!this.set.on || !A) return;
    if (!this.ctx) {
      this.open(new A({ latencyHint: 'interactive' }));
      this.load();
    }
    this.wake();
  },
  wake() {
    const c = this.ctx;
    if (!c || !c.suspend || c instanceof OfflineAudioContext) return;
    const go = this.set.on && !document.hidden;
    if (go !== (c.state === 'running')) (go ? c.resume() : c.suspend()).catch(() => {});
    if (!go) {
      this.was = null;
      this.hush();
    }
  },
  /* the recording: a script, since a page opened from the disk may load nothing else */
  load() {
    if (this.asked) return;
    this.asked = true;
    this.fetch('cabin', () => this.records());
    this.fetch('calls', () => this.calls());
    this.fetch('voices', () => this.voices());
  },
  fetch(f, done, fail = null) {
    const s = document.createElement('script');
    s.src = `js/data/${f}.js?v=${WATCH.V}`;
    s.onload = () => this.ctx && done && done();
    s.onerror = fail;
    document.head.append(s);
  },
  /* the loops, each going on for ever, how loud: `beds` */
  records() {
    if (typeof DATA_CABIN === 'undefined' || this.V.rec) return;
    const { rate, loops } = DATA_CABIN,
      rec = {};
    for (const k in loops) {
      const ch = loops[k].map(o => this.unpack(...o)),
        b = this.ctx.createBuffer(2, ch[0].length, rate),
        s = this.ctx.createBufferSource(),
        g = this.pan(0);
      ch.forEach((d, i) => b.copyToChannel(d, i));
      s.buffer = b;
      s.loop = true;
      // (the fuel runs outside, under the floor)
      (k === 'fuel' ? s.connect(this.filter('lowpass', 1300)) : s).connect(g);
      s.start(0, Math.random() * b.duration);
      rec[k] = { g: g.gain, f: s.playbackRate };
    }
    this.V.rec = rec;
    const piece = o => {
      const d = this.unpack(...o),
        b = this.ctx.createBuffer(1, d.length, DATA_CABIN.creakRate);
      b.copyToChannel(d, 0);
      return b;
    };
    this.V.creaks = DATA_CABIN.creaks.map(piece);
    this.V.cutoff = piece(DATA_CABIN.cutoff);
  },
  /* IMA ADPCM as tools/cabin.spec.js packs it, from the state p, q → samples */
  unpack(b64, p = 0, q = 0) {
    const u = atob(b64),
      out = new Float32Array(u.length * 2),
      STEP = Array.from({ length: 89 }, (_, i) => Math.min(32767, Math.floor(7 * Math.pow(1.1, i)))),
      TURN = [-1, -1, -1, -1, 2, 4, 6, 8];
    for (let i = 0; i < out.length; i++) {
      const c = (u.charCodeAt(i >> 1) >> (i & 1 ? 4 : 0)) & 15,
        m = (STEP[q] * (2 * (c & 7) + 1)) >> 3;
      p = clamp(p + (c & 8 ? -m : m), -32768, 32767);
      q = clamp(q + TURN[c & 7], 0, 88);
      out[i] = p / 32768;
    }
    return out;
  },

  /* ---------- how it is built ---------- */
  open(ctx) {
    this.ctx = ctx;
    this.was = null;
    this.V = {};
    this.last = new Map();
    const lim = ctx.createDynamicsCompressor();
    // (held under full scale, never cut off at it)
    lim.threshold.value = -8;
    lim.knee.value = 6;
    lim.ratio.value = 12;
    lim.attack.value = 0.004;
    lim.release.value = 0.2;
    lim.connect(ctx.destination);
    for (const b of ['hum', 'deck']) {
      this[b] = ctx.createGain();
      this[b].connect(lim);
    }
    this.volume(true);
    this.N = { white: this.noise('white'), pink: this.noise('pink'), brown: this.noise('brown') };
    const V = this.V;
    // (the engines hang to the left and to the right)
    V.eng = [-0.45, 0.45].map((p, i) => ({
      rumble: this.bed('brown', { type: 'lowpass', f: 80, pan: p, at: i * 1.7 }),
      buzz: this.tone([0, 1, 0.55, 0.4, 0.22, 0.14, 0.08], { cut: 420, pan: p }),
      whine: this.tone([0, 1, 0, 0.18], { pan: p }),
    }));
    V.air = this.bed('pink', { type: 'lowpass', f: 900, low: 110 });
    V.legs = this.bed('brown', { type: 'bandpass', f: 115, q: 0.8, at: 2.2 });
    V.fans = this.bed('pink', { type: 'bandpass', f: 330, q: 0.7, at: 1.1 });
    V.mains = this.tone([0, 1, 0, 0.3], { f: 400 });
    V.road = this.bed('brown', { type: 'lowpass', f: 90, at: 0.6 });
    V.rain = this.bed('white', { type: 'lowpass', f: 6500, low: 1800 });
    V.rattle = this.bed('pink', { type: 'bandpass', f: 1150, q: 2.5, at: 3 });
    // the wheels (the user, 2026-12-24, let them down and heard nothing): the pump under load, the oil through its valves, and the air
    // that roars in the well of the nose wheel, right under the cockpit, while its doors stand open
    V.pump = this.tone([0, 1, 0.75, 0.6, 0.5, 0.35, 0.3, 0.2, 0.12], { cut: 1700, f: 120, pan: 0.1 });
    V.oil = this.bed('pink', { type: 'bandpass', f: 1250, q: 1.1, pan: 0.15, at: 1.3 });
    V.well = this.bed('pink', { type: 'bandpass', f: 430, q: 0.6, at: 0.4 });
    // the tanks being filled (the user, 2026-12-24): the lorry's pump, felt through the wing; the fuel in the pipes, its gurgle
    V.lorry = this.tone([0, 1, 0.7, 0.2, 0.35, 0.1, 0.12], { cut: 360, f: 49, pan: 0.5 });
    V.flow = this.bed('pink', { type: 'bandpass', f: 520, q: 0.9, pan: 0.45, at: 3.7 });
    V.gurgle = this.bed('brown', { type: 'bandpass', f: 190, q: 2.2, pan: 0.35, at: 1.9 });
    V.hiss = this.bed('white', { type: 'bandpass', f: 1900, q: 0.8, at: 2.6 });
    V.flaps = this.tone([0, 1, 0.3, 0.3], { cut: 900, f: 235, pan: 0.2 });
  },
  volume(now) {
    for (const b of ['hum', 'deck']) {
      const v = this.set.on ? Math.pow(this.set[b] / 100, 1.7) * 1.6 : 0;
      if (now) this[b].gain.value = v;
      else this[b].gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
    }
  },
  /* five seconds of noise whose end runs into its beginning */
  noise(kind) {
    const c = this.ctx,
      R = c.sampleRate,
      n = R * 5,
      x = Math.round(R * 0.2),
      b = c.createBuffer(1, n, R),
      d = b.getChannelData(0),
      rnd = seeded({ white: 11, pink: 12, brown: 13 }[kind]),
      raw = new Float32Array(n + x);
    let p0 = 0,
      p1 = 0,
      p2 = 0,
      br = 0;
    for (let i = 0; i < n + x; i++) {
      const w = rnd() * 2 - 1;
      if (kind === 'white') raw[i] = w * 0.5;
      else if (kind === 'pink') {
        p0 = 0.99765 * p0 + w * 0.099046;
        p1 = 0.963 * p1 + w * 0.2965164;
        p2 = 0.57 * p2 + w * 1.0526913;
        raw[i] = (p0 + p1 + p2 + w * 0.1848) * 0.14;
      } else {
        br = br * 0.996 + w * 0.09;
        raw[i] = br * 0.6;
      }
    }
    for (let i = 0; i < n; i++) {
      const k = i < x ? i / x : 1;
      d[i] = raw[i] * Math.sqrt(k) + (i < x ? raw[n + i] * Math.sqrt(1 - k) : 0);
    }
    return b;
  },
  pan(p) {
    const g = this.ctx.createGain();
    g.gain.value = 0;
    if (p) {
      const s = this.ctx.createStereoPanner();
      s.pan.value = p;
      g.connect(s).connect(this.hum);
    } else g.connect(this.hum);
    return g;
  },
  filter(type, f, q = 0.7) {
    const o = this.ctx.createBiquadFilter();
    o.type = type;
    o.frequency.value = f;
    o.Q.value = q;
    return o;
  },
  /* noise that goes on: → { g, f }: how loud, the filter's frequency */
  bed(kind, { type, f, q, low, pan = 0, at = 0 }) {
    const s = this.ctx.createBufferSource(),
      flt = this.filter(type, f, q),
      g = this.pan(pan);
    s.buffer = this.N[kind];
    s.loop = true;
    let end = s.connect(flt);
    if (low) end = end.connect(this.filter('highpass', low));
    end.connect(g);
    s.start(0, at);
    return { g: g.gain, f: flt.frequency };
  },
  /* a tone that goes on, of so many harmonics */
  tone(harm, { f = 100, cut = 0, pan = 0 } = {}) {
    const o = this.ctx.createOscillator(),
      g = this.pan(pan);
    o.setPeriodicWave(this.ctx.createPeriodicWave(new Float32Array(harm.length), Float32Array.from(harm)));
    o.frequency.value = f;
    (cut ? o.connect(this.filter('lowpass', cut)) : o).connect(g);
    o.start();
    return { g: g.gain, f: o.frequency };
  },
  /* a value of a sound that goes on, taken to softly; left alone while it stays where it is */
  to(p, v, ease = 0.08) {
    const l = this.last.get(p);
    if (l !== undefined && Math.abs(l - v) <= Math.abs(l) * 0.004 + 1e-5) return;
    this.last.set(p, v);
    p.setTargetAtTime(v, this.ctx.currentTime, ease);
  },

  /* ---------- each frame ---------- */
  tick(S, dt) {
    if (!this.live) return;
    this.follow(S, dt);
    this.watch(S, dt);
    this.frame(S, dt);
  },
  flap: 0,
  legs: 0,
  turns: { flaps: 0, pump: 0 },
  follow(S, dt) {
    const V = this.V,
      ground = S.ra === 0,
      // (thin air carries less of the engines)
      thin = lerp(1, 0.5, clamp(S.alt / 38000, 0, 1)),
      q = Math.pow(clamp(S.ias, 0, 380) / 280, 2),
      gear = (S.gear[0] + S.gear[1] + S.gear[2]) / 3,
      // (with the recording under it what is made here steps back: it only leads)
      [own, wind] = this.beds(S, q, gear) ? [0.5, 0.35] : [1, 1];
    V.eng.forEach((e, i) => {
      const n = clamp(S.n1[i] / 100, 0, 1.1),
        on = smoothstep(0.01, 0.16, n),
        shaft = 55 * n + 3 * on;
      this.to(e.rumble.g, own * on * thin * (0.05 + 0.62 * Math.pow(n, 2.3)));
      this.to(e.rumble.f, 75 + 460 * n * n);
      this.to(e.buzz.g, lerp(1, own, 0.6) * on * thin * 0.075 * (0.25 + n * n));
      this.to(e.buzz.f, Math.max(4, shaft));
      this.to(e.whine.g, on * thin * 0.011 * (1.15 - 0.6 * n));
      this.to(e.whine.f, Math.max(60, shaft * 21));
    });
    this.to(V.air.g, wind * 0.21 * q);
    this.to(V.air.f, 420 + 5.5 * S.ias);
    this.to(V.legs.g, ground ? 0 : lerp(1, wind, 0.6) * 0.75 * q * (gear + 0.35 * clamp(S.flap / 30, 0, 1)));
    this.to(V.fans.g, 0.05);
    this.to(V.mains.g, 0.0016);
    this.to(V.road.g, ground ? 0.3 * Math.pow(clamp(S.gs / 130, 0, 1.2), 0.8) : 0, ground ? 0.08 : 0.02);
    this.to(V.road.f, 60 + 1.6 * S.gs);
    this.to(V.rain.g, 0.055 * Math.pow(clamp(S.wet || 0, 0, 1), 0.7) * (0.45 + Math.min(1, S.ias / 160)), 0.6);
    // (what is loose in the cabin: the real thing where there is a recording)
    const loose = ground ? 0 : SHAKE.k * (0.55 + 0.45 * Math.sin(T * 5.3) * Math.sin(T * 1.9));
    this.to(V.rattle.g, V.rec ? 0 : 0.09 * loose, 0.05);
    if (V.rec) this.to(V.rec.rattle.g, 0.75 * loose, 0.08);
    // the motors: while something moves, and a moment longer
    const moves = (k, on) => (this.turns[k] = on ? 0.25 : Math.max(0, this.turns[k] - dt)) > 0;
    this.to(V.flaps.g, moves('flaps', Math.abs(S.flap - this.flap) > 1e-4) ? 0.02 : 0, 0.09);
    const legs = moves('pump', Math.abs(gear - this.legs) > 1e-5);
    // (it labours: the pitch climbs, then sags a little with every leg)
    this.to(V.pump.g, legs ? 0.1 : 0, legs ? 0.25 : 0.5);
    this.to(V.pump.f, legs ? 196 + 7 * Math.sin(T * 2.3) + 4 * Math.sin(T * 5.9) : 105, legs ? 0.5 : 0.8);
    this.to(V.oil.g, legs ? 0.055 : 0, 0.2);
    this.to(V.well.g, ground ? 0 : q * (legs ? 0.42 : 0.13 * gear), 0.7);
    this.fuelling(dt);
    this.flap = S.flap;
    this.legs = gear;
  },
  /* The airframe. How likely it creaks: `strain`, creaks a second. A blow in rough air comes where the shown height is jerked, so
     that it is felt when it is seen; one hard enough shakes the cabin loose for a moment */
  rest: 3, // s till it may creak again
  blowT: 0,
  lastVs: 0,
  strain(S) {
    if (S.ra === 0) return S.phase === 'TAKEOFF' || S.phase === 'ROLLOUT' ? 0.12 : S.gs > 4 ? 0.03 : 0;
    // (the skin stretches as the air outside thins: most of it in the first twenty thousand feet of a climb)
    const press =
        Math.min(1, Math.abs(S.vs) / 2400) * (S.vs > 0 ? 0.22 : 0.13) * lerp(1, 0.45, clamp(S.alt / 38000, 0, 1)),
      bank = 0.1 * smoothstep(8, 25, Math.abs(S.roll)),
      motors = this.turns.flaps > 0 || this.turns.pump > 0 ? 0.1 : 0;
    return 0.008 + press + bank + motors + 0.35 * SHAKE.k;
  },
  frame(S, dt) {
    this.rest -= dt;
    if (this.rest < 0 && Math.random() < this.strain(S) * dt) {
      this.creak(0.5 + 0.5 * Math.random());
      this.rest = 2 + 4 * Math.random();
    }
    // blows: how sharply the vertical speed changes, as the hand shows it
    const jerk = Math.abs(S.vs - this.lastVs) / Math.max(dt, 0.01);
    this.lastVs = S.vs;
    this.blowT -= dt;
    if (
      S.ra > 0 &&
      SHAKE.k > 0.12 &&
      this.blowT < 0 &&
      Math.random() < dt * (0.25 + 2.2 * SHAKE.k) * clamp(jerk / 900, 0.2, 1.6)
    ) {
      this.blow(clamp(SHAKE.k * (0.55 + 0.75 * Math.random()), 0.1, 0.55));
      this.blowT = 0.25 + 0.5 * Math.random();
    }
  },
  /* The tanks being filled, on the stand: `full` 0 … 1 how far it runs. The pump comes up to speed as the hose is on, the pipes
     sing higher as the tanks fill, and it runs down before the valve shuts */
  full: 0,
  fuelling(dt) {
    const st = FLY.st,
      V = this.V,
      left = st.phase === 'PARK' && st.load > st.fuel ? (st.load - st.fuel) / (st.pump || 500) : 0,
      want = left > 1.5 ? 1 : 0;
    this.full += clamp(want - this.full, -dt / 1.6, dt / 2.6);
    const k = this.full * this.full * (3 - 2 * this.full),
      done = st.load > 0 ? clamp(st.fuel / st.load, 0, 1) : 0,
      wander = wave(T, 7, 11)[0];
    // (a real flow where there is the recording: a car's, played slower for a pipe as wide as an arm)
    const own = V.rec ? 0.3 : 1;
    if (V.rec) {
      this.to(V.rec.fuel.g, 0.5 * k);
      this.to(V.rec.fuel.f, 0.66 + 0.2 * done + 0.015 * wander, 0.4);
    }
    this.to(V.lorry.g, 0.05 * k);
    this.to(V.lorry.f, 22 + 27 * k + 0.5 * wander);
    this.to(V.flow.g, own * 0.085 * k * (1 + 0.15 * wander));
    this.to(V.flow.f, 380 + 330 * done + 40 * wander, 0.3);
    this.to(V.gurgle.g, own * 0.16 * k * (0.55 + 0.45 * wave(T, 1.7, 12)[0]), 0.12);
  },
  /* how much of each loop: idling, thrust, clean in the air, gear and flaps out; → is there a recording at all */
  beds(S, q, gear) {
    const R = this.V.rec;
    if (!R) return false;
    const n = clamp((S.n1[0] + S.n1[1]) / 200, 0, 1.1),
      runs = smoothstep(0.02, 0.2, n),
      push = smoothstep(0.42, 0.88, n),
      // (the ground is left behind: on the runway already the air is heard)
      air = S.ra > 0 ? smoothstep(0, 2500, S.ra) : 0,
      out = clamp(0.7 * gear + 0.4 * (S.flap / 30), 0, 1),
      w = {
        idle: runs * (1 - push) * (1 - air) * (S.ra > 0 ? 0.4 : 1),
        thrust: push * (1 - 0.75 * air),
        cruise: air * (1 - out),
        dirty: (S.ra > 0 ? 1 : smoothstep(60, 130, S.ias)) * out * (1 - 0.5 * push),
      },
      sum = w.idle + w.thrust + w.cruise + w.dirty || 1,
      // (the loops are all as loud: how loud it is now)
      loud =
        runs * 0.16 + 1.15 * Math.pow(push, 1.3) * lerp(1, 0.35, air) + 0.95 * Math.min(1.2, q) * lerp(0.35, 1, air);
    for (const k in w) this.to(R[k].g, loud * Math.sqrt(w[k] / sum), 0.35);
    this.to(R.idle.f, lerp(0.86, 1.05, smoothstep(0.1, 0.4, n)), 0.3);
    this.to(R.thrust.f, lerp(0.88, 1.03, push), 0.3);
    this.to(R.cruise.f, lerp(0.94, 1.02, clamp(q, 0, 1)), 0.5);
    return true;
  },
  /* the joints of the concrete: every so many metres, while they can be told apart */
  JOINT: 7.5,
  gone: 0,
  watch(S, dt) {
    const lamp = id => !!(LAMPS.byId[id] && LAMPS.byId[id].on > 0),
      now = {
        air: S.ra > 0,
        legs: S.gear.map(g => (g >= 1 ? 1 : g <= 0 ? 0 : 0.5)),
        lever: S.lever,
        belts: lamp('seatbelt'),
        hose: FLY.st.phase === 'PARK' && FLY.st.load > FLY.st.fuel,
        alt: lamp('altalert'),
        bad: S.bad.join(),
        ra: S.ra,
      },
      was = this.was;
    this.was = now;
    // (first looked at, or after a time away: only how it is)
    if (!was) return;
    if (was.air && !now.air) this.touch(FLY.st.land ? -FLY.st.land.fpm : 200);
    this.heights(S, was.ra);
    if (now.air && now.legs.includes(0.5) && !was.legs.includes(0.5)) this.hooks();
    now.legs.forEach(
      (g, i) => g !== was.legs[i] && g !== 0.5 && this.clunk(0.5, [0, -0.5, 0.5][i], g ? [0.34, 0, 0.15][i] : 0)
    );
    if (now.lever !== was.lever) this.lever();
    if (now.belts !== was.belts) this.chime();
    if (now.hose !== was.hose) this.hose(now.hose);
    if (now.alt && !was.alt) this.chord();
    if (now.bad !== was.bad) {
      const had = was.bad.split(','),
        fresh = S.bad.filter(k => !had.includes(k));
      if (fresh.includes('AP')) this.wail();
      else if (fresh.includes('GEAR') || fresh.includes('FLAPS')) this.horn();
      else if (fresh.length) this.beeps();
    }
    if (!now.air && S.gs > 3 && S.gs < 48) {
      this.gone += S.gs * 0.5144 * dt;
      if (this.gone > this.JOINT) {
        this.gone %= this.JOINT;
        const k = 0.05 + 0.1 * (S.gs / 48);
        this.hit({ f: 70, len: 0.07, g: k, out: 'hum' });
        this.hit({ f: 62, len: 0.09, g: k * 1.3, at: Math.min(0.7, 9 / (S.gs * 0.5144)), out: 'hum' });
      }
    }
  },

  /* ---------- single sounds ---------- */
  /* a tone that dies away */
  ping({ f, at = 0, len = 0.5, g = 0.1, type = 'sine', rise = 0.004, hold = 0, to = 0, out = 'deck' }) {
    const c = this.ctx,
      t = c.currentTime + at,
      o = c.createOscillator(),
      v = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (to) o.frequency.linearRampToValueAtTime(to, t + hold + len);
    v.gain.setValueAtTime(0, t);
    v.gain.linearRampToValueAtTime(g, t + rise);
    v.gain.setValueAtTime(g, t + rise + hold);
    v.gain.exponentialRampToValueAtTime(g * 0.001, t + rise + hold + len);
    o.connect(v).connect(this[out]);
    o.start(t);
    o.stop(t + rise + hold + len + 0.02);
  },
  /* a short piece of noise through a filter */
  puff({ f, q = 1, at = 0, len = 0.02, g = 0.1, kind = 'white', type = 'bandpass', hold = 0, pan = 0, out = 'deck' }) {
    const c = this.ctx,
      t = c.currentTime + at,
      s = c.createBufferSource(),
      v = c.createGain(),
      p = c.createStereoPanner();
    s.buffer = this.N[kind];
    v.gain.setValueAtTime(0, t);
    v.gain.linearRampToValueAtTime(g, t + 0.0015);
    v.gain.setValueAtTime(g, t + 0.0015 + hold);
    v.gain.exponentialRampToValueAtTime(g * 0.001, t + 0.0015 + hold + len);
    p.pan.value = pan;
    s.connect(this.filter(type, f, q))
      .connect(v)
      .connect(p)
      .connect(this[out]);
    s.start(t, Math.random() * 3);
    s.stop(t + hold + len + 0.03);
  },
  /* something heavy: a low tone that falls */
  hit({ f, at = 0, len = 0.2, g = 0.3, out = 'deck' }) {
    this.ping({ f, to: f * 0.55, at, len, g, rise: 0.003, out });
  },
  key(down = true) {
    if (!this.live) return;
    const k = down ? 1 : 0.45;
    this.puff({ f: 2600 + 500 * Math.random(), q: 1.4, len: 0.018, g: 0.8 * k });
    this.puff({ f: 5200, q: 0.8, len: 0.006, g: 0.4 * k });
    this.hit({ f: down ? 210 : 260, len: 0.035, g: 0.2 * k });
  },
  turned: -1,
  knob() {
    // (held, a knob runs: no more of its clicks than an ear takes)
    if (!this.live || this.ctx.currentTime - this.turned < 0.035) return;
    this.turned = this.ctx.currentTime;
    this.puff({ f: 3700 + 400 * Math.random(), q: 2.2, len: 0.01, g: 0.8 });
    this.puff({ f: 900, q: 1.5, len: 0.012, g: 0.3 });
  },
  lever() {
    this.puff({ f: 1100, q: 1, len: 0.05, g: 0.3 });
    this.hit({ f: 130, len: 0.12, g: 0.22 });
    this.puff({ f: 1700, q: 1.2, at: 0.13, len: 0.03, g: 0.22 });
  },
  /* the hooks let go and the doors swing out */
  hooks() {
    this.clunk(0.55, 0, 0.35);
    this.puff({ f: 900, q: 0.9, len: 0.06, g: 0.35, at: 0.35 });
    this.clunk(0.4, -0.3, 0.8);
    this.clunk(0.4, 0.3, 0.95);
  },
  clunk(k, pan = 0, at = 0) {
    this.puff({ f: 240, q: 0.8, len: 0.14, g: 0.9 * k, at, kind: 'brown', pan, out: 'hum' });
    this.hit({ f: 78, at, len: 0.24, g: 0.45 * k, out: 'hum' });
  },
  /* Metal under load: real ones (a submarine's hull, a bunker's door), played slower than they were,
     the slower the larger what creaks, with the cabin's echo (`tube`). What was synthesised here before was a toy's squeak
     to the user, then mere noise: without the recording only the skin knocks */
  crept: -1,
  creak(k = 1, which = -1) {
    if (!this.live) return;
    const L = this.V.creaks;
    if (!L || (which < 0 && Math.random() < 0.3)) return this.pop(k);
    let i = which;
    // (never the same twice running)
    while (i < 0 || (which < 0 && i === this.crept)) i = Math.floor(Math.random() * L.length);
    this.crept = i;
    const c = this.ctx,
      s = c.createBufferSource(),
      v = c.createGain(),
      out = c.createStereoPanner();
    s.buffer = L[i];
    s.playbackRate.value = which < 0 ? 0.6 + 0.28 * Math.random() : 0.74;
    v.gain.value = 0.62 * k;
    out.pan.value = which < 0 ? Math.random() * 1.2 - 0.6 : 0;
    s.connect(this.filter('lowpass', 1500, 0.5))
      .connect(v)
      .connect(out);
    out.connect(this.hum);
    out.connect(this.tube());
    s.start();
  },
  pop(k) {
    const pan = Math.random() * 1.2 - 0.6;
    for (const out of ['hum', 'far']) {
      this.tube();
      this.hit({ f: 95 + 45 * Math.random(), len: 0.16, g: 0.3 * k, out });
      this.puff({ f: 260 + 160 * Math.random(), q: 1.6, len: 0.05, g: 0.8 * k, kind: 'pink', pan, out });
    }
  },
  /* the cabin as a room: long, padded, dull */
  tube() {
    if (this.far && this.far.context === this.ctx) return this.far;
    const c = this.ctx,
      R = c.sampleRate,
      n = Math.round(R * 1.1),
      b = c.createBuffer(2, n, R);
    for (let e = 0; e < 2; e++) {
      const d = b.getChannelData(e),
        rnd = seeded(31 + e);
      let v = 0;
      for (let i = 0; i < n; i++) {
        // (the later, the duller)
        const a = 0.12 * Math.exp((-3 * i) / n) + 0.015;
        v += a * (rnd() * 2 - 1 - v);
        d[i] = v * Math.exp((-6.5 * i) / n) * Math.min(1, i / (R * 0.012));
      }
    }
    const conv = c.createConvolver(),
      wet = c.createGain();
    this.far = c.createGain();
    conv.buffer = b;
    wet.gain.value = 0.55;
    this.far.connect(conv).connect(wet).connect(this.hum);
    return this.far;
  },
  /* a blow of rough air: the floor falls away and comes back; the harder, the more of the cabin answers */
  blow(k) {
    if (!this.live) return;
    const pan = Math.random() - 0.5;
    this.hit({ f: 52 + 14 * Math.random(), len: 0.22 + 0.2 * k, g: 0.85 * k, out: 'hum' });
    this.puff({ f: 150, q: 0.6, len: 0.2 + 0.15 * k, g: 1.5 * k, kind: 'brown', pan, out: 'hum' });
    // (lockers, trays, a door: a few short knocks after it)
    for (let i = Math.floor(1 + 5 * k * Math.random()); i--;)
      this.puff({
        f: 700 + 1700 * Math.random(),
        q: 3,
        at: 0.03 + 0.2 * Math.random(),
        len: 0.03,
        g: 0.5 * k * Math.random(),
        pan: Math.random() * 1.6 - 0.8,
        out: 'hum',
      });
    // (one creak at a time: two and a blow together were far too loud, the user)
    if (k > 0.35 && this.rest < 0 && Math.random() < 0.6) {
      this.creak(0.6 + 0.4 * k);
      this.rest = 2 + 3 * Math.random();
    }
  },
  /* the hose's coupling goes on and locks, the valve opens; or the valve shuts and it comes off */
  hose(on) {
    const at = on ? [0, 0.42, 1.1] : [0, 1.3, 1.75];
    if (!on && this.V.cutoff) {
      const s = this.ctx.createBufferSource(),
        v = this.ctx.createGain();
      s.buffer = this.V.cutoff;
      s.playbackRate.value = 0.75;
      v.gain.value = 0.4;
      s.connect(this.filter('lowpass', 1800)).connect(v).connect(this.hum);
      s.start();
    }
    at.forEach((t, i) => {
      const valve = i === (on ? 2 : 0);
      this.hit({ f: valve ? 92 : 128, at: t, len: valve ? 0.3 : 0.13, g: valve ? 0.4 : 0.26, out: 'hum' });
      this.puff({ f: valve ? 300 : 1250, q: 1.4, at: t, len: 0.06, g: 0.5, kind: 'pink', pan: 0.5, out: 'hum' });
    });
  },
  /* the wheels touch: the main ones, a moment after each other, then the nose's; harder the faster it sank, ft/min */
  touch(fpm) {
    const k = clamp(fpm / 420, 0.22, 1.1);
    [0, 0.09].forEach((at, i) => {
      this.hit({ f: 64, at, len: 0.34, g: 0.75 * k, out: 'hum' });
      this.puff({ f: 180, q: 0.6, at, len: 0.3, g: 1.3 * k, kind: 'brown', pan: i ? 0.4 : -0.4, out: 'hum' });
      // (the tyres come up to speed)
      this.puff({ f: 1500, q: 3, at: at + 0.01, len: 0.16, g: 0.1 * k, pan: i ? 0.4 : -0.4, out: 'hum' });
    });
    this.hit({ f: 84, at: 2.6, len: 0.22, g: 0.4 * k, out: 'hum' });
  },
  /* the signs come on or go out: high, low */
  chime() {
    this.ping({ f: 622, len: 1.3, g: 0.13 });
    this.ping({ f: 494, at: 0.42, len: 1.7, g: 0.13 });
  },
  /* the height that was set comes near */
  chord() {
    for (const f of [523, 659, 784]) this.ping({ f, len: 0.35, hold: 0.75, g: 0.055, rise: 0.02 });
  },
  /* the time that was chosen is over (a flight as a timer) */
  ring() {
    if (!this.live) return;
    for (let i = 0; i < 3; i++)
      for (const [f, at] of [
        [784, 0],
        [1046, 0.18],
        [1318, 0.36],
      ])
        this.ping({ f, at: 1.2 + i * 1.3 + at, len: 0.9, g: 0.09 });
  },
  beeps() {
    for (let i = 0; i < 4; i++) this.ping({ f: 880, at: i * 0.24, hold: 0.09, len: 0.04, g: 0.07, type: 'triangle' });
  },
  /* the autopilot has let go */
  wail() {
    for (let i = 0; i < 4; i++)
      this.ping({ f: 980, to: 560, at: i * 0.5, hold: 0.36, len: 0.06, g: 0.06, type: 'triangle' });
  },
  horn() {
    for (const f of [277, 349]) this.ping({ f, hold: 1.1, len: 0.08, g: 0.05, type: 'sawtooth', rise: 0.02 });
  },
  /* what was typed will not do */
  no() {
    if (!this.live) return;
    for (const at of [0, 0.15]) this.ping({ f: 196, at, hold: 0.07, len: 0.04, g: 0.09, type: 'triangle' });
  },
  /* somebody presses the button of a radio: the controller, or we */
  said: -1,
  radio(who) {
    // (the others are heard as well, fainter)
    const far = who === 'oth' || who === 'otr' ? 0.4 : 1;
    if (who === 'oth') who = 'atc';
    if (who === 'otr') who = 'us';
    if (!this.live || (who !== 'atc' && who !== 'us')) return;
    // (one after another, when several lines come at once)
    const now = this.ctx.currentTime,
      at = Math.max(now, this.said + 0.55) - now;
    if (at > 3) return;
    this.said = now + at;
    if (who === 'atc') {
      this.puff({ f: 1900, q: 0.9, at, hold: 0.09, len: 0.05, g: far * 0.24 });
      this.puff({ f: 1700, q: 1.2, at: at + 0.3, len: 0.045, g: far * 0.3 });
    } else this.puff({ f: 1300, q: 2, at, len: 0.02, g: far * 0.5 });
  },
  /* ---------- the voice ---------- */
  /* The heights over the ground called out on the way in, by a voice that is nobody's (js/data/calls.js, chosen by the user on 2026-12-24;
     the browser's own were tried before, and a telephone has none) through the small loudspeaker over the panel */
  CALL: {
    1000: 'one thousand',
    500: 'five hundred',
    100: 'one hundred',
    50: 'fifty',
    40: 'forty',
    30: 'thirty',
    20: 'twenty',
    10: 'ten',
  },
  called: new Set(),
  heights(S, was) {
    if (S.ra === 0 || S.ra > 1500 || S.phase === 'CLIMB') this.called.clear();
    if (S.phase !== 'APPROACH' && S.phase !== 'FLARE') return;
    // (the lowest of those just passed: in a quick descent two may lie in one frame; none twice, the height is shaken)
    let h = 0;
    for (const k in this.CALL)
      if (was > +k && S.ra <= +k && !this.called.has(k)) {
        this.called.add(k);
        if (!h || +k < h) h = +k;
      }
    if (h) this.speak(this.CALL[h]);
  },
  calls() {
    if (typeof DATA_CALLS === 'undefined' || this.V.calls) return;
    this.V.calls = {};
    for (const k in DATA_CALLS.calls) {
      const d = this.unpack(DATA_CALLS.calls[k]),
        b = (this.V.calls[k] = this.ctx.createBuffer(1, d.length, DATA_CALLS.rate));
      b.copyToChannel(d, 0);
    }
    // the loudspeaker: narrow, and a little overdriven
    const cone = this.ctx.createWaveShaper(),
      mid = this.filter('peaking', 1700, 0.8),
      out = (this.V.horn = this.filter('highpass', 300, 0.7));
    cone.curve = Float32Array.from({ length: 257 }, (_, i) => Math.tanh(((i - 128) / 128) * 2.2) / Math.tanh(2.2));
    out
      .connect(cone)
      .connect(this.filter('peaking', 1700, 0.8))
      .connect(this.filter('lowpass', 3800, 0.7))
      .connect(this.deck);
  },
  saying: null,
  speak(text) {
    // (it is the radio altimeter that tells it the heights)
    const b = this.live && this.set.voice && !CB.dead('gpws') && !CB.dead('ra') && this.V.calls && this.V.calls[text];
    if (!b) return;
    // (a height that is still being said is out of date)
    if (this.saying) this.saying.stop();
    // (whatever a controller is saying steps back for it)
    if (this.V.set) {
      const v = this.V.set.gain,
        t = this.ctx.currentTime;
      v.cancelScheduledValues(t);
      v.setTargetAtTime(0.3, t, 0.03);
      v.setTargetAtTime(1, t + b.duration, 0.12);
    }
    const s = (this.saying = this.ctx.createBufferSource()),
      g = this.ctx.createGain();
    g.gain.value = 1.1;
    s.buffer = b;
    s.onended = () => this.saying === s && (this.saying = null);
    s.connect(g).connect(this.V.horn);
    s.start();
  },
  /* The controllers, we, and the others on the frequency (the user, 2026-12-24), put together of recorded pieces (js/voice.js,
     js/data/voices.js) and led through a radio of our own: narrow, pressed together, a click and a hiss as long as somebody holds his
     button. One voice for all controllers, one for all pilots: each station and each callsign is a little higher or lower */
  voices() {
    if (typeof DATA_VOICES === 'undefined' || this.V.set) return;
    const c = this.ctx,
      press = c.createDynamicsCompressor(),
      tube = c.createWaveShaper(),
      chain = [
        this.filter('highpass', 300, 0.8),
        this.filter('highpass', 300, 0.6),
        press,
        tube,
        this.filter('lowpass', 3100, 0.8),
        this.filter('lowpass', 3100, 0.6),
      ];
    Object.assign(press.threshold, { value: -26 });
    Object.assign(press.ratio, { value: 5 });
    Object.assign(press.attack, { value: 0.003 });
    Object.assign(press.release, { value: 0.12 });
    tube.curve = Float32Array.from({ length: 257 }, (_, i) => Math.tanh(((i - 128) / 128) * 1.8) / Math.tanh(1.8));
    this.V.set = c.createGain();
    chain.reduce((a, b) => a.connect(b), this.V.set).connect(this.deck);
    this.V.said = new Map();
  },
  /* the piece itself, as it is wanted or else in the other tone */
  piece(role, q) {
    if (q.city) return DATA_VOICES.towns[q.k];
    const p = DATA_VOICES[role][q.k];
    return p[q.end ? 'end' : 'mid'] || p.mid || p.end;
  },
  /* The cities (the controllers' voice alone) lie some two dozen to a file, js/data/cities: asked for when a line that names one is laid
     out, some seconds before it is heard. → is it here */
  towns: new Set(),
  city(k) {
    if (Object.hasOwn(DATA_VOICES.towns, k)) return true;
    const n = DATA_VOICES.cities[k][0];
    if (!this.towns.has(n)) {
      this.towns.add(n);
      // (no connection: the next line that wants it asks again)
      this.fetch('cities/' + n, null, () => this.towns.delete(n));
    }
    return false;
  },
  /* a line, on the clock: null if it cannot be said. `now`: with those cities alone that are here, the others are left out */
  line(who, text, now = false) {
    if (!this.live || !this.set.talk || !this.V.set) return null;
    const role = { atc: 'atc', oth: 'atc', us: 'us', otr: 'us' }[who];
    if (!role) return null;
    const has = k => Object.hasOwn(DATA_VOICES.cities, k) && (this.city(k) || !now),
      { row } = VOICE.rows(text, CFG.call, DATA_VOICES[role], role === 'atc' ? { has } : null),
      long = q => (q.city ? DATA_VOICES.cities[q.k][1] : this.piece(role, q).length);
    return { role, ...VOICE.timed(row, q => (long(q) * 1.5) / DATA_VOICES.rate) };
  },
  /* how long a line takes, ms (0: it is not spoken): the controllers' talk is laid out by it (js/atc.js `put`) */
  lasts(who, text) {
    const l = this.line(who, text);
    return l ? 1000 * (l.sec + 0.3) : 0;
  },
  free: 0, // when the frequency is free again, on the context's clock
  air: [], // what is being said
  LATE: 25, // s: what would come later than that is left to the log
  /* → is it spoken */
  talk(who, text, station) {
    const l = this.line(who, text, true);
    if (!l || !l.list.length) return false;
    const c = this.ctx,
      now = c.currentTime,
      at = Math.max(now + 0.08, this.free + VOICE.TURN);
    if (at - now > this.LATE) return false;
    const ctl = l.role === 'atc',
      far = who === 'oth' || who === 'otr' ? 0.55 : 1,
      h = [...(ctl ? station || '' : who === 'us' ? '' : text.replace(/^.*, /, ''))].reduce(
        (a, x) => (a * 31 + x.charCodeAt(0)) >>> 0,
        7
      ),
      // (a voice a little higher is a little quicker: no more than one does not notice)
      rate = who === 'us' ? 1 : 1 + (((h % 9) - 4) / 4) * (ctl ? 0.035 : 0.06),
      sec = l.sec / rate,
      g = c.createGain();
    g.gain.value = far;
    g.connect(this.V.set);
    for (const q of l.list) {
      const text = this.piece(l.role, q);
      let b = this.V.said.get(text);
      if (!b) {
        const d = this.unpack(text);
        b = c.createBuffer(1, d.length, DATA_VOICES.rate);
        b.copyToChannel(d, 0);
        // (a city is seldom named twice)
        if (!q.city) this.V.said.set(text, b);
      }
      const s = c.createBufferSource();
      s.buffer = b;
      s.playbackRate.value = rate;
      s.connect(g);
      s.start(at + q.at / rate);
      this.air.push(s);
      s.onended = () => this.air.splice(this.air.indexOf(s), 1);
    }
    this.puff({ f: 1900, q: 0.9, at: at - now - 0.06, hold: 0.03, len: 0.04, g: 0.2 * far });
    this.puff({ f: 1700, q: 1.2, at: at - now + sec + 0.03, len: 0.045, g: 0.26 * far });
    this.V.hiss.g.setTargetAtTime((ctl ? 0.03 : 0.022) * far, at - 0.06, 0.015);
    this.V.hiss.g.setTargetAtTime(0, at + sec + 0.05, 0.015);
    this.free = at + sec;
    return true;
  },
  /* something is wrong that the flight has no sound of its own for (js/alarm.js) */
  alarm(k) {
    if (!this.live) return;
    if (k === 'warn') this.horn();
    else this.beeps();
  },
  /* a circuit breaker springs out, or is pushed in */
  breaker(out) {
    if (!this.live) return;
    this.puff({ f: out ? 1900 : 1200, q: 1.3, len: 0.025, g: 0.8 });
    this.hit({ f: out ? 240 : 170, len: 0.05, g: 0.22 });
  },
  hush() {
    for (const s of this.air.splice(0)) {
      s.onended = null;
      s.stop();
    }
    this.free = 0;
    if (!this.ctx || !this.V.hiss) return;
    this.V.hiss.g.cancelScheduledValues(0);
    this.V.hiss.g.setTargetAtTime(0, this.ctx.currentTime, 0.02);
  },
  minimums() {
    if (!this.live || CB.dead('ra')) return;
    this.speak('minimums');
    this.ping({ f: 1046, hold: 0.12, len: 0.08, g: 0.06 });
    this.ping({ f: 784, at: 0.22, hold: 0.16, len: 0.12, g: 0.06 });
  },
  /* a lightning so many miles off: quicker after it than it would be, or nobody would put the two together */
  thunder(k, nm, side) {
    if (!this.live || nm > 14) return;
    const at = 0.4 + nm * 0.45,
      far = 1 - nm / 16;
    for (let i = 0; i < 4; i++)
      this.puff({
        f: 60 + 130 * far * Math.random(),
        q: 0.5,
        at: at + i * (0.25 + 0.3 * Math.random()),
        hold: 0.15,
        len: 1.1 + Math.random(),
        g: 1.1 * k * far * (1 - i * 0.18),
        kind: 'brown',
        pan: side * 0.6,
        out: 'hum',
      });
  },
};
