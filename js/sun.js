'use strict';
/* The sun where the train really is. PURE: the time comes in as milliseconds since 1970 (UTC), nothing reads a clock.
   A short form of the astronomical almanac's (about a hundredth of a degree): enough for a sky. */

const SUN = (() => {
  const RAD = Math.PI / 180;
  /* elevation and azimuth in degrees (azimuth from north, clockwise) */
  function at(ms, lat, lon) {
    const d = ms / 86400000 + 2440587.5 - 2451545.0,
      g = (357.529 + 0.98560028 * d) * RAD,
      q = 280.459 + 0.98564736 * d,
      L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD,
      e = (23.439 - 0.00000036 * d) * RAD,
      ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)),
      dec = Math.asin(Math.sin(e) * Math.sin(L)),
      gmst = (18.697374558 + 24.06570982441908 * d) * 15,
      H = (gmst + lon) * RAD - ra,
      la = lat * RAD;
    const el = Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(H)),
      az = Math.atan2(
        -Math.cos(dec) * Math.sin(H),
        Math.sin(dec) * Math.cos(la) - Math.cos(dec) * Math.sin(la) * Math.cos(H)
      );
    return { el: el / RAD, az: (((az / RAD) % 360) + 360) % 360 };
  }

  /* the sun's direction in the scene: +X the way the train runs (its heading, degrees from north), +Z its right-hand
     side (where the camera is), +Y up */
  function dir(s, heading) {
    const el = s.el * RAD,
      a = (s.az - heading) * RAD,
      h = Math.cos(el);
    return [h * Math.cos(a), Math.sin(el), h * Math.sin(a)];
  }

  return { at, dir };
})();
