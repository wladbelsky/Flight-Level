'use strict';
/* The technical log (the user, 2026-12-24): what broke, on which flight, and what became of it. Kept in the logbook (`BOOK.st.tech`), so the
   save code carries it. Now and then an instrument dies for good (`GOES`): the caution comes, the list is gone through (js/trouble.js), no
   breaker is out, so a paper sticker INOP is put on it and it flies like that for some flights, till it is mended on a stand; or at once if
   the key beside it in BOOK → TECH LOG is pressed there. No more than `MOST` at a time. The setting `faults` off: nothing breaks at all.
   An entry: { no, ms, way: 'EGLL LIRF', t: what, s: OPEN | INOP | DONE, k: which instrument (CB.DOES), left: flights yet, end: how it ended } */
const TECH = {
  MOST: 3,
  ODDS: 0.12, // on a flight, with things happening `usual`
  MEND: 90, // s a mechanic takes
  GOES: {
    clock: 'CLOCK',
    ra: 'RADIO ALT',
    turn: 'TURN INDICATOR',
    vs: 'VERTICAL SPEED',
    ff0: 'FUEL FLOW 1',
    ff1: 'FUEL FLOW 2',
    wxr: 'WEATHER RADAR',
    tfc: 'TCAS',
  },
  FAULTS: {
    DOORS: 'DOOR SENSOR',
    HOT: 'ENGINE # EGT HIGH',
    FLAME: 'ENGINE # FLAMEOUT',
    HYD: 'HYDRAULICS A LOW',
    AP: 'AUTOPILOT DROPPED',
    FLAPS: 'FLAPS JAMMED',
    GEAR: 'NOSE GEAR LOCK',
  },
  get st() {
    return BOOK ? BOOK.st.tech : { n: 0, trip: -1, at: 0, list: [] };
  },
  /* what does not work now */
  get bad() {
    return this.st.list.filter(q => q.k && q.s !== 'DONE');
  },
  inop(k) {
    return this.bad.some(q => q.k === k);
  },
  /* the newest first, what is still to be done before all */
  get rows() {
    const L = [...this.st.list].reverse();
    return [...L.filter(q => q.s !== 'DONE'), ...L.filter(q => q.s === 'DONE')];
  },
  no: q => String(q.no).padStart(3, '0'),
  say(text) {
    LOG.add({ ms: FLY.st.ms, who: 'crew', text });
  },
  changed() {
    if (!SAVE.off) STORE.set('book', BOOK.st);
    CB.changed();
    PLACARD.place();
    DESK.cduDirty = true;
  },
  write(t, more = {}) {
    const st = this.st,
      r = FLY.st.route,
      q = { no: ++st.n, ms: Math.round(FLY.st.ms), way: r ? `${r.from} ${r.to}` : FLY.st.at, t, s: 'OPEN', ...more };
    st.list.push(q);
    // (the oldest of those that are done with go)
    while (st.list.length > LOGBOOK.TECH) {
      const i = st.list.findIndex(x => x.s === 'DONE');
      st.list.splice(i < 0 ? 0 : i, 1);
    }
    this.changed();
    return q;
  },
  done(q, end) {
    q.s = 'DONE';
    q.end = end;
    delete q.by;
    this.changed();
  },
  /* an instrument dies */
  fail(k) {
    if (!this.GOES[k] || this.inop(k)) return;
    this.write(this.GOES[k], { k });
    this.say(`NO ${CB.WORDS[k]}`);
    SOUND.alarm('caut');
  },
  /* the list has been gone through, no breaker is out: the sticker */
  placard(k) {
    const q = this.bad.find(q => q.k === k && q.s === 'OPEN');
    if (!q) return;
    q.s = 'INOP';
    q.left = 2 + Math.floor(seeded(FLY.st.seed + q.no * 77)() * 4);
    this.say(`${q.t} INOP, TECH LOG ${this.no(q)}`);
    this.changed();
  },
  /* a hand wants it mended: → '' or why not */
  mend(q) {
    if (!q || !q.k || q.s === 'DONE') return 'NOTHING TO REPAIR';
    if (FLY.st.phase !== 'PARK') return 'ONLY ON STAND';
    if (q.by) return 'UNDER REPAIR';
    // (one after another, and the aeroplane waits)
    const last = Math.max(FLY.st.ms, ...this.bad.map(x => x.by || 0));
    q.by = last + this.MEND * 1000;
    this.say(`MECHANIC ON BOARD: ${q.t}`);
    this.changed();
    return '';
  },
  /* what the flight tells */
  hear(e) {
    if (e.k === 'FAULT' && this.FAULTS[e.what])
      this.write(this.FAULTS[e.what].replace('#', (e.i || 0) + 1), { f: e.what });
    if (e.k === 'FAULT' && e.what === 'BREAKER' && CB.tripped)
      this.write(CB.tripped.split('|')[1] + ' BREAKER', { f: 'BREAKER' });
    if (e.k === 'FIXED')
      for (const q of this.st.list.filter(q => q.f === e.what && q.s === 'OPEN'))
        this.done(q, FLY.st.had.at(-1) === 'SOLVED' ? 'BY YOU' : 'NORMAL AGAIN');
    if (e.k === 'PUSH' && this.bad.length) this.say(`TECH LOG: ${this.bad.map(q => q.t).join(', ')} INOP`);
  },
  stood: true, // on a stand since it was last looked at
  tick() {
    const f = FLY.st,
      st = this.st;
    if (!CFG.faults) {
      if (f.fate.some(q => EVENTS.BREAKS.includes(q.k))) f.fate = f.fate.filter(q => !EVENTS.BREAKS.includes(q.k));
      for (const q of this.bad) this.done(q, 'REPAIRED');
      return;
    }
    // does one go on this flight, and where? (not on a timer: nothing happens on it, and the clock shows it)
    if (f.phase === 'CRUISE' && st.trip !== f.trip) {
      st.trip = f.trip;
      const r = seeded(f.seed * 31 + f.trip * 7907);
      st.at =
        r() < this.ODDS * (EVENTS.OFTEN[CFG.often] || 0) && this.bad.length < this.MOST && !f.due
          ? 0.25 + 0.5 * r()
          : 0;
      // (one that is on this panel: the narrow one has fewer)
      const L = Object.keys(this.GOES).filter(k => !this.inop(k) && (!PLACARD.all.length || PLACARD.spot(k)));
      st.next = L[Math.floor(r() * L.length)];
    }
    if (st.at && f.phase === 'CRUISE' && f.route && 1 - f.togo / f.route.nm > st.at) {
      st.at = 0;
      this.fail(st.next);
    }
    // (nobody has gone through the list: the page was not there)
    for (const q of this.bad) if (q.s === 'OPEN' && f.ms - q.ms > 900e3) this.placard(q.k);
    // on the stand
    const here = f.phase === 'PARK';
    if (here && !this.stood)
      for (const q of st.list.filter(q => q.s !== 'DONE')) {
        if (!q.k) this.done(q, 'REPAIRED');
        else if (q.s === 'OPEN') this.placard(q.k);
        else if (--q.left <= 0) {
          this.done(q, 'REPLACED');
          this.say(`${q.t} REPLACED, TECH LOG ${this.no(q)}`);
        }
      }
    this.stood = here;
    for (const q of this.bad)
      if (q.by) {
        if (here) f.wait = Math.max(f.wait, (q.by - f.ms) / 1000 + 6);
        if (f.ms >= q.by) {
          this.done(q, 'REPAIRED');
          this.say(`${q.t} REPAIRED, TECH LOG ${this.no(q)}`);
          if (here) SOUND.breaker(false);
        }
      }
  },
};

