'use strict';
/* What is said on the radio. PURE. `ATC.create({ call, st })` → a watch on one flight: `hear(event, flight)` for what the
   flight tells of itself, `tick(flight)` now and then → the lines said since: { ms, who, text }, who: 'head' (a station
   and its frequency, as it is changed to), 'atc', 'us' (our answer), 'crew' (said in the cockpit), 'note'.
   The words are those really used; the frequencies those of the airport, or, where the tables have none, made up. */

const ATC = (() => {
  const plain = s =>
      s
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/ß/g, 'ss')
        .replace(/[øØ]/g, 'o')
        .replace(/[łŁ]/g, 'l')
        .replace(/[đĐðÐ]/g, 'd')
        .replace(/[æÆ]/g, 'ae')
        .replace(/[ıİ]/g, 'i')
        .replace(/[^A-Za-z0-9 .'-]/g, ' ')
        .trim()
        .toUpperCase(),
    hash = s => {
      let h = 2166136261;
      for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
      return h >>> 0;
    };
  /* a city as it is called on the air. Whole, never in the middle (the user, 2026-12-24: St. Petersburg was "ST."): the
     terminal has 28 columns. What goes is what is no name of a city (an air base, an island's lagoon in brackets) and the river
     a town lies on */
  const WIDE = 24,
    BASE = /^(RAAF|RNZAF|RAF|JOINT) BASE /,
    TAIL =
      /( MILITARY)?( AIRPORT| AIR ?BASE| AIR FORCE (BASE|STATION)| NAVAL STATION| MARINE CORPS.*| AUTONOMOUS COUNTY)$/,
    RIVER = / (AM|AN DER|UPON|SUR|BEI|OB) .*$/;
  function city(a) {
    const n = plain((a.city || a.name).split(/[(,/]| - /)[0])
      .trim()
      .replace(BASE, '')
      .replace(TAIL, '')
      .replace(RIVER, '');
    if (n.length <= WIDE) return n || a.icao;
    const cut = n.slice(0, WIDE + 1);
    // (and what is left hanging)
    return cut
      .slice(0, Math.max(cut.lastIndexOf(' '), cut.lastIndexOf('-'), 8))
      .replace(/([ -](DE|LA|DU|DES|MILITARY))+$/, '');
  }
  const span = min => (min < 100 ? `${min} MINUTES` : `${Math.floor(min / 60)} H ${String(min % 60).padStart(2, '0')}`),
    short = min => (min < 100 ? `${min} MIN` : span(min)),
    clock = ms => {
      const d = new Date(ms);
      return String(d.getUTCHours()).padStart(2, '0') + String(d.getUTCMinutes()).padStart(2, '0');
    };
  /* A line of the log as it is spoken: figures one by one, letters by their names, no abbreviations; in small letters, or a
     voice would spell the words */
  const FIG = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'niner'],
    ALPHA =
      'alpha bravo charlie delta echo foxtrot golf hotel india juliett kilo lima mike november oscar papa quebec romeo sierra tango uniform victor whiskey x-ray yankee zulu'.split(
        ' '
      ),
    SHORT = {
      RWY: 'runway',
      FL: 'flight level',
      ILS: 'I L S',
      QNH: 'Q N H',
      VOR: 'V O R',
      HF: 'H F',
      NM: 'miles',
      KT: 'knots',
      FT: 'feet',
      ST: 'saint',
      'ST.': 'saint',
    },
    figures = s => [...s].map(c => FIG[+c]).join(' '),
    spelt = s =>
      [...s].map(c => (/\d/.test(c) ? FIG[+c] : /[A-Z]/.test(c) ? ALPHA[c.charCodeAt(0) - 65] : ' ')).join(' ');
  /* The callsign is the user's own, any word at all: said by its first three letters and three figures (the user, 2026-12-24: Tango
     Alpha November Four One Seven), so that it can be put together of recorded pieces. → [all of it, its short end] */
  const signed = call => {
    const l = call.replace(/[^A-Z]/g, '').slice(0, 3),
      n = call.replace(/\D/g, '').slice(0, 3);
    return [[spelt(l), figures(n)].filter(Boolean).join(' '), n ? figures(n) : spelt(l)];
  };
  const aloud = (text, call = '') => {
    if (!call) return words(text);
    const [whole, end] = signed(call),
      last = call.split(' ').pop();
    // (we end an answer with its last word)
    return text
      .split(call)
      .map((t, i, all) =>
        i === all.length - 1 && t.endsWith(', ' + last) ? words(t.slice(0, -last.length)) + ' ' + end : words(t)
      )
      .join(` ${whole}`)
      .replace(/ ([,.])/g, '$1')
      .trim();
  };
  const words = text =>
    text
      .split(/\s+/)
      .map((w, i, all) => {
        const [, core, tail] = /^(.*?)([,.:;?!]*)$/.exec(w),
          end = tail ? tail[0].replace(/[:;]/, ',') : '';
        let m;
        // (St.: the point is the word's own)
        if (w in SHORT) return SHORT[w];
        const said = () => {
          if (core in SHORT) return SHORT[core];
          // a frequency: as many figures after the point as mean something
          if ((m = /^(\d+)\.(\d+)$/.exec(core)))
            return `${figures(m[1])} decimal ${figures(m[2].replace(/(\d)0+$/, '$1'))}`;
          if ((m = /^(\d{1,2})([LRC])$/.exec(core)))
            return `${figures(m[1])} ${{ L: 'left', R: 'right', C: 'center' }[m[2]]}`;
          // a height in feet is said as a number
          if (/^\d+00$/.test(core) && /^(FEET|FT)/.test(all[i + 1] || '')) {
            const n = +core,
              k = Math.floor(n / 1000),
              h = (n % 1000) / 100;
            return [k && figures(String(k)) + ' thousand', h && FIG[h] + ' hundred'].filter(Boolean).join(' ');
          }
          if (/^-?\d+$/.test(core)) return (core[0] === '-' ? 'minus ' : '') + figures(core.replace('-', ''));
          // (an article, and one's own person, are no taxiways; nor is every word an airport whose code it happens to be)
          if ((core === 'I' || core === 'A') && /^(SAY|SICK)$/.test(all[i + 1] || '')) return core.toLowerCase();
          if (['SAME', 'EAST', 'SYLT', 'SATU', 'SARI', 'KHON', 'PAYA'].includes(core)) return core.toLowerCase();
          if (core === 'ALFA') return 'alpha';
          if (core === 'XRAY') return 'x-ray';
          // a taxiway, a point with a number in it, an airport's code
          if (
            /^[A-Z]$/.test(core) ||
            /^(?=.*\d)[A-Z\d]+$/.test(core) ||
            (/^[A-Z]{4}$/.test(core) && NAV.find(core) && NAV.find(core).icao === core)
          )
            return spelt(core);
          return core.toLowerCase().replace(/[^a-z' -]/g, ' ');
        };
        return said().trim() + end;
      })
      .join(' ')
      .replace(/ +/g, ' ')
      .trim();
  const NAMES = { T: 'TOWER', G: 'GROUND', A: 'APPROACH', D: 'DEPARTURE', C: 'DELIVERY' };
  /* the frequency of a station: the airport's own, or one that is always the same for it */
  function freq(a, k) {
    const v = a.freq[k] || (k === 'D' && a.freq.A) || (k === 'C' && a.freq.G);
    if (v) return v.toFixed(3);
    return (118 + (hash(a.icao + k) % 720) * 0.025).toFixed(3);
  }
  const MILES = { US: 1, CA: 1 },
    INCHES = { US: 1, CA: 1, JP: 1, MX: 1, KR: 0 };
  const centre = a => (a.cc in MILES ? 'CENTER' : ['DE', 'CH', 'AT'].includes(a.cc) ? 'RADAR' : 'CONTROL');
  const press = (a, q) =>
    INCHES[a.cc] ? 'ALTIMETER ' + (q * 0.02953).toFixed(2).replace('.', '') : 'QNH ' + Math.round(q);
  const three = d => String(Math.round(d) % 360 || 360).padStart(3, '0');
  const height = ft => (ft >= 10000 ? 'FL ' + Math.round(ft / 100) : Math.round(ft / 100) * 100 + ' FEET');
  /* how low the area control lets one down to an airport */
  const lowest = a => Math.max(10000, Math.round((a.elev + 6000) / 1000) * 1000);
  const COMPASS = ['NORTH', 'NORTH EAST', 'EAST', 'SOUTH EAST', 'SOUTH', 'SOUTH WEST', 'WEST', 'NORTH WEST'];
  const LETTERS =
    'ALFA BRAVO CHARLIE DELTA ECHO FOXTROT GOLF HOTEL INDIA JULIETT KILO LIMA MIKE NOVEMBER OSCAR PAPA QUEBEC ROMEO SIERRA TANGO UNIFORM VICTOR WHISKEY XRAY YANKEE ZULU'.split(
      ' '
    );
  const fixOf = P => (P.find(p => p.kind === 'way') || P[P.length - 1]).name;

  /* the code this flight answers the radar with */
  const squawk = t => String(1000 + (hash(t.trip + t.route.from + t.route.to) % 6000)).replace(/[89]/g, '3');
  function create(o = {}) {
    const st = o.st || { q: [], end: 0, on: '', sector: '', looked: 0, done: {} };
    let call = o.call || 'TANGENT 417',
      lasts = null; // (who, text) → ms a line takes if it is spoken, 0 if not (js/sound.js)
    /* put on the air: `text` said by `who`, no sooner than `after` s from `ms` nor before the last has done speaking */
    function put(ms, who, text, after = 0) {
      const at = Math.max(ms + after * 1000, st.end + 900);
      st.q.push({ ms: at, who, text });
      st.end = at + ((lasts && lasts(who, text)) || 600 + text.length * 55);
    }
    /* a station speaks, we answer */
    function talk(ms, name, f, text, back, after = 3) {
      if (name && st.on !== name) {
        st.on = name;
        put(ms, 'head', `${name} ${f}`, after);
      }
      if (text) put(ms, 'atc', `${call}, ${text}`, after);
      if (back) put(ms, 'us', back + ', ' + call.split(' ').pop(), 0);
    }
    const at = (a, k) => [
      `${city(a)} ${k === 'E' ? centre(a) : NAMES[k]}`,
      k === 'E' ? (132 + (hash(a.icao + 'E') % 190) * 0.025).toFixed(3) : freq(a, k),
    ];
    /* over to another station: the old one sends us, we call the new one */
    function over(ms, a, k, hello, text, back, after = 4) {
      const [name, f] = at(a, k);
      if (st.on && st.on !== name) {
        put(ms, 'atc', `${call}, CONTACT ${name} ${f}`, after);
        put(ms, 'us', `${f}, ${call.split(' ').pop()}`);
      }
      st.on = name;
      put(ms, 'head', `${name} ${f}`, 2);
      if (hello) put(ms, 'us', `${name}, ${call}, ${hello}`);
      if (text) put(ms, 'atc', `${call}, ${text}`);
      if (back) put(ms, 'us', back + ', ' + call.split(' ').pop());
    }
    const once = (k, trip) => {
      if (st.done[k] === trip) return false;
      st.done[k] = trip;
      return true;
    };

    const SAY = {
      ROUTE(e, f) {
        const t = f.st,
          a = NAV.find(t.route.from),
          b = NAV.find(t.route.to),
          sq = squawk(t);
        st.on = '';
        talk(
          e.ms,
          ...at(a, 'C'),
          `INFORMATION ${LETTERS[hash(a.icao + Math.floor(e.ms / 36e5)) % 26]}, CLEARED TO ${city(b)} VIA ${fixOf(t.route.pts)}, FLIGHT PLANNED ROUTE, RWY ${t.route.dep}, CLIMB FL 100, SQUAWK ${sq}, ${press(a, t.qnh)}`,
          `CLEARED TO ${city(b)} VIA ${fixOf(t.route.pts)}, FL 100, SQUAWK ${sq}`,
          2
        );
      },
      CHANGE(e, f) {
        const a = NAV.find(f.st.route.from),
          b = NAV.find(f.st.route.to);
        talk(e.ms, ...at(a, 'G'), `RECLEARED TO ${city(b)} VIA ${fixOf(f.st.route.pts)}`, `RECLEARED TO ${city(b)}`);
      },
      THEN: e => put(e.ms, 'note', `NEXT FLIGHT: ${e.to}`),
      REST: e =>
        put(e.ms, 'note', `NEXT FLIGHT ${e.to ? 'TO ' + e.to + ' ' : ''}IN ${Math.max(1, Math.round(e.sec / 60))} MIN`),
      FAULT: e => EVENTS.words(e.what, e.i) && put(e.ms, 'crew', EVENTS.words(e.what, e.i)),
      FIXED: e => EVENTS.words(e.what, e.i, true) && put(e.ms, 'crew', EVENTS.words(e.what, e.i, true)),
      HOLDING(e) {
        const d = new Date(Math.round(e.till / 60e3) * 60e3),
          t = String(d.getUTCHours()).padStart(2, '0') + String(d.getUTCMinutes()).padStart(2, '0');
        talk(
          e.ms,
          '',
          '',
          `TRAFFIC AHEAD, HOLD AT ${e.name}, RIGHT TURNS, EXPECT APPROACH TIME ${t}`,
          `HOLD AT ${e.name}, APPROACH TIME ${t}`,
          1
        );
      },
      INHOLD: e => put(e.ms, 'us', `${call.split(' ').pop()}, ENTERING THE HOLD AT ${e.name}`),
      LEAVE: e =>
        talk(e.ms, '', '', `LEAVE THE HOLD, PROCEED DIRECT ${e.next}, NO FURTHER DELAY`, `DIRECT ${e.next}`, 1),
      MINIMUMS: e => put(e.ms, 'crew', e.see ? 'MINIMUMS. LANDING' : 'MINIMUMS. RUNWAY NOT IN SIGHT'),
      MISSED(e, f) {
        const b = NAV.find(f.st.route.to),
          me = call.split(' ').pop(),
          why = {
            FOG: 'GO AROUND, FLAPS 15',
            SHEAR: 'WIND SHEAR, GO AROUND',
            GEAR: 'ONLY TWO GREENS, GO AROUND',
            UNSTABLE: 'NOT STABLE, GO AROUND',
            CREW: 'GO AROUND, FLAPS 15',
          }[e.why];
        if (why) {
          put(e.ms, 'crew', why);
          put(e.ms, 'us', `${me}, GOING AROUND`);
        } else {
          put(e.ms, 'atc', `${call}, GO AROUND, I SAY AGAIN, GO AROUND, TRAFFIC ON THE RUNWAY`);
          put(e.ms, 'us', `GOING AROUND, ${me}`);
        }
        // (the next approach is spoken of anew)
        delete st.done.tower;
        delete st.done['1000'];
        if (e.last) return;
        over(
          e.ms,
          b,
          'A',
          `GOING AROUND, CLIMBING ${e.ft} FEET`,
          `IDENTIFIED, MAINTAIN ${e.ft} FEET, VECTORS FOR ILS RWY ${f.st.route.arr}`,
          `${e.ft} FEET, ILS ${f.st.route.arr}`,
          14
        );
      },
      ALTERNATE(e, f) {
        const b = NAV.find(e.to),
          was = NAV.find(e.goal),
          // (another airport of the same city: by its code)
          name = city(b) === city(was) ? b.icao : city(b);
        if (e.why === 'CLOSED')
          put(e.ms, 'atc', `${call}, ${city(was)} IS CLOSED, DISABLED AIRCRAFT ON THE RUNWAY, SAY INTENTIONS`);
        if (e.why === 'CABIN' || e.why === 'PUMPS') put(e.ms, 'crew', 'NOT ENOUGH FUEL AT THIS ALTITUDE');
        if (e.why === 'ILL') put(e.ms, 'crew', 'PASSENGER ILL, A DOCTOR IS NEEDED');
        talk(
          e.ms,
          '',
          '',
          '',
          `REQUEST DIVERSION TO ${name}${e.why === 'ILL' ? ' WITH A SICK PASSENGER' : ''}`,
          e.why === 'FOG' ? 16 : 2
        );
        talk(
          e.ms,
          '',
          '',
          `ROGER, CLEARED TO ${name}, DIRECT ${e.name}, LEVEL ${height(f.st.route.level * 100)}, EXPECT RWY ${e.arr}`,
          `DIRECT ${e.name}, RWY ${e.arr}`,
          0
        );
        for (const k of ['app', 'tower', '1000', 'wx']) delete st.done[k];
      },
      FLOWN: e => e.mark !== undefined && put(e.ms, 'note', `LANDING RATING ${e.mark}/100: ${e.word}`),
      TIMER: e => put(e.ms, 'crew', `TIMER ${span(e.min)}: LANDING AT ${city(NAV.find(e.to))} AT ${clock(e.due)}`),
      TIMEUP: e =>
        put(
          e.ms + 1,
          'head',
          `${span(e.min)} ARE UP${Math.abs(e.late) < 90 ? '' : `, ${Math.round(Math.abs(e.late) / 60)} MIN ${e.late > 0 ? 'LATE' : 'EARLY'}`}`
        ),
      TIMEOFF: e =>
        put(
          e.ms,
          'crew',
          `${short(e.min)} TIMER CANCELLED: ${{ NEW: 'NEW DESTINATION', AROUND: 'GOING AROUND, LANDING LATER', ELSEWHERE: 'LANDING ELSEWHERE' }[e.why]}`
        ),
      LATER: e => put(e.ms, 'crew', `NEXT FLIGHT ${span(e.min)}: LANDING AT ${clock(e.due)}, AIRPORT TO BE CHOSEN`),
      FUEL: e => put(e.ms, 'crew', `FUELLING TO ${(e.kg / 1000).toFixed(1)} T`),
      FUELLED: e => put(e.ms, 'crew', `FUEL ON BOARD ${(e.kg / 1000).toFixed(1)} T`),
      ROUGH: e => put(e.ms, 'crew', e.how > 0.7 ? 'SEVERE TURBULENCE, EVERYONE SEATED' : 'TURBULENCE, SEAT BELTS ON'),
      AROUND(e) {
        put(e.ms, 'us', `${call.split(' ').pop()}, REQUEST ${e.nm} MILES ${e.side} OF TRACK DUE WEATHER`);
        put(e.ms, 'atc', `${call}, DEVIATION ${e.side} APPROVED, REPORT CLEAR OF WEATHER`);
      },
      WXCLEAR(e) {
        put(e.ms, 'us', `${call.split(' ').pop()}, CLEAR OF WEATHER`);
        put(e.ms, 'atc', `${call}, ROGER, PROCEED DIRECT ${e.name}`);
      },
      RUNWAY(e, f) {
        const b = NAV.find(e.to),
          w = AIR.wind(b.lat, b.lon, b.elev, e.ms);
        talk(
          e.ms,
          '',
          '',
          `RUNWAY CHANGE AT ${city(b)}, WIND ${three(NAV.magnetic(w.dir, b.lat, b.lon))} DEGREES ${Math.round(w.kt)} KNOTS, EXPECT ILS RWY ${e.arr}`,
          `EXPECT ILS ${e.arr}`,
          1
        );
      },
      REFUSED: e => put(e.ms, 'note', `${e.to}: ${e.why}`),
      PUSH(e, f) {
        const a = NAV.find(f.st.route.from);
        talk(
          e.ms,
          ...at(a, 'G'),
          `PUSH AND START APPROVED, FACING ${COMPASS[Math.round(NAV.magnetic((f.way && f.way.out[0].h) || 0, a.lat, a.lon) / 45) % 8]}`,
          'PUSH AND START APPROVED',
          0
        );
      },
      TAXIVIA(e, f) {
        const a = NAV.find(f.st.route.from),
          v = e.via;
        put(e.ms, 'us', `${call.split(' ').pop()}, REQUEST TAXI`);
        talk(
          e.ms,
          ...at(a, 'G'),
          `TAXI TO HOLDING POINT ${v[v.length - 1]} RWY ${e.run} VIA ${v.slice(0, -1).join(' ')}`,
          `HOLDING POINT ${v[v.length - 1]} VIA ${v.slice(0, -1).join(' ')}`,
          1
        );
      },
      STOP: e => talk(e.ms, '', '', `HOLD SHORT OF RWY ${e.run}`, `HOLDING SHORT ${e.run}`, 0),
      GO: e => talk(e.ms, '', '', 'CROSS THE RUNWAY', 'CROSSING', 0),
      HOLD(e, f) {
        const a = NAV.find(f.st.route.from);
        over(e.ms, a, 'T', `HOLDING POINT RWY ${f.st.route.dep}`, 'HOLD POSITION', '', 0);
      },
      LINEUP: (e, f) =>
        talk(e.ms, '', '', `LINE UP AND WAIT RWY ${f.st.route.dep}`, `LINE UP AND WAIT ${f.st.route.dep}`, 0),
      ALIGNED(e, f) {
        const w = f.S.wind;
        talk(
          e.ms,
          '',
          '',
          `WIND ${three(w[0])} DEGREES ${w[1]} KNOTS, RWY ${f.st.route.dep}, CLEARED FOR TAKE-OFF`,
          `CLEARED FOR TAKE-OFF ${f.st.route.dep}`,
          1
        );
      },
      EIGHTY: e => put(e.ms, 'crew', '80 KNOTS'),
      ROTATE: e => put(e.ms, 'crew', 'V1, ROTATE'),
      CLIMB(e, f) {
        // (again in a climb: after a diversion, or a hand's descent)
        if (!once('air', f.st.trip)) return;
        const a = NAV.find(f.st.route.from),
          t = f.st;
        put(e.ms, 'crew', 'POSITIVE RATE, GEAR UP', 3);
        over(
          e.ms,
          a,
          a.freq.D ? 'D' : 'A',
          'AIRBORNE, CLIMBING FL 100',
          `IDENTIFIED, CLIMB ${height(Math.min(t.route.level * 100, 24000))}, PROCEED DIRECT ${fixOf(t.route.pts)}`,
          `CLIMB ${height(Math.min(t.route.level * 100, 24000))}, DIRECT ${fixOf(t.route.pts)}`,
          38
        );
      },
      BACK(e, f) {
        const w = {
          TERRAIN: 'TERRAIN! PULL UP',
          FUEL: 'LOW FUEL, BACK TO ROUTE',
          TIME: 'BACK TO ROUTE',
          APPROACH: 'BACK TO ROUTE FOR APPROACH',
        }[e.why];
        if (w) put(e.ms, 'crew', w);
        st.ask = null;
        if (e.name) talk(e.ms, '', '', `RESUME OWN NAVIGATION, DIRECT ${e.name}`, `DIRECT ${e.name}`, 2);
        if (!f.st.ap) st.said = {};
      },
      CRUISE: (e, f) => put(e.ms, 'crew', `LEVEL AT ${height(f.st.route.level * 100)}`),
      DESCENT(e, f) {
        const g = lowest(NAV.find(f.st.to));
        if (f.st.route.level * 100 > g + 2000)
          talk(e.ms, '', '', `DESCEND ${height(g)} WHEN READY`, `DESCEND ${height(g)}`, 0);
      },
      DIVERT(e, f) {
        const b = NAV.find(e.to);
        talk(
          e.ms,
          '',
          '',
          `ROGER, RECLEARED TO ${city(b)}, DIRECT ${e.name}, EXPECT RWY ${e.arr}`,
          `DIRECT ${e.name}, RWY ${e.arr}`,
          1
        );
        for (const k of ['app', 'tower', '1000', 'wx']) delete st.done[k];
      },
      DIRECT: e => talk(e.ms, '', '', `PROCEED DIRECT ${e.name}`, `DIRECT ${e.name}`, 1),
      APPROACH(e, f) {
        const b = NAV.find(f.st.to);
        if (once('app', f.st.trip)) arrive(e.ms, f, b);
        talk(
          e.ms,
          '',
          '',
          `CLEARED ILS APPROACH RWY ${f.st.route.arr}, REPORT ESTABLISHED`,
          `CLEARED ILS ${f.st.route.arr}`,
          6
        );
      },
      STUCK: e =>
        put(
          e.ms,
          'crew',
          {
            start: 'ENGINE # NOT TURNING, STARTER FAILED',
            ign: 'ENGINE # TURNING, NO IGNITION',
            fuel: 'ENGINE # DOES NOT START, NO FUEL PRESSURE',
            spar: 'ENGINE # DOES NOT START, FUEL VALVE SHUT',
            flap: 'FLAPS DO NOT MOVE, WAITING HERE',
            gear: 'GEAR DOES NOT COME UP',
          }[e.why].replace('#', e.i + 1)
        ),
      LID(e) {
        const to = height(e.ft),
          what = e.why === 'CABIN' ? 'CABIN ALTITUDE, MASKS ON' : 'FUEL PRESSURE LOW';
        put(e.ms, 'crew', e.down ? `${what}, DESCENDING TO ${to}` : `${what}, MAXIMUM ${to}`);
        put(
          e.ms,
          'us',
          `${call}, ${e.down ? (e.why === 'CABIN' ? 'EMERGENCY DESCENT' : 'REQUEST DESCENT') : 'STOPPING CLIMB'} ${to}`,
          2
        );
        put(e.ms, 'atc', `${call}, ROGER, ${to} APPROVED`, 2);
      },
      HEAVY: e => put(e.ms, 'crew', `TOO HEAVY FOR ${height(e.ft)}`),
      LIDOFF: e =>
        talk(
          e.ms,
          '',
          '',
          `CLIMB ${height(e.ft)}`,
          `${e.why === 'CABIN' ? 'CABIN' : 'FUEL'} PRESSURE NORMAL, CLIMB ${height(e.ft)}`,
          1
        ),
      DOWN(e) {
        put(e.ms, 'crew', `TOUCHDOWN ${e.fpm} FPM`);
        put(e.ms, 'crew', e.soft < 1.6 ? 'POOR BRAKING, LONG ROLL-OUT' : 'REVERSERS, SPOILERS', 1);
      },
      CLEAR(e, f) {
        const b = NAV.find(f.st.to);
        over(
          e.ms,
          b,
          'G',
          `RUNWAY VACATED ${e.exit}`,
          `TAXI TO STAND ${e.stand} VIA ${e.via.join(' ')}`,
          `STAND ${e.stand} VIA ${e.via.join(' ')}`,
          0
        );
      },
      SHUTDOWN(e, f) {
        const b = NAV.find(f.st.to);
        put(e.ms, 'crew', `ON STAND, ENGINES OFF. WELCOME TO ${city(b)}`, 9);
      },
    };
    /* the arrival's first call */
    function arrive(ms, f, b) {
      const cap = Math.round((b.elev + 2200) / 100) * 100;
      over(
        ms,
        b,
        'A',
        `DESCENDING ${height(Math.max(10000, b.elev + 6000))}`,
        `DESCEND ${cap} FEET, ${press(b, AIR.qnh(b.lat, b.lon, f.st.ms))}, EXPECT ILS RWY ${f.st.route.arr}`,
        `DESCEND ${cap} FEET, ILS ${f.st.route.arr}`,
        0
      );
    }
    function hear(e, f) {
      if (SAY[e.k]) SAY[e.k](e, f);
    }
    /* a heading or a height chosen by hand is asked for, once the knob has come to rest */
    function asked(f, ms) {
      const ap = f.st.ap,
        hdg = ap ? ap.hdg : null,
        alt = ap && ap.vert && ap.vert !== 'alt' ? ap.alt : null,
        key = hdg + '/' + alt;
      if (!st.ask || st.ask.key !== key) {
        st.ask = { key, ms };
        return;
      }
      if (ms - st.ask.ms < 5000) return;
      const was = st.said || (st.said = {}),
        me = call.split(' ').pop();
      if (hdg !== null && hdg !== was.hdg) {
        was.hdg = hdg;
        put(ms, 'us', `${me}, REQUEST HEADING ${three(hdg)}`);
        put(ms, 'atc', `${call}, HEADING ${three(hdg)} APPROVED`);
      }
      if (alt !== null && alt !== was.alt) {
        was.alt = alt;
        put(ms, 'us', `${me}, REQUEST ${height(alt)}`);
        put(ms, 'atc', `${call}, ${alt > f.S.alt ? 'CLIMB' : 'DESCEND'} ${height(alt)}`);
      }
      if (hdg === null) was.hdg = null;
    }
    /* what nobody asks for but time and place: from one control to the next, to the approach, to the tower */
    function watch(f) {
      const t = f.st,
        ms = t.ms;
      if (!t.to || !(f.S.ra > 0)) return;
      const b = NAV.find(t.to);
      asked(f, ms);
      if (
        ['CLIMB', 'CRUISE', 'DESCENT'].includes(t.phase) &&
        f.S.alt - t.ground > 14500 &&
        Math.abs(ms - st.looked) > 45000
      ) {
        st.looked = ms;
        // the nearest big airport names the sector; over an ocean there is none, only a radio
        let near = null,
          least = 700;
        for (const [i, d] of NAV.nearAirports(t.lat, t.lon, 700)) {
          if (NAV.airports[i].sched === 2) {
            [near, least] = [NAV.airports[i], d];
            break;
          }
        }
        const key = near ? near.icao + (least > 330 ? '*' : '') : '*',
          old = st.sector && NAV.find(st.sector.replace('*', '')),
          stay =
            old &&
            near &&
            NAV.dist(t.lat, t.lon, old.lat, old.lon) < least * 1.35 &&
            st.sector.includes('*') === key.includes('*');
        if (key !== st.sector && !stay && near && t.togo > 90) {
          st.sector = key;
          if (key.includes('*')) {
            const name = `${city(near)} RADIO`;
            if (st.on !== name) {
              st.on = name;
              put(ms, 'head', `${name} ${(5.5 + (hash(near.icao) % 80) * 0.1).toFixed(3)} HF`);
              put(ms, 'us', `${name}, ${call}, ${t.route.pts[t.leg].name} NEXT, ${height(f.S.alt)}`);
              put(ms, 'atc', `${call}, ROGER, REPORT ${t.route.pts[t.leg].name}`);
            }
          } else {
            // where it is going: what a hand has set, the end of the way down, or the cruise; there already: it is to stay there
            const hand = t.ap && t.ap.vert,
              to = hand ? t.ap.alt : t.phase === 'DESCENT' ? lowest(b) : t.route.level * 100,
              up = f.S.alt < to - 1500,
              say = `${up ? 'CLIMB' : f.S.alt > to + 1500 ? 'DESCEND' : 'MAINTAIN'} ${height(to)}`;
            over(
              ms,
              near,
              'E',
              up ? `CLIMBING ${height(hand ? to : Math.min(to, 24000))}` : height(f.S.alt),
              `RADAR CONTACT, ${say}`,
              say
            );
          }
        }
      }
      // the weather there, as it is told on its frequency
      if (t.togo < 130 && once('wx', t.trip)) {
        const r = WEATHER.report(b, ms);
        put(
          ms,
          'note',
          `${b.icao} WEATHER: WIND ${three(NAV.magnetic(r.wind.dir, b.lat, b.lon))} DEGREES ${Math.round(r.wind.kt)} KNOTS, ${r.words}, ${r.t} C, ${press(b, r.qnh)}`
        );
      }
      if (t.togo < 55 && t.phase === 'DESCENT' && once('app', t.trip)) arrive(ms, f, b);
      if (t.togo < 9.5 && t.phase === 'APPROACH' && once('tower', t.trip)) {
        const w = AIR.wind(b.lat, b.lon, b.elev, ms);
        over(
          ms,
          b,
          'T',
          `ESTABLISHED ILS ${t.route.arr}`,
          `WIND ${three(NAV.magnetic(w.dir, b.lat, b.lon))} DEGREES ${Math.round(w.kt)} KNOTS, RWY ${t.route.arr}, CLEARED TO LAND`,
          `CLEARED TO LAND ${t.route.arr}`,
          0
        );
      }
      if (t.phase === 'APPROACH' && t.togo < 5) {
        if (f.S.ra < 1000 && once('1000', t.trip)) put(ms, 'crew', 'ONE THOUSAND, STABLE');
      }
    }
    /* what has been said by now */
    /* ---------- the others on the frequency (js/traffic.js) ---------- */
    /* Now and then the controller speaks to somebody else, to one who is really there, and says what that one is just doing. `list`:
       TRAFFIC's; asked once a second. Never into our own talk; seldom high up, often near an airport */
    function others(f, list) {
      const t = f.st;
      if (!st.on || st.q.length || t.ms < st.end + 4000) return;
      if (list.length && t.ms > (st.seen || 0)) {
        const near = list.find(q => sighted(t, f.S, q));
        if (near) {
          st.seen = t.ms + 420e3;
          return tell(t, f.S, near);
        }
      }
      if (!(t.ms > (st.chat || 0))) return;
      const k = /(TOWER|GROUND|APPROACH|DEPARTURE|DELIVERY)$/.exec(st.on),
        what = k ? k[1] : 'CENTRE',
        r = n => hash(what + Math.floor(t.ms / 1000) + n) / 4294967296,
        [least, most] = {
          TOWER: [30, 70],
          APPROACH: [30, 75],
          DEPARTURE: [30, 75],
          GROUND: [45, 110],
          DELIVERY: [60, 140],
        }[what] || [90, 260];
      // (somebody new on the frequency hears nothing for a moment)
      if (st.chatOn !== st.on) {
        st.chatOn = st.on;
        st.chat = t.ms + 1000 * (12 + 25 * r(1));
        return;
      }
      st.chat = t.ms + 1000 * (least + (most - least) * r(2));
      const said = exchange(what, t, list, r);
      if (!said) return;
      put(t.ms, 'oth', said[0]);
      if (said[1]) put(t.ms, 'otr', said[1]);
    }
    /* → [the controller's words, the answer] or null */
    function exchange(what, t, list, r) {
      const here = t.togo !== undefined && t.route && t.togo < t.route.nm / 2 && t.to ? t.to : t.at,
        a = NAV.find(here),
        mine = list.filter(q => q.apt === here && !(st.told || []).includes(q.id)),
        some = L => L[Math.floor(r(3) * L.length)],
        short = c => c.split(' ').pop(),
        level = ft => (ft >= 10000 ? `FL ${Math.round(ft / 1000) * 10}` : `${Math.round(ft / 1000) * 1000} FEET`),
        talk = (q, text, back) => {
          st.told = [...(st.told || []).slice(-3), q.id];
          return [`${q.call}, ${text}`, `${back}, ${short(q.call)}`];
        };
      if (!a) return null;
      if (what === 'GROUND' || what === 'DELIVERY') {
        const L = TRAFFIC.LINES,
          call = `${L[Math.floor(r(4) * L.length)]} ${100 + Math.floor(r(5) * 899)}`,
          stand = 1 + Math.floor(r(6) * 28);
        if (what === 'DELIVERY') {
          const sq = String(1000 + Math.floor(r(7) * 6777)).replace(/[89]/g, '5');
          return [`${call}, CLEARED AS FILED, SQUAWK ${sq}`, `SQUAWK ${sq}, ${short(call)}`];
        }
        return r(8) < 0.5
          ? [`${call}, TAXI TO STAND ${stand} VIA A B`, `STAND ${stand} VIA A B, ${short(call)}`]
          : [`${call}, PUSH AND START APPROVED`, `PUSH AND START, ${short(call)}`];
      }
      if (what === 'TOWER') {
        const q = some(mine.filter(q => (q.kind === 'arr' ? q.left > 0.7 && q.left < 3.6 : q.left > -0.35)));
        if (!q) return null;
        if (q.kind === 'dep') return talk(q, `RWY ${q.rwy}, CLEARED FOR TAKE-OFF`, `CLEARED FOR TAKE-OFF ${q.rwy}`);
        const w = AIR.wind(a.lat, a.lon, a.elev, t.ms);
        return talk(
          q,
          `WIND ${three(NAV.magnetic(w.dir, a.lat, a.lon))} DEGREES ${Math.round(w.kt)} KNOTS, RWY ${q.rwy}, CLEARED TO LAND`,
          `CLEARED TO LAND ${q.rwy}`
        );
      }
      if (what !== 'CENTRE') {
        const q = some(mine.filter(q => (q.kind === 'arr' ? q.left > 3.6 : q.left < -0.9)));
        if (!q) return null;
        if (q.kind === 'dep') {
          const to = Math.max(10000, Math.ceil((q.alt + 4000) / 1000) * 1000);
          return talk(q, `RADAR CONTACT, CLIMB ${level(to)}`, `CLIMB ${level(to)}`);
        }
        if (q.left < 6) return talk(q, `CLEARED ILS APPROACH RWY ${q.rwy}`, `CLEARED ILS ${q.rwy}`);
        const to = Math.max(Math.ceil(a.elev / 1000) * 1000 + 3000, Math.floor((q.alt - 2500) / 1000) * 1000);
        return q.alt - to > 700
          ? talk(q, `DESCEND ${level(to)}, ${press(a, AIR.qnh(a.lat, a.lon, t.ms))}`, `DESCEND ${level(to)}`)
          : talk(q, `REDUCE SPEED 180 KNOTS`, `SPEED 180`);
      }
      const q = some(list.filter(q => q.kind === 'over' && q.nm < 80 && !(st.told || []).includes(q.id)));
      if (!q) return null;
      const fl = `FL ${Math.round(q.alt / 1000) * 10}`,
        // a point that really lies before it
        on = NAV.nearPoints(...NAV.onward(q.lat, q.lon, q.trk, 55), 40).find(([i]) =>
          /^[A-Z]{5}$/.test(NAV.net.names[i])
        );
      return r(9) < 0.45 && on
        ? talk(q, `DIRECT ${NAV.net.names[on[0]]}`, `DIRECT ${NAV.net.names[on[0]]}`)
        : r(9) < 0.75
          ? talk(q, `RADAR CONTACT, MAINTAIN ${fl}`, `MAINTAIN ${fl}`)
          : talk(q, `REPORT YOUR SPEED`, `MACH ${(0.76 + 0.07 * r(10)).toFixed(2)}`);
    }
    /* one we should know of: not far, not at our height, before us */
    function sighted(t, S, q) {
      const up = Math.abs(q.alt - S.alt),
        side = Math.abs(NAV.turn(t.track ?? t.hdg, NAV.bearing(t.lat, t.lon, q.lat, q.lon)));
      return S.ra > 2500 && q.nm > 2.5 && q.nm < 9 && up > 700 && up < 3200 && side < 100 && !(t.togo < 14);
    }
    function tell(t, S, q) {
      const side = NAV.turn(t.track ?? t.hdg, NAV.bearing(t.lat, t.lon, q.lat, q.lon)),
        clock = Math.round(((side + 360) % 360) / 30) || 12,
        way = Math.abs(NAV.turn(t.track ?? t.hdg, q.trk)),
        up = Math.max(1, Math.round(Math.abs(q.alt - S.alt) / 1000)) * 1000;
      put(
        t.ms,
        'atc',
        `${call}, TRAFFIC ${clock} O'CLOCK, ${Math.round(q.nm)} MILES, ${way > 135 ? 'OPPOSITE DIRECTION' : way < 45 ? 'SAME DIRECTION' : 'CROSSING'}, ${up} FEET ${q.alt > S.alt ? 'ABOVE' : 'BELOW'}`
      );
      put(t.ms, 'us', `${hash(q.id) % 3 ? 'TRAFFIC IN SIGHT' : 'LOOKING OUT'}, ${call.split(' ').pop()}`);
    }
    /* something to be asked of us, now */
    const remark = (ms, text, back) => talk(ms, '', '', text, back, 0);
    function tick(f) {
      watch(f);
      const out = [];
      while (st.q.length && st.q[0].ms <= f.st.ms) out.push(st.q.shift());
      return out;
    }
    /* the clock was set: nothing waits to be said at an hour that is long off */
    function reset() {
      st.q.length = 0;
      st.end = st.looked = st.chat = st.seen = 0;
    }
    return {
      st,
      reset,
      hear,
      others,
      remark,
      tick,
      set lasts(f) {
        lasts = f;
      },
      set call(c) {
        call = c;
      },
      get call() {
        return call;
      },
    };
  }
  return { create, squawk, city, freq, aloud };
})();
