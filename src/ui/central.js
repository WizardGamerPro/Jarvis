// Ventana principal: conversación, holograma con los instrumentos del equipo y el trabajo del piloto.
import { holograma } from './visuals.js';
const api = window.jarvis, $ = (id) => document.getElementById(id), el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; e.textContent = x; return e; };
const FASES = { idle: 'A su disposición', listening: 'Le escucho', thinking: 'Pensando', speaking: 'Hablando', done: 'Hecho', error: 'Algo falló' };
const quieto = matchMedia('(prefers-reduced-motion:reduce)');
let nucleo = 'holograma', siempre = true; const sinMover = () => quieto.matches && !siempre;
let fase = 'idle', nivel = 0, suave = 0, pc = {}, listo = true, turno = null, orden = 'continúa';

// ---------- Conversación ----------
const alFinal = (e, hacer) => { const abajo = e.scrollHeight - e.scrollTop - e.clientHeight < 60; hacer(); if (abajo) e.scrollTop = e.scrollHeight; };
async function historia() {
  const l = (await api.invoke('history')).filter((x) => x.tipo === 'agente').slice(0, 30).reverse();
  $('charla').replaceChildren(...(l.length ? l.flatMap((x) => [el('p', 'yo', x.texto), el('p', 'el', x.respuesta || 'Hecho.')]) : [el('p', 'vacio', 'Pulse el centro o escriba abajo para empezar.')]));
  turno = null; $('charla').scrollTop = 1e7;
}
function enVivo(v) { // lo que se está diciendo ahora, antes de que pase al historial
  if (!v.text || v.mode === 'dictado') return;
  alFinal($('charla'), () => {
    if (v.orden) { turno = { yo: v.text, el: null }; $('charla').querySelector('.vacio')?.remove(); $('charla').append(el('p', 'yo', v.text)); }
    if (v.phase === 'speaking' && turno && turno.dicho !== v.text) { turno.dicho = v.text; if (!turno.el) $('charla').append(turno.el = el('p', 'el', '')); turno.el.textContent += (turno.el.textContent ? ' ' : '') + v.text; }
  });
}
function ver(v) {
  fase = v.phase; document.body.dataset.fase = fase;
  $('estado').textContent = !listo && fase === 'idle' ? 'Preparando la voz' : fase === 'listening' && v.mode === 'dictado' ? 'Dictando' : FASES[fase] || '';
  $('vivo').textContent = v.sub?.startsWith('piloto: ') ? v.sub.slice(8) : v.text || v.sub || ''; $('para').hidden = fase === 'idle' || fase === 'done';
  $('sigue').disabled = fase === 'thinking'; enVivo(v); pinta();
}

// ---------- Trabajo del piloto ----------
const paso = (t) => el('li', /falló|no cambió|no se hizo|no existe|no encontré|no hay/.test(t) ? 'mal' : '', t.slice(0, 400));
function trabajo(d) {
  if (d.tarea) { $('nada').hidden = true; $('obra').hidden = false; $('tarea').textContent = d.tarea; $('plan').replaceChildren(); $('pasos').replaceChildren(...(d.pasos || []).map(paso)); $('sigue').hidden = !d.parado; $('pasos').scrollTop = 1e7; }
  if (d.plan) $('plan').replaceChildren(...d.plan.split(/(?:^|\s)\d+[.)]\s+/).map((x) => x.trim()).filter(Boolean).map((x) => el('li', '', x)));
  if (d.t) alFinal($('pasos'), () => $('pasos').append(paso(d.t)));
  if (d.fin || d.parado) { $('sigue').hidden = d.fin === 'listo'; $('sigue').textContent = d.pide ? 'Permitir' : 'Continuar'; $('sigue').className = d.pide ? 'ok' : ''; $('sigue').title = d.pide ? `Permitir que ${d.pide}` : ''; orden = d.pide ? 'sí' : 'continúa'; }
}

