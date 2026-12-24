// The PC's music on the ADF (js/music.js): as Wallpaper Engine tells it
const { test, expect } = require('./support/harness');
const FLY_ON = 'from=EGLL&to=LIRF&seed=3&ahead=2600&events=never';

test('the listeners are there; a track is shown, told once, gone when it stops or its breaker is out', async ({
  wp,
  page,
}) => {
  await page.addInitScript(() => {
    window.__reg = {};
    for (const k of ['AudioListener', 'MediaPropertiesListener', 'MediaPlaybackListener', 'MediaStatusListener'])
      window['wallpaperRegister' + k] = f => (window.__reg[k] = f);
  });
  await wp.boot({ query: FLY_ON });
  const r = await wp.eval(() => {
    const out = { reg: Object.keys(__reg).length },
      R = __reg,
      told = () => LOG.lines.filter(l => l.who === 'adf').map(l => l.text),
      corner = () => {
        DESK.ndDirty = true;
        __t.sim(0.5);
        const d = ND.g.getImageData(ND.W - 390, ND.H - 180, 380, 170).data;
        let n = 0;
        for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 500) n++;
        return [MUSIC.on, ND.vu.visible, n > 900];
      };
    __t.sim(1);
    out.silent = [MUSIC.on, ND.vu.visible];
    R.MediaPropertiesListener({ title: 'Night  Flight', artist: 'The Tangents', contentType: 'music' });
    R.MediaPlaybackListener({ state: 1 });
    R.AudioListener(new Array(128).fill(0.4));
    __t.sim(4);
    out.on = corner();
    out.told = told();
    out.khz = MUSIC.khz >= 531 && MUSIC.khz <= 1602;
    R.MediaPlaybackListener({ state: 2 });
    out.paused = corner().slice(0, 2);
    R.MediaPlaybackListener({ state: 1 });
    __t.sim(4);
    out.again = told().length;
    CB.push('RADIO|ADF 1');
    out.dead = corner().slice(0, 2);
    CB.push('RADIO|ADF 1');
    // broken things are not believed
    R.AudioListener(null);
    R.AudioListener([NaN]);
    R.AudioListener(new Array(128).fill(NaN));
    R.MediaPropertiesListener({ title: null, artist: 7 });
    __t.sim(1);
    out.odd = [MUSIC.named, Number.isFinite(MUSIC.level)];
    return out;
  });
  expect(r).toEqual({
    reg: 4,
    silent: [false, false],
    on: [true, true, true],
    told: [expect.stringMatching(/^ADF \d+: THE TANGENTS - NIGHT FLIGHT$/)],
    khz: true,
    paused: [false, false],
    again: 1,
    dead: [false, false],
    odd: [false, true],
  });
});

test('the needle swings with the loudness at any volume; the bass is in the needles only if wanted', async ({ wp }) => {
  await wp.boot({ query: FLY_ON });
  const r = await wp.eval(() => {
    const out = {},
      beat = (vol, bass) => {
        // two beats a second, loud and soft
        const seen = [],
          rolls = [];
        CFG.bass = bass;
        MUSIC.track({ title: 'A', artist: 'B' });
        MUSIC.state({ state: 1 });
        for (let i = 0; i < 600; i++) {
          const k = i % 15 < 4 ? 1 : 0.15;
          MUSIC.heard(Array.from({ length: 128 }, (_, j) => vol * k * (j % 64 < 5 ? 1 : 0.4)));
          __t.sim(1 / 30);
          if (i > 300) {
            seen.push(MUSIC.level);
            const S = { roll: 0, pitch: 0, ias: 270, vs: 0, n1: [80, 80], egt: [600, 600] };
            MUSIC.shake(S);
            rolls.push(Math.abs(S.roll) + Math.abs(S.ias - 270));
          }
        }
        return [Math.min(...seen), Math.max(...seen), Math.max(...rolls)];
      };
    out.quiet = beat(0.08, false);
    out.loud = beat(1.4, true);
    return out;
  });
  for (const k of ['quiet', 'loud']) {
    expect(r[k][0], k).toBeLessThan(0.45);
    expect(r[k][1], k).toBeGreaterThan(0.6);
    expect(r[k][1], k).toBeLessThanOrEqual(1);
  }
  expect(r.quiet[2]).toBe(0);
  expect(r.loud[2]).toBeGreaterThan(0.5);
  expect(r.loud[2]).toBeLessThan(3);
});

test('sound without a word of what it is: a station with no ident, not for a mere chime, not beside a player that is known', async ({
  wp,
}) => {
  await wp.boot({ query: FLY_ON });
  const r = await wp.eval(() => {
    const out = {},
      say = (s, v) => {
        for (let i = 0; i < s * 10; i++) {
          MUSIC.heard(new Array(128).fill(v));
          __t.sim(0.1);
        }
        return [MUSIC.on, MUSIC.named];
      };
    out.chime = say(2, 0.5);
    out.gone = say(15, 0);
    out.music = say(7, 0.5);
    out.pause = say(5, 0);
    out.needle = MUSIC.level < 0.05;
    out.over = say(10, 0);
    out.log = LOG.lines.filter(l => l.who === 'adf').length;
    // a player that is known and stands still: what sounds is something else
    MUSIC.track({ title: 'A', artist: 'B' });
    MUSIC.state({ state: 2 });
    out.game = say(8, 0.5);
    // … it plays and has no name for it
    MUSIC.track({ title: '', artist: '' });
    MUSIC.state({ state: 1 });
    out.bare = say(1, 0.5);
    return out;
  });
  expect(r).toEqual({
    chime: [false, false],
    gone: [false, false],
    music: [true, false],
    pause: [true, false],
    needle: true,
    over: [false, false],
    log: 0,
    game: [false, false],
    bare: [true, false],
  });
});
