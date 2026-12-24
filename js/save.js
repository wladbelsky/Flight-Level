'use strict';
/* The flight goes on where it was. Kept every `EVERY` s and when the page is left: the flight's own state, the
   controllers', the log's last lines, what is set on the panel. The time the wallpaper was closed or hidden is flown
   when it comes back, at most CFG.maxAway hours of it. */

const SAVE = {
  EVERY: 10,
  LINES: 80, // of the log
  at: 0,
  off: false, // (tests, review sheets: an address that says where to begin neither reads nor keeps)
  put() {
    if (this.off || !FLY) return;
    this.at = RT();
    STORE.set('flight', {
      v: 1,
      savedAt: Date.now(),
      st: FLY.st,
      atc: ATIS.st,
      log: LOG.lines.slice(-this.LINES),
      desk: DESK.keep(),
    });
  },
  /* → { flight, atc } made again from what was kept, or null: checked, never trusted */
  take() {
    const k = this.off ? null : STORE.get('flight');
    if (!k || k.v !== 1 || !k.st || !NAV.find(k.st.at) || !Number.isFinite(k.st.lat) || !Number.isFinite(k.st.fuel))
      return null;
    try {
      // (all the breakers are in again: js/breakers.js)
      k.st.cut = [];
      k.st.stuck = null;
      const f = FLIGHT.create({ st: k.st, ground: CHART.smooth }),
        a = ATC.create({ st: k.atc, call: CFG.call });
      // (one step shows whether it can fly on)
      f.step(0.1);
      if (![f.st.lat, f.st.lon, f.st.alt, f.st.tas].every(Number.isFinite)) return null;
      if (Array.isArray(k.log)) LOG.lines = k.log.filter(l => l && typeof l.text === 'string' && Number.isFinite(l.ms));
      DESK.take(k.desk);
      return { flight: f, atc: a, away: Math.max(0, (Date.now() - k.savedAt) / 1000) };
    } catch (e) {
      console.warn('the kept flight could not be taken up again', e);
      return null;
    }
  },
  /* so many seconds nobody looked: flown at once */
  away(sec) {
    const go = Math.min(sec, CFG.maxAway * 3600);
    // (hours in a moment: nothing of them is heard, and nothing that has changed meanwhile sounds afterwards)
    SOUND.deaf = true;
    for (let t = go; t > 0; t -= 2) {
      const dt = Math.min(2, t);
      FLY.step(dt);
      LOG.take();
      CB.tick(FLY.S);
    }
    // the clock is the PC's again, whatever was not flown
    FLY.st.ms = Math.max(FLY.st.ms, Date.now());
    SOUND.deaf = false;
    SOUND.was = null;
    return go;
  },
};
