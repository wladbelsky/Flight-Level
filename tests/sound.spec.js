// The cockpit's sound (js/sound.js): when it may be heard, and that it follows the panel
const fs = require('fs'),
  path = require('path');
const { test, expect } = require('./support/harness');
const { ears } = require('./support/hear');

test('Wallpaper Engine stays silent; a browser sounds only after a click', async ({ wp, page }) => {
  await wp.boot({ we: true });
  await page.mouse.click(600, 300);
  expect(await wp.eval(() => [SOUND.allowed, SOUND.ctx])).toEqual([false, null]);
});

test('the first click lets it sound; switched off or hidden it is silent, and that is kept', async ({ wp, page }) => {
  await wp.boot({ query: 'sound=1' });
  expect(await wp.eval(() => SOUND.ctx)).toBe(null);
  await page.mouse.click(600, 300);
  await page.waitForFunction(() => SOUND.ctx && SOUND.ctx.state === 'running');
  await page.locator('#gear').click();
  await page.locator('#sound-on').uncheck();
  await page.waitForFunction(() => SOUND.ctx.state === 'suspended');
  await page.locator('#sound-hum').evaluate(e => {
    e.value = 20;
    e.dispatchEvent(new Event('input'));
  });
  await page.reload();
  await page.waitForFunction(() => typeof shadersReady !== 'undefined' && shadersReady, null, { timeout: 120000 });
  await page.mouse.click(600, 300);
  expect(await wp.eval(() => [SOUND.set.on, SOUND.set.hum, SOUND.ctx])).toEqual([false, 20, null]);
});

test('what goes on follows the panel: louder with thrust and speed, higher with N1, never over full scale', async ({
  wp,
}) => {
  await wp.boot();
  await wp.eval(ears);
  const r = await wp.eval(async () => {
    const out = {},
      up = { ra: 30000, alt: 35000, gear: [0, 0, 0], lever: 0 },
      low = { ra: 1500, alt: 3000, n1: [58, 58.2], ias: 150, gs: 150 },
      S = {
        off: {},
        idle: { n1: [24, 24.1] },
        takeoff: { n1: [97, 97.3], ias: 130, gs: 130 },
        cruise: { ...up, n1: [86, 86.3], ias: 272, gs: 460 },
        clean: { ...low, gear: [0, 0, 0] },
        dirty: { ...low, flap: 30 },
        rain: { ...low, flap: 30, wet: 1 },
      };
    for (const k in S) out[k] = loud(await hear(2, () => panel(S[k])), 1, 2);
    return out;
  });
  const db = k => r[k].db;
  expect(db('off')).toBeLessThan(-38);
  expect(db('idle')).toBeGreaterThan(db('off') + 6);
  expect(db('takeoff')).toBeGreaterThan(db('idle') + 10);
  expect(db('cruise')).toBeGreaterThan(db('off') + 12);
  expect(db('cruise')).toBeLessThan(db('takeoff') - 4);
  expect(db('dirty')).toBeGreaterThan(db('clean') + 1);
  expect(r.rain.hz).toBeGreaterThan(r.dirty.hz * 2);
  for (const k in r) expect(r[k].peak, k).toBeLessThan(0.95);
});

