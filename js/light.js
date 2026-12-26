'use strict';
/* The light on the panel. The sun comes in by the side windows: a cabin's walls stand round the panel, never seen, and
   cast their shadow, so what falls on the panel is a window's shape. Everything else — the sky in the windows, the dim
   cabin behind the pilot — is a small room the metal and the glass give back (an environment map). By night the integral
   lighting shines through the lettering, and a weak flood falls from under the glareshield.
   `set({ el, rel, roll, pitch, veil })`: the sun's height and its bearing from the nose, how the aeroplane leans
   (degrees), how much of the sun the clouds take (0 … 1). `flash(k)`: a lightning's light, by night. */

const LIGHT = (() => {
  let sun,
    flood,
    pmrem,
    env = null,
    room,
    sky,
    W = [],
    cabin;
  const st = { el: null, rel: null, roll: 0, pitch: 0, veil: 0, flash: 0 };
  const WALL = 118, // cm from the panel's middle to the side windows
    WARM = new THREE.Color('#ffcd90'),
    LAMP = new THREE.Color('#ffb468'),
    BOLT = new THREE.Color('#c9d8ff'),
    AHEAD = new THREE.Vector3(0, 0, -1),
    RIGHT = new THREE.Vector3(1, 0, 0);

  function init(scene) {
    sun = new THREE.DirectionalLight('#ffffff', 0);
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(CFG.low ? 1024 : 2048);
    sun.shadow.autoUpdate = false;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.02;
    sun.shadow.radius = 2.5;
    const c = sun.shadow.camera;
    // (the panel as far as 21:9 shows it; beyond, no shadow falls)
    c.left = -56;
    c.right = 56;
    c.top = 34;
    c.bottom = -34;
    c.layers.set(KIT.STILL);
    c.layers.enable(KIT.LIVE);
    sun.layers.enableAll();
    c.near = 1;
    c.far = 420;
    scene.add(sun, sun.target);
    flood = new THREE.PointLight('#ffb468', 0, 0, 1.4);
    flood.position.set(0, 27, 24);
    flood.layers.enableAll();
    scene.add(flood);

    // the cabin's walls: they cast a shadow and are not drawn
    const mat = new THREE.MeshBasicNodeMaterial();
    mat.colorWrite = false;
    mat.depthWrite = false;
    cabin = new THREE.Group();
    const slab = (w, h, d, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      m.frustumCulled = false;
      cabin.add(m);
    };
    for (const e of [-1, 1]) {
      const x = e * WALL;
      slab(2, 160, 400, x, -80 - 4, 60); // under the windows
      slab(2, 60, 400, x, 74 + 30, 60); // over them
      slab(3, 110, 9, x, 36, 66); // the post between the two
      slab(2, 110, 200, x, 36, 122 + 100);
      slab(2, 110, 40, x, 36, -22);
    }
    slab(230, 2, 400, 0, 104, 120);
    KIT.layer(cabin, KIT.STILL);
    scene.add(cabin);

    // the room that is mirrored
    room = new THREE.Scene();
    const flat = c => new THREE.MeshBasicNodeMaterial({ color: c, side: THREE.DoubleSide });
    room.add(
      new THREE.Mesh(new THREE.BoxGeometry(240, 180, 420), Object.assign(flat('#ffffff'), { side: THREE.BackSide }))
    );
    room.children[0].position.set(0, 0, 60);
    const pane = (w, h, x, y, z, ry, rx = 0) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), flat('#ffffff'));
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, 0);
      room.add(m);
      return m;
    };
    // the windscreens over the glareshield, the side windows, a dim lamp over the pilots, their seats
    for (const e of [-1, 1]) {
      W.push(pane(100, 44, e * 54, 48, -40, -e * 0.35));
      W.push(pane(56, 48, e * 118, 32, 34, (-e * Math.PI) / 2));
      W.push(pane(46, 44, e * 118, 32, 98, (-e * Math.PI) / 2));
      room.userData['seat' + e] = pane(52, 95, e * 44, -28, 118, 0);
    }
    room.userData.lamp = pane(60, 24, 0, 88, 90, 0, Math.PI / 2);
    // light lying on the bulkhead behind the pilots: what a pane of glass on the panel gives back
    for (const e of [-1, 1]) {
      const m = pane(46, 26, e * 74, 66, 262, Math.PI);
      m.rotation.z = e * 0.3;
      room.userData['patch' + e] = m;
    }
    pmrem = new THREE.PMREMGenerator(renderer);
    sky = new THREE.Color();
  }

  /* how bright the day is by the sun's height: 0 night … 1 day */
  const GREY = new THREE.Color();
  const dayAt = el => smoothstep(-9, 14, el);
  const HORIZON = [
    [-10, '#0a1226'],
    [-4, '#3c4668'],
    [0, '#c98a62'],
    [6, '#e2c49c'],
    [16, '#c9dcea'],
    [90, '#bcd8f2'],
  ];
  function skyColor(el, out) {
    let i = 0;
    while (i < HORIZON.length - 2 && el > HORIZON[i + 1][0]) i++;
    const [a, c] = HORIZON[i],
      [b, d] = HORIZON[i + 1];
    return out.set(c).lerp(new THREE.Color(d), clamp((el - a) / (b - a), 0, 1));
  }

  function set({ el, rel, roll = 0, pitch = 0, veil = 0 }) {
    // (by night the leaning changes nothing)
    if (el < -2) roll = pitch = 0;
    const fine = CFG.low ? 0.3 : 0.12;
    if (
      st.el !== null &&
      Math.abs(el - st.el) < fine &&
      Math.abs(((rel - st.rel + 540) % 360) - 180) < fine &&
      Math.abs(roll - st.roll) < fine * 2 &&
      Math.abs(pitch - st.pitch) < fine * 2 &&
      Math.abs(veil - st.veil) < 0.03
    )
      return false;
    Object.assign(st, { el, rel, roll, pitch, veil });
    const day = dayAt(el),
      e = el * DEG,
      a = rel * DEG;
    // where it stands for the cabin, which leans with the aeroplane: right wing down, it climbs on that side
    sun.position.set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
    sun.position
      .applyAxisAngle(AHEAD, -roll * DEG)
      .applyAxisAngle(RIGHT, -pitch * DEG)
      .multiplyScalar(300);
    const low = clamp(el / 25, 0, 1);
    sun.color.set('#ff9a4d').lerp(new THREE.Color('#fff3e0'), Math.sqrt(low));
    sun.intensity = 6.5 * smoothstep(-0.5, 7, el) * (1 - 0.985 * smoothstep(0.05, 0.9, veil));
    // (behind the panel or down it is dark, never `visible = false`: with a light more or less three.js makes every
    // material anew, and the picture stands still for a third of a second and longer)
    if (sun.position.z <= 0) sun.intensity = 0;
    sun.shadow.needsUpdate = sun.intensity > 0;

    skyColor(el, sky);
    // (under or in the clouds the light comes from everywhere, grey)
    const l = 0.3 * sky.r + 0.6 * sky.g + 0.1 * sky.b;
    sky.lerp(GREY.setRGB(l, l, l * 1.04), 0.8 * veil);
    const bright = lerp(0.015, 1, Math.pow(day, 1.6)) * (1 - 0.45 * veil);
    room.children[0].material.color.set('#99958c').multiplyScalar(lerp(0.006, 0.95, day));
    W.forEach((w, i) => {
      // (the side the sun stands on is the brighter one)
      const side = i < 3 ? -1 : 1,
        s = 1 + 0.55 * side * Math.sin(a) * low * (1 - veil);
      w.material.color.copy(sky).multiplyScalar(bright * s * (i % 3 ? 13 : 9));
    });
    for (const k of [-1, 1]) room.userData['seat' + k].material.color.set('#1b1a19').multiplyScalar(lerp(0.05, 1, day));
    for (const k of [-1, 1]) room.userData['patch' + k].material.color.copy(sky).multiplyScalar(bright * 9 + 0.05);
    room.userData.lamp.material.color.copy(WARM).multiplyScalar(lerp(0.55, 0.4, day));
    // (the mirrored room costs more than a shadow: made anew only when it would look another)
    if (
      st.envEl === undefined ||
      Math.abs(el - st.envEl) > 0.6 ||
      Math.abs(((rel - st.envRel + 540) % 360) - 180) > 8 ||
      Math.abs(veil - st.envVeil) > 0.12
    ) {
      // (always into the same picture: with a new one three.js makes every material anew, a third of a second)
      env = pmrem.fromScene(room, 0.012, 1, 1000, { renderTarget: env, size: CFG.low ? 128 : 256 });
      scene.environment = env.texture;
      st.envEl = el;
      st.envRel = rel;
      st.envVeil = veil;
    }
    glow();
    return true;
  }
  /* the flood under the glareshield; for the moment of a lightning the same lamp is its light in a side window (one light
     more would cost every frame) */
  function lamp() {
    const k = st.flash;
    flood.intensity = (CB.dead('flood') ? 0 : lerp(75, 0, smoothstep(0, 0.6, dayAt(st.el)))) + 2600 * k;
    flood.color.copy(LAMP).lerp(BOLT, Math.min(1, k * 8));
    if (k > 0.02) flood.position.set(st.bolt * 95, 38, 58);
    else flood.position.set(0, 27, 24);
  }
  /* 0 … 1, from the left (−1) or the right (1); → whether the panel looks another now */
  function flash(k, side = 1) {
    if (dayAt(st.el) > 0.45) k = 0;
    if (Math.abs(k - st.flash) < 0.02 && !(k === 0 && st.flash)) return false;
    st.flash = k;
    st.bolt = side;
    lamp();
    return true;
  }
  /* the integral lighting: turned down by day, when it would not be seen anyway */
  function glow() {
    lamp();
    const night = 1 - smoothstep(0.25, 0.95, dayAt(st.el)),
      k = (CFG.light / 100) * (CB.dead('back') ? 0 : DESK.LIGHT[DESK.lightAt]);
    KIT.U.back.value.copy(WARM).multiplyScalar(lerp(0.05, 0.78, night) * k);
    KIT.U.ring.value.copy(WARM).multiplyScalar(CB.dead('clock') ? 0 : lerp(0.7, 0.55, night) * k);
  }

  return {
    init,
    set,
    flash,
    glow,
    st,
    get sun() {
      return sun;
    },
    get day() {
      return dayAt(st.el);
    },
  };
})();
