'use strict';
/* Is there a picture at all? From Fishy, where a telephone's driver (Adreno 750, Chrome for Android) refused one shader
   and WebGPU dropped the whole pass for it. A page cannot ask a driver what is the matter, but it can notice
     a start that failed, or a pipeline refused (`failed`, `checked`): the page starts again with WebGL 2;
     a black picture (`look`, a few frames after the start, read back very small): first without the bloom, then with
     WebGL 2, then a note on the screen with what is known (`report`);
     a lost device: the page is loaded again, with WebGL 2 if that happens at the start or twice in `OFTEN` ms.
   What helped is kept for `KEEP` ms for this browser and this version of the page (`flightlevel.gl`), then WebGPU is
   tried afresh. `?gl=webgpu|webgl2` is an order: nothing is changed of it. */
const WATCH = {
  KEY: 'gl',
  AT: [2, 40, 240], // the frames that are looked at
  KEEP: 3 * 864e5,
  OFTEN: 10 * 6e4,
  START: 3e4, // ms from the start: a device lost sooner did not bear the start
  SIZE: 24,
  V: (/[?&]v=(\d+)/.exec((document.currentScript && document.currentScript.src) || '') || [])[1] || '',
  refused: [], // the pipelines a driver would not make
  noBloom: false,
  webgl: false,
  n: 0,
  seen: null, // what the last look found: { black, mean }
  errors: [],
  el: null,
  state: {},
  cnv: null,

  init() {
    const s = STORE.get(this.KEY);
    // (another browser, or a new version of it, may do better)
    this.state = s && s.ua === navigator.userAgent && s.v === this.V && Date.now() - s.at < this.KEEP ? s : {};
    this.noBloom = !!this.state.noBloom;
    this.webgl = URLQ.get('gl') === 'webgl2' || (!URLQ.has('gl') && !!this.state.webgl);
    // (three.js tells of a refused pipeline on the console and nowhere else)
    const said = console.error;
    console.error = (...a) => {
      this.note(a.map(x => (x && x.message) || x).join(' '));
      said.apply(console, a);
    };
    addEventListener('error', e => this.note(e.message));
    addEventListener('unhandledrejection', e => this.note((e.reason && e.reason.message) || e.reason));
  },
  keep(o) {
    Object.assign(this.state, o, { ua: navigator.userAgent, v: this.V, at: Date.now() });
    STORE.set(this.KEY, this.state);
    // (where nothing is kept a page loaded again would come to the same, and again)
    const s = STORE.get(this.KEY);
    return !!s && s.at === this.state.at;
  },
  note(m) {
    m = String(m);
    const bad = /(?:CreateGraphicsPipelines|pipeline creation) failed[^]*?(renderPipeline_\w+)/i.exec(m);
    if (bad && !this.refused.includes(bad[1])) this.refused.push(bad[1]);
    // (all that follows from one refusal is that one over again)
    if (/Invalid (RenderPipeline|CommandBuffer)/.test(m) && this.refused.length) return;
    m = m.slice(0, 260);
    if (this.errors.length < 12 && !this.errors.includes(m)) this.errors.push(m);
    if (this.el) this.report();
  },
  /* the renderer is there: what it has to say of itself */
  attach(r) {
    const said = r.onError;
    r.onError = e => {
      this.note(`${e.api || ''} ${e.type || ''} ${e.message || ''}`);
      said.call(r, e);
    };
    const lost = r.onDeviceLost;
    r.onDeviceLost = e => {
      lost.call(r, e);
      this.lost(e);
    };
  },
  /* the end of the warm-up: every pipeline was asked for. → the page is being loaded again */
  async checked() {
    const d = renderer.backend.device;
    if (!d || URLQ.has('gl')) return false;
    // (a refusal is told a little after the work it belongs to)
    await d.queue.onSubmittedWorkDone();
    if (!this.refused.length || !this.keep({ webgl: true })) return false;
    this.reload();
    return true;
  },
  /* the start itself failed: → the page is being loaded again */
  failed(e) {
    this.note((e && e.message) || e);
    const b = typeof renderer !== 'undefined' && renderer ? renderer.backend : null;
    if (this.webgl || URLQ.has('gl') || !b || !b.isWebGPUBackend || !this.keep({ webgl: true })) return false;
    this.reload();
    return true;
  },
  lost(e) {
    this.note(`device lost: ${e.reason || ''} ${e.message || ''}`);
    if (e.reason === 'destroyed') return;
    const now = Date.now(),
      often = performance.now() < this.START || now - (this.state.lost || 0) < this.OFTEN,
      go = () => this.reload();
    if (often && (this.webgl || URLQ.has('gl'))) return this.report();
    if (!this.keep(often ? { lost: now, webgl: true } : { lost: now })) return this.report();
    // (a page that is not looked at would lose the next one as well)
    if (document.hidden) addEventListener('visibilitychange', go, { once: true });
    else go();
  },
  reload() {
    location.reload();
  },
  /* after a frame was drawn, in the same task: the canvas still has it */
  look() {
    const N = this.SIZE;
    if (!this.cnv) {
      const c = document.createElement('canvas');
      c.width = c.height = N;
      this.cnv = c.getContext('2d', { willReadFrequently: true });
    }
    this.cnv.clearRect(0, 0, N, N);
    this.cnv.drawImage(renderer.domElement, 0, 0, N, N);
    const d = this.cnv.getImageData(0, 0, N, N).data;
    let sum = 0,
      top = 0;
    for (let i = 0; i < d.length; i += 4) {
      const v = d[i] + d[i + 1] + d[i + 2];
      sum += v;
      top = Math.max(top, v);
    }
    // (the darkest night has a sky of some colour)
    return (this.seen = { black: top < 4, mean: +(sum / (N * N * 3)).toFixed(1) });
  },
  tick() {
    if (this.n > this.AT.at(-1) || document.hidden) return;
    if (!this.AT.includes(++this.n)) return;
    if (this.look().black) this.down();
  },
  /* one step down */
  down() {
    this.note('black picture');
    if (PIPE.glow && !this.noBloom) {
      this.noBloom = true;
      this.keep({ noBloom: true });
      initPipeline();
      this.n = 0;
    } else if (!this.webgl && !URLQ.has('gl') && this.keep({ webgl: true, noBloom: false })) this.reload();
    else this.report();
  },
  /* what is known, on the screen: for a telephone, which has no console */
  report() {
    if (!this.el) {
      this.el = document.createElement('pre');
      this.el.id = 'diag';
      document.body.appendChild(this.el);
    }
    const b = typeof renderer !== 'undefined' && renderer ? renderer.backend : null,
      l = b && b.device ? b.device.limits : null,
      i = b && b.device && b.device.adapterInfo;
    this.el.textContent = [
      `${b && b.isWebGPUBackend ? 'WebGPU' : 'WebGL 2'} · ${CFG.gpu || (i ? `${i.vendor} ${i.architecture}` : '?')}`,
      `quality ${CFG.low ? 'low' : 'high'} · bloom ${!!PIPE.glow}`,
      `frame ${this.n} · ${this.seen ? `mean ${this.seen.mean}${this.seen.black ? ' BLACK' : ''}` : 'not looked at yet'}`,
      l
        ? `varyings ${l.maxInterStageShaderVariables} · textures ${l.maxSampledTexturesPerShaderStage} · uniforms ${l.maxUniformBufferBindingSize}`
        : '',
      this.refused.length
        ? `REFUSED ${this.refused.map(q => q.replace(/^renderPipeline_|NodeMaterial/g, '')).join(', ')}`
        : 'no shader refused',
      ...this.errors.slice(0, 4),
    ]
      .filter(Boolean)
      .join('\n');
  },
};
WATCH.init();