test('what happens on the panel is heard as it happens, once', async ({ wp }) => {
  await wp.boot();
  await wp.eval(ears);
  const r = await wp.eval(async () => {
    const out = {},
      air = { ra: 1500, alt: 3500, gear: [0, 0, 0], lever: 0, ias: 0 },
      // from one state of the panel to another after a second: how much louder the next half second is
      turn = async (name, a, b, lamp) => {
        const calls = [];
        for (const k of ['touch', 'clunk', 'lever', 'chime', 'chord', 'wail', 'horn', 'beeps']) {
          const f = SOUND[k];
          SOUND[k] = (...q) => (calls.push(k), f.apply(SOUND, q));
        }
        const B = await hear(2, t => {
          panel(t < 1 ? a : b);
          if (lamp) LAMPS.set(lamp, t < 1 ? 0 : 1);
        });
        for (const k of new Set(calls)) delete SOUND[k];
        Object.assign(SOUND, PLAIN);
        out[name] = { calls, more: loud(B, 1, 1.6).db - loud(B, 0.4, 0.95).db };
      },
      PLAIN = Object.fromEntries(
        ['touch', 'clunk', 'lever', 'chime', 'chord', 'wail', 'horn', 'beeps'].map(k => [k, SOUND[k]])
      );
    LAMPS.set('seatbelt', 0);
    LAMPS.set('altalert', 0);
    await turn('down', air, { ...air, ra: 0 });
    await turn('locked', { ...air, gear: [0.98, 0.98, 0.98], lever: 1 }, { ...air, gear: [1, 1, 1], lever: 1 });
    await turn('lever', air, { ...air, lever: 1 });
    await turn('belts', air, air, 'seatbelt');
    LAMPS.set('seatbelt', 0);
    await turn('height', air, air, 'altalert');
    LAMPS.set('altalert', 0);
    await turn('autopilot', air, { ...air, bad: ['AP'] });
    await turn('gear', air, { ...air, bad: ['GEAR'] });
    await turn('hydraulics', { ...air, bad: ['DOORS'] }, { ...air, bad: ['DOORS', 'HYD'] });
    await turn('mended', { ...air, bad: ['HYD'] }, air);
    return out;
  });
  const calls = k => r[k].calls.join();
  expect(calls('down')).toBe('touch');
  expect(calls('locked')).toBe('clunk,clunk,clunk');
  expect(calls('lever')).toBe('lever');
  expect(calls('belts')).toBe('chime');
  expect(calls('height')).toBe('chord');
  expect(calls('autopilot')).toBe('wail');
  expect(calls('gear')).toBe('horn');
  expect(calls('hydraulics')).toBe('beeps');
  expect(calls('mended')).toBe('');
  for (const k in r) if (k !== 'mended') expect(r[k].more, k).toBeGreaterThan(4);
});

test('the airframe creaks in a climb and a turn, takes blows in rough air, lies quiet in calm cruise', async ({
  wp,
}) => {
  await wp.boot();
  await wp.eval(ears);
  const r = await wp.eval(async () => {
    const out = {},
      fly = { ra: 30000, alt: 35000, n1: [86, 86.3], ias: 272, gs: 460, gear: [0, 0, 0], lever: 0, vs: 0, roll: 0 },
      S = {
        calm: [fly, 0],
        climb: [{ ...fly, alt: 9000, ra: 7000, vs: 2500 }, 0],
        turn: [{ ...fly, roll: 25 }, 0],
        light: [fly, 0.25],
        heavy: [fly, 0.9],
      };
    for (const k in S) {
      const n = { creak: 0, blow: 0 },
        was = { creak: SOUND.creak, blow: SOUND.blow };
      let last = -99,
        near = 99,
        hard = 0;
      for (const q in n)
        SOUND[q] = (...a) => {
          n[q]++;
          const at = SOUND.ctx.currentTime;
          if (q === 'creak') {
            near = Math.min(near, at - last);
            last = at;
          } else hard = Math.max(hard, a[0]);
          return was[q].apply(SOUND, a);
        };
      let t = 0;
      const b = await hear(
        60,
        () => {
          t += 1 / 30;
          SHAKE.k = S[k][1];
          panel({ ...S[k][0], vs: S[k][0].vs + 1250 * SHAKE.k * Math.sin(1.5 * t) });
        },
        { rate: 16000 }
      );
      Object.assign(SOUND, was);
      out[k] = { ...n, near, hard, peak: loud(b, 1, 60).peak };
    }
    SHAKE.k = 0;
    // one of each, on the stand: they can be heard
    for (const [k, f] of [
      ['oneCreak', () => SOUND.creak(1)],
      ['oneBlow', () => SOUND.blow(0.5)],
    ]) {
      let done = false;
      const b = await hear(2, t => {
        panel({});
        if (!done && t > 0.5) {
          done = true;
          f();
        }
      });
      out[k] = loud(b, 0.5, 1).peak;
    }
    return out;
  });
  expect(r.calm.creak).toBeLessThan(4);
  expect(r.climb.creak).toBeGreaterThan(r.calm.creak + 1);
  expect(r.turn.creak).toBeGreaterThan(r.calm.creak);
  expect([r.calm.blow, r.climb.blow, r.turn.blow]).toEqual([0, 0, 0]);
  expect(r.light.blow).toBeGreaterThan(3);
  expect(r.heavy.blow).toBeGreaterThan(r.light.blow * 2);
  expect(r.heavy.creak).toBeGreaterThan(7);
  // (never one upon another, nor too hard a blow: that was far too loud)
  expect(r.heavy.near).toBeGreaterThan(1.9);
  expect(r.heavy.hard).toBeLessThanOrEqual(0.55);
  expect(r.heavy.peak).toBeLessThan(0.98);
  expect(r.oneCreak).toBeGreaterThan(0.08);
  expect(r.oneBlow).toBeGreaterThan(0.2);
});

