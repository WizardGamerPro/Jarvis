import { Glass } from './glass.js';
import { drawVisual, accentVec } from './visuals.js';
import { Mic, Voice, measure } from './audio.js';

const api = window.jarvis;
const $ = (id) => document.getElementById(id);
const main = $('main'), visual = $('visual'), copy = $('copy'), label = $('label'), textEl = $('text');
const W = 760, H = 340, CX = W / 2;
const glass = new Glass($('glass'));
const mic = new Mic(), voice = new Voice();

let cfg = null, view = { phase: 'idle', mode: null, text: '', sub: '' }, timer = null, ready = false;
let hover = false, hidden = false, partial = '', last = '', phaseAt = performance.now();

// ---------- Muelles ----------
const SPRINGS = { suave: [120, 22], elastico: [230, 19], rapido: [420, 34] };
class Spring {
  constructor(v) { this.x = this.to = v; this.v = 0; }
  step(dt, [k, c]) { this.v += ((this.to - this.x) * k - this.v * c) * dt; this.x += this.v * dt; }
  get moving() { return Math.abs(this.to - this.x) > 0.04 || Math.abs(this.v) > 0.5; }
  snap() { this.x = this.to; this.v = 0; }
}
// w ancho · t borde superior · b borde inferior · r radio · k unión con el marco · bw/bt/bb cápsula del orbe
const S = { w: new Spring(150), t: new Spring(-40), b: new Spring(0), r: new Spring(14), k: new Spring(14), att: new Spring(1), bw: new Spring(0), bt: new Spring(20), bb: new Spring(20), hud: new Spring(0) };
const soft = { live: 0, active: 0, level: 0, accent: [0.35, 0.78, 0.98], glow: [0.35, 0.78, 0.98], glowOn: 0 };

// ---------- Formas ----------
const widths = { listening: 330, thinking: 330, speaking: 470, done: 230, error: 360 };
function layout() {
  const f = cfg.forma, p = view.phase, idle = p === 'idle', hud = cfg.estilo === 'ironman', hov = idle && hover;
  const hasText = !!textEl.textContent;
  copy.style.right = copy.style.width = '';
  let w, h, o = { att: 1, t: -40, r: 22, k: 18, bw: 0, bt: 20, bb: 20 };
  if (idle) {
    w = hov ? 340 : timer ? 168 : 132; h = hov ? 48 : 28;
  } else {
    w = widths[p] || 330;
    if (hasText && (p === 'listening' || p === 'thinking')) w = Math.min(500, Math.max(w, 110 + textEl.textContent.length * 7.4));
    if (p === 'done' || p === 'error') w = Math.min(500, Math.max(200, 112 + textEl.textContent.length * 7.6));
  }
  if (f === 'linea' && !idle) w = Math.max(w, 420);
  main.style.width = w + 'px';
  if (!idle && f !== 'orbe') h = Math.max(f === 'linea' ? 42 : 64, copy.offsetHeight + (f === 'linea' ? 18 : 26));

  if (f === 'notch') o = { ...o, r: idle && !hov ? 13 : 24, k: idle && !hov ? 13 : 20 };
  if (f === 'isla') { o = { ...o, att: 0, t: 10, r: Math.min(h / 2, 32), k: 2 }; h += 10; if (idle && !hov) h += 4; }
  if (f === 'gota') { if (idle && !hov) { w = timer ? 150 : 104; h = 24; } o = { ...o, r: Math.min(44, h / 2 + 12), k: idle && !hov ? 30 : 52 }; }
  if (f === 'linea') { if (idle && !hov) { w = timer ? 168 : 150; h = timer ? 22 : 5; } o = { ...o, r: idle && !hov ? 3 : 14, k: idle && !hov ? 4 : 12 }; }
  if (f === 'orbe') {
    o.att = 0; o.k = 2; o.t = 10;
    if (hov) { h = 58; o.r = 24; } else if (idle) { w = timer ? 58 : 40; h = 50; o.r = 20; } else {
      const cw = w - 40; main.style.width = cw + 'px';
      const ch = hasText ? Math.max(34, copy.offsetHeight + 18) : 34;
      w = 92; h = 102; o.r = 46; o.bw = cw; o.bt = 108; o.bb = 108 + ch;
    }
  }
  if (hud) { o.r = Math.min(o.r, f === 'orbe' && !hov ? o.r : 15); if (o.att) o.k = Math.min(o.k, 12); }
  S.w.to = w; S.b.to = h; S.t.to = o.t; S.r.to = o.r; S.k.to = o.k; S.att.to = o.att; S.bw.to = o.bw; S.bt.to = o.bt; S.bb.to = o.bb;
  S.hud.to = hud && !(f === 'orbe' && !hov) ? 1 : 0;
  wake();
}
function place() { // el contenido sigue a la forma en cada fotograma
  const f = cfg.forma, orb = f === 'orbe' && view.phase !== 'idle';
  const top = Math.max(0, S.t.x);
  if (orb) {
    main.style.cssText = `left:${CX - S.bw.to / 2}px;top:${S.bt.x}px;width:${S.bw.to}px;height:${Math.max(0, S.bb.x - S.bt.x)}px;overflow:visible`;
    copy.style.clipPath = `inset(-20px ${Math.max(-10, (S.bw.to - S.bw.x) / 2)}px)`;
    const r = S.r.x - 5; visual.style.cssText = `left:${S.bw.to / 2 - r}px;top:${(S.t.x + S.b.x) / 2 - S.bt.x}px;width:${2 * r}px;height:${2 * r}px`;
  } else {
    copy.style.clipPath = ''; visual.style.cssText = '';
    main.style.cssText = `left:${CX - S.w.x / 2}px;top:${top}px;width:${Math.max(0, S.w.x)}px;height:${Math.max(0, S.b.x - top)}px`;
    if (!S.w.moving) return;
    copy.style.right = 'auto'; copy.style.width = S.w.to - 94 + 'px'; // el texto no se recoloca mientras la forma crece
    return;
  }
  copy.style.right = ''; copy.style.width = '';
}

