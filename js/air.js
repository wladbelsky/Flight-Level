'use strict';
/* The air: the standard atmosphere and the speeds in it. PURE. Heights in feet, speeds in knots. */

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

  /* the wind { dir (from, true), kt } and the pressure are the weather's (js/weather.js) */
  const wind = (lat, lon, ft, ms) => WEATHER.wind(lat, lon, ft, ms),
    qnh = (lat, lon, ms) => WEATHER.qnh(lat, lon, ms);

  return { at, mach, ias, tas, wind, qnh };
})();