test('on the way in the heights are called out, each once, through the loudspeaker', async ({ wp }) => {
  await wp.boot({ query: 'from=UAAA&to=UACC&seed=3' });
  await wp.page.addScriptTag({ path: 'js/data/calls.js' });
  const r = await wp.eval(async () => {
    const said = [],
      say = SOUND.speak.bind(SOUND),
      out = {};
    SOUND.open(new OfflineAudioContext(2, 3200, 32000));
    // (nothing to say it with yet)
    say('ten');
    out.early = !!SOUND.saying;
    SOUND.calls();
    out.all = [...Object.values(SOUND.CALL), 'minimums'].filter(
      k => !(SOUND.V.calls[k] && SOUND.V.calls[k].duration < 0.8)
    );
    SOUND.speak = t => said.push(t);
    for (let i = 0; i < 20000 && !(FLY.st.phase === 'APPROACH' && FLY.S.ra < 1900); i++) {
      FLY.step(1);
      LOG.take();
    }
    for (let i = 0; i < 20000 && FLY.st.phase !== 'ROLLOUT'; i++) {
      FLY.step(0.05);
      LOG.take();
      // (rough air: the height goes up and down as it is shown)
      if (FLY.S.ra > 0 && FLY.S.ra < 2000) FLY.S.ra = Math.max(0.1, FLY.S.ra + 2 * Math.sin(i * 0.9));
      SOUND.tick(FLY.S, 0.05);
    }
    out.said = said;
    say('fifty');
    const one = SOUND.saying;
    say('forty');
    out.next = !!one && SOUND.saying !== one;
    SOUND.saying = null;
    SOUND.set.voice = false;
    say('ten');
    out.off = !!SOUND.saying;
    SOUND.set.voice = true;
    CB.press(CB.all.find(b => CB.does(b.id).includes('gpws')).id);
    say('ten');
    out.dead = !!SOUND.saying;
    return out;
  });
  expect(r).toEqual({
    early: false,
    all: [],
    said: ['one thousand', 'five hundred', 'minimums', 'one hundred', 'fifty', 'forty', 'thirty', 'twenty', 'ten'],
    next: true,
    off: false,
    dead: false,
  });
});

test('a height is heard over the cabin on the approach, on small loudspeakers too', async ({ wp }) => {
  await wp.boot({ query: 'q=low' });
  await wp.eval(ears);
  for (const f of ['cabin', 'calls']) await wp.page.addScriptTag({ path: `js/data/${f}.js` });
  const r = await wp.eval(async () => {
    SOUND.strain = () => 0;
    let said = false;
    const b = await hear(5, t => {
        SOUND.calls();
        panel({
          n1: [55, 55.3],
          ias: 142,
          gs: 140,
          ra: 130,
          alt: 700,
          vs: -700,
          flap: 30,
          phase: 'APPROACH',
          lever: 1,
          gear: [1, 1, 1],
        });
        if (t > 3 && !said) SOUND.speak((said = 'one hundred'));
      }),
      c = new OfflineAudioContext(2, b.length, b.sampleRate),
      s = c.createBufferSource(),
      h = c.createBiquadFilter();
    s.buffer = b;
    h.type = 'highpass';
    h.frequency.value = 350;
    s.connect(h).connect(c.destination);
    s.start();
    const p = await c.startRendering();
    return [loud(p, 3.05, 3.5).db - loud(p, 1.5, 2.9).db, loud(b, 0, 5).peak];
  });
  expect(r[0]).toBeGreaterThan(9);
  expect(r[1]).toBeLessThan(1);
});