// ---------- Texto ----------
const LABEL = { listening: { agente: 'Le escucho', dictado: 'Dictando' }, thinking: 'Procesando', speaking: 'Jarvis', done: 'Hecho', error: 'Aviso' };
function setText(t, part = false) {
  t = (t || '').trim();
  let p = textEl.firstElementChild;
  if (!t) { textEl.replaceChildren(); } else {
    if (!p) { p = document.createElement('p'); textEl.append(p); }
    const words = t.match(/\S+\s*/g) || [], old = [...p.children];
    let i = 0; while (i < words.length && i < old.length && old[i].textContent.trim() === words[i].trim()) { if (old[i].textContent !== words[i]) old[i].textContent = words[i]; i++; }
    old.slice(i).forEach((x) => x.remove());
    words.slice(i).forEach((x, k) => { const s = document.createElement('span'); s.textContent = x; s.style.animationDelay = Math.min(k * 18, 300) + 'ms'; p.append(s); });
  }
  textEl.classList.toggle('long', textEl.scrollHeight > 80);
  main.classList.toggle('partial', part);
  main.classList.toggle('notext', !t);
}
function render() {
  const p = view.phase, idle = p === 'idle';
  main.dataset.phase = p;
  main.className = [idle ? 'idle' : 'on', idle && hover ? 'hover' : ''].join(' ');
  const l = LABEL[p]; label.textContent = view.sub ? view.sub[0].toUpperCase() + view.sub.slice(1) : typeof l === 'object' ? l[view.mode] || '' : l || '';
  if (!idle) { main.style.width = '470px'; setText(view.text); }
  layout();
}
function tickClock() {
  $('clock').textContent = new Date().toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' }).replace(/\s?[ap]\.?\s?m\.?/i, '');
  let t = '';
  if (timer) { const s = Math.max(0, Math.round((timer.at - Date.now()) / 1000)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; t = h ? `${h}:${String(m).padStart(2, '0')} h` : `${m}:${String(s % 60).padStart(2, '0')}`; }
  $('timer').textContent = t; $('dot').className = ready ? '' : 'load';
}
setInterval(tickClock, 1000);

// ---------- Lo que hay detrás del cristal ----------
const video = document.createElement('video'); video.muted = true;
const crop = document.createElement('canvas'); crop.width = W / 2; crop.height = H / 2;
const cg = crop.getContext('2d', { alpha: false });
let stream = null, capBusy = false, capStop = 0, lastGrab = 0, area = null;
async function captureOn() {
  clearTimeout(capStop); capStop = 0;
  if (stream || capBusy || !cfg.cristalReal || cfg.estilo === 'negro') return;
  capBusy = true;
  try {
    const src = await api.invoke('screenSource');
    if (!src) return;
    area = src;
    const k = Math.min(1, 1280 / src.width);
    const st = await navigator.mediaDevices.getUserMedia({ audio: false, video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: src.id, maxWidth: Math.round(src.width * k), maxHeight: Math.round(src.height * k), maxFrameRate: 20 } } });
    if (view.phase === 'idle' && !hover) { st.getTracks().forEach((t) => t.stop()); return; }
    stream = st; video.srcObject = st; await video.play();
  } catch (e) { api.send('log', 'cristal real no disponible: ' + e.message); captureOff(); } finally { capBusy = false; }
}
/** Foto de una pantalla en PNG. Se hace aquí porque pedirla al proceso principal traba el mouse. */
async function foto({ id, w, h }) {
  const st = await navigator.mediaDevices.getUserMedia({ audio: false, video: { mandatory: { chromeMediaSource: 'desktop', chromeMediaSourceId: id, minWidth: w, maxWidth: w, minHeight: h, maxHeight: h } } });
  try {
    const v = document.createElement('video'); v.muted = true; v.srcObject = st; await v.play();
    const c = new OffscreenCanvas(v.videoWidth, v.videoHeight); c.getContext('2d').drawImage(v, 0, 0);
    return new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer());
  } finally { st.getTracks().forEach((t) => t.stop()); }
}
/** Una foto de la cámara web. La luz de la cámara se enciende solo ese segundo. */
async function camara() {
  const st = await navigator.mediaDevices.getUserMedia({ audio: false, video: { width: { ideal: 1280 } } });
  try {
    const v = document.createElement('video'); v.muted = true; v.srcObject = st; await v.play(); await new Promise((r) => setTimeout(r, 900)); // las primeras imágenes salen oscuras
    const c = new OffscreenCanvas(v.videoWidth, v.videoHeight); c.getContext('2d').drawImage(v, 0, 0);
    return new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg', quality: 0.85 })).arrayBuffer());
  } finally { st.getTracks().forEach((t) => t.stop()); }
}
function captureOff() { stream?.getTracks().forEach((t) => t.stop()); stream = null; video.srcObject = null; }
function captureSoonOff() { if (!capStop) capStop = setTimeout(() => { capStop = 0; captureOff(); }, 1500); }
function grab(now) {
  if (!stream || video.readyState < 2 || !video.videoWidth || now - lastGrab < 50) return;
  lastGrab = now;
  const k = video.videoWidth / area.width;
  cg.drawImage(video, area.x * k, area.y * k, area.w * k, area.h * k, 0, 0, crop.width, crop.height);
  glass.background(crop); soft.have = true;
}

