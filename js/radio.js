'use strict';
/* The navigation receiver. PURE. `RADIO.read(mhz, course, lat, lon, ft)` → what it hears on a frequency: the VOR (or a
   DME alone) nearest within reach, or a runway's localizer: { kind 'VOR' | 'DME' | 'ILS', id, name, nm, to (the bearing
   to it, magnetic), radial, dev (dots off the course), way (1 to the station, −1 from it) }, or null.
   Localizers' frequencies are not in the tables: each runway's end has one of its own, always the same. */

const RADIO = (() => {
  // the localizers' channels: the odd tenths from 108.10 to 111.95
  const CHANNELS = [];
  for (let k = 0; k < 20; k++) for (const h of [0, 0.05]) CHANNELS.push(+(108.1 + k * 0.2 + h).toFixed(2));
  const hash = s => {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    return h >>> 0;
  };
  /* all ends of an airport have channels of their own */
  const kept = new Map();
  function ils(end) {
    const a = end.apt;
    if (!kept.has(a.icao)) {
      const m = new Map(),
        used = new Set();
      for (const e of a.ends) {
        let k = hash(a.icao + e.id) % CHANNELS.length;
        while (used.has(k) && used.size < CHANNELS.length) k = (k + 1) % CHANNELS.length;
        used.add(k);
        m.set(e.id, CHANNELS[k]);
      }
      kept.set(a.icao, m);
    }
    return kept.get(a.icao).get(end.id);
  }
  /* as far as it is heard: the horizon from that height, and no farther than its power */
  const reach = ft => Math.min(150, 25 + 1.23 * Math.sqrt(Math.max(0, ft)));
  const same = (a, b) => Math.abs(a - b) < 0.02;

  function read(mhz, course, lat, lon, ft) {
    const far = reach(ft);
    // a localizer, from the runway's front side
    if (mhz < 112)
      for (const [i, d] of NAV.nearAirports(lat, lon, 30))
        for (const e of NAV.airports[i].ends) {
          if (!same(ils(e), mhz)) continue;
          // (seen from the runway: over ten miles north turns by a tenth of a degree)
          const off = NAV.turn(e.brg + 180, NAV.bearing(e.lat, e.lon, lat, lon));
          if (Math.abs(off) > 70 && d > 3) continue;
          const nm = NAV.dist(lat, lon, e.lat, e.lon);
          return {
            kind: 'ILS',
            id: 'I' + e.id,
            name: e.apt.icao + ' ' + e.id,
            nm,
            to: NAV.magnetic(NAV.bearing(lat, lon, e.lat, e.lon), lat, lon),
            radial: 0,
            dev: Math.max(-2.5, Math.min(2.5, off * 0.9)),
            way: 1,
            end: e,
          };
        }
    for (const [i, d] of NAV.nearBeacons(lat, lon, far)) {
      const b = NAV.beacons[i];
      if (b.kind === 'N' || !same(b.freq, mhz)) continue;
      const radial = NAV.magnetic(NAV.bearing(b.lat, b.lon, lat, lon), b.lat, b.lon),
        to = NAV.magnetic(NAV.bearing(lat, lon, b.lat, b.lon), lat, lon);
      if (b.kind === 'D') return { kind: 'DME', id: b.id, name: b.name, nm: d, to, radial, dev: 0, way: 0, b };
      // off the course: to the station while it is flown towards, from it beyond
      const back = NAV.turn(course, radial),
        way = Math.abs(back) > 90 ? 1 : -1,
        off = way > 0 ? NAV.turn(course, radial + 180) : -back;
      return {
        kind: 'VOR',
        id: b.id,
        name: b.name,
        nm: d,
        to,
        radial,
        dev: Math.max(-2.5, Math.min(2.5, off / 5)),
        way,
        b,
      };
    }
    return null;
  }
  /* the VOR a crew would listen to: near and rather ahead */
  function best(lat, lon, trk, ft) {
    let got = null,
      least = Infinity;
    for (const [i, d] of NAV.nearBeacons(lat, lon, reach(ft))) {
      const b = NAV.beacons[i];
      if (b.kind !== 'V' || !(b.freq >= 108 && b.freq < 118)) continue;
      const v = d * (1 + Math.abs(NAV.turn(trk, NAV.bearing(lat, lon, b.lat, b.lon))) / 60);
      if (v < least) [got, least] = [b, v];
    }
    return got;
  }
  return { read, ils, best, reach, CHANNELS };
})();