// ---------- Holograma e instrumentos ----------
const lienzo = $('reactor'), g = lienzo.getContext('2d'), TAU = Math.PI * 2;
let colores = {}, cuadro = 0, espera = 0, antes = performance.now(), desde = antes, tiempo = 0;
function arco(r, a, b, w, c, alfa = 1) { g.globalAlpha = alfa; g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.arc(0, 0, r, a, b); g.stroke(); }
// Reactor: bobinas que se encienden con la voz y un núcleo cuya forma cambia con la armadura.
const LADOS = { ultron: 3, vision: 6 };
function bobinas(R, vivo, pensando) {
  const { energia: E, metal: M } = colores, n = 10, r1 = R * 0.75, r0 = R * 0.52;
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.5) / n) * TAU - TAU / 4 + tiempo * 0.12, h = (TAU / n) * 0.37, onda = pensando ? Math.pow(0.5 + 0.5 * Math.cos(a - tiempo * 1.5), 3) : vivo ? Math.min(1, 0.3 + suave * (1.1 + 0.5 * Math.sin(i * 2.4 + tiempo * 6))) : 0.25 + 0.3 * Math.pow(0.5 + 0.5 * Math.cos((i / n) * TAU - tiempo * 1.2), 3);
    g.beginPath(); g.arc(0, 0, r1, a - h, a + h); g.arc(0, 0, r0, a + h * 0.8, a - h * 0.8, true); g.closePath();
    g.globalAlpha = 0.16 + 0.84 * onda; g.fillStyle = E; g.fill(); g.globalAlpha = 0.9; g.strokeStyle = M; g.lineWidth = 1.2; g.stroke();
  }
  arco(R * 0.46, 0, TAU, 2, M, 0.9);
  const rn = R * (0.27 + 0.07 * suave + 0.008 * Math.sin(tiempo * 2)), l = LADOS[document.body.dataset.paleta] || 0, brillo = g.createRadialGradient(0, 0, 0, 0, 0, R * 0.45); brillo.addColorStop(0, E); brillo.addColorStop(1, 'transparent');
  g.globalAlpha = (vivo ? 0.5 : 0.28) + suave * 0.4; g.fillStyle = brillo; g.beginPath(); g.arc(0, 0, R * 0.45, 0, TAU); g.fill();
  for (const [r, w, al] of [[rn * 1.18, 2, 0.8], [rn * 0.8, 0, vivo ? 1 : 0.75]]) { g.beginPath(); if (!l) g.arc(0, 0, r, 0, TAU); else for (let i = 0; i < l; i++) { const a = (i / l) * TAU + (l === 3 ? TAU / 4 : -TAU / 4), q = l === 3 ? r * 1.15 : r; g.lineTo(Math.cos(a) * q, Math.sin(a) * q); } g.closePath(); g.globalAlpha = al; if (w) { g.strokeStyle = E; g.lineWidth = w; g.stroke(); } else { g.fillStyle = E; g.fill(); } }
}
function pinta(ahora = performance.now()) {
  cancelAnimationFrame(cuadro); clearTimeout(espera); if (document.hidden) return;
  const k = devicePixelRatio, W = lienzo.clientWidth, H = lienzo.clientHeight, vivo = fase !== 'idle' && fase !== 'done';
  if (lienzo.width !== Math.round(W * k) || lienzo.height !== Math.round(H * k)) { lienzo.width = Math.round(W * k); lienzo.height = Math.round(H * k); }
  suave += (nivel - suave) * (nivel > suave ? 0.5 : 0.15); nivel *= 0.94;
  const R = Math.min(W, H) / 2 - 10, { energia: E, metal: M, trazo: T } = colores, s = new Date();
  g.setTransform(k, 0, 0, k, (W * k) / 2, (H * k) / 2); g.clearRect(-W, -H, 2 * W, 2 * H); if (R < 40) return;
  g.lineCap = 'butt';
  for (let i = 0; i < 60; i++) { const a = (i / 60) * TAU - TAU / 4, on = i <= s.getSeconds(); arco(R, a - 0.012, a + 0.012, i % 5 ? 6 : 11, on ? M : T, on ? 0.95 : 0.8); } // segundos
  // Un cuadrante por instrumento, junto a su cifra.
  [['cpu', TAU * 0.5], ['ram', TAU * 0.75], ['bat', 0], ['discoPct', TAU * 0.25]].forEach(([d, a0]) => { const m = 0.07, v = pc[d]; arco(R * 0.87, a0 + m, a0 + TAU / 4 - m, R * 0.035, T, 0.75); if (v != null) arco(R * 0.87, a0 + m, a0 + m + (TAU / 4 - 2 * m) * Math.min(1, v / 100), R * 0.035, (d === 'bat' ? v < 20 : v > 88) ? M : E, 0.95); });
  const pensando = fase === 'thinking'; tiempo += Math.min(0.1, (ahora - antes) / 1000) * (sinMover() ? 0 : pensando ? 2.2 : vivo ? 1.2 : 0.8); antes = ahora;
  // Holograma: la marca de Jarvis, con el color de la armadura. Su tiempo se acumula para que no salte al cambiar de fase.
  if (nucleo === 'reactor') bobinas(R, vivo, pensando);
  else { const d = R * 1.6; g.globalAlpha = 1; g.save(); g.translate(-d / 2, -d / 2); holograma(g, d, d, { phase: fase, level: suave, t: tiempo / (pensando ? 2.2 : 1), age: sinMover() ? 9 : (ahora - desde) / 1000, holo: colores.holo }); g.restore(); }
  g.globalAlpha = 1;
  if (vivo || suave > 0.01 || ahora - desde < 800) cuadro = requestAnimationFrame(pinta);
  else if (!sinMover()) espera = setTimeout(pinta, document.hasFocus() ? 33 : 80); // en reposo sigue girando, con menos cuadros si se usa otra ventana
}
setInterval(() => { if (fase === 'idle' || fase === 'done') pinta(); }, 1000);
document.addEventListener('visibilitychange', () => pinta()); addEventListener('resize', () => pinta());