// ---------- Bucle de dibujo (solo corre cuando hace falta) ----------
let running = false, prev = 0, nivelAt = 0;
function wake() { if (!running) { running = true; prev = performance.now(); requestAnimationFrame(frame); } }
const STYLE = { cristal: 0, cristalOscuro: 1, negro: 2, ironman: 3 };
function frame(now) {
  const dt = Math.max(0, Math.min(0.05, (now - prev) / 1000)); prev = now; // now puede ser anterior a prev en el primer cuadro
  const sp = SPRINGS[cfg.movimiento] || SPRINGS.elastico, n = Math.max(1, Math.ceil(dt / 0.006));
  for (let i = 0; i < n; i++) for (const s of Object.values(S)) s.step(dt / n, sp);
  const moving = Object.values(S).some((s) => s.moving);
  if (!moving) for (const s of Object.values(S)) s.snap();

  const p = view.phase, idle = p === 'idle', busy = !idle;
  let m = { level: 0, bands: [0, 0, 0, 0, 0, 0, 0] };
  if (p === 'listening' && mic.an) m = measure(mic.an, 1.5);
  else if (p === 'speaking' && voice.an) m = measure(voice.an, 0.9);
  else if (p === 'thinking') m = { level: 0.22 + 0.14 * Math.sin(now / 260), bands: [0, 1, 2, 3, 4, 5, 6].map((i) => 0.25 + 0.25 * Math.sin(now / 170 + i)) };
  if (demo) m = { level: 0.35 + 0.3 * Math.sin(now / 190) * Math.sin(now / 70), bands: [0, 1, 2, 3, 4, 5, 6].map((i) => 0.5 + 0.45 * Math.sin(now / (110 + i * 17) + i)) };
  const ease = (a, b, r) => a + (b - a) * (1 - Math.exp(-dt * r));
  soft.level = ease(soft.level, m.level, m.level > soft.level ? 26 : 9);
  soft.active = ease(soft.active, busy && p !== 'done' ? 1 : 0, 7);
  grab(now);
  soft.live = ease(soft.live, stream && soft.have && (busy || hover) ? 1 : 0, stream ? 9 : 6);
  const ac = accentVec(p === 'error' ? '#ff6b5a' : cfg.acento); soft.accent = soft.accent.map((v, i) => ease(v, ac[i], 8));
  const gc = p === 'error' || !cfg.brillo ? ac : accentVec(cfg.brillo); soft.glow = soft.glow.map((v, i) => ease(v, gc[i], 8)); soft.glowOn = ease(soft.glowOn, cfg.brillo ? 1 : 0, 8);

  place();
  const orb = S.bw.x > 4;
  glass.draw({
    time: now / 1000, level: soft.level, active: soft.active, live: soft.live, style: STYLE[cfg.estilo] ?? 0, hud: Math.min(1, Math.max(0, S.hud.x)), attach: Math.min(1, Math.max(0, S.att.x)),
    k: Math.max(0.6, S.k.x), kb: 26, bevel: Math.min(18, Math.max(5, (S.b.x - Math.max(0, S.t.x)) * 0.36)), refr: 24, frost: cfg.estilo === 'cristal' ? 1.15 : 1.9,
    a: [CX - S.w.x / 2, S.t.x, CX + S.w.x / 2, Math.max(S.t.x + 1, S.b.x)], ra: Math.max(1, S.r.x),
    b: orb ? [CX - S.bw.x / 2, S.bt.x, CX + S.bw.x / 2, S.bb.x] : [0, 0, 0, 0], rb: 18, accent: soft.accent, glow: soft.glow, placa: accentVec(arm.placa), metal: accentVec(arm.metal), glowOn: soft.glowOn,
  });
  if (busy && now - nivelAt > 60) { nivelAt = now; api.send('nivel', soft.level); }
  if (busy) drawVisual(visual, cfg.animacion, { t: now / 1000, level: soft.level, bands: m.bands, phase: p, accent: p === 'error' ? '#ff6b5a' : cfg.acento, holo: arm.holo, metal: arm.metal, age: (now - phaseAt) / 1000 });

  if (busy || hover || moving || soft.live > 0.01 || soft.active > 0.01 || soft.level > 0.01) requestAnimationFrame(frame);
  else running = false;
}