/* The stickers: paper, cut by hand, a little crumpled. `MOST` of them are always there, behind the panel till they are wanted: made only
   then, they would hold up a frame. They are drawn in both layers: in the live one they hide the hands, in the still one they take away
   what the glass gives back (js/main.js `initPipeline`) */
const PLACARD = {
  W: 620,
  H: 270,
  all: [],
  /* where on the panel: x, y, z, how wide */
  spot(k) {
    const L = PANEL.LAYOUT[PANEL.name],
      on = (p, dx, dy, z, w) => p && [p[0] + dx, p[1] + dy, z, w],
      key = i => on(L.map, (i - 3) * 2.05, -6.95, 1.9, 2.25);
    return {
      clock: () => on(L.clock, 0.1, -0.4, 2.6, 4.7),
      ra: () => on(L.radar, 0.1, -0.5, 2.6, 4.7),
      turn: () => on(L.turn, 0, 0.6, 2.6, 5.8),
      vs: () => on(L.climb, 0.2, -0.3, 2.6, 5.8),
      ff0: () => on(L.fuel[0], 0, -0.05, 1.6, 3.5),
      ff1: () => on(L.fuel[1], 0, -0.05, 1.6, 3.5),
      wxr: () => key(4),
      tfc: () => key(6),
    }[k]();
  },
  build(root) {
    const { W, H } = this,
      { uv, vec2, vec3, float, mix, texture, normalView, uniform, smoothstep } = THREE.TSL,
      { mx_noise_float: noise, mx_fractal_noise_float: fbm } = THREE.TSL,
      dark = new THREE.MeshBasicNodeMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false });
    this.all = Array.from({ length: TECH.MOST }, () => {
      const cv = KIT.canvas(W, H),
        tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 8;
      const seed = uniform(0),
        p = uv()
          .mul(vec2(W / H, 1))
          .add(seed),
        // broad waves, one fold across it, the grain of the pulp
        hill = q =>
          fbm(q.mul(1.9), 2)
            .mul(0.06)
            .add(noise(q.mul(46)).mul(0.0014))
            .add(noise(vec2(q.x.mul(18), q.y.mul(130))).mul(0.0012))
            .add(q.x.sub(seed.add(1.52)).add(q.y.sub(seed).mul(0.12)).abs().mul(-60).exp().mul(0.012)),
        e = 0.006,
        h = hill(p),
        dx = hill(p.add(vec2(e, 0)))
          .sub(h)
          .div(e),
        dy = hill(p.add(vec2(0, e)))
          .sub(h)
          .div(e),
        // fibres: noise drawn out long, in two directions
        fibre = noise(vec2(p.x.mul(9), p.y.mul(150)))
          .mul(0.5)
          .add(noise(vec2(p.x.mul(120).add(p.y.mul(60)), p.y.mul(9))).mul(0.5)),
        spots = fbm(p.mul(2.1).add(7), 4),
        speck = smoothstep(0.62, 0.75, noise(p.mul(85))),
        paper = texture(tex, uv())
          .rgb.mul(float(1).add(fibre.mul(0.07)).add(spots.mul(0.09)))
          .mul(mix(vec3(1), vec3(0.72, 0.6, 0.42), speck.mul(0.35))),
        rim = vec2(0.5)
          .sub(uv().sub(0.5).abs())
          .mul(vec2(W / H, 1)),
        rag = noise(p.mul(9))
          .mul(0.006)
          .add(noise(p.mul(60)).mul(0.0025))
          .add(0.009),
        near = rim.x.min(rim.y).sub(rag),
        mat = new THREE.MeshStandardNodeMaterial({ roughness: 1, transparent: true, depthWrite: false });
      mat.colorNode = mix(vec3(0.86, 0.82, 0.72), paper, smoothstep(0, 0.02, near));
      mat.opacityNode = smoothstep(-0.003, 0.003, near);
      mat.normalNode = normalView.add(vec3(dx.mul(-0.36), dy.mul(-0.36), 0)).normalize();
      mat.envMapIntensity = 0.5;
      mat.userData.tex = tex;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, H / W), mat),
        s = new THREE.Mesh(new THREE.PlaneGeometry(1.05, (H / W) * 1.12), dark);
      m.receiveShadow = true;
      m.renderOrder = 20;
      s.renderOrder = 19;
      m.layers.set(KIT.LIVE);
      m.layers.enable(KIT.STILL);
      s.layers.set(KIT.LIVE);
      m.frustumCulled = s.frustumCulled = false;
      root.add(m, s);
      return { cv, tex, seed, m, s, no: 0 };
    });
    this.place();
  },
  draw(q, a) {
    const { W, H } = this,
      g = a.cv.getContext('2d'),
      r = seeded(q.no * 977),
      edge = g.createRadialGradient(W / 2, H / 2, 120, W / 2, H / 2, 380);
    g.fillStyle = '#e6dcc0';
    g.fillRect(0, 0, W, H);
    edge.addColorStop(0, 'rgba(90,65,30,0)');
    edge.addColorStop(1, 'rgba(90,65,30,.35)');
    g.fillStyle = edge;
    g.fillRect(0, 0, W, H);
    g.strokeStyle = g.fillStyle = '#a8231a';
    g.lineWidth = 11;
    g.strokeRect(20, 20, W - 40, H - 40);
    g.textAlign = 'center';
    g.font = '700 132px "B612"';
    g.fillText('INOP', W / 2, 158);
    // (written by hand, as good as the hand is)
    const d = new Date(q.ms);
    g.fillStyle = '#1f2c4d';
    g.font = 'italic 400 42px "B612 Mono"';
    g.save();
    g.translate(W / 2 + 14 * (r() - 0.5), 218);
    g.rotate(0.05 * (r() - 0.5));
    g.fillText(`${PAGES.day(d.getTime())}  TL ${TECH.no(q)}`, 0, 0);
    g.restore();
    a.tex.needsUpdate = true;
    a.seed.value = 3 + 40 * r();
    a.tilt = (r() < 0.5 ? -1 : 1) * (0.03 + 0.06 * r());
    a.no = q.no;
  },
  place() {
    if (!this.all.length) return;
    DECK.hits = DECK.hits.filter(h => h.kind !== 'paper');
    const L = TECH.bad.filter(q => q.s === 'INOP');
    this.all.forEach((a, i) => {
      const q = L[i],
        at = q && this.spot(q.k);
      if (!at) {
        // (far under the picture, not merely behind the panel: in the live layer nothing hides what lies there, and it was seen
        // through the word VOR; drawn it is all the same, so that its shader is ready)
        for (const o of [a.m, a.s]) o.position.set(0, -500, -20);
        return;
      }
      if (a.no !== q.no) this.draw(q, a);
      const [x, y, z, w] = at;
      a.m.position.set(x, y, z);
      a.s.position.set(x + 0.06, y - 0.1, z - 0.02);
      for (const o of [a.m, a.s]) {
        o.scale.setScalar(w);
        o.rotation.z = a.tilt;
      }
      // (a click on it opens the log)
      DECK.hits.unshift({ id: 'paper:' + q.k, kind: 'paper', x, y, z, w, h: (w * this.H) / this.W, it: null });
    });
    DECK.still = true;
  },
};