// ---------- Instrumentos, armadura y órdenes ----------
function medidas(d) { pc = d; $('cpu').textContent = d.cpu + ' %'; $('ram').textContent = d.ram + ' %'; $('disco').textContent = d.disk + ' GB libres'; $('bat').textContent = d.bat === undefined ? '–' : d.bat == null ? 'Corriente' : d.bat + ' %'; $('batn').textContent = d.bat === undefined ? 'Batería' : d.bat == null ? 'Sin batería' : d.carga ? 'Batería, cargando' : 'Batería'; if (fase === 'idle') pinta(); }
function configura(c) {
  if (document.body.dataset.paleta !== c.paleta) desde = performance.now(); // se vuelve a ensamblar
  document.querySelector('h1').textContent = c.nombre; $('t').placeholder = `Escriba a ${c.nombre}`; $('t').ariaLabel = `Mensaje para ${c.nombre}`; $('reactor').ariaLabel = `Hablar con ${c.nombre}`;
  nucleo = c.nucleo; siempre = c.moverSiempre;
  document.body.dataset.paleta = c.paleta; document.querySelectorAll('[data-p]').forEach((b) => { const on = b.dataset.p === c.paleta; b.ariaChecked = String(on); b.tabIndex = on ? 0 : -1; });
  const cs = getComputedStyle(document.body); colores = Object.fromEntries(['energia', 'metal', 'trazo', 'holo'].map((k) => [k, cs.getPropertyValue('--' + k).trim()]));
  $('cerebro').textContent = c.conversacion === 'auto' ? (c.cerebro === 'propio' ? `En línea con ${c.cerebroModelo || 'su proveedor'}` : 'En línea con Gemini') : 'Solo en este equipo'; pinta();
}
async function envia(text) { const r = await api.invoke('writeSend', { text, list: [] }); $('aviso').textContent = r === true ? '' : r; return r === true; }
const arm = [...document.querySelectorAll('[data-p]')];
arm.forEach((b, i) => { b.onclick = () => api.invoke('set', { paleta: b.dataset.p }); b.onkeydown = (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { const x = arm[(i + d + arm.length) % arm.length]; x.click(); x.focus(); } }; });
$('f').onsubmit = async (e) => { e.preventDefault(); const t = $('t').value.trim(); if (!t) return $('t').focus(); if (await envia(t)) $('t').value = ''; };
$('ajustes').onclick = () => api.send('action', 'ajustes'); $('adj').onclick = () => api.send('action', 'escribir'); $('para').onclick = () => api.send('action', 'clic');
$('sigue').onclick = () => envia(orden);
lienzo.onclick = () => api.send('action', 'agente'); lienzo.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); api.send('action', 'agente'); } };
document.querySelectorAll('#nada button').forEach((b) => { b.onclick = () => { $('t').value = b.textContent; $('t').focus(); }; });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('para').hidden) api.send('action', 'clic'); });

api.on('view', ver); api.on('partial', (t) => { if (fase === 'listening') $('vivo').textContent = t; }); api.on('speech', (t) => ver({ phase: 'speaking', text: t }));
api.on('nivel', (v) => { nivel = Math.max(nivel, v); }); api.on('paso', trabajo); api.on('pc', medidas); api.on('history', historia); api.on('config', configura);
api.on('ready', (v) => { listo = v !== false; if (fase === 'idle') ver({ phase: 'idle' }); });
const i = await api.invoke('central'); listo = i.ready; configura(i.config); await historia(); if (i.trabajo) trabajo(i.trabajo); ver({ phase: i.fase }); $('t').focus();
