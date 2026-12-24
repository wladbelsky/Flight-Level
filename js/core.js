'use strict';
/* Shared helpers, the configuration, storage. Classic script: everything is global. */

const TAU = Math.PI * 2,
  DEG = Math.PI / 180;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const wrap = (x, m) => ((x % m) + m) % m;

/* a seeded random stream (mulberry32): generation never uses Math.random */
function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* real time in seconds; the sim's own time is T (js/main.js), advanced only in step() */
const RT = () => performance.now() / 1000;
const URLQ = new URLSearchParams(location.search);
/* the start screen's radar stands still where the picture is drawn by the processor (the tests): there it takes the time the
   start itself needs; `?still` to measure that */
if (navigator.webdriver || URLQ.has('still')) document.getElementById('splash').classList.add('still');

/* localStorage, prefixed (file:// pages share one origin with the sibling wallpapers), never throwing: storage throws
   in private mode, is per monitor in Wallpaper Engine and wiped by its screensaver mode */
const STORE = {
  get(k) {
    try {
      const v = localStorage.getItem('flightlevel.' + k);
      return v == null ? null : JSON.parse(v);
    } catch (e) {
      return null;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem('flightlevel.' + k, JSON.stringify(v));
    } catch (e) {
      /* full or forbidden: the wallpaper runs on without it */
    }
  },
};

const CFG = {
  we: !!window.wallpaperRegisterAudioListener,
  quality: 'auto', // auto | low | high
  parallax: true, // the view leans a little after the pointer
  bottom: 0, // px at the foot of the screen left to the task bar
  light: 100, // %: the panel's own lighting by night
  hour: null, // the light of this hour, or null: the sun where the aeroplane is
  span: 'medium', // how long the flights are that are chosen by themselves (js/pages.js: SPAN)
  maxAway: 8, // hours: how much of the time nobody looked is flown at most
  call: 'TANGENT 417', // our callsign
  metric: false, // heights in metres on the altimeter and in the altitude window
  handBack: 600, // s: how long one's own numbers steer untouched (0: till they are given back)
  rest: 600, // s on the stand before the next flight is chosen by itself
  here: false, // are SETUP's settings Wallpaper Engine's? (js/main.js `OWNER`)
  faults: true, // does anything ever break? (js/techlog.js)
  checks: 'screen', // the checklists: screen (the crew opens their page) | log | none
  music: true, // the PC's music on the ADF (js/music.js)
  bass: false, // … and its bass in the needles
  traffic: 'all', // the other aeroplanes: none | map | all (on the radio as well)
  often: 'usual', // how often something happens on a flight (js/events.js)
  pack: 1, // at cruise the way is made so many times shorter (js/flight.js: `st.pack`); time stays as it is
  samples: 4,
  dpr: 2,
  perf: STORE.get('perf') || {},
};

const CALLSIGN = CFG.call;

/* the card's name, asked as the renderer asks (high-performance: a PC with a card and Intel graphics is judged by the
   card); the probe context is let go at once */
function gpuName() {
  try {
    const g = document.createElement('canvas').getContext('webgl', { powerPreference: 'high-performance' }),
      e = g && g.getExtension('WEBGL_debug_renderer_info'),
      n = e ? String(g.getParameter(e.UNMASKED_RENDERER_WEBGL)) : g ? String(g.getParameter(g.RENDERER)) : '';
    const lose = g && g.getExtension('WEBGL_lose_context');
    if (lose) lose.loseContext();
    return n;
  } catch (q) {
    return '';
  }
}
function weakGPU(n) {
  return (
    (/Intel/i.test(n) && /(UHD|HD Graphics|Iris)/i.test(n) && !/Arc/i.test(n)) ||
    (/AMD|ATI/i.test(n) &&
      /Radeon/i.test(n) &&
      /(Radeon\(TM\) (R\d |Vega \d+ )?Graphics|Vega \d+|\b\d{3}M\b)/i.test(n) &&
      !/\bRX\b|\bPro\b/i.test(n)) ||
    /Mali|Adreno|PowerVR/i.test(n) ||
    (!navigator.webdriver && /SwiftShader|llvmpipe|softpipe|Basic Render/i.test(n))
  );
}
/* the preset is known before the renderer is made: ?q=, else what was kept (a change of it reloads the page) */
CFG.quality = URLQ.get('q') || STORE.get('quality') || 'auto';
CFG.gpu = gpuName();
/* a telephone or a tablet: fingers, and many small pixels */
CFG.touch = matchMedia('(pointer: coarse)').matches;
CFG.low = CFG.quality === 'low' || (CFG.quality === 'auto' && (CFG.touch || weakGPU(CFG.gpu)));
if (CFG.low) CFG.dpr = CFG.touch ? 2 : 1;
if (URLQ.has('aa')) CFG.samples = +URLQ.get('aa') || 0;
if (URLQ.has('hour')) CFG.hour = +URLQ.get('hour');
// (an address that says where to begin: a flight on which nothing happens, unless it says ?events=)
if (URLQ.has('events')) CFG.often = URLQ.get('events');
if (URLQ.has('ts')) CFG.pack = clamp(+URLQ.get('ts') || 1, 1, 60);
