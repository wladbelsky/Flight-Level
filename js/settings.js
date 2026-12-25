'use strict';
/* The settings drawer, outside Wallpaper Engine only: every WE property (js/properties.js), applied through the same
   listener, kept in localStorage (only what differs from the default). The URL wins over both (?q=). */

const SETTINGS = (() => {
  const KEY = 'settings';
  const URL_KEYS = { quality: 'q', timescale: 'ts' };
  const kept = () => STORE.get(KEY) || {};

  /* at start, the stored values as if WE had sent them */
  function preload() {
    if (CFG.we) return;
    const s = kept(),
      p = {};
    for (const k in s) if (!URLQ.has(URL_KEYS[k])) p[k] = { value: s[k] };
    applyUserProperties(p);
  }

  function value(k, d) {
    const s = kept();
    return k in s ? s[k] : d.value;
  }

  function set(k, v) {
    const s = kept(),
      d = WE_PROPERTIES[k];
    if (String(v) === String(d.value)) delete s[k];
    else s[k] = v;
    STORE.set(KEY, s);
    applyUserProperties({ [k]: { value: v } });
  }

  /* the sound: no property, since Wallpaper Engine has none (js/sound.js) */
  function sound(panel) {
    for (const [k, text] of [
      ['on', 'Sound'],
      ['hum', 'Engines and air'],
      ['deck', 'Clicks and signals'],
      ['voice', 'Heights called out'],
      ['talk', 'Controllers speak'],
    ]) {
      const row = document.createElement('label'),
        name = document.createElement('span'),
        el = document.createElement('input');
      name.textContent = text;
      el.id = 'sound-' + k;
      if (typeof SOUND.DEF[k] === 'boolean') {
        el.type = 'checkbox';
        el.checked = SOUND.set[k];
        el.onchange = () => {
          SOUND.change(k, el.checked);
          SOUND.unlock();
        };
      } else {
        Object.assign(el, { type: 'range', min: 0, max: 100, step: 5 });
        el.value = SOUND.set[k];
        el.oninput = () => SOUND.change(k, +el.value);
      }
      row.append(name, el);
      panel.append(row);
    }
  }

  function build(panel) {
    const rows = Object.entries(WE_PROPERTIES)
      // (`here`: a browser has no second place to set them)
      .filter(([k, d]) => d.type !== 'color' && k !== 'here')
      .sort((a, b) => a[1].order - b[1].order);
    panel.innerHTML = '<div class="h">Settings</div>';
    // (the browser's offer to install the page as an app, as long as it stands: js/app.js)
    const app = Object.assign(document.createElement('button'), {
      id: 'app-install',
      textContent: 'Install as an app',
    });
    app.onclick = () => APP.install();
    (APP.told = () => (app.hidden = !APP.ask))();
    panel.append(app);
    if (SOUND.allowed) sound(panel);
    for (const [k, d] of rows) {
      const row = document.createElement('label'),
        name = document.createElement('span');
      name.textContent = d.text;
      row.append(name);
      let el;
      if (d.type === 'combo') {
        el = document.createElement('select');
        for (const o of d.options) el.add(new Option(o.label, o.value));
        el.value = value(k, d);
        el.onchange = () => set(k, el.value);
      } else if (d.type === 'slider') {
        el = Object.assign(document.createElement('input'), {
          type: 'range',
          min: d.min,
          max: d.max,
          step: d.step || 1,
        });
        el.value = value(k, d);
        el.onchange = () => set(k, +el.value);
      } else if (d.type === 'bool') {
        el = Object.assign(document.createElement('input'), { type: 'checkbox' });
        el.checked = !!value(k, d);
        el.onchange = () => set(k, el.checked);
      } else if (k === 'savecode') {
        // (read when the field is left or Enter pressed; a good one starts the page again)
        el = Object.assign(document.createElement('input'), { type: 'text', placeholder: 'paste it here' });
        el.onchange = () =>
          CARRY.load(el.value).then(ok => {
            if (ok) return;
            el.value = '';
            el.placeholder = 'that is no save code';
          });
      } else if (d.type === 'textinput') {
        el = Object.assign(document.createElement('input'), { type: 'text', maxLength: 16 });
        el.value = value(k, d);
        el.onchange = () => set(k, el.value);
      } else continue;
      el.id = 'set-' + k;
      row.append(el);
      panel.append(row);
    }
  }

  function init() {
    if (CFG.we) return;
    const gear = document.getElementById('gear'),
      panel = document.getElementById('settings');
    gear.hidden = false;
    gear.onclick = () => {
      if (panel.hidden) build(panel);
      panel.hidden = !panel.hidden;
    };
  }

  return { preload, init, set };
})();
