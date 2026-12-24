'use strict';
/* The weather: not today's report but what is likely at that place, in that month, at that hour. PURE: a function of
   place and time alone (ms), so that the flight, the map and the controllers all see the same.
   A field of pressure wanders over the globe; the wind blows round it; where it is low it rains, as often as the climate
   says (`climate`, from Sleeper). Thunderstorms are things of their own: born, drifting, dying (`storms`).
   Miles, feet, knots, degrees true, hectopascals. */

const WEATHER = (() => {
  const RAD = Math.PI / 180,
    HOUR = 3600e3,
    DAY = 24 * HOUR,
    // prettier-ignore
    KOPPEN = ['sea', 'Af', 'Am', 'Aw', 'BWh', 'BWk', 'BSh', 'BSk', 'Csa', 'Csb', 'Csc', 'Cwa', 'Cwb', 'Cwc', 'Cfa', 'Cfb',
      'Cfc', 'Dsa', 'Dsb', 'Dsc', 'Dsd', 'Dwa', 'Dwb', 'Dwc', 'Dwd', 'Dfa', 'Dfb', 'Dfc', 'Dfd', 'ET', 'EF'];
  /* climate: as likely as it is there · calm: no storms, hardly a bump · stormy: many more of them (WE property) */
  let mood = 'climate';

  const hold = (x, a, b) => (x < a ? a : x > b ? b : x),
    mix = (a, b, t) => a + (b - a) * t,
    ease = (a, b, x) => {
      const t = hold((x - a) / (b - a), 0, 1);
      return t * t * (3 - 2 * t);
    };

  /* ---------- the climates ---------- */
  const grid = (() => {
    const s = typeof DATA_CLIMATE === 'string' ? DATA_CLIMATE : '',
      a = new Uint8Array(720 * 360),
      num = i => {
        const c = s.charCodeAt(i);
        return (c > 92 ? c - 1 : c) - 40;
      };
    let n = 0;
    for (let i = 0; i < s.length; i += 2) {
      const v = num(i),
        k = num(i + 1);
      a.fill(v, n, n + k);
      n += k;
    }
    return a;
  })();
  const kind = (lat, lon) => {
    const y = hold(Math.floor((90 - lat) * 2), 0, 359),
      x = ((Math.floor((lon + 180) * 2) % 720) + 720) % 720;
    return KOPPEN[grid[y * 720 + x]];
  };
  const dayOf = ms => ((ms / DAY) % 365.25) + 1;
  /* 1 at the height of summer, 0 in the depth of winter */
  const summer = (lat, day) => 0.5 + 0.5 * Math.cos((2 * Math.PI * (day - 200)) / 365) * (lat < 0 ? -1 : 1);
  /* → wet: how much of the time something falls, cloud: how much of the sky is covered in the mean, storm: how often a rain
     is a thunderstorm, fog: how often a morning is foggy */
  function climate(K, lat, day) {
    const hot = ease(0.45, 0.9, summer(lat, day)),
      al = Math.abs(lat),
      mk = (wet, cloud, storm, fog = 0.05) => ({ wet, cloud, storm, fog });
    if (K === 'sea') {
      // the belt of thunderstorms follows the sun; the trade winds' seas are fair, the higher ones grey
      const belt = Math.exp(-(((lat - 5 - 5 * Math.cos((2 * Math.PI * (day - 220)) / 365)) / 7) ** 2));
      return mk(
        Math.max(0.42 * belt, 0.05 + 0.3 * ease(28, 50, al)),
        Math.max(0.62 * belt, 0.3 + 0.42 * ease(28, 55, al)),
        Math.max(0.5 * belt, 0.12 * (1 - ease(35, 50, al))),
        0.05
      );
    }
    if (K === 'Af') return mk(0.42, 0.62, 0.55, 0.2);
    if (K === 'Am') return mk(mix(0.14, 0.55, hot), 0.6, 0.5, 0.15);
    if (K === 'Aw') return mk(mix(0.02, 0.4, hot), mix(0.18, 0.62, hot), 0.6, 0.04);
    if (K === 'BWh') return mk(0.012, 0.12, 0.3, 0.01);
    if (K === 'BWk') return mk(0.04, 0.28, 0.15, 0.03);
    if (K === 'BSh') return mk(mix(0.03, 0.14, hot), 0.25, 0.5, 0.02);
    if (K === 'BSk') return mk(0.12, 0.38, 0.35 * hot, 0.05);
    if (K[0] === 'C' && K[1] === 's') return mk(mix(0.32, 0.03, hot), mix(0.6, 0.12, hot), 0.15, 0.08);
    if (K[0] === 'C' && K[1] === 'w') return mk(mix(0.07, 0.42, hot), mix(0.3, 0.68, hot), 0.4 * hot, 0.16);
    if (K === 'Cfa') return mk(0.27, 0.5, 0.45 * hot, 0.1);
    if (K === 'Cfb') return mk(mix(0.36, 0.28, hot), mix(0.72, 0.56, hot), 0.16 * hot, 0.16);
    if (K === 'Cfc') return mk(0.45, 0.76, 0.02, 0.12);
    if (K[0] === 'D' && K[1] === 'w') return mk(mix(0.08, 0.36, hot), mix(0.22, 0.6, hot), 0.3 * hot, 0.08);
    if (K[0] === 'D' && K[1] === 's') return mk(mix(0.32, 0.07, hot), mix(0.6, 0.25, hot), 0.15, 0.06);
    if (K[0] === 'D') return mk(mix(0.36, 0.26, hot), mix(0.7, 0.5, hot), 0.35 * hot, 0.12);
    return mk(0.28, 0.6, 0.02, al > 55 ? 0.16 : 0.05);
  }

  /* ---------- numbers that wander over the globe and through the hours ---------- */
  const { imul, floor, sin, cos, exp, abs, sqrt } = Math;
  function hash(a, b, c, d) {
    let h = imul(a, 374761393) ^ imul(b, 668265263) ^ imul(c, 1440662683) ^ imul(d, 1274126177);
    h = imul(h ^ (h >>> 13), 1103515245) >>> 0;
    h = imul(h ^ (h >>> 16), 2246822519) >>> 0;
    return (h ^ (h >>> 13)) >>> 0;
  }
  const unit = (a, b, c, d) => hash(a, b, c, d) / 4294967296,
    // normal numbers ready made: a place takes one of them by its hash
    NORMAL = Float64Array.from({ length: 4096 }, (_, i) => {
      const u = unit(i, 1, 2, 3),
        v = unit(i, 4, 5, 6);
      return sqrt(-2 * Math.log(1 - u)) * cos(2 * Math.PI * v);
    });
  /* the part of the normal distribution under x (Zelen & Severo) */
  const share = x => {
    const t = 1 / (1 + 0.2316419 * abs(x)),
      p =
        0.3989423 *
        exp((-x * x) / 2) *
        t *
        (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
    return x > 0 ? 1 - p : p;
  };
  /* a normal number at a point: `km` how far, `h` how many hours to another one; `n`: which field */
  function field(lat, lon, ms, km, h, n) {
    const a = lat * RAD,
      o = lon * RAD,
      R = 6371 / km,
      ca = cos(a) * R,
      x = ca * cos(o),
      y = ca * sin(o),
      z = sin(a) * R,
      t = ms / (h * HOUR),
      ix = floor(x),
      iy = floor(y),
      iz = floor(z),
      it = floor(t),
      s3 = f => f * f * (3 - 2 * f),
      fx = s3(x - ix),
      fy = s3(y - iy),
      fz = s3(z - iz),
      ft = s3(t - it);
    let s = 0,
      w2 = 0;
    for (let c = 0; c < 16; c++) {
      const w = (c & 1 ? fx : 1 - fx) * (c & 2 ? fy : 1 - fy) * (c & 4 ? fz : 1 - fz) * (c & 8 ? ft : 1 - ft);
      s += w * NORMAL[hash(ix + (c & 1), iy + ((c >> 1) & 1), iz + ((c >> 2) & 1), it + (c >> 3) + n * 7919) & 4095];
      w2 += w * w;
    }
    return s / sqrt(w2);
  }

  /* ---------- pressure and wind ---------- */
  /* the highs and lows go east with the days */
  const drift = (lon, ms) => lon - (((ms / DAY) * 9) % 360);
  const eddy = (lat, lon, ms) => {
    const l = drift(lon, ms);
    return 0.86 * field(lat, l, ms, 1900, 70, 1) + 0.5 * field(lat, l, ms, 900, 36, 2);
  };
  /* the year's mean by latitude: low at the equator, high over the deserts, low over the stormy seas */
  const MEAN = [
    [0, 1010.5],
    [15, 1013],
    [30, 1018.5],
    [45, 1014],
    [60, 1005],
    [75, 1008],
    [90, 1013],
  ];
  function mean(lat) {
    const al = Math.abs(lat);
    let i = 0;
    while (i < MEAN.length - 2 && al > MEAN[i + 1][0]) i++;
    return mix(MEAN[i][1], MEAN[i + 1][1], ease(MEAN[i][0], MEAN[i + 1][0], al));
  }
  const pressure = (lat, lon, ms) =>
    mean(lat) + (2 + 8.5 * ease(12, 50, Math.abs(lat))) * (mood === 'calm' ? 0.5 : 1) * eddy(lat, lon, ms);
  /* the wind round the highs and lows, m/s east and north, where the ground does not hold it */
  function round(lat, lon, ms) {
    const d = 1.2, // degrees
      c = Math.max(0.1, Math.cos(lat * RAD)),
      p = pressure(lat, lon, ms),
      la = lat > 88 ? lat - d : lat,
      px = ((pressure(lat, lon + d / c, ms) - p) * 100) / (d * 111195),
      py = ((pressure(la + d, lon, ms) - (la === lat ? p : pressure(la, lon, ms))) * 100) / (d * 111195),
      // (near the equator the rule fails: the turn of the earth is taken as at 14 degrees)
      s = Math.sin(lat * RAD),
      f = 1.458e-4 * (Math.abs(s) < 0.24 ? 0.24 * (lat < 0 ? -1 : 1) : s),
      x = -py / (1.2 * f),
      y = px / (1.2 * f),
      v = Math.hypot(x, y),
      k = v > 24 ? (24 + (v - 24) * 0.3) / v : 1;
    return [x * k, y * k];
  }
  /* { dir (from, true), kt } at a height over the sea */
  function wind(lat, lon, ft, ms) {
    let [x, y] = round(lat, lon, ms);
    // near the ground half as strong, and across towards the low
    const free = ease(-500, 4500, ft),
      k = mix(0.5, 1, free),
      a = mix(24, 0, free) * RAD * (lat < 0 ? -1 : 1),
      u = (x * Math.cos(a) - y * Math.sin(a)) * k,
      v = (x * Math.sin(a) + y * Math.cos(a)) * k,
      // aloft the west wind of the middle latitudes, strongest in winter and about 36 000 feet
      up = Math.pow(hold((ft - 4000) / 32000, 0, 1), 1.15) * (ft > 38000 ? hold(1 - (ft - 38000) / 45000, 0.4, 1) : 1),
      cold = 1 - summer(lat, dayOf(ms)),
      at = 45 - 11 * cold,
      jet = (17 + 20 * cold) * Math.exp(-(((Math.abs(lat) - at) / 14) ** 2)) - 4 * Math.exp(-((lat / 10) ** 2));
    x = u * (1 + 0.7 * up) + jet * up * (1 + 0.45 * hold(field(lat, drift(lon, ms), ms, 1500, 40, 3), -1.6, 1.8));
    y = v * (1 + 0.7 * up);
    return { dir: (Math.atan2(-x, -y) / RAD + 360) % 360, kt: Math.hypot(x, y) * 1.944 };
  }

  /* ---------- rain and cloud ---------- */
  /* 0 … 1, every value as likely as any other; high where the pressure is low */
  const damp = (lat, lon, ms) =>
    share((-0.62 * eddy(lat, lon, ms) + 0.78 * field(lat, drift(lon, ms), ms, 420, 14, 4)) / 0.99);
  const hourOf = (lon, ms) => (((ms / HOUR + lon / 15) % 24) + 24) % 24;
  const noonish = h => ease(10, 15, h) * (1 - ease(19, 23, h));
  /* → { cover, rain, storm (how much of a thundery kind it is), fog } 0 … 1 */
  function sky(lat, lon, ms) {
    const K = kind(lat, lon),
      C = climate(K, lat, dayOf(ms)),
      u = damp(lat, lon, ms),
      over = u - (1 - C.wet),
      rain = over > 0 ? 0.12 + 0.88 * ease(0, 1, over / (C.wet * 0.9)) : 0,
      h = hourOf(lon, ms),
      dawn = ease(2, 5, h) * (1 - ease(8.5, 11, h));
    return {
      rain,
      cover: Math.max(ease(0.62 - C.cloud, 1.38 - C.cloud, u), ease(-0.08, 0, over)),
      storm: C.storm * (0.3 + 0.7 * (K === 'sea' ? 0.6 : noonish(h))),
      fog: rain > 0 ? 0 : dawn * ease(1 - 2 * C.fog, 1 - C.fog, share(field(lat, lon, ms, 300, 8, 5))),
    };
  }

  /* ---------- thunderstorms ---------- */
  /* Squares of a degree or so; in each, every SLOT hours, one may be born, if the weather there is of that kind. It lives
     no longer than a slot, so two slots are all there is to look at. A storm: { id, at0, lat0, lon0, t0, life (ms), r (nm),
     top (ft), dir, kt (its drift) } */
  const SLOT = 2.5 * HOUR,
    born = new Map();
  function one(i, j, n, slot) {
    const key = `${i},${j},${slot}`;
    let s = born.get(key);
    if (s !== undefined) return s;
    if (born.size > 9000) born.clear();
    s = null;
    const lat0 = i + unit(i, j, slot, 11),
      lon0 = ((j + unit(i, j, slot, 12)) / n) * 360 - 180,
      t0 = (slot + unit(i, j, slot, 13)) * SLOT,
      dice = unit(i, j, slot, 14);
    if (mood !== 'calm' && dice < (mood === 'stormy' ? 0.7 : 0.45) && Math.abs(lat0) < 72) {
      const K = kind(lat0, lon0),
        C = climate(K, lat0, dayOf(t0)),
        w = sky(lat0, lon0, t0),
        // (they stand in and round the rain, not under a clear high)
        near = ease(1 - 1.9 * C.wet - 0.02, 1 - 0.5 * C.wet, damp(lat0, lon0, t0)),
        p = mood === 'stormy' ? 0.12 + 0.55 * near : 0.95 * w.storm * near;
      if (dice < p) {
        const size = unit(i, j, slot, 15),
          v = wind(lat0, lon0, 18000, t0),
          warm = 1 - ease(20, 60, Math.abs(lat0));
        s = {
          id: hash(i, j, slot, 16),
          lat0,
          lon0,
          t0,
          life: (0.5 + 0.5 * unit(i, j, slot, 17)) * SLOT,
          r: 4.5 + 10 * size * size + 2 * unit(i, j, slot, 18),
          top: 27000 + 15000 * size + 9000 * warm,
          dir: (v.dir + 180) % 360,
          kt: Math.min(45, v.kt * 0.7),
        };
      }
    }
    born.set(key, s);
    return s;
  }
  /* where a storm is and how strong, 0 … 1 (0: not yet, or no more) */
  const force = (s, ms) => {
    const f = (ms - s.t0) / s.life;
    return f <= 0 || f >= 1 ? 0 : Math.min(1, ease(0, 0.28, f) * (1 - ease(0.62, 1, f)) * 1.05);
  };
  const place = (s, ms) => NAV.onward(s.lat0, s.lon0, s.dir, (s.kt * (ms - s.t0)) / HOUR);
  /* the storms within so many miles: [{ s, id, lat, lon, r, top, force, nm }], the nearest first */
  function storms(lat, lon, nm, ms) {
    const out = [],
      far = nm + 50,
      slot = Math.floor(ms / SLOT),
      wide = hold(Math.cos(Math.min(89, Math.abs(lat) + far / 60) * RAD), 0.05, 1);
    for (let i = Math.floor(lat - far / 60); i <= lat + far / 60; i++) {
      if (i < -90 || i > 89) continue;
      const n = Math.max(1, Math.round(360 * Math.cos((i + 0.5) * RAD))),
        half = Math.min(n / 2, ((far / 60 / wide) * n) / 360),
        c = ((lon + 180) / 360) * n;
      for (let j = Math.floor(c - half); j <= c + half; j++) {
        const q = ((j % n) + n) % n;
        for (const k of [slot, slot - 1]) {
          const s = one(i, q, n, k),
            f = s ? force(s, ms) : 0;
          if (f < 0.05) continue;
          const [la, lo] = place(s, ms),
            d = NAV.dist(lat, lon, la, lo),
            r = s.r * (0.55 + 0.45 * f);
          if (d - r < nm) out.push({ s, id: s.id, lat: la, lon: lo, r, top: s.top * (0.7 + 0.3 * f), force: f, nm: d });
        }
      }
    }
    return out.sort((a, b) => a.nm - b.nm);
  }

  /* ---------- at the aeroplane ---------- */
  /* → { veil: how much of the sun the cloud takes, wet: rain or snow on the windows, ice, rough: how it shakes, all 0 … 1;
     near: the nearest storm or null }. `ground`: the height under it */
  function here(lat, lon, ft, ms, ground = 0) {
    const w = sky(lat, lon, ms),
      up = Math.max(0, ft - ground),
      list = storms(lat, lon, 40, ms),
      calm = mood === 'calm' ? 0.35 : 1,
      base = w.rain > 0 ? 1200 : w.fog > 0.3 ? 0 : 3200,
      top = w.rain > 0 ? 13000 + 12000 * w.rain : w.fog > 0.3 ? 700 : base + 2000 + 6000 * w.cover,
      // here a cloud, there a gap
      patch = ease(1 - w.cover - 0.12, 1 - w.cover + 0.12, share(field(lat, lon, ms, 14, 2, 6))),
      cloud = Math.max(w.rain > 0 ? 1 : patch * ease(0.05, 0.2, w.cover), w.fog),
      inside = ease(base - 500, base + 300, up) * (1 - ease(top - 600, top + 500, up)),
      T = 15 - 0.00198 * ft + warmth(lat, ms) * (1 - hold(ft / 40000, 0, 1));
    let veil = Math.max(cloud * (up < top ? 0.93 : 0), 0.12 * w.cover),
      rough = 0,
      wet = up < top ? w.rain : 0;
    // a storm: worst in it, felt some miles about it, and over its top
    for (const s of list) {
      if (ft > s.top + 5000) continue;
      const k = s.force * (1 - ease(s.r * 0.6, s.r + 11, s.nm)) * (ft > s.top ? 0.6 : 1);
      rough = Math.max(rough, k);
      if (s.nm < s.r && ft < s.top) {
        veil = 1;
        wet = Math.max(wet, s.force);
      }
    }
    // clear air: now and then, in the strong winds high up
    if (ft > 20000)
      rough = Math.max(
        rough,
        0.5 * ease(0.8, 0.97, share(field(lat, lon, ms, 260, 4, 7))) * hold(wind(lat, lon, ft, ms).kt / 110, 0.25, 1)
      );
    // low down: the sun's warmth rising, the wind over the ground
    if (up < 9000) {
      const v = wind(lat, lon, ground, ms).kt,
        hot = noonish(hourOf(lon, ms)) * summer(lat, dayOf(ms)) * (1 - w.cover) * 0.3;
      rough = Math.max(rough, (1 - up / 9000) * (hot + hold((v - 8) / 40, 0, 0.55)));
    }
    if (inside > 0.5) rough = Math.max(rough, 0.12 * cloud + 0.2 * w.rain);
    return {
      veil,
      wet,
      ice: inside * cloud > 0.5 && T < 1 && T > -22 ? 1 : 0,
      rough: hold(rough * calm, 0, 1),
      near: list[0] || null,
    };
  }

  /* ---------- as it is told ---------- */
  /* how much warmer than the standard air it is at sea level */
  const warmth = (lat, ms) => {
    const al = Math.abs(lat);
    return mix(12, -16, ease(8, 72, al)) + (summer(lat, dayOf(ms)) - 0.5) * 24 * ease(8, 55, al);
  };
  /* °C on the ground, roughly */
  function degrees(lat, lon, ft, ms) {
    const K = kind(lat, lon),
      w = sky(lat, lon, ms),
      day = K === 'sea' ? 1.5 : K[0] === 'B' ? 7 : 4,
      desert = K[0] === 'B' ? 4 : 0,
      sun = Math.cos((2 * Math.PI * (hourOf(lon, ms) - 15)) / 24) * day * (1 - 0.6 * w.cover),
      // (inland the year swings farther than by the sea)
      far = K[0] === 'D' ? 1.5 : K === 'sea' || K === 'Cfb' ? 0.55 : 1,
      al = Math.abs(lat),
      T =
        15 +
        mix(12, -16, ease(8, 72, al)) * (K === 'Cfb' || K === 'sea' ? 0.75 : 1) +
        (summer(lat, dayOf(ms)) - 0.5) * 24 * far * ease(8, 55, al) -
        0.00185 * ft;
    return T + desert * summer(lat, dayOf(ms)) + sun + 3 * hold(field(lat, lon, ms, 900, 60, 8), -2, 2) - 2 * w.rain;
  }
  /* { wind, qnh, t, words } at an airport */
  function report(a, ms) {
    const w = sky(a.lat, a.lon, ms),
      t = Math.round(degrees(a.lat, a.lon, a.elev, ms)),
      s = storms(a.lat, a.lon, 12, ms)[0],
      falls = t <= 0 ? 'SNOW' : 'RAIN';
    let words = 'CLEAR';
    if (s && s.force > 0.25) words = s.nm < s.r + 3 ? 'THUNDERSTORM' : 'THUNDERSTORM NEARBY';
    else if (w.rain > 0) words = (w.rain < 0.4 ? 'LIGHT ' : w.rain > 0.8 ? 'HEAVY ' : '') + falls;
    else if (w.fog > 0.4) words = 'FOG';
    else if (w.cover > 0.8) words = 'OVERCAST';
    else if (w.cover > 0.35) words = 'BROKEN CLOUD';
    else if (w.cover > 0.12) words = 'FEW CLOUDS';
    return { wind: wind(a.lat, a.lon, a.elev, ms), qnh: qnh(a.lat, a.lon, ms), t, words };
  }
  const qnh = (lat, lon, ms) => hold(Math.round(pressure(lat, lon, ms)), 965, 1045);

  return {
    kind,
    climate,
    field,
    share,
    pressure,
    qnh,
    wind,
    sky,
    storms,
    force,
    place,
    here,
    degrees,
    report,
    get mood() {
      return mood;
    },
    set mood(v) {
      if (v === mood) return;
      mood = v;
      born.clear();
    },
  };
})();
