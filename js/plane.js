'use strict';
/* The aeroplane: a wide twin of our own, of the size a 1980s long-haul twin was. PURE. Forces in newtons, masses in kg. */

const PLANE = (() => {
  const EMPTY = 86000,
    LOAD = 26000, // people and their bags
    TANKS = 84000,
    MOST = 196000,
    S = 283, // m² of wing
    THRUST = 540000, // both engines, standing at sea level
    G = 9.80665,
    KT = 0.514444;
  /* by the flaps' setting: lift at no angle, more drag, the most lift */
  const FLAPS = [0, 1, 5, 15, 20, 25, 30],
    CL0 = [0.26, 0.4, 0.5, 0.64, 0.74, 0.88, 0.98],
    CDF = [0, 0.007, 0.015, 0.028, 0.038, 0.055, 0.07],
    CLM = [1.45, 1.75, 1.95, 2.15, 2.3, 2.45, 2.6];
  const by = (tab, f) => {
    let i = 0;
    while (i < FLAPS.length - 2 && f > FLAPS[i + 1]) i++;
    const t = Math.min(1, Math.max(0, (f - FLAPS[i]) / (FLAPS[i + 1] - FLAPS[i])));
    return tab[i] + (tab[i + 1] - tab[i]) * t;
  };
  /* the slowest it flies straight, knots indicated */
  const stall = (kg, flap) => Math.sqrt((2 * kg * G) / (1.225 * S * by(CLM, flap))) / KT;
  /* its speeds for a mass: rotation, the safe climb, over the threshold; the least with each setting of the flaps */
  function speeds(kg) {
    const vref = 1.3 * stall(kg, 30),
      vr = Math.max(118, 1.16 * stall(kg, 15));
    return {
      vref,
      vr,
      v2: vr + 7,
      least: { 0: vref + 78, 1: vref + 58, 5: vref + 38, 15: vref + 22, 20: vref + 18, 25: vref + 10, 30: vref + 5 },
    };
  }
  const q = (tas, rho) => 0.5 * rho * (tas * KT) ** 2;
  /* lift coefficient, drag */
  const lift = (kg, tas, rho, bank = 0) => (kg * G) / Math.cos(bank) / Math.max(1, q(tas, rho) * S);
  function drag(kg, tas, rho, m, { flap = 0, gear = 0, brake = 0, bank = 0 } = {}) {
    const cl = Math.min(by(CLM, flap), lift(kg, tas, rho, bank)),
      // (near the speed of sound the drag rises steeply)
      wave = m > 0.78 ? 4.5 * (m - 0.78) ** 2 : 0;
    return q(tas, rho) * S * (0.019 + 0.042 * cl * cl + by(CDF, flap) + 0.018 * gear + 0.045 * brake + wave);
  }
  /* the most thrust there is, at a density and a Mach number */
  const thrust = (rho, m) => THRUST * Math.pow(rho / 1.225, 0.9) * (1 - 0.35 * m);
  /* the engines: how fast the fan turns (N1, %) for a part 0 … 1 of that, and back */
  const n1Of = x => 22 + 80 * Math.sqrt(Math.max(0, x)),
    partOf = n1 => Math.max(0, (n1 - 22) / 80) ** 2;
  const IDLE = { ground: 25.5, air: 33 },
    TAKEOFF = 0.93,
    climb = ft => 0.72 + 0.14 * Math.min(1, ft / 30000);
  /* kilograms an hour, one engine giving `n` newtons */
  const flow = (n, m, ft) => Math.max(560 - ft * 0.006, n * (0.034 + 0.034 * m));
  /* the fuel for a way of so many miles, with what must be left over; more than TANKS: too far. `tail`: the wind behind
     it on the whole, knots (before it: less than 0): what counts are the miles through the air */
  const fuelFor = (nm, tail = 0) => {
    const air = (nm * 452) / Math.max(250, 452 + tail);
    return 9000 + air * 9.6 + air * air * 0.00062;
  };

  return {
    EMPTY,
    LOAD,
    TANKS,
    MOST,
    S,
    G,
    KT,
    FLAPS,
    CL0,
    by,
    stall,
    speeds,
    lift,
    drag,
    thrust,
    n1Of,
    partOf,
    IDLE,
    TAKEOFF,
    climb,
    flow,
    fuelFor,
  };
})();
