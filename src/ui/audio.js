// Micrófono (16 kHz), reproducción de la voz y sonidos de la interfaz.
const api = window.jarvis;

export class Mic {
  constructor() { this.on = false; this.vigila = false; this.clase = false; this.open = null; this.deviceId = ''; this.samples = null; }
  async ensure() {
    clearTimeout(this.closer);
    if (this.open) return this.open;
    return (this.open = this.connect().catch((e) => { this.open = null; this.release(); throw e; }));
  }
  async connect() {
    const audio = { channelCount: 1, echoCancellation: false, noiseSuppression: true, autoGainControl: true };
    const get = (a) => navigator.mediaDevices.getUserMedia({ audio: a });
    let stream;
    try { stream = await get(this.deviceId ? { ...audio, deviceId: { exact: this.deviceId } } : audio); } catch (e) {
      if (!this.deviceId) throw e;
      stream = await get(audio); // el micrófono elegido ya no está: se usa el predeterminado
    }
    this.stream = stream;
    this.ctx = new AudioContext({ sampleRate: 16000, latencyHint: 'interactive' });
    await this.ctx.audioWorklet.addModule('mic-worklet.js');
    const src = this.ctx.createMediaStreamSource(stream);
    this.an = this.ctx.createAnalyser(); this.an.fftSize = 512; this.an.smoothingTimeConstant = 0.6; src.connect(this.an);
    const node = new AudioWorkletNode(this.ctx, 'mic', { numberOfOutputs: 0 }); src.connect(node);
    node.port.onmessage = (e) => { if (this.clase) api.send('audioClase', e.data); if (this.on) api.send('audio', e.data); else if (this.vigila) api.send('palabra', e.data); };
    stream.getAudioTracks()[0].onended = () => { this.open = null; if (this.on) { this.on = false; api.send('micError', 'El micrófono se desconectó.'); } this.reintenta(); };
    await this.ctx.resume();
  }
  release() { this.stream?.getTracks().forEach((t) => { t.onended = null; t.stop(); }); this.ctx?.close().catch(() => {}); this.stream = this.ctx = this.an = null; this.open = null; }
  async start() {
    this.on = true;
    try { await this.ensure(); } catch (e) {
      if (!this.on) return;
      this.on = false;
      api.send('micError', e.name === 'NotFoundError' ? 'No encuentro ningún micrófono conectado.' : e.name === 'NotAllowedError' ? 'Windows bloquea el micrófono. Actívelo en Configuración › Privacidad › Micrófono.' : 'No puedo usar el micrófono: ' + e.message);
    }
  }
  stop() { this.on = false; this.cool(); }
  warm() { this.ensure().catch(() => {}); }
  cool() { clearTimeout(this.closer); this.closer = setTimeout(() => { if (!this.on && !this.vigila && !this.clase) this.release(); }, 12000); }
  /** Espera de «Jarvis»: el micrófono sigue abierto aunque no haya conversación. */
  vigilar(si) { this.vigila = si; if (si) this.ensure().catch(() => this.reintenta()); else this.cool(); }
  /** Modo clase: el micrófono queda abierto y además se transcribe todo. */
  graba(si) { if (si === this.clase) return; this.clase = si; if (si) this.ensure().catch(() => { api.send('claseError'); this.reintenta(); }); else this.cool(); }
  reintenta() { clearTimeout(this.otra); if (this.vigila || this.clase) this.otra = setTimeout(() => (this.vigila || this.clase) && !this.open && this.ensure().catch(() => this.reintenta()), 5000); }
}

function impulse(ctx, secs, decay) {
  const n = Math.floor(ctx.sampleRate * secs), b = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** decay; }
  return b;
}