// ---------- Mensajes del proceso principal ----------
let demo = false, arm = { placa: '#0c2434', metal: '#f2b84b', holo: '#ff8a1e' }; // colores de la armadura (paleta.css)
function applyConfig(c) {
  const first = !cfg; cfg = c;
  LABEL.speaking = c.nombre; document.querySelector('[data-a="agente"] span').textContent = c.nombre;
  document.body.dataset.paleta = c.paleta; { const cs = getComputedStyle(document.body); arm = Object.fromEntries(['placa', 'metal', 'holo'].map((k) => [k, cs.getPropertyValue('--' + k).trim()])); }
  document.body.className = `f-${c.forma} s-${c.estilo}`;
  document.body.style.setProperty('--accent', c.acento);
  if (mic.deviceId !== c.microfono) { mic.deviceId = c.microfono; if (!mic.on) { mic.release(); if (mic.clase) mic.ensure().catch(() => mic.reintenta()); } }
  if (mic.vigila !== !!c.palabra || (c.palabra && !mic.open)) mic.vigilar(!!c.palabra);
  voice.config(c);
  for (const [a, x] of [['agente', 'Hablar con ' + c.nombre], ['dictado', 'Dictar'], ['circulo', 'Rodear algo en la pantalla']]) document.querySelector(`[data-a="${a}"]`).title = `${x} (${c.teclas[a]})`;
  if (!c.cristalReal || c.estilo === 'negro') captureOff(); else if (view.phase !== 'idle') captureOn();
  render(); visibility();
  if (first) { for (const s of Object.values(S)) s.snap(); if (S.att.to) S.b.x = -10; }
}
function visibility() { const off = hidden || (cfg.ocultarEnReposo && view.phase === 'idle' && !timer && !mic.clase); document.body.style.transition = 'opacity .35s'; document.body.style.opacity = off ? 0 : 1; }
api.on('config', applyConfig);
api.on('ready', (v) => { ready = v; tickClock(); });
api.on('view', (v) => {
  if (v.phase !== view.phase && (view.phase === 'idle' || v.phase === 'idle')) phaseAt = performance.now();
  demo = !!v.demo; view = v; partial = ''; last = '';
  if (v.phase !== 'idle') { hover = false; captureOn(); } else captureSoonOff();
  render(); visibility();
});
api.on('partial', (t) => { if (view.phase !== 'listening') return; partial = t; setText((last ? last + ' ' : '') + t, true); layout(); });
api.on('inserted', (t) => { last = t.trim(); if (view.phase === 'listening') { setText(last); layout(); } });
api.on('speech', (t) => { if (view.phase === 'speaking') { setText(t); layout(); } });
api.on('pcm', (m) => voice.play(m, (x) => { if (view.phase === 'speaking') { setText(x.text); layout(); } }).catch((e) => { api.send('log', 'audio: ' + e.message); api.send('played', { id: m.id, n: m.n }); }));
api.on('fondo', (b) => voice.bed(b).catch((e) => api.send('log', 'música de fondo: ' + e.message)));
api.on('stopAudio', () => voice.stop());
api.on('sound', (k) => voice.sound(k, cfg.estilo === 'ironman').catch(() => {}));
api.on('mic', (a) => { if (a === 'start') mic.start(); else if (a === 'stop') mic.stop(); else if (a === 'warm') mic.warm(); else mic.cool(); });
const enClase = (v) => { mic.graba(!!v); document.documentElement.classList.toggle('clase', !!v); if (cfg) visibility(); };
api.on('clase', enClase);
api.on('timer', (t) => { timer = t; tickClock(); if (cfg) { layout(); visibility(); } });
api.on('hide', (ms) => { hidden = true; visibility(); setTimeout(() => { hidden = false; visibility(); }, ms); });
api.on('areaChanged', () => { captureOff(); if (cfg && view.phase !== 'idle') captureOn(); });