test('the controllers speak: one after another, over the hum, off with the switch; a height goes before them', async ({
  wp,
}) => {
  await wp.boot({ query: 'q=low' });
  await wp.eval(ears);
  for (const f of ['cabin', 'calls', 'voices']) await wp.page.addScriptTag({ path: `js/data/${f}.js` });
  const r = await wp.eval(async () => {
    SOUND.strain = () => 0;
    const out = {};
    let done = 0;
    const b = await hear(24, t => {
      SOUND.calls();
      SOUND.voices();
      panel({
        n1: [55, 55.3],
        ias: 142,
        gs: 140,
        ra: 130,
        alt: 700,
        vs: -700,
        flap: 30,
        phase: 'APPROACH',
        lever: 1,
        gear: [1, 1, 1],
      });
      if (t > 3 && !done++) {
        out.set = SOUND.set.talk;
        out.atc = SOUND.talk('atc', 'TANGENT 417, WIND 230 DEGREES 12 KNOTS, RWY 23R, CLEARED TO LAND', 'ALMATY TOWER');
        out.ends = SOUND.free;
        out.us = SOUND.talk('us', 'CLEARED TO LAND 23R, 417', 'ALMATY TOWER');
        out.after = SOUND.free;
        out.crew = SOUND.talk('crew', 'ONE THOUSAND, STABLE');
        out.lasts = SOUND.lasts('us', 'CLEARED TO LAND 23R, 417');
        SOUND.set.talk = false;
        out.off = SOUND.talk('atc', 'TANGENT 417, WIND 230', 'X');
        SOUND.set.talk = true;
        SOUND.free += 100;
        out.late = SOUND.talk('atc', 'TANGENT 417, WIND 230', 'X');
        SOUND.free -= 100;
      }
      if (done && t > 6 && done < 1e6) {
        done = 1e6;
        SOUND.speak('one hundred');
        out.duck = !!SOUND.saying && SOUND.air.length > 0;
      }
    });
    const c = new OfflineAudioContext(2, b.length, b.sampleRate),
      s = c.createBufferSource(),
      h = c.createBiquadFilter();
    s.buffer = b;
    h.type = 'highpass';
    h.frequency.value = 350;
    s.connect(h).connect(c.destination);
    s.start();
    const p = await c.startRendering();
    out.over = loud(p, 3.3, 5.8).db - loud(p, 1, 2.8).db;
    out.gap = loud(p, out.ends + 0.2, out.ends + 0.45).db - loud(p, 1, 2.8).db;
    out.peak = loud(b, 0, 24).peak;
    return out;
  });
  expect(r).toMatchObject({ set: true, atc: true, us: true, crew: false, off: false, late: false, duck: true });
  expect(r.ends).toBeGreaterThan(8);
  expect(r.ends).toBeLessThan(18);
  expect(r.after - r.ends).toBeGreaterThan(2.5);
  expect(r.lasts).toBeGreaterThan(2500);
  expect(r.over).toBeGreaterThan(6);
  expect(r.gap).toBeLessThan(3);
  expect(r.peak).toBeLessThan(1);
});

test('whatever is said on a flight is put together of what is recorded; only waypoints are spelt', async ({ wp }) => {
  await wp.boot({ query: 'from=EGLL&to=LIRF&seed=3&events=often' });
  await wp.page.addScriptTag({ path: 'js/data/voices.js' });
  const r = await wp.eval(() => {
    const lines = [];
    for (let i = 0; i < 16000 && FLY.st.phase !== 'SHUTDOWN'; i++) {
      FLY.step(1);
      LOG.take();
      if (i % 4 === 0) {
        T += 4;
        TFC.tick();
      }
      for (const l of LOG.lines.splice(0)) lines.push(l);
    }
    const fixes = new Set(NAV.net.names.map(n => n.toLowerCase())),
      odd = new Set(),
      kinds = new Set(),
      role = { atc: 'atc', oth: 'atc', us: 'us', otr: 'us' };
    let n = 0;
    for (const l of lines.filter(l => role[l.who])) {
      const v = VOICE.rows(l.text, CFG.call, DATA_VOICES[role[l.who]]);
      n++;
      kinds.add(l.who);
      for (const o of v.odd) if (!fixes.has(o)) odd.add(o + ' in ' + l.text);
      if (v.row.some(q => !DATA_VOICES[role[l.who]][q.k])) odd.add('no piece: ' + l.text);
    }
    const say = (t, who = 'atc', cities) =>
      VOICE.rows(t, 'TANGENT 417', DATA_VOICES[who], cities).row.map(q => q.k + (q.end ? '.' : ''));
    return {
      n,
      kinds: [...kinds].sort(),
      odd: [...odd],
      wind: say('TANGENT 417, WIND 230 DEGREES 5 KNOTS'),
      contact: say('CONTACT PARIS CONTROL 134.575'),
      named: say('CONTACT PARIS CONTROL 134.575', 'atc', new Set(['paris'])).slice(0, 3),
      to: say('CLEARED TO SAINT PETERSBURG VIA GUBAR'),
      closed: say('PARIS IS CLOSED').length,
    };
  });
  expect(r.odd).toEqual([]);
  expect(r.n).toBeGreaterThan(40);
  expect(r.kinds).toEqual(['atc', 'oth', 'otr', 'us']);
  expect(r.wind).toEqual([
    'tango',
    'alpha',
    'november',
    'four',
    'one',
    'seven.',
    'wind',
    'two',
    'three',
    'zero',
    'degrees',
    'five',
    'knots.',
  ]);
  expect(r.contact).toEqual(['contact', 'control', 'one', 'three', 'four', 'decimal', 'five', 'seven', 'five.']);
  expect(r.named).toEqual(['contact', 'paris', 'control']);
  expect(r.to).toEqual(['cleared to destination', 'via', 'golf', 'uniform', 'bravo', 'alpha', 'romeo.']);
  expect(r.closed).toBe(5);
});

