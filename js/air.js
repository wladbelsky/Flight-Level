'use strict';
/* The air: the standard atmosphere, the speeds in it, the wind and the pressure. PURE: time comes in as milliseconds.
   Heights in feet, speeds in knots. Till stage 8 brings the weather, wind and pressure are a smooth field made up here. */

const AIR = (() => {
  const T0 = 288.15,
    P0 = 101325,
    A0 = 661.47;
  const out = { T: T0, p: P0, rho: 1.225, a: A0 };
  /* the air at a height: K, Pa, kg/m³, the speed of sound (one object, used again) */
  function at(ft) {
    const h = ft * 0.3048;
    out.T = h < 11000 ? T0 - 0.0065 * h : 216.65;
    out.p = h < 11000 ? P0 * Math.pow(out.T / T0, 5.2559) : 22632 * Math.exp(-(h - 11000) / 6341.62);
    out.rho = out.p / (287.05 * out.T);
    out.a = A0 * Math.sqrt(out.T / T0);
    return out;
  }
  /* indicated speed → Mach number, and back (the needle's own errors left out) */
  function mach(ias, ft) {
    const qc = P0 * (Math.pow(1 + 0.2 * (ias / A0) ** 2, 3.5) - 1);
    return Math.sqrt(5 * (Math.pow(qc / at(ft).p + 1, 2 / 7) - 1));
  }
  function ias(m, ft) {
    const qc = at(ft).p * (Math.pow(1 + 0.2 * m * m, 3.5) - 1);
    return A0 * Math.sqrt(5 * (Math.pow(qc / P0 + 1, 2 / 7) - 1));
  }
  const tas = (v, ft) => mach(v, ft) * at(ft).a;

  /* a number 0 … 1 that wanders smoothly over the globe and through the hours; `n`: which one */
  function wander(lat, lon, ms, n) {
    const t = ms / 3600e3,
      r = Math.PI / 180,
      a = Math.sin(lat * r * 7 + n * 1.7 + t * 0.05) + Math.sin(lon * r * 5 - n * 2.3 + t * 0.07),
      b = Math.sin((lat + lon) * r * 4 + n * 4.1 - t * 0.045) + Math.sin((lat - lon) * r * 9 + n * 0.9 + t * 0.11);
    return Math.min(1, Math.max(0, 0.5 + (a + b) * 0.16));
  }
  /* the wind { dir (from, true), kt } */
  function wind(lat, lon, ft, ms) {
    const d = wander(lat, lon, ms, 1) * 540,
      k = 2 + wander(lat, lon, ms, 2) * 18,
      up = Math.min(1, ft / 34000),
      jet = 85 * Math.exp(-(((Math.abs(lat) - 42) / 15) ** 2)) * (0.5 + wander(lat, lon, ms, 3)),
      j = 270 + (wander(lat, lon, ms, 4) - 0.5) * 70,
      r = Math.PI / 180,
      // (near the ground the ground's, aloft the jet's)
      x = Math.sin(d * r) * k * (1 - up) + Math.sin(j * r) * (8 + jet) * up,
      y = Math.cos(d * r) * k * (1 - up) + Math.cos(j * r) * (8 + jet) * up;
    return { dir: (Math.atan2(x, y) / r + 360) % 360, kt: Math.hypot(x, y) };
  }
  const qnh = (lat, lon, ms) => Math.round(1013 + (wander(lat, lon, ms, 5) - 0.5) * 44);

  return { at, mach, ias, tas, wander, wind, qnh };
})();
