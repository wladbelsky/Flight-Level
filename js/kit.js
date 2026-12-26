'use strict';
/* What the panel is built of: shapes, materials, lettering.
   Units: 1 = 1 cm on the panel; +X right, +Y up, +Z towards the pilot. The face of the main panel is z = 0.
   - geometry: `plate` (a sheet with bevelled edges and holes), `turn` (a turned part from its profile, fluted or not),
     put into batches by material (`put`), one mesh a material (`flush`): what never moves is a few draw calls;
   - materials: painted metal whose paint is worn off its edges, black plastic, aluminium, a dial's face, glass that only
     reflects. Their grain comes from one tiling texture laid over the panel by its x, y;
   - `soot`: where things stand on a plate, the soft dark round them (drawn once, sampled by the paint);
   - `LETTER`: every word of the panel in one atlas; the integral lighting shines through them by night (`U.back`). */

const KIT = (() => {
  const {
      uniform,
      texture,
      positionWorld,
      positionLocal,
      normalLocal,
      normalView,
      uv,
      vec2,
      vec3,
      float,
      mix,
      attribute,
    } = THREE.TSL,
    tslStep = THREE.TSL.smoothstep;
  const U = {
    back: uniform(new THREE.Color(0, 0, 0)), // the integral lighting: its colour times how bright it is
    ring: uniform(new THREE.Color(0, 0, 0)), // the same on a button's lit ring, which is to be seen by day as well
    soot: uniform(1), // how much of the ambient light the soft shadows take
    coarse: uniform(0), // the panel's own paint: a coarser crinkle over the fine one, for a large screen (js/main.js `CAM.resize`)
  };
  const V2 = (x, y) => new THREE.Vector2(x, y);

  /* ---------- textures ---------- */
  /* the grain, tiling: r, g the slope of a fine crinkle, b blotches, a fine scratches along x */
  const GRAIN = 512;
  let grain;
  function makeGrain() {
    const n = GRAIN,
      rnd = seeded(77),
      field = (cells, sx = 1) => {
        // value noise on a wrapping lattice
        const cx = Math.max(1, Math.round(cells / sx)),
          a = new Float32Array(cx * cells).map(() => rnd());
        return (x, y) => {
          const u = (x / n) * cx,
            v = (y / n) * cells,
            i = Math.floor(u),
            j = Math.floor(v),
            f = u - i,
            g = v - j,
            s = f * f * (3 - 2 * f),
            t = g * g * (3 - 2 * g),
            at = (p, q) => a[(q % cells) * cx + (p % cx)];
          return lerp(lerp(at(i, j), at(i + 1, j), s), lerp(at(i, j + 1), at(i + 1, j + 1), s), t);
        };
      };
    const c1 = field(170),
      c2 = field(90),
      b1 = field(7),
      b2 = field(19),
      b3 = field(53),
      s1 = field(256, 40),
      s2 = field(512, 90),
      h = new Float32Array(n * n),
      d = new Uint8Array(n * n * 4);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) h[y * n + x] = c1(x, y) * 0.65 + c2(x, y) * 0.35;
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const o = (y * n + x) * 4,
          dx = h[y * n + ((x + 1) % n)] - h[y * n + ((x + n - 1) % n)],
          dy = h[((y + 1) % n) * n + x] - h[((y + n - 1) % n) * n + x];
        d[o] = clamp(128 - dx * 420, 0, 255);
        d[o + 1] = clamp(128 - dy * 420, 0, 255);
        d[o + 2] = 255 * clamp(b1(x, y) * 0.45 + b2(x, y) * 0.33 + b3(x, y) * 0.22, 0, 1);
        d[o + 3] = 255 * clamp(s1(x, y) * 0.6 + s2(x, y) * 0.4, 0, 1);
      }
    grain = new THREE.DataTexture(d, n, n, THREE.RGBAFormat);
    grain.wrapS = grain.wrapT = THREE.RepeatWrapping;
    grain.magFilter = THREE.LinearFilter;
    grain.minFilter = THREE.LinearMipmapLinearFilter;
    grain.generateMipmaps = true;
    grain.anisotropy = 4;
    grain.needsUpdate = true;
  }

  function canvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }
  function canvasTex(cv, srgb = true) {
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = 8;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    return t;
  }

  /* the soft dark round what stands on the plates: white = open. Drawn as shadows of shapes held outside the canvas */
  const SOOT = { W: 180, H: 76, px: 20, cv: null, tex: null };
  /* (`clear`: the part itself stands above its shadow — its own face is open again, for what stands on it) */
  function soot(draw, blur, k, clear = true) {
    const g = SOOT.g,
      far = 10000;
    g.save();
    g.shadowColor = `rgba(0,0,0,${k})`;
    g.shadowBlur = blur * SOOT.px * 2;
    g.shadowOffsetX = far;
    g.fillStyle = '#000';
    g.translate(SOOT.cv.width / 2 - far, SOOT.cv.height / 2);
    g.scale(SOOT.px, -SOOT.px);
    g.beginPath();
    draw(g);
    g.fill();
    g.restore();
    if (!clear) return;
    g.save();
    g.translate(SOOT.cv.width / 2, SOOT.cv.height / 2);
    g.scale(SOOT.px, -SOOT.px);
    g.fillStyle = '#fff';
    g.beginPath();
    draw(g);
    g.fill();
    g.restore();
  }
  const sootDisc = (x, y, r, blur = 0.5, k = 0.8) => soot(g => g.arc(x, y, r, 0, TAU), blur, k),
    sootBox = (x, y, w, h, blur = 0.5, k = 0.8, clear) => soot(g => g.rect(x - w / 2, y - h / 2, w, h), blur, k, clear);

  /* ---------- materials ---------- */
  let M;
  function makeMaterials() {
    const at = positionWorld.xy,
      open = texture(SOOT.tex, vec2(at.x.div(SOOT.W).add(0.5), at.y.div(SOOT.H).add(0.5))).r,
      shade = mix(float(1), open, U.soot),
      g1 = texture(grain, at.div(9)),
      g2 = texture(grain, at.div(37).add(0.37)),
      g3 = texture(grain, at.div(12).add(0.61)), // (its grains 0.07 and 0.13 cm)
      brush = texture(grain, at.div(vec2(23, 5)));
    const bumped = (k, g = g1) => normalView.add(vec3(g.rg.sub(0.5).mul(k), 0)).normalize();
    const std = o => Object.assign(new THREE.MeshStandardNodeMaterial(), o);

    /* paint over aluminium: `edge` is 1 on a bevel, where hands have rubbed it through */
    const painted = (hex, o = {}) => {
      const c = uniform(new THREE.Color(hex)),
        edge = tslStep(0.985, 0.8, normalLocal.z.abs()),
        rub = tslStep(0.52, 0.6, g2.b.mul(0.55).add(g1.b.mul(0.3)).add(brush.a.mul(0.15))),
        bare = edge.mul(rub).mul(o.wear ?? 0.8),
        dust = open.oneMinus().mul(0.35);
      // (the crinkle holds a little dust: seen straight on, in even light, its slope alone would not show)
      const slope = o.coarse ? g1.rg.sub(0.5).add(g3.rg.sub(0.5).mul(U.coarse)) : g1.rg.sub(0.5),
        speck = o.coarse ? g3.r.add(g3.g).sub(1).mul(U.coarse).mul(0.22).add(1) : float(1);
      const body = c.mul(mix(float(0.88), float(1.1), g2.b.mul(0.6).add(g1.b.mul(0.4)))).mul(speck),
        dusty = mix(body, body.mul(0.72), dust);
      return std({
        colorNode: mix(dusty, vec3(0.62, 0.61, 0.58), bare),
        roughnessNode: mix(float(o.rough ?? 0.58).add(g1.b.sub(0.5).mul(0.2)), float(0.38), bare),
        metalnessNode: bare,
        normalNode: normalView.add(vec3(slope.mul(o.grain ?? 0.16), 0)).normalize(),
        aoNode: shade,
      });
    };
    M = {
      panel: painted('#7e786a', { coarse: true }),
      glare: painted('#5d5b53', { rough: 0.66 }),
      black: painted('#29292a', { rough: 0.5, wear: 0.42, grain: 0.1 }),
      plastic: std({
        colorNode: vec3(0.024, 0.024, 0.025).mul(g2.b.mul(0.5).add(0.75)),
        roughnessNode: float(0.42).add(g1.b.sub(0.5).mul(0.25)),
        normalNode: bumped(0.05),
        aoNode: shade,
      }),
      key: std({
        colorNode: vec3(0.05, 0.05, 0.052).mul(g2.b.mul(0.5).add(0.75)),
        roughnessNode: float(0.52).add(g1.b.sub(0.5).mul(0.2)),
        normalNode: bumped(0.07),
      }),
      knob: std({
        colorNode: vec3(0.16, 0.158, 0.15).mul(g2.b.mul(0.5).add(0.75)),
        roughnessNode: float(0.5).add(g1.b.sub(0.5).mul(0.2)),
        normalNode: bumped(0.06),
      }),
      metal: std({
        colorNode: vec3(0.66, 0.65, 0.63).mul(brush.a.mul(0.25).add(0.85)),
        roughnessNode: float(0.26).add(brush.a.mul(0.22)),
        metalness: 1,
        normalNode: bumped(0.05, brush),
        aoNode: shade,
      }),
      screw: std({
        colorNode: vec3(0.36, 0.35, 0.33).mul(g1.b.mul(0.5).add(0.7)),
        roughness: 0.36,
        metalness: 1,
        normalNode: bumped(0.05),
      }),
      hollow: std({ colorNode: vec3(0.0015), roughness: 0.95 }),
      white: std({ colorNode: vec3(0.78, 0.76, 0.7), roughness: 0.55, emissiveNode: U.back.mul(0.5) }),
      orange: std({ colorNode: vec3(1, 0.19, 0.012), roughness: 0.5, emissiveNode: U.back.mul(vec3(0.9, 0.3, 0.04)) }),
    };
    /* glass gives back what stands before it and nothing else: black, its light added to what is behind. What it gives
       back does not move, so it is drawn in the still layer though it lies over the live one: it puts that picture's alpha
       to 0, which tells js/main.js to add it to what moves behind it instead of being covered */
    const pane = rough => {
      const m = std({ colorNode: vec3(0), roughness: rough, metalness: 0, transparent: true, depthWrite: false });
      m.blending = THREE.CustomBlending;
      m.blendSrc = m.blendDst = THREE.OneFactor;
      m.blendSrcAlpha = m.blendDstAlpha = THREE.ZeroFactor;
      return m;
    };
    M.glass = pane(0.06);
    /* a screen's tube glass is thicker and duller */
    M.tube = pane(0.16);
    /* never seen: it hides, in the live layer, what a rim of the still one stands before */
    M.mask = new THREE.MeshBasicNodeMaterial();
    M.mask.colorWrite = false;
    M.gold = std({ colorNode: vec3(0.95, 0.62, 0.02), roughness: 0.5, emissiveNode: U.back.mul(vec3(0.8, 0.5, 0.05)) });
    M.red = std({ colorNode: vec3(0.75, 0.03, 0.02), roughness: 0.5, emissiveNode: U.back.mul(vec3(0.6, 0.04, 0.03)) });
    M.lit = std({ colorNode: vec3(0.5, 0.42, 0.3), roughness: 0.5, emissiveNode: U.ring });
    M.rubber = std({ colorNode: vec3(0.03).mul(g2.b.mul(0.5).add(0.75)), roughness: 0.75 });
  }

  /* a dial's face from a drawing: its alpha is what is printed (and lit from behind), its colour what shows by day */
  function face(cv, { base = '#121213', glow = 1 } = {}) {
    const t = canvasTex(cv),
      s = texture(t, uv()),
      m = new THREE.MeshStandardNodeMaterial();
    m.colorNode = mix(uniform(new THREE.Color(base)), s.rgb, s.a);
    m.roughness = 0.82;
    m.emissiveNode = s.rgb.mul(s.a).mul(U.back).mul(glow);
    m.userData.tex = t;
    return m;
  }
  /* a screen: gives its own light */
  function screen(cv, k) {
    const t = canvasTex(cv),
      m = new THREE.MeshStandardNodeMaterial();
    m.colorNode = vec3(0.012, 0.014, 0.014);
    m.roughness = 0.4;
    m.emissiveNode = texture(t, uv()).rgb.mul(k);
    m.userData.tex = t;
    return m;
  }

  /* ---------- shapes ---------- */
  function rrect(w, h, r, x = 0, y = 0, P = THREE.Shape) {
    const s = new P(),
      a = w / 2,
      b = h / 2;
    r = Math.min(r, a, b);
    s.moveTo(x - a + r, y - b);
    s.lineTo(x + a - r, y - b);
    s.absarc(x + a - r, y - b + r, r, -Math.PI / 2, 0, false);
    s.lineTo(x + a, y + b - r);
    s.absarc(x + a - r, y + b - r, r, 0, Math.PI / 2, false);
    s.lineTo(x - a + r, y + b);
    s.absarc(x - a + r, y + b - r, r, Math.PI / 2, Math.PI, false);
    s.lineTo(x - a, y - b + r);
    s.absarc(x - a + r, y - b + r, r, Math.PI, Math.PI * 1.5, false);
    return s;
  }
  /* a square with its corners cut: an instrument's flange */
  function octo(w, h, c, P = THREE.Shape) {
    const s = new P(),
      a = w / 2,
      b = h / 2;
    [
      [-a + c, -b],
      [a - c, -b],
      [a, -b + c],
      [a, b - c],
      [a - c, b],
      [-a + c, b],
      [-a, b - c],
      [-a, -b + c],
    ].forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
    s.closePath();
    return s;
  }
  function disc(r, x = 0, y = 0, P = THREE.Path) {
    const s = new P();
    s.absarc(x, y, r, 0, TAU, false);
    return s;
  }
  /* a sheet cut to a shape, its front at z = 0, its edges eased by `bevel` */
  function plate(shape, holes = [], depth = 0.3, bevel = 0.06, curve = 16, seg = 3) {
    shape.holes.push(...holes);
    const g = new THREE.ExtrudeGeometry(shape, {
      depth: Math.max(0.001, depth - bevel),
      bevelEnabled: bevel > 0,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelOffset: -bevel,
      bevelSegments: seg,
      curveSegments: curve,
    });
    g.translate(0, 0, -Math.max(0.001, depth - bevel) - bevel);
    return g;
  }
  /* a flat face with uv 0 … 1 over the box w × h round its middle */
  function sheet(shape, w, h, holes = [], curve = 48) {
    shape.holes.push(...holes);
    const g = new THREE.ShapeGeometry(shape, curve),
      p = g.attributes.position,
      q = g.attributes.uv;
    for (let i = 0; i < p.count; i++) q.setXY(i, p.getX(i) / w + 0.5, p.getY(i) / h + 0.5);
    return g;
  }
  /* a part turned on a lathe about +Z: profile [[r, z], …] from its foot up and in to the axis (its outside is on the
     right of the way). Corners sharper than `crease` stay sharp. `flute(a, r, z)` → the radius there: a fluted knob */
  function turn(prof, seg = 48, { crease = 35, flute = null } = {}) {
    const n = prof.length,
      S = [];
    for (let i = 0; i < n - 1; i++) {
      const dr = prof[i + 1][0] - prof[i][0],
        dz = prof[i + 1][1] - prof[i][1],
        l = Math.hypot(dr, dz) || 1;
      S.push([dz / l, -dr / l]);
    }
    const cos = Math.cos(crease * DEG),
      joint = (i, j) => {
        // the normal of segment i at its end towards segment j
        const a = S[i],
          b = S[j];
        if (!b || a[0] * b[0] + a[1] * b[1] < cos) return a;
        const x = a[0] + b[0],
          y = a[1] + b[1],
          l = Math.hypot(x, y) || 1;
        return [x / l, y / l];
      };
    const pos = [],
      nor = [],
      uvs = [];
    for (let i = 0; i < n - 1; i++) {
      const n0 = joint(i, i - 1),
        n1 = joint(i, i + 1);
      for (let k = 0; k < seg; k++) {
        const a = (k / seg) * TAU,
          b = ((k + 1) / seg) * TAU,
          at = (t, e) => {
            const [r0, z] = prof[i + e],
              r = flute ? flute(t, r0, z) : r0,
              m = e ? n1 : n0;
            return [r * Math.cos(t), r * Math.sin(t), z, m[0] * Math.cos(t), m[0] * Math.sin(t), m[1]];
          },
          q = [at(a, 0), at(b, 0), at(b, 1), at(a, 0), at(b, 1), at(a, 1)];
        for (const v of q) {
          pos.push(v[0], v[1], v[2]);
          nor.push(v[3], v[4], v[5]);
          uvs.push(0, 0);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    if (flute) g.computeVertexNormals();
    return g;
  }
  /* an instrument's glass: a round pane, a little convex, so that it finds a light somewhere */
  function lens(r, n = 6) {
    const h = r * 0.07,
      p = [];
    for (let i = 0; i <= n; i++) p.push([r * Math.cos((i / n) * 0.5 * Math.PI), h * Math.sin((i / n) * 0.5 * Math.PI)]);
    p[n][0] = 0;
    // (a shallow cap: height by the radius squared)
    for (const q of p) q[1] = h * (1 - (q[0] / r) ** 2);
    return turn(p, 64);
  }
  /* a pane bulging by `h` at its middle */
  function dome(w, h, bulge, n = 16) {
    const g = new THREE.PlaneGeometry(w, h, n, n),
      p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) / (w / 2),
        y = p.getY(i) / (h / 2);
      p.setZ(i, bulge * (1 - x * x) * (1 - y * y * 0.6));
    }
    g.computeVertexNormals();
    return g;
  }

  /* ---------- batches: what never moves ---------- */
  const heap = new Map();
  function put(mat, g, x = 0, y = 0, z = 0, rz = 0) {
    g = g.index ? g.toNonIndexed() : g;
    if (rz) g.rotateZ(rz);
    g.translate(x, y, z);
    if (!heap.has(mat)) heap.set(mat, []);
    heap.get(mat).push(g);
    return g;
  }
  function join(list) {
    const n = list.reduce((a, g) => a + g.attributes.position.count, 0),
      out = new THREE.BufferGeometry();
    for (const [k, w] of [
      ['position', 3],
      ['normal', 3],
      ['uv', 2],
    ]) {
      const a = new Float32Array(n * w);
      let o = 0;
      for (const g of list) {
        if (g.attributes[k]) a.set(g.attributes[k].array, o);
        o += g.attributes.position.count * w;
      }
      out.setAttribute(k, new THREE.BufferAttribute(a, w));
    }
    return out;
  }
  /* what stands nearer is drawn first: what it hides then costs nothing; the masks before all */
  const ORDER = {
    mask: -20,
    letter: 1,
    caption: 3,
    glass: 5,
    tube: 5,
    glare: -6,
    black: -5,
    plastic: -4,
    metal: -4,
    panel: -2,
    hollow: 0.5,
  };
  const CLEAR = new Set(['glass', 'tube', 'letter', 'caption', 'mask']);
  /* The two layers: STILL is drawn anew only when something in it, the light or the view has changed; LIVE every frame,
     over it. Every light shines on both. */
  const STILL = 1,
    LIVE = 2;
  function layer(o, n) {
    o.traverse(m => m.layers.set(n));
    return o;
  }
  function flush(root) {
    for (const [name, list] of heap) {
      const m = new THREE.Mesh(join(list), name === 'letter' || name === 'caption' ? LETTER.mat : M[name]);
      m.name = name;
      m.castShadow = m.receiveShadow = !CLEAR.has(name);
      m.renderOrder = ORDER[name] || 0;
      root.add(layer(m, name === 'caption' || name === 'mask' ? LIVE : STILL));
    }
    heap.clear();
  }
  function mesh(mat, g, cast = true) {
    const m = new THREE.Mesh(g, typeof mat === 'string' ? M[mat] : mat);
    m.castShadow = cast;
    m.receiveShadow = true;
    m.layers.set(LIVE);
    return m;
  }

  /* ---------- fasteners: every one of the panel in one instanced mesh a kind ---------- */
  const screws = [];
  const screw = (x, y, z, s = 1) => {
    screws.push([x, y, z, s]);
    sootDisc(x, y, 0.3 * s, 0.12, 0.7);
  };
  function screwGeo() {
    const R = 0.3,
      a = 0.042,
      b = 0.17,
      cross = new THREE.Path();
    [
      [a, a],
      [a, b],
      [-a, b],
      [-a, a],
      [-b, a],
      [-b, -a],
      [-a, -a],
      [-a, -b],
      [a, -b],
      [a, -a],
      [b, -a],
      [b, a],
    ].forEach(([x, y], i) => (i ? cross.lineTo(x, y) : cross.moveTo(x, y)));
    cross.closePath();
    return plate(disc(R, 0, 0, THREE.Shape), [cross], 0.14, 0.05, 10, 3);
  }
  function makeScrews(root) {
    const n = screws.length,
      rnd = seeded(5),
      head = new THREE.InstancedMesh(screwGeo(), M.screw, n),
      pit = new THREE.InstancedMesh(new THREE.CircleGeometry(0.22, 12), M.hollow, n),
      m = new THREE.Matrix4(),
      q = new THREE.Quaternion(),
      Z = new THREE.Vector3(0, 0, 1);
    screws.forEach(([x, y, z, s], i) => {
      q.setFromAxisAngle(Z, rnd() * TAU);
      m.compose(new THREE.Vector3(x, y, z + 0.09 * s), q, new THREE.Vector3(s, s, s));
      head.setMatrixAt(i, m);
      m.compose(new THREE.Vector3(x, y, z + 0.015 * s), q, new THREE.Vector3(s, s, s));
      pit.setMatrixAt(i, m);
    });
    head.castShadow = head.receiveShadow = true;
    head.name = 'screws';
    root.add(layer(head, STILL), layer(pit, STILL));
    screws.length = 0;
  }

  /* ---------- lettering ---------- */
  const LETTER = {
    N: 2048,
    PX: 58, // atlas pixels to a centimetre: more than a 4K screen shows
    x: 4,
    y: 4,
    row: 0,
    cells: new Map(),
    mat: null,
    init() {
      this.cv = canvas(this.N, this.N);
      this.g = this.cv.getContext('2d');
      this.tex = canvasTex(this.cv);
      const s = texture(this.tex, uv()),
        m = new THREE.MeshStandardNodeMaterial();
      m.transparent = true;
      m.depthWrite = false;
      m.colorNode = s.rgb;
      m.opacityNode = s.a;
      m.roughness = 0.6;
      m.emissiveNode = s.rgb.mul(U.back);
      m.polygonOffset = true;
      m.polygonOffsetFactor = -2;
      this.mat = m;
    },
    /* a word as a cell of the atlas: { u0, v0, u1, v1, w, h } (w, h in centimetres) */
    cell(text, size, { font = 'B612', weight = 700, color = '#e9e4d6', gap = 0 } = {}) {
      const key = [text, size, font, weight, color].join('|');
      if (this.cells.has(key)) return this.cells.get(key);
      const g = this.g,
        px = size * this.PX * 1.36; // (`size`: how tall a capital is)
      g.font = `${weight} ${px}px "${font}"`;
      const lines = text.split('\n'),
        w = Math.ceil(Math.max(...lines.map(l => g.measureText(l).width)) + 8),
        lh = size * this.PX * 1.45 + gap * this.PX,
        h = Math.ceil(size * this.PX * 1.3 + lh * (lines.length - 1) + 8);
      if (this.x + w > this.N) {
        this.x = 4;
        this.y += this.row + 4;
        this.row = 0;
      }
      if (this.y + h > this.N) throw new Error('the lettering atlas is full');
      g.fillStyle = color;
      g.textAlign = 'center';
      g.textBaseline = 'alphabetic';
      lines.forEach((l, i) =>
        g.fillText(l, this.x + w / 2, this.y + h / 2 + size * this.PX * 0.5 + (i - (lines.length - 1) / 2) * lh)
      );
      const N = this.N,
        c = {
          u0: this.x / N,
          u1: (this.x + w) / N,
          v0: 1 - (this.y + h) / N,
          v1: 1 - this.y / N,
          w: w / this.PX,
          h: h / this.PX,
        };
      this.x += w + 4;
      this.row = Math.max(this.row, h);
      this.cells.set(key, c);
      this.tex.needsUpdate = true;
      return c;
    },
    quad(c) {
      const g = new THREE.PlaneGeometry(c.w, c.h),
        q = g.attributes.uv;
      for (let i = 0; i < 4; i++) q.setXY(i, q.getX(i) ? c.u1 : c.u0, q.getY(i) ? c.v1 : c.v0);
      return g;
    },
    /* printed on the panel for good */
    LEAST: 0.31, // cm: smaller capitals are not to be read on a 1080-line screen
    print(text, x, y, z, size, o = {}) {
      size = Math.max(size, this.LEAST);
      // (`live`: printed on what is lit and changes)
      const c = this.cell(text, size, o),
        dx = o.align === 'left' ? c.w / 2 : o.align === 'right' ? -c.w / 2 : 0;
      put(o.live ? 'caption' : 'letter', this.quad(c), x + dx, y, z + 0.012);
      return c;
    },
  };

  /* ---------- controls and what moves ---------- */
  /* a fluted knob on its skirt, its foot at z = 0; the line shows where it points */
  function knob(r, h, { flutes = 24, skirt = 0, mat = 'knob' } = {}) {
    const root = new THREE.Group(),
      deep = 0.055,
      f = (a, q, z) => (q > r * 0.9 && z > 0.12 ? q - deep * r * (0.5 + 0.5 * Math.cos(a * flutes)) : q),
      e = 0.09 * r;
    root.add(
      mesh(
        mat,
        turn(
          [
            [r, 0],
            [r, 0.12],
            [r * 0.985, 0.14],
            [r * 0.95, h - e],
            [r * 0.95 - e * 0.3, h - e * 0.3],
            [r * 0.95 - e, h],
            [r * 0.7, h],
            [r * 0.66, h - 0.05],
            [0, h - 0.05],
          ],
          flutes * 6,
          { flute: f }
        )
      )
    );
    if (skirt)
      root.add(
        mesh(
          'black',
          turn(
            [
              [skirt, 0],
              [skirt, 0.12],
              [skirt - 0.05, 0.17],
              [r * 0.9, 0.2],
            ],
            48
          )
        )
      );
    const line = mesh('white', new THREE.BoxGeometry(0.09 * Math.sqrt(r), r * 0.62, 0.02), false);
    line.position.set(0, r * 0.62, h + 0.005);
    root.add(line);
    return layer(root, STILL);
  }

  /* nothing stands on the plates yet */
  function sweep() {
    if (!SOOT.cv) {
      SOOT.cv = canvas(Math.round(SOOT.W * SOOT.px), Math.round(SOOT.H * SOOT.px));
      SOOT.g = SOOT.cv.getContext('2d');
      SOOT.tex = canvasTex(SOOT.cv, false);
    }
    SOOT.g.fillStyle = '#fff';
    SOOT.g.fillRect(0, 0, SOOT.cv.width, SOOT.cv.height);
    SOOT.tex.needsUpdate = true;
  }
  function init() {
    makeGrain();
    sweep();
    LETTER.init();
    makeMaterials();
  }
  /* the fonts the canvases write with */
  async function fonts() {
    await Promise.all(
      DATA_FONT.map(async ([fam, weight, b64]) => {
        const raw = atob(b64),
          a = new Uint8Array(raw.length);
        for (let i = 0; i < raw.length; i++) a[i] = raw.charCodeAt(i);
        const f = new FontFace(fam, a.buffer, { weight });
        await f.load();
        document.fonts.add(f);
      })
    );
  }

  return {
    U,
    COARSE: 0.75,
    get M() {
      return M;
    },
    LETTER,
    SOOT,
    init,
    sweep,
    fonts,
    canvas,
    canvasTex,
    face,
    screen,
    rrect,
    octo,
    disc,
    plate,
    sheet,
    turn,
    dome,
    lens,
    put,
    layer,
    STILL,
    LIVE,
    join,
    flush,
    mesh,
    screw,
    makeScrews,
    soot,
    sootDisc,
    sootBox,
    knob,
  };
})();