test('a city is named once its file is here, and only the files of a flight are asked for', async ({ wp, page }) => {
  const asked = [];
  page.on('request', q => q.url().includes('/cities/') && asked.push(q.url()));
  await wp.boot({ query: 'q=low' });
  await wp.eval(ears);
  await wp.page.addScriptTag({ path: 'js/data/voices.js' });
  const r = await wp.eval(async () => {
    const out = {},
      L = ['atc', 'TANGENT 417, CONTACT PARIS CONTROL 134.575', 'LONDON CONTROL'],
      names = l => l.list.filter(q => q.city).map(q => q.k);
    await hear(1, () => {
      if (out.first) return;
      SOUND.voices();
      out.first = names(SOUND.line(...L.slice(0, 2), true));
      out.laid = names(SOUND.line(...L.slice(0, 2)));
      out.us = names(SOUND.line('us', 'PARIS CONTROL, TANGENT 417'));
    });
    for (let i = 0; i < 100 && !DATA_VOICES.towns.paris; i++) await new Promise(f => setTimeout(f, 50));
    await hear(1, () => {
      if (out.then) return;
      SOUND.voices();
      const l = SOUND.line(...L.slice(0, 2), true);
      out.then = names(l);
      out.same = Math.abs(l.sec * 1000 + 300 - SOUND.lasts(...L)) < 1;
      out.said = SOUND.talk(...L);
      out.kept = [...SOUND.V.said.keys()].includes(DATA_VOICES.towns.paris);
    });
    return out;
  });
  expect(r).toEqual({ first: [], laid: ['paris'], us: [], then: ['paris'], same: true, said: true, kept: false });
  expect(asked.length).toBe(1);
});

test('every city that is recorded is one the controllers can name, and lies in the file it is said to', async ({
  wp,
}) => {
  await wp.boot({ query: 'q=low' });
  await wp.page.addScriptTag({ path: 'js/data/voices.js' });
  const files = fs.readdirSync(path.join(__dirname, '..', 'js', 'data', 'cities'));
  for (const f of files) await wp.page.addScriptTag({ path: 'js/data/cities/' + f });
  const r = await wp.eval(() => {
    const { cities, towns, atc } = DATA_VOICES,
      keys = Object.keys(cities),
      has = { has: k => k in cities },
      bad = keys.filter(k => {
        const q = VOICE.rows(`CONTACT ${k.toUpperCase()} CONTROL`, 'TANGENT 417', atc, has).row;
        // (Lima and Quebec are words of the alphabet as well: those pieces do)
        return !towns[k] || towns[k].length !== cities[k][1] || towns[k].length < 1200 || q[1].k !== k;
      });
    const none = [...new Set(NAV.airports.map(a => ATC.aloud(ATC.city(a)).toLowerCase()))].filter(k => !(k in cities));
    return {
      n: keys.length,
      none,
      same: Object.keys(towns).length,
      bad,
      files: new Set(keys.map(k => cities[k][0])).size,
    };
  });
  expect(r.bad).toEqual([]);
  // no airport whose city would be left out
  expect(r.none).toEqual([]);
  expect(r.same).toBe(r.n);
  expect(r.files).toBe(files.length);
});