// Medido en la escena original: mientras Jarvis habla, la música va unos 5 dB por debajo de la voz; después sube hasta 1,4 veces su nivel. Eso es el 50 %.
const BED = 2.8, SWELL = 2.8, ENTRY = 0.32; // ENTRY: la música entra este tiempo después del saludo
/** Frase sin los silencios de los extremos, para colocarla con las pausas de la escena. */
const trim = (s, rate) => { let a = 0, b = s.length; const k = rate / 100 | 0, t = 0.04 * s.reduce((x, y) => Math.max(x, Math.abs(y)), 0); while (a + k < b && rms(s, a, a + k) < t) a += k; while (b - k > a && rms(s, b - k, b) < t) b -= k; return s.slice(Math.max(0, a - k), Math.min(s.length, b + 2 * k)); };
const rms = (d, a = 0, b = d.length) => { let e = 0, n = 0; for (let i = a; i < b; i += 8) { e += d[i] ** 2; n++; } return Math.sqrt(e / (n || 1)); };
export class Voice {
  constructor() { this.sources = new Set(); this.next = 0; this.timers = new Set(); }
  init() {
    if (this.ctx) return;
    const c = this.ctx = new AudioContext({ latencyHint: 'playback' });
    this.master = c.createGain(); this.an = c.createAnalyser(); this.an.fftSize = 512; this.an.smoothingTimeConstant = 0.65;
    this.master.connect(this.an); this.an.connect(c.destination);
    this.input = c.createGain(); this.dry = c.createGain(); this.fx = c.createGain();
    this.input.connect(this.dry); this.dry.connect(this.master);
    // Timbre "Jarvis": limpio, con presencia, un leve peine metálico y sala pequeña.
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 95;
    const body = c.createBiquadFilter(); body.type = 'peaking'; body.frequency.value = 190; body.gain.value = 2; body.Q.value = 0.8;
    const pres = c.createBiquadFilter(); pres.type = 'peaking'; pres.frequency.value = 2900; pres.gain.value = 3.5; pres.Q.value = 0.9;
    const comb = c.createDelay(0.05); comb.delayTime.value = 0.011; const combG = c.createGain(); combG.gain.value = 0.2;
    const conv = c.createConvolver(); conv.buffer = impulse(c, 0.45, 3.2); const wet = c.createGain(); wet.gain.value = 0.1;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -20; comp.ratio.value = 3;
    this.input.connect(this.fx); this.fx.connect(hp); hp.connect(body); body.connect(pres); pres.connect(comp);
    pres.connect(comb); comb.connect(combG); combG.connect(comp); pres.connect(conv); conv.connect(wet); wet.connect(comp);
    comp.connect(this.master);
  }
  config({ efectoJarvis, volumenVoz }) { this.cfg = { efectoJarvis, volumenVoz }; if (this.ctx) this.apply(); }
  apply() { const { efectoJarvis: j, volumenVoz: v } = this.cfg; this.dry.gain.value = j ? 0 : 1; this.fx.gain.value = j ? 0.95 : 0; this.master.gain.value = v; }
  async wake() { clearTimeout(this.sleeper); this.init(); this.apply(); if (this.ctx.state !== 'running') await this.ctx.resume(); this.sleepSoon(); }
  sleepSoon() { clearTimeout(this.sleeper); this.sleeper = setTimeout(() => { if (this.sources.size || this.bedOn) this.sleepSoon(); else this.ctx?.suspend(); }, 8000); }
  async play(m, onStart) {
    const token = this.token;
    await this.wake(); await this.bedLoad; // la música entra con el saludo
    if (token !== this.token) return;
    const film = this.film; if (film) { m.samples = trim(m.samples, m.sampleRate).map((x) => x * 0.75); m.level *= 0.75; } // margen para que voz y música juntas no saturen
    const c = this.ctx, b = c.createBuffer(1, Math.max(1, m.samples.length), m.sampleRate); b.copyToChannel(m.samples, 0);
    const s = c.createBufferSource(); s.buffer = b; s.connect(this.input);
    const at = Math.max(c.currentTime + 0.03, this.next); this.next = at + b.duration + (m.parte ? 0 : 0.09); // parte: la frase sigue en el trozo siguiente
    s.start(at); this.sources.add(s); this.level = m.level || rms(m.samples) || 0.1; const first = this.startBed(at); if (film) this.next += first ? 0.31 : 0.09; // pausas de la escena: 0,4 s tras el saludo y unos 0,18 s entre frases
    const tm = !m.sigue && setTimeout(() => { this.timers.delete(tm); onStart?.(m, b.duration); }, (at - c.currentTime) * 1000); if (tm) this.timers.add(tm);
    s.onended = () => { if (!this.sources.delete(s) || m.parte) return; api.send('played', { id: m.id, n: m.n }); };
  }
  /** Música de fondo { bytes, vol }: suena con la primera frase, en bucle. 'fin': acaba la pista sin repetirla. null: la desvanece. */
  async bed(m) {
    this.film = !!m?.film;
    if (m === 'fin' && this.bedOn && this.ctx.currentTime - this.bedOn.t < this.bedOn.src.loopEnd) { this.bedOn.src.loop = false; return; }
    if (m === 'fin') m = null;
    const token = this.bedToken = {}; this.bedBuf = null;
    if (this.bedOn) { const { src, g } = this.bedOn, t = this.ctx.currentTime; this.bedOn = null; g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + 2.5); src.stop(t + 2.6); }
    if (!m) return;
    this.init(); const load = this.ctx.decodeAudioData(new Uint8Array(m.bytes).buffer); this.bedLoad = load.catch(() => {}); const b = await load; if (token !== this.bedToken) return;
    this.bedBuf = b; this.bedVol = m.vol;
  }
  startBed(at) {
    const b = this.bedBuf; if (!b) return false; this.bedBuf = null;
    const d = b.getChannelData(0), all = rms(d) || 1, k = b.sampleRate >> 2; let end = d.length; while (end > 4 * k && rms(d, end - k, end) < all / 10) end -= k; // sin el silencio final, para que el bucle no deje un hueco
    const c = this.ctx, t = at + ENTRY, src = c.createBufferSource(), g = c.createGain(), G = BED * this.bedVol * this.level / all, top = SWELL * this.bedVol * this.level;
    // Ganancia por tramos de medio segundo: los pasajes suaves se oyen bajo la voz y los fuertes no saturan.
    const h = b.sampleRate >> 1, gs = []; for (let i = 0; i < d.length; i += h) { let p = 0.001; for (let j = i; j < Math.min(d.length, i + h); j++) p = Math.max(p, Math.abs(d[j])); gs.push(Math.min(G, top / (rms(d, i, Math.min(d.length, i + h)) || 1), 0.8 / p)); }
    for (let n = 0; n < b.numberOfChannels; n++) { const x = b.getChannelData(n); for (let i = 0; i < x.length; i++) { const q = Math.max(0, i / h - 0.5), k = q | 0, y = gs[k], z = gs[k + 1] ?? y; x[i] *= y + (z - y) * (q - k); } }
    src.buffer = b; src.loop = true; src.loopEnd = end / b.sampleRate;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(this.cfg.volumenVoz, t + 0.3);
    src.connect(g); g.connect(c.destination); src.start(t); this.bedOn = { src, g, t };
    src.onended = () => { if (this.bedOn?.src === src) this.bedOn = null; }; return true;
  }
  stop() {
    this.bed(null); this.token = {}; this.next = 0;
    for (const t of this.timers) clearTimeout(t); this.timers.clear();
    const l = [...this.sources]; this.sources.clear();
    for (const s of l) { try { s.stop(); } catch { /* no había empezado */ } }
  }
  async sound(kind, hud) {
    await this.wake();
    const c = this.ctx, t0 = c.currentTime + 0.01;
    const note = (f, t, len, vol, type = 'sine', to = f) => {
      const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t0 + t); o.frequency.exponentialRampToValueAtTime(to, t0 + t + len);
      g.gain.setValueAtTime(0.0001, t0 + t); g.gain.exponentialRampToValueAtTime(vol, t0 + t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t0 + t + len);
      o.connect(g); g.connect(this.ctx.destination); o.start(t0 + t); o.stop(t0 + t + len + 0.02);
    };
    if (kind === 'start' && hud) { note(220, 0, 0.32, 0.05, 'sawtooth', 880); note(1320, 0.16, 0.16, 0.05); note(1760, 0.24, 0.22, 0.04); } else if (kind === 'start') { note(660, 0, 0.11, 0.07); note(990, 0.075, 0.18, 0.07); } else if (kind === 'done') { note(990, 0, 0.1, 0.055); note(660, 0.075, 0.17, 0.05); } else if (kind === 'error') { note(300, 0, 0.16, 0.08, 'triangle'); note(220, 0.13, 0.24, 0.08, 'triangle'); } else if (kind === 'alarm') for (let i = 0; i < 3; i++) { note(880, i * 0.32, 0.14, 0.12); note(1175, i * 0.32 + 0.12, 0.17, 0.12); }
  }
}

const buf = new Uint8Array(256), tbuf = new Uint8Array(512);
/** Nivel (0-1) y bandas de un analizador. */
export function measure(an, gain = 1) {
  if (!an) return { level: 0, bands: [] };
  an.getByteTimeDomainData(tbuf); let s = 0; for (const v of tbuf) s += ((v - 128) / 128) ** 2;
  an.getByteFrequencyData(buf);
  const top = an.context.sampleRate > 20000 ? 60 : 160, bands = [];
  for (let i = 0; i < 7; i++) { const a = Math.floor(2 + top * (i / 7) ** 1.6), b = Math.floor(3 + top * ((i + 1) / 7) ** 1.6); let m = 0; for (let k = a; k <= b; k++) m = Math.max(m, buf[k]); bands.push(Math.max(0, m / 255 - 0.25) / 0.75); }
  return { level: Math.min(1, Math.sqrt(s / tbuf.length) * 5.5 * gain), bands };
}
