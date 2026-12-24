'use strict';
/* What may happen on a flight, now and then. PURE. `EVENTS.plan(rnd, often, nm)` throws the dice once, on the stand: a
   list of { k, x (0 … 1: when, how much), sec (how long), i (which engine) }; js/flight.js lets each come when its time is
   there. At most one fault and one trouble on arrival a flight. Fog is no matter of dice: it is the weather's
   (`sight`), and so is a landing broken off because nothing was seen. */

const EVENTS = (() => {
  const OFTEN = { never: 0, rare: 0.35, usual: 1, often: 3.2 };
  /* how likely on a flight, at `usual`: about every third has something */
  const ARRIVAL = [
      ['HOLDING', 0.09], // sent round and round at a point of the route
      ['TRAFFIC', 0.04], // the runway is not free: a go-around
      ['SHEAR', 0.015], // the wind jumps: a go-around
      ['GEAR', 0.02], // two greens only: a go-around, and it is let down again
      ['CLOSED', 0.012], // the airport is shut: to the alternate
    ],
    FAULT = [
      ['DOORS', 0.03],
      ['HOT', 0.025],
      ['FLAME', 0.015],
      ['HYD', 0.025],
      ['AP', 0.035],
      ['FLAPS', 0.015],
      ['ILL', 0.012], // somebody aboard needs a doctor: to the nearest airport
      ['BREAKER', 0.06], // a circuit breaker trips (js/breakers.js says which)
    ];
  /* what a breakdown is (js/techlog.js: they can be switched off) */
  const BREAKS = ['DOORS', 'HOT', 'FLAME', 'HYD', 'AP', 'FLAPS', 'BREAKER', 'GEAR'];
  /* a fault: said when it comes, when it is over; its lamp; how long, s (none: to the end of the flight) */
  const WORDS = {
    DOORS: ['DOOR LIGHT ON, PRESSURE NORMAL', 'DOOR LIGHT OUT, IT WAS THE SENSOR', 'doors', [120, 260]],
    HOT: ['ENGINE # EGT HIGH, THRUST REDUCED', 'ENGINE # EGT NORMAL', '', [420, 1100]],
    FLAME: ['ENGINE # FLAME OUT, STARTING IT AGAIN', 'ENGINE # RUNNING', 'engfail', [85, 150]],
    HYD: ['HYDRAULIC PRESSURE LOW, FLAPS AND GEAR SLOWER', '', 'hyd', null],
    AP: ['AUTOPILOT OFF, FLYING BY HAND', 'AUTOPILOT ON AGAIN', 'ap', [45, 120]],
    FLAPS: ['FLAPS JAMMED AT 20, LANDING FASTER', '', 'config', null],
    BREAKER: ['', '', '', [420, 900]],
    GEAR: ['NOSE GEAR NOT LOCKED', 'THREE GREENS', 'config', null],
  };
  /* in the logbook, short */
  const SHORT = {
    HOLDING: 'HOLDING',
    AROUND: 'GO-AROUND',
    CLOSED: 'AIRPORT SHUT',
    FOG: 'FOG',
    ILL: 'PASSENGER ILL',
    DOORS: 'DOOR LIGHT',
    HOT: 'EGT HIGH',
    FLAME: 'FLAME OUT',
    HYD: 'HYDRAULICS',
    BREAKER: 'BREAKER',
    CABIN: 'CABIN PRESSURE',
    PUMPS: 'FUEL PRESSURE',
    SOLVED: 'FOUND BY YOU',
    AP: 'AUTOPILOT',
    FLAPS: 'FLAPS JAMMED',
    GEAR: 'NOSE GEAR',
  };

  function plan(rnd, often, nm) {
    const k = OFTEN[often] || 0,
      out = [];
    for (const list of [ARRIVAL, FAULT]) {
      let x = rnd();
      const more = { x: rnd(), y: rnd(), i: rnd() < 0.5 ? 0 : 1 };
      for (const [what, p] of list) {
        x -= p * k;
        if (x >= 0) continue;
        // (a hop is over before anything of that kind could be done about)
        if (nm < 180 && ['HOLDING', 'CLOSED', 'ILL'].includes(what)) break;
        const s = WORDS[what] && WORDS[what][3];
        out.push({ k: what, x: more.x, i: more.i, sec: s ? Math.round(s[0] + (s[1] - s[0]) * more.y) : 1e9 });
        break;
      }
    }
    return out;
  }
  const words = (k, i, over = false) => (WORDS[k] ? WORDS[k][over ? 1 : 0].replace('#', i + 1) : '');
  const lamp = k => (WORDS[k] ? WORDS[k][2] : '');
  /* how high over the runway its lights come into sight in this weather, ft */
  const sight = w => (w.fog > 0.3 ? Math.max(60, 700 - 900 * (w.fog - 0.3)) : 9999);

  return { OFTEN, BREAKS, ARRIVAL, FAULT, SHORT, plan, words, lamp, sight };
})();