test('the recording is asked for with the first click, not before, and its loops have no seam', async ({
  wp,
  page,
}) => {
  const asked = [];
  page.on('request', q => q.url().includes('cabin.js') && asked.push(q.url()));
  await wp.boot({ query: 'sound=1' });
  expect(asked.length).toBe(0);
  await page.mouse.click(600, 300);
  await page.waitForFunction(() => SOUND.V && SOUND.V.rec);
  expect(asked.length).toBe(1);
  const r = await wp.eval(() =>
    Object.fromEntries(
      Object.entries(DATA_CABIN.loops).map(([k, ch]) => {
        const d = SOUND.unpack(...ch[0]);
        let sum = 0,
          step = 0;
        for (let i = 1; i < d.length; i++) {
          sum += d[i] * d[i];
          step = Math.max(step, Math.abs(d[i] - d[i - 1]));
        }
        return [
          k,
          { rms: Math.sqrt(sum / d.length), seam: Math.abs(d[0] - d[d.length - 1]) / step, sec: d.length / 24000 },
        ];
      })
    )
  );
  expect(Object.keys(r)).toEqual(['idle', 'thrust', 'cruise', 'dirty', 'rattle', 'fuel']);
  for (const k in r) {
    expect(r[k].sec, k).toBe(11);
    expect(r[k].rms, k).toBeGreaterThan(0.06);
    expect(r[k].rms, k).toBeLessThan(0.15);
    expect(r[k].seam, k).toBeLessThanOrEqual(1.3);
  }
});

test('the tanks being filled are heard: the hose on, the pump, the hose off, then quiet', async ({ wp }) => {
  await wp.boot({ query: 'from=UAAA&seed=3' });
  await wp.eval(ears);
  const r = await wp.eval(async () => {
    const st = FLY.st,
      calls = [],
      hose = SOUND.hose;
    SOUND.hose = on => {
      calls.push(on);
      hose.call(SOUND, on);
    };
    Object.assign(st, { phase: 'PARK', fuel: 10000, load: 10000, pump: 500 });
    let from = null;
    const b = await hear(26, t => {
      panel({});
      if (t > 2 && from === null) {
        st.load = 17500;
        from = t;
      }
      if (from !== null) st.fuel = Math.min(st.load, 10000 + 500 * (t - from));
    });
    return { calls, before: loud(b, 1, 2).db, during: loud(b, 8, 15).db, after: loud(b, 23, 26).db };
  });
  expect(r.calls).toEqual([true, false]);
  expect(r.during).toBeGreaterThan(r.before + 10);
  expect(r.after).toBeLessThan(r.before + 2);
});

test('keys and knobs click under the hand; hours flown on in a moment make no sound', async ({ wp, page }) => {
  await wp.boot({ query: 'from=UAAA&to=UACC&seed=3' });
  const r = await wp.eval(async () => {
    const heard = [];
    for (const k of ['puff', 'ping']) SOUND[k] = () => heard.push(k);
    SOUND.open(new OfflineAudioContext(2, 3200, 32000));
    HAND.press('kA');
    const key = heard.splice(0).length;
    HAND.act({ hit: { kind: 'knob', id: 'hdg' }, d: 1 });
    const knob = heard.splice(0).length;
    SAVE.away(3600);
    SOUND.tick(FLY.S, 0.03);
    return { key, knob, away: heard.length, phase: FLY.st.phase };
  });
  expect(r.key).toBeGreaterThan(0);
  expect(r.knob).toBeGreaterThan(0);
  expect(r.phase).not.toBe('PARK');
  expect(r.away).toBe(0);
});

test('the wheels are heard as they go down, on small loudspeakers too', async ({ wp }) => {
  await wp.boot({ query: 'q=low' });
  await wp.eval(ears);
  await wp.page.addScriptTag({ path: 'js/data/cabin.js' });
  const r = await wp.eval(async () => {
    SOUND.strain = () => 0;
    const b = await hear(14, t => {
        const g = clamp((t - 5) / 11, 0, 1);
        panel({
          n1: [52, 52.3],
          ias: 190,
          gs: 200,
          ra: 2600,
          alt: 3200,
          vs: -700,
          flap: 15,
          phase: 'APPROACH',
          lever: t > 4.9 ? 1 : 0,
          gear: t < 5 ? [0, 0, 0] : [0, 1, 2].map(i => clamp(g * 1.08 - i * 0.04, 0, 1)),
        });
      }),
      // what a telephone gives back
      c = new OfflineAudioContext(2, b.length, b.sampleRate),
      s = c.createBufferSource(),
      h = c.createBiquadFilter();
    s.buffer = b;
    h.type = 'highpass';
    h.frequency.value = 350;
    s.connect(h).connect(c.destination);
    s.start();
    const p = await c.startRendering();
    return loud(p, 8, 13).db - loud(p, 1.5, 4.5).db;
  });
  expect(r).toBeGreaterThan(4);
});
