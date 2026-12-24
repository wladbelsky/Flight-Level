'use strict';
/* The music of the PC on the ADF (the user, 2026-12-24): as crews once listened to broadcast stations on it. Wallpaper Engine tells the
   track (`wallpaperRegisterMedia…Listener`) and how loud each of 64 bands is on either side, some 30 times a second
   (`wallpaperRegisterAudioListener`, project.json `supportsaudioprocessing`); a browser tells nothing, and nothing is shown. In the map's
   lower right corner the station (js/nd.js `station`) and a needle that swings with the loudness, a line in the log for every track. The
   breaker ADF 1 silences it. A setting, off at first: the needles of the dials tremble with the bass (`shake`, only what is shown). */
const MUSIC = {
  title: '',
  artist: '',
  playing: false,
  known: false, // has Wallpaper Engine said anything of a player? (its media integration may be off, or not know the player)
  sound: 0, // s it has been heard without a longer pause
  quiet: 99, // s of silence
  WAIT: 5, // s of sound before a station nobody names is shown: a chime is no music
  GONE: 12, // s of silence till it goes again
  level: 0, // what the needle shows, 0 … 1
  bass: 0, // a beat, 0 … 1: it jumps and dies away
  raw: { all: 0, low: 0 },
  peak: { all: 0.05, low: 0.05 }, // the loudest of late: loudness is told against it, whatever the volume
  mean: 0, // of the bass
  told: '',
  LONG: 21, // letters of a line in the corner
  /* is there anything to show? */
  get on() {
    return CFG.music && (this.playing || this.nameless) && !CB.dead('adf');
  },
  /* sound, and no word of what it is from: the needle alone */
  get nameless() {
    return !this.known && this.sound > this.WAIT;
  },
  get named() {
    return this.playing && !!(this.title || this.artist);
  },
  /* the station: every artist has a place on the medium wave, kHz */
  get khz() {
    let h = 7;
    for (const c of this.named ? this.artist || this.title : '') h = (h * 31 + c.codePointAt(0)) >>> 0;
    return 531 + 9 * (h % 120);
  },
  clean: s => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, 120).toUpperCase() : ''),
  cut(s) {
    const L = [...s];
    return L.length > this.LONG
      ? L.slice(0, this.LONG - 2)
          .join('')
          .trimEnd() + '..'
      : s;
  },
  /* what Wallpaper Engine says */
  track(e) {
    if (!e || e.contentType === 'image') return;
    this.title = this.clean(e.title);
    this.artist = this.clean(e.artist || e.albumArtist);
    if (this.title || this.artist) this.known = true;
  },
  state(e) {
    this.playing = !!e && e.state === 1;
    if (e && e.state) this.known = true;
  },
  heard(a) {
    if (!a || a.length < 128) return;
    let all = 0,
      low = 0;
    for (let i = 0; i < 128; i++) {
      const v = Number.isFinite(a[i]) ? clamp(a[i], 0, 4) : 0,
        k = i % 64;
      // (the few lowest bands carry the most: the ear hears the rest as loud)
      all += v * v * (0.4 + k / 40);
      if (k < 5) low += v;
    }
    this.at = T;
    this.raw = { all: Math.sqrt(all / 128), low: low / 10 };
  },
  listen() {
    const W = window,
      on = (name, f) => W['wallpaperRegister' + name] && W['wallpaperRegister' + name](f);
    on('AudioListener', a => this.heard(a));
    on('MediaPropertiesListener', e => this.track(e));
    on('MediaPlaybackListener', e => this.state(e));
    on('MediaStatusListener', e => {
      if (e && e.enabled === false) this.playing = this.known = false;
    });
  },
  step(dt) {
    // (no array at all is silence too)
    const heard = this.raw.all > 0.004 && T - this.at < 1;
    this.quiet = heard ? 0 : this.quiet + dt;
    this.sound = this.quiet > this.GONE ? 0 : this.sound + (heard ? dt : 0);
    const go = this.on;
    for (const k of ['all', 'low']) this.peak[k] = Math.max(0.02, this.raw[k], this.peak[k] * Math.exp(-dt / 14));
    // (a needle has weight: a third of a second there and back)
    const want = go && heard ? Math.pow(this.raw.all / this.peak.all, 0.7) * 0.92 : 0;
    this.level += (want - this.level) * (1 - Math.exp(-dt / 0.11));
    const low = go && heard ? this.raw.low / this.peak.low : 0;
    this.mean += (low - this.mean) * (1 - Math.exp(-dt / 0.8));
    this.bass = Math.max(this.bass * Math.exp(-dt / 0.16), clamp((low - this.mean) * 1.7, 0, 1));
    ND.level(go ? this.level : -1);
    // what is on, told once it has been on for a moment (one skips through a list)
    const now = go && this.named ? [this.artist, this.title].filter(Boolean).join(' - ') : '',
      seen = go + now;
    if (seen !== this.now) {
      this.now = seen;
      this.since = T;
      DESK.ndDirty = true;
    }
    if (now && now !== this.told && T - this.since > 2.5) {
      this.told = now;
      LOG.add({ ms: FLY.st.ms, who: 'adf', text: `ADF ${this.khz}: ${now}` });
    }
  },
  at: -99,
  now: '',
  since: 0,
  /* the bass in the needles: a light rattle, never at rest twice in the same place */
  shake(S) {
    const b = CFG.bass ? this.bass : 0;
    if (b < 0.02) return;
    const n = (f, p) => Math.sin(T * f + p) * 0.7 + Math.sin(T * f * 1.61 + p * 2) * 0.3;
    S.roll += 0.55 * b * n(41, 0);
    S.pitch += 0.28 * b * n(47, 1);
    if (S.ias > 40) S.ias += 1.9 * b * n(53, 2);
    S.vs += 75 * b * n(44, 3);
    S.n1 = S.n1.map((v, i) => (v > 5 ? v + 0.7 * b * n(57, i) : v));
    S.egt = S.egt.map((v, i) => (v > 100 ? v + 7 * b * n(51, 4 + i) : v));
  },
};
MUSIC.listen();