// ---------- Ratón: los clics atraviesan la ventana salvo sobre el notch ----------
let solid = false, dwell = 0;
const inside = (e) => {
  const x = Math.abs(e.clientX - CX), y = e.clientY;
  const pad = cfg.forma === 'linea' && view.phase === 'idle' && !hover ? 6 : 1;
  return x < S.w.x / 2 + 2 && y < S.b.x + pad && y >= Math.max(0, S.t.x) - 2;
};
function setSolid(v) { if (v !== solid) { solid = v; api.send('solid', v); } }
function setHover(v) { if (v === hover) return; hover = v; if (v) captureOn(); else captureSoonOff(); render(); }
addEventListener('mousemove', (e) => {
  if (!cfg) return;
  const on = inside(e) && document.body.style.opacity !== '0';
  if (view.phase === 'idle') {
    if (on && !hover && !dwell) dwell = setTimeout(() => { dwell = 0; if (view.phase === 'idle') { setHover(true); setSolid(true); } }, 220);
    if (!on) { clearTimeout(dwell); dwell = 0; setHover(false); setSolid(false); }
  } else setSolid(on);
});
document.addEventListener('mouseleave', () => { clearTimeout(dwell); dwell = 0; setHover(false); setSolid(false); });
main.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (b && hover) { setSolid(false); api.send('action', b.dataset.a); } else if (view.phase !== 'idle') api.send('action', 'clic');
});

const fit = () => { glass.resize(W, H, devicePixelRatio); wake(); };
glass.onRestore = wake;
api.invoke('init').then((d) => { ready = d.ready; timer = d.timer; applyConfig(d.config); enClase(d.clase); glass.resize(W, H, devicePixelRatio); tickClock(); addEventListener('resize', fit); wake(); api.send('log', 'notch listo'); });
// Para las pruebas automáticas y para `foto`, que pide el proceso principal
window.__notch = { S, soft, get view() { return view; }, get stream() { return !!stream; }, mic, voice, setHover, foto, camara };
