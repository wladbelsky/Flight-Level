'use strict';
/* The logbook and the flight carried to another screen by a code (as in Sleeper): JSON squeezed (`deflate-raw`, where the
   browser has it) in the letters of an address, behind a head that says how, with a sum at its end. Copied on the
   terminal's SETUP; put in by the browser's drawer (js/settings.js) or by Wallpaper Engine's property `savecode`, there
   loaded once (`flightlevel.code`: the last one). What there was is kept as `flightlevel.before`, and the page starts
   again: the book and the flight are then read, and checked, as any that were kept (js/logbook.js, js/save.js). */
const CARRY = (() => {
  const HEAD = ['FLIGHT0-', 'FLIGHT1-'], // plain, squeezed
    KEYS = ['book', 'flight'],
    LONG = 1 << 19, // letters a code may have
    MOST = 1 << 22; // bytes it may open into
  async function squeeze(bytes, how, most = Infinity) {
    const r = new Blob([bytes]).stream().pipeThrough(new how('deflate-raw')).getReader(),
      parts = [];
    let n = 0;
    for (;;) {
      const { done, value } = await r.read();
      if (done) break;
      if ((n += value.length) > most) {
        r.cancel().catch(() => {});
        throw new Error('too long');
      }
      parts.push(value);
    }
    const out = new Uint8Array(n);
    n = 0;
    for (const p of parts) out.set(p, (n += p.length) - p.length);
    return out;
  }
  function b64(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  /* seven letters that go with a text */
  function sum(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
    return (h >>> 0).toString(36).padStart(7, '0');
  }

  async function code() {
    SAVE.put();
    const o = { v: 1 };
    for (const k of KEYS) o[k] = STORE.get(k);
    const bytes = new TextEncoder().encode(JSON.stringify(o));
    let z = null;
    try {
      if (window.CompressionStream) z = await squeeze(bytes, CompressionStream);
    } catch (e) {
      /* (a browser whose stream has no `deflate-raw`: the plain code) */
    }
    const body = b64(z || bytes);
    return HEAD[z ? 1 : 0] + body + sum(body);
  }
  /* the code in what was put in (spaces, line breaks, words round it), or null */
  function pick(text) {
    const m = String(text || '')
      .slice(0, 2 * LONG)
      .replace(/[\s\u200b-\u200d\ufeff]+/g, '')
      .match(/FLIGHT[01]-([A-Za-z0-9_-]+)([a-z0-9]{7})/);
    return m && m[0].length <= LONG && sum(m[1]) === m[2] ? m[0] : null;
  }
  /* a code → { book, flight }, or null */
  async function read(text) {
    try {
      const c = pick(text);
      if (!c) return null;
      const raw = unb64(c.slice(HEAD[0].length, -7)),
        bytes = c.startsWith(HEAD[1]) ? await squeeze(raw, DecompressionStream, MOST) : raw,
        o = bytes.length <= MOST && JSON.parse(new TextDecoder().decode(bytes));
      if (!o || o.v !== 1 || !(o.book || o.flight)) return null;
      return { book: LOGBOOK.create(o.book).st, flight: o.flight && o.flight.v === 1 ? o.flight : null };
    } catch (e) {
      return null;
    }
  }
  /* a code put in: written over what there is, the page started again; false: it was no code */
  async function load(text) {
    const o = await read(text);
    if (!o) return false;
    const was = {};
    for (const k of KEYS) was[k] = STORE.get(k);
    STORE.set('before', was);
    for (const k of KEYS) STORE.set(k, o[k]);
    STORE.set('code', sum(pick(text)));
    // (nothing of what runs now is written over it as the page goes)
    SAVE.off = true;
    location.reload();
    return true;
  }
  /* Wallpaper Engine's property: a code there is loaded, once */
  function offer(text) {
    const c = pick(text);
    if (c && !SAVE.off && STORE.get('code') !== sum(c)) return load(c);
  }
  /* the code to the clipboard: true if it went */
  async function copy() {
    const c = await code();
    try {
      await navigator.clipboard.writeText(c);
      return true;
    } catch (e) {
      /* no clipboard (a page of a file, a window that is not in front): the old way */
    }
    const t = document.createElement('textarea');
    t.value = c;
    t.style.cssText = 'position:fixed;left:-9999px;top:0';
    document.body.append(t);
    t.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch (e) {
      ok = false;
    }
    t.remove();
    return ok;
  }
  return { code, pick, read, load, offer, copy };
})();
