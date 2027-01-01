import { drawVisual } from './visuals.js';

const api = window.jarvis;
const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
let cfg, arm = {};
const set = (patch) => api.invoke('set', patch);

// ---------- Navegación ----------
function go(id) {
  $$('nav button').forEach((b) => { const si = b.dataset.s === id; b.classList.toggle('sel', si); if (si) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  $$('section').forEach((s) => s.classList.toggle('sel', s.id === id));
  $('main').scrollTop = 0;
  if (id === 'historial') history();
  if (id === 'general') mics();
}
$$('nav button').forEach((b) => b.addEventListener('click', () => go(b.dataset.s)));

// ---------- Controles enlazados a la configuración ----------
const FMT = { tamano: (v) => Math.round(v * 100) + ' %', velocidad: (v) => v.toFixed(2).replace('.', ',') + '×', volumenVoz: (v) => Math.round(v * 100) + ' %', silencioAgente: (v) => v.toFixed(1).replace('.', ',') + ' s de silencio', silencioDictado: (v) => v.toFixed(1).replace('.', ',') + ' s de silencio', autoDetener: (v) => v + ' s' };
const ACCENTS = ['#5ac8fa', '#4fd8ff', '#7c8cff', '#c084fc', '#ff6b9d', '#ff7a45', '#ffc454', '#4ade80'];
$$('[data-k]').forEach((i) => {
  const k = i.dataset.k, read = () => (i.type === 'checkbox' ? i.checked : i.type === 'range' ? +i.value : i.value);
  i.addEventListener(i.type === 'text' ? 'change' : i.type === 'range' ? 'change' : 'input', () => set({ [k]: read() }));
  if (i.type === 'range') i.addEventListener('input', () => out(k, +i.value));
});
const out = (k, v) => { const o = $(`[data-out="${k}"]`); if (o) o.textContent = FMT[k](v); };
$$('.cards').forEach((c) => c.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const patch = { [c.dataset.key]: b.dataset.v };
  if (c.dataset.key === 'estilo') { // Iron Man estrena reactor; al salir se vuelve a las ondas
    if (b.dataset.v === 'ironman' && cfg.estilo !== 'ironman') patch.animacion = 'reactor';
    else if (cfg.estilo === 'ironman' && b.dataset.v !== 'ironman' && cfg.animacion === 'reactor') patch.animacion = 'ondas';
  }
  set(patch).then(() => api.send('demo'));
}));
/** Fila de colores con uno libre; devuelve cómo marcar el elegido. */
function colors(box, key, name, auto) {
  const pick = (v) => set({ [key]: v }).then(() => auto && api.send('demo'));
  if (auto) { const b = el('button', 'auto', 'Automático'); b.dataset.c = ''; b.onclick = () => pick(''); box.append(b); }
  for (const c of ACCENTS) { const b = el('button'); b.style.background = c; b.dataset.c = c; b.title = c; b.setAttribute('aria-label', `${name} ${c}`); b.onclick = () => pick(c); box.append(b); }
  const custom = el('input'); custom.type = 'color'; custom.title = 'Otro color'; custom.setAttribute('aria-label', name + ': otro'); custom.onchange = () => pick(custom.value); box.append(custom);
  return (v) => { box.querySelectorAll('button').forEach((b) => b.classList.toggle('sel', b.dataset.c === v)); custom.value = v || cfg.acento; };
}
const markAccent = colors($('#acentos'), 'acento', 'Color'), markGlow = colors($('#brillos'), 'brillo', 'Color del brillo', true);

// ---------- Rutinas ----------
const PARTES = [['fecha', 'Fecha'], ['clima', 'Clima'], ['mar', 'Olas y marea'], ['sol', 'Sol y rayos UV'], ['agenda', 'Agenda'], ['correo', 'Correo sin leer'], ['dolar', 'Dólar'], ['noticias', 'Titulares']];
const DIAS = [[1, 'L', 'Lunes'], [2, 'M', 'Martes'], [3, 'X', 'Miércoles'], [4, 'J', 'Jueves'], [5, 'V', 'Viernes'], [6, 'S', 'Sábado'], [0, 'D', 'Domingo']];
let shown = '';
function routines(list) {
  const now = list.map((r) => r.id).join(); if (now === shown) return; shown = now; // no redibujar mientras se edita
  const save = (id, patch) => set({ rutinas: cfg.rutinas = cfg.rutinas.map((r) => (r.id === id ? { ...r, ...patch } : r)) });
  const label = (e, text) => { e.setAttribute('aria-label', text); return e; };
  const field = (type, value, text) => { const i = label(el('input'), text); i.type = type; i.value = value; return i; };
  const chips = (r, key, all) => {
    const d = el('div', 'fichas'); let on = [...r[key]];
    for (const [v, text, long] of all) {
      const b = el('button', '', text), mark = () => b.setAttribute('aria-pressed', on.includes(v)); mark(); if (long) label(b, long);
      b.onclick = () => { on = on.includes(v) ? on.filter((x) => x !== v) : [...on, v]; mark(); save(r.id, { [key]: on }); }; d.append(b);
    }
    return d;
  };
  const block = (title, ...c) => { const d = el('div', 'bloque'); d.append(el('b', '', title), ...c); return d; };
  $('#listaRutinas').replaceChildren(...list.map((r) => {
    const box = el('div', 'panel rutina'), head = el('div', 'item'), name = field('text', r.nombre, 'Nombre de la rutina'), play = el('button', '', 'Probar'), del = el('button', '', 'Quitar');
    name.className = 'nombre'; name.maxLength = 40; name.onchange = () => { name.value = name.value.trim() || 'Rutina'; save(r.id, { nombre: name.value }); };
    play.onclick = () => api.send('routineTry', r.id); del.onclick = () => set({ rutinas: cfg.rutinas.filter((x) => x.id !== r.id) }); head.append(name, play, del);
    const when = el('div', 'item'), time = field('time', r.hora, 'Hora'), on = field('checkbox', 'on', 'Decirla a una hora'), days = chips(r, 'dias', DIAS); on.checked = r.programada;
    const hide = () => { days.hidden = time.hidden = !on.checked; }; hide();
    on.onchange = () => { hide(); save(r.id, { programada: on.checked }); }; time.onchange = () => time.value && save(r.id, { hora: time.value }); when.append(el('span', '', 'Decirla a una hora'), time, on);
    const place = el('div', 'item'), hint = el('span', '', 'Lugar'), spot = field('text', r.lugar, 'Lugar'); hint.append(el('small', '', 'Vacío usa la ciudad detectada o la suya. Por ejemplo: Santa Marta, o Cartagena, España.'));
    spot.maxLength = 60; spot.placeholder = cfg.ciudad || 'Su ciudad'; spot.onchange = () => save(r.id, { lugar: spot.value.trim() }); place.append(hint, spot);
    const orders = label(el('textarea'), 'Órdenes'), msg = el('small'); orders.value = r.ordenes.join('\n'); orders.placeholder = 'abre Spotify\npon el volumen al 40'; msg.setAttribute('role', 'status');
    const check = async () => {
      const l = orders.value.split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 8), ok = await api.invoke('routineOrders', l), bad = l.filter((_, i) => !ok[i]);
      msg.textContent = bad.length ? `No podré hacer: ${bad.join('; ')}. Sirven abrir y cerrar aplicaciones, volumen, brillo, música, búsquedas y temporizadores.` : 'Una por línea, hasta ocho. Se hacen al terminar de hablar.'; return l;
    };
    orders.onchange = async () => save(r.id, { ordenes: await check() }); check();
    const music = el('div', 'item'), off = el('button', '', 'Quitar'), vol = field('range', '', 'Volumen de la música de fondo'), hear = el('span', '', 'Música de fondo'), pct = el('small'); vol.min = 0; vol.max = 1; vol.step = 0.05; vol.value = r.volumenMusica;
    vol.oninput = () => { pct.textContent = Math.round(vol.value * 100) + ' %'; }; vol.oninput(); vol.onchange = () => save(r.id, { volumenMusica: +vol.value }); hear.append(pct); music.hidden = !r.musica; off.onclick = () => save(r.id, { musica: '' }); music.append(hear, vol, off);
    box.append(head, when, days, place, music, block('Qué dice, además del saludo y la hora', chips(r, 'partes', PARTES)), block('Órdenes', orders, msg)); return box;
  }));
  if (!list.length) $('#listaRutinas').append(el('p', 'empty', 'Todavía no tiene rutinas.'));
}
$('#rutinaNueva').onclick = () => set({ rutinas: [...cfg.rutinas, { id: 'r' + Date.now(), nombre: cfg.rutinas.some((r) => r.nombre === 'Buenas noches') ? 'Mi rutina' : 'Buenas noches', programada: false, hora: '22:00', dias: [0, 1, 2, 3, 4, 5, 6], lugar: '', partes: ['clima'], ordenes: [] }] });

// Lección: el usuario repite los nombres y lee un poco; Jarvis aprende cómo los dice.
let enLeccion = false; const NOMBRES = { JARVIS: 'Jarvis', ULTRON: 'Hey Ultron', VISION: 'Hey Vision' };
const leccion = async (v) => { const hay = await api.invoke('leccion', v); $('#leccionOlvida').hidden = !hay; if (!enLeccion) $('#leccionBoton').textContent = hay ? 'Volver a entrenar' : 'Entrenar'; };
$('#leccionBoton').onclick = () => { enLeccion = !enLeccion; $('#leccionBoton').textContent = 'Cancelar'; $('#leccion').textContent = enLeccion ? 'Preparando el detector…' : 'Lección cancelada.'; leccion(enLeccion ? 'empieza' : 'cancela'); };
$('#leccionOlvida').onclick = () => { enLeccion = false; $('#leccion').textContent = 'Olvidado. Solo queda el detector de fábrica.'; leccion('cancela').then(() => leccion('olvida')); };
api.on('leccion', (m) => {
  if (m.paso) { $('#leccion').textContent = m.paso === 'lectura' ? `Ahora lea en voz normal: «Esta mañana salí temprano, compré pan y café, y volví a casa caminando. Mi vecino me contó que el tren viene con retraso, que otro día vamos juntos al centro y que ya va a llover». Repita si hace falta. ${m.n} de ${m.de} segundos` : `Diga «${NOMBRES[m.paso]}» como lo diría hablando en ${m.n < m.de / 2 ? 'español' : 'inglés'}, espere un segundo y repita. ${m.n} de ${m.de}`; return; }
  enLeccion = false; $('#leccion').textContent = m.ok ? `Aprendido: reconozco ${Math.round(m.aciertos * 100)} de cada 100 repeticiones suyas. Ciérreme y llámeme.` : `No distinguí bien «${NOMBRES[m.falla]}». Pruebe otra vez, más cerca del micrófono y sin ruido.`; leccion('estado');
});
leccion('estado');

// Atajos: pulse una o dos teclas a la vez; al soltar se guardan. El proceso principal rechaza las que no sirven.
const AVISO = 'Ctrl izq + Alt izq y Ctrl izq + Mayús izq.';
$$('[data-atajo]').forEach((b) => { b.onclick = () => {
  const k = b.dataset.atajo, down = [];
  b.textContent = 'Pulse las teclas…'; $('#atajoAviso').textContent = 'Una o dos teclas a la vez. Esc cancela.'; api.send('atajoPausa', true);
  const fin = (codes) => {
    removeEventListener('keydown', kd, true); removeEventListener('keyup', ku, true); removeEventListener('blur', cancela);
    api.send('atajoPausa', false); b.textContent = 'Cambiar'; $('#atajoAviso').textContent = AVISO;
    if (codes) set({ [k]: codes }).then((c) => { if (String(c[k]) !== String(codes)) $('#atajoAviso').textContent = 'Esa combinación no sirve: use una o dos teclas que no repitan el otro atajo (una letra o un número solos no valen).'; });
  };
  const kd = (e) => { e.preventDefault(); e.stopPropagation(); if (e.code === 'Escape') return fin(null); if (!e.repeat && !down.includes(e.code) && down.length < 2) down.push(e.code); };
  const ku = (e) => { e.preventDefault(); e.stopPropagation(); if (down.length) fin(down.slice()); };
  const cancela = () => fin(null);
  addEventListener('keydown', kd, true); addEventListener('keyup', ku, true); addEventListener('blur', cancela);
}; });
$('#atajosFabrica').onclick = () => set({ atajoAgente: null, atajoDictado: null }); // null no es válido: vuelven los de fábrica
const combo = (box, t) => box.replaceChildren(...t.split(' + ').flatMap((x, i) => [...(i ? [el('i', '', '+')] : []), el('kbd', '', x)]));

function paint(c) { $('.brand b').textContent = c.nombre;
  cfg = c; routines(c.rutinas); funcionesPropias(c.funciones); carpetas(c); conversation();
  combo($('#comboAgente'), c.teclas.agente); combo($('#comboDictado'), c.teclas.dictado); $('#comboCirculo').textContent = c.teclas.circulo;
  $('#atajoAgenteTxt').textContent = c.teclas.agente; $('#atajoDictadoTxt').textContent = c.teclas.dictado;
  document.documentElement.style.setProperty('--accent', c.acento); document.body.dataset.paleta = c.paleta;
  { const cs = getComputedStyle(document.body); arm = { holo: cs.getPropertyValue('--holo').trim(), metal: cs.getPropertyValue('--metal').trim() }; }
  $$('[data-k]').forEach((i) => {
    const v = c[i.dataset.k];
    if (i.type === 'checkbox') i.checked = v; else if (document.activeElement !== i || i.type !== 'text') i.value = v;
    if (i.type === 'range') out(i.dataset.k, v);
  });
  $$('.cards').forEach((g) => g.querySelectorAll('button').forEach((b) => b.classList.toggle('sel', b.dataset.v === c[g.dataset.key])));
  markAccent(c.acento); markGlow(c.brillo);
  $('#vocesFish').hidden = !c.vocesFish.length;
  $('#vocesFish').replaceChildren(...c.vocesFish.map((v) => {
    const r = el('div', 'item'), l = el('span', '', v.name), use = el('div', 'fichas'), q = el('button', '', 'Quitar'); l.append(el('small', '', 'Fish Audio · en línea')); q.setAttribute('aria-label', 'Quitar la voz ' + v.name);
    for (const [k, habla, name] of [['vozOnline', 'es', 'Español'], ['vozOnlineIngles', 'en', 'Inglés'], ['vozUltron', 'es', 'Ultron'], ['vozUltronIngles', 'en', 'Ultron en inglés']]) {
      const b = el('button', '', name), on = c[k] === v.id; b.setAttribute('aria-pressed', on); b.setAttribute('aria-label', `Usar ${v.name} en ${name.toLowerCase()}`);
      b.onclick = async () => { await set(on ? { [k]: '' } : { [k]: v.id, habla, ...(/Ultron/.test(k) ? { paleta: 'ultron' } : cfg.paleta === 'ultron' && cfg[k.replace('Online', 'Ultron')] ? { paleta: 'mark' } : {}) }); if (!on) api.send('testVoice'); }; use.append(b);
    }
    q.onclick = () => set({ vocesFish: cfg.vocesFish.filter((x) => x.id !== v.id), ...Object.fromEntries(['vozOnline', 'vozOnlineIngles', 'vozUltron', 'vozUltronIngles'].filter((k) => cfg[k] === v.id).map((k) => [k, ''])) });
    r.append(l, use, q); return r;
  }));
  $$('.voice').forEach((b) => b.classList.toggle('sel', b.dataset.v === (b.closest('#vocesEn') ? !c.vozOnlineIngles && c.vozIngles : !c.vozOnline && c.voz)));
  conversation();
}

// ---------- Estado ----------
const ENGINES = [['stt', 'Reconocimiento de voz', 'Parakeet v3'], ['tts', 'Voz', 'Piper y Supertonic'], ['llm', 'Conversación', 'Gemma 4 E2B, sin conexión']];
function status(s) {
  last = s; conversation(); people(s);
  $('#motores').replaceChildren(...ENGINES.map(([k, name, model]) => {
    const row = el('div', 'item'), l = el('span', '', name); l.append(el('small', '', model));
    const st = s[k]; row.append(l, el('span', 'st ' + (st.ready ? 'ok' : st.error ? 'bad' : st.resting ? 'rest' : ''), st.ready ? 'Listo' : st.error ? st.error : st.resting ? 'En reposo, se carga al usarlo' : 'Cargando…')); return row;
  }));
  const bad = ENGINES.some(([k]) => s[k].error), ok = ENGINES.every(([k]) => s[k].ready || s[k].resting);
  $('#estado').textContent = ok ? 'En línea' : bad ? 'Con avisos' : 'Iniciando…';
}
let last = null;
/** Memoria, calendarios y correo. */
function people(s) {
  const row = (label, sub, del, say) => { const r = el('div', 'item'), l = el('span', '', label), b = el('button', '', 'Quitar'); if (sub) l.append(el('small', '', sub)); b.setAttribute('aria-label', say + ' ' + label); b.onclick = del; r.append(l, b); return r; };
  $('#memoria').replaceChildren(...(s.memory.length ? s.memory.map((x) => row(x.t, new Date(x.at).toLocaleDateString('es-CO', { dateStyle: 'long' }), () => api.invoke('memDel', x.at), 'Olvidar')) : [el('div', 'item', 'Todavía nada.')]));
  $('#calendarios').hidden = !s.accounts.cal.length; $('#calendarios').replaceChildren(...s.accounts.cal.map((n, i) => row(n, '', () => api.invoke('calDel', i), 'Quitar el calendario')));
  $('#correos').hidden = !s.accounts.mails.length; $('#correos').replaceChildren(...s.accounts.mails.map((u) => row(u, 'Conectado', () => api.invoke('mailClear', u), 'Quitar el correo')));
  $('#mailMsg').textContent = 'Gmail, Google Workspace, Yahoo o iCloud. Puede conectar varios.';
}
/** Textos que dependen de si la conversación sale a internet. */
// ---------- Proveedor propio y funciones propias ----------
$('#proveedor').onchange = (e) => { if (e.target.value) set({ cerebroUrl: e.target.value }); e.target.value = ''; };
$('#propioForm').onsubmit = async (e) => {
  e.preventDefault(); const i = $('#propioClave'), b = e.currentTarget.querySelector('button');
  b.disabled = true; $('#propioEstado').textContent = 'Probando el proveedor…';
  const r = await api.invoke('cerebroGuardar', i.value).catch(() => ({ ok: false, msg: 'No se pudo completar.' })); b.disabled = false;
  $('#propioEstado').textContent = r.ok ? 'Funciona. Jarvis ya lo usa.' : r.msg; if (r.ok) i.value = '';
};
$('#propioQuitar').onclick = () => api.invoke('cerebroQuitar');
for (const f of document.querySelectorAll('.apoyo')) {
  const id = f.dataset.id, i = f.querySelector('input'), b = f.querySelector('button'), s = f.querySelector('small');
  f.onsubmit = async (e) => { e.preventDefault(); b.disabled = true; s.textContent = 'Probando…'; const r = await api.invoke('apoyoGuardar', { id, clave: i.value }).catch(() => ({ ok: false, msg: 'No se pudo completar.' })); b.disabled = false; f.dataset.aviso = r.ok ? r.nota || '' : r.msg; s.textContent = f.dataset.aviso || 'Conectado.'; if (r.ok) i.value = ''; };
  f.querySelector('.crear').onclick = () => api.send('apoyoCrear', id); f.querySelector('.quitar').onclick = () => api.invoke('apoyoQuitar', id);
}
$('#funcionNueva').onclick = () => set({ funciones: [...cfg.funciones, { id: Date.now().toString(36).slice(-8), nombre: 'Mi función', descripcion: '', url: '', metodo: 'GET', cabecera: 'bearer', confirmar: false }] });
// ---------- Carpetas de búsqueda ----------
const carpetasActuales = () => (cfg.carpetas.length ? cfg.carpetas : cfg.carpetasDeSiempre);
$('#carpetaNueva').onclick = async () => { const d = await api.invoke('elegirCarpeta'); if (d && !carpetasActuales().some((x) => x.toLowerCase() === d.toLowerCase())) set({ carpetas: [...carpetasActuales(), d] }); };
$('#carpetasFabrica').onclick = () => set({ carpetas: [] });
function carpetas(c) {
  const l = carpetasActuales(), propias = c.carpetas.length > 0;
  $('#carpetasFabrica').hidden = !propias;
  $('#carpetas').replaceChildren(...l.map((d) => {
    const r = el('div', 'item'), s = el('span', '', d.split('\\').filter(Boolean).pop() || d), b = el('button', '', 'Quitar');
    s.append(el('small', '', d)); b.setAttribute('aria-label', 'Dejar de buscar en ' + d); b.disabled = l.length === 1; if (b.disabled) b.title = 'Debe quedar al menos una';
    b.onclick = () => set({ carpetas: l.filter((x) => x !== d) }); r.append(s, b); return r;
  }), ...(propias ? [] : [el('div', 'item', 'Son las de siempre. Quite o añada las que quiera.')]));
}
let funcionesVistas = '';
function funcionesPropias(list) {
  const now = list.map((f) => f.id).join(); if (now === funcionesVistas) return; funcionesVistas = now; // no redibujar mientras se edita
  const save = (id, patch) => set({ funciones: cfg.funciones = cfg.funciones.map((f) => (f.id === id ? { ...f, ...patch } : f)) });
  const input = (type, value, text, max) => { const i = el('input'); i.type = type; i.value = value; i.maxLength = max; i.spellcheck = false; i.setAttribute('aria-label', text); return i; };
  const select = (value, opts, text) => { const s = el('select'); for (const [v, t] of opts) { const o = el('option', '', t); o.value = v; s.append(o); } s.value = value; s.setAttribute('aria-label', text); return s; };
  const row = (title, hint, ...c) => { const r = el('div', 'item'), l = el('span', '', title); if (hint) l.append(hint); r.append(l, ...c); return r; };
  $('#listaFunciones').replaceChildren(...list.map((f) => {
    const box = el('div', 'panel rutina'), name = input('text', f.nombre, 'Nombre de la función', 40), del = el('button', '', 'Quitar'), head = el('div', 'item');
    name.className = 'nombre'; name.onchange = () => { name.value = name.value.trim() || 'Función'; save(f.id, { nombre: name.value }); };
    del.onclick = () => set({ funciones: cfg.funciones.filter((x) => x.id !== f.id) }); head.append(name, del);
    const desc = el('textarea'); desc.value = f.descripcion; desc.maxLength = 300; desc.placeholder = 'Ej.: Enciende o apaga el aire acondicionado de la sala. Úsala si pide prender o apagar el aire.'; desc.setAttribute('aria-label', 'Cuándo usarla');
    desc.onchange = () => save(f.id, { descripcion: desc.value.trim() });
    const met = select(f.metodo, [['GET', 'GET: consultar'], ['POST', 'POST: hacer algo']], 'Método'), url = input('text', f.url, 'Dirección web', 500); url.placeholder = 'https://…'; url.style.flex = '1'; url.style.maxWidth = 'none';
    met.onchange = () => { const confirmar = met.value === 'POST'; conf.checked = confirmar; save(f.id, { metodo: met.value, confirmar }); };
    url.onchange = () => { url.value = url.value.trim(); save(f.id, { url: url.value }); };
    const key = input('password', '', 'Clave de la función', 500), how = select(f.cabecera, [['bearer', 'Authorization: Bearer'], ['x-api-key', 'x-api-key']], 'Cómo se envía la clave'), keep = el('button', '', 'Guardar'), msg = el('small'); msg.id = 'fclave_' + f.id; key.placeholder = 'Opcional';
    keep.onclick = async () => { await api.invoke('funcionClave', { id: f.id, clave: key.value }); key.value = ''; }; how.onchange = () => save(f.id, { cabecera: how.value });
    const conf = input('checkbox', 'on', 'Preguntar antes de usarla'); conf.checked = f.confirmar; conf.onchange = () => save(f.id, { confirmar: conf.checked });
    const hint = el('small', '', 'Jarvis la usa cuando lo que usted pide encaja con esto.');
    box.append(head, el('div', 'bloque'), row('Cuándo usarla', hint), desc, row('Dirección', null, met, url), row('Clave', msg, key, how, keep), row('Preguntar antes de usarla', el('small', '', 'Recomendado si enciende, compra, envía o borra algo.'), conf));
    return box;
  }));
  if (!list.length) $('#listaFunciones').append(el('p', 'empty', 'Todavía no tiene funciones propias.'));
  if (last) conversation();
}

function conversation() {
  if (!cfg || !last) return;
  $$('.propio').forEach((x) => { x.hidden = cfg.cerebro !== 'propio'; });
  if (!$('#propioForm').querySelector('button').disabled) $('#propioEstado').textContent = cfg.cerebro !== 'propio' ? '' : (last.online.error && cfg.cerebroUrl ? last.online.error + ' ' : '') + (last.propias.cerebro ? 'Clave guardada.' : 'Sin clave. Ollama en este equipo no la necesita.');
  $('#propioQuitar').hidden = !last.propias.cerebro;
  for (const f of document.querySelectorAll('.apoyo')) { const a = last.propias.apoyos.find((x) => x.id === f.dataset.id); f.querySelector('small').textContent = f.dataset.aviso || (a ? a.error || 'Conectado.' : { openrouter: '50 pedidos gratis al día, sin tarjeta.', groq: '100 pedidos gratis al día, sin tarjeta.' }[f.dataset.id]); f.querySelector('.quitar').hidden = !a; f.querySelector('.crear').hidden = !!a; }
  for (const f of cfg.funciones) { const m = $('#fclave_' + f.id); if (m) m.textContent = last.propias.funciones.includes(f.id) ? 'Guardada, cifrada.' : 'Sin clave.'; }
  const { hasKey, error } = last.online, on = cfg.conversacion === 'auto';
  $('#lead').textContent = on && hasKey ? 'Su voz se procesa en este equipo. El texto de la conversación va a Google cuando hay internet.' : 'Todo se procesa en este equipo. Su voz y sus textos no salen de aquí.';
  const fk = last.fish, fishUse = cfg.vozOnline || cfg.vozOnlineIngles || cfg.vozUltron || cfg.vozUltronIngles, fishOn = fk.hasKey && fishUse;
  if (fishOn) $('#lead').textContent = 'Su voz se procesa en este equipo. ' + (on && hasKey ? 'El texto de la conversación va a Google, y el de las respuestas, a Fish Audio.' : 'El texto de las respuestas va a Fish Audio.');
  $('#fishEstado').textContent = fk.error || (fk.hasKey ? (fishUse ? 'Guardada y en uso.' : 'Guardada. Elija o añada una voz en línea.') : fishUse ? 'Falta la clave: por ahora habla la voz local.' : 'Necesaria para usar voces en línea.');
  $('#fishClave').placeholder = fk.hasKey ? 'Pegue otra para cambiarla' : 'Pegue aquí su clave'; $('#fishAdd').hidden = $('#fishQuitar').hidden = !fk.hasKey;
  $('#claveEstado').textContent = error || (hasKey ? (on ? 'Guardada y en uso.' : 'Guardada, sin usar en “Solo local”.') : on ? 'Falta la clave: por ahora responde el modelo local.' : 'Necesaria para “Automático”.');
  $('#claveQuitar').hidden = !hasKey;
  const sk = last.search; $('#buscaEstado').textContent = sk.error || (sk.hasKey ? (on && hasKey ? 'Guardada y en uso.' : 'Guardada. Necesita también la clave de Google y “Automático”.') : 'Sin ella, Jarvis abre la búsqueda en el navegador.'); $('#buscaQuitar').hidden = !sk.hasKey; $('#buscaClave').placeholder = sk.hasKey ? 'Pegue otra para cambiarla' : 'Pegue aquí su clave';
  $('#clave').placeholder = hasKey ? 'Pegue otra para cambiarla' : 'Pegue aquí su clave';
}
async function history() {
  const list = await api.invoke('history'), box = $('#hist');
  if (!list.length) return box.replaceChildren(el('p', 'empty', 'Aquí aparecerá lo que dicte y lo que pida.'));
  box.replaceChildren(...list.map((h) => {
    const d = el('div', 'panel h'), b = el('button', '', 'Copiar');
    d.append(el('small', '', `${h.tipo === 'dictado' ? 'Dictado' : 'Agente'}, ${new Date(h.fecha).toLocaleString('es-CO', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}`), el('p', '', h.texto));
    if (h.respuesta) d.append(el('p', '', h.respuesta));
    b.onclick = async () => { const t = el('textarea'); t.value = h.tipo === 'agente' && h.respuesta ? h.respuesta : h.texto; document.body.append(t); t.select(); document.execCommand('copy'); t.remove(); b.textContent = 'Copiado'; setTimeout(() => { b.textContent = 'Copiar'; }, 1200); };
    d.append(b); return d;
  }));
}
async function mics() {
  try {
    const list = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput' && d.deviceId && !['default', 'communications'].includes(d.deviceId));
    const s = $('#mics'); s.replaceChildren(new Option('Predeterminado de Windows', ''), ...list.map((d) => new Option(d.label || 'Micrófono', d.deviceId)));
    s.value = cfg.microfono; if (s.selectedIndex < 0) s.value = '';
  } catch { /* sin permiso: queda el predeterminado */ }
}

// ---------- Acciones ----------
$('#demo').onclick = () => api.send('demo');
$('#probar').onclick = () => api.send('testVoice');
$('#cmdFile').onclick = () => api.send('action', 'escribir');
$('#cmd').onsubmit = (e) => { e.preventDefault(); const t = $('#cmdText'); if (t.value.trim()) api.send('command', t.value); t.value = ''; };
$('#claveForm').onsubmit = async (e) => {
  e.preventDefault(); const i = $('#clave'), b = $('#claveGuardar'); if (!i.value.trim()) return i.focus();
  b.disabled = true; $('#claveEstado').textContent = 'Comprobando con Google…';
  const r = await api.invoke('setKey', i.value).catch(() => ({ ok: false, msg: 'No se pudo guardar la clave.' }));
  b.disabled = false; if (r.ok) i.value = ''; else $('#claveEstado').textContent = r.msg;
};
const fishForm = (form, input, out, ch, wait) => { $(form).onsubmit = async (e) => {
  e.preventDefault(); const i = $(input), b = e.currentTarget.querySelector('button'); if (!i.value.trim()) return i.focus();
  b.disabled = true; $(out).textContent = wait; const r = await api.invoke(ch, i.value).catch(() => ({ ok: false, msg: 'No se pudo completar.' })); b.disabled = false;
  if (r.ok) { i.value = ''; if (ch === 'calAdd') $(out).textContent = 'Añadido.'; if (ch === 'phoneSend') $(out).textContent = 'Listo: el celular ya tiene sus claves.'; if (ch === 'fishAdd') { $(out).textContent = 'Añadida y en uso.'; api.send('testVoice'); } } else $(out).textContent = r.msg;
}; };
fishForm('#fishForm', '#fishClave', '#fishEstado', 'fishKey', 'Comprobando con Fish Audio…'); fishForm('#fishAdd', '#fishId', '#fishMsg', 'fishAdd', 'Buscando la voz…');
fishForm('#calForm', '#calUrl', '#calMsg', 'calAdd', 'Comprobando el calendario…');
$('#mailForm').onsubmit = async (e) => {
  e.preventDefault(); const u = $('#mailUser'), p = $('#mailPass'), b = e.currentTarget.querySelector('button'); if (!u.value.trim()) return u.focus(); if (!p.value.trim()) return p.focus();
  b.disabled = true; $('#mailMsg').textContent = 'Comprobando…'; const r = await api.invoke('mailSet', { user: u.value, pass: p.value }).catch(() => ({ ok: false, msg: 'No se pudo completar.' })); b.disabled = false;
  if (r.ok) u.value = p.value = ''; else $('#mailMsg').textContent = r.msg;
};
$('#mailAyuda').onclick = () => api.send('openMailHelp'); $('#calAyuda').onclick = () => api.send('openCalHelp');
fishForm('#buscaForm', '#buscaClave', '#buscaEstado', 'searchKey', 'Comprobando con Tavily…');
fishForm('#celularForm', '#celularCodigo', '#celularEstado', 'phoneSend', 'Buscando el celular en el WiFi…');
$('#buscaQuitar').onclick = () => api.invoke('searchClear'); $('#buscaCrear').onclick = () => api.send('openSearchKeys');
$('#fishQuitar').onclick = () => api.invoke('fishClear'); $('#fishCrear').onclick = () => api.send('openFishKeys');
$('#claveQuitar').onclick = () => api.invoke('clearKey');
$('#claveCrear').onclick = () => api.send('openKeyPage');
$('#limpiar').onclick = async () => { await api.invoke('clearHistory'); history(); };
$('#reapps').onclick = async (e) => { const b = e.currentTarget; b.disabled = true; b.textContent = 'Buscando…'; try { apps(await api.invoke('refreshApps')); } finally { b.disabled = false; b.textContent = 'Actualizar lista'; } };
$('#notas').onclick = () => api.send('openNotes');
$('#datos').onclick = () => api.send('openData');
$('#reset').onclick = () => api.invoke('reset');
const apps = (n) => { $('#apps').textContent = n ? `${n} en el menú Inicio` : 'Buscando…'; };

// Versión: buscar y, si hay una nueva, el mismo botón la instala.
let porPoner = false;
function version(v, buscada) {
  porPoner = !!v.nueva && !v.completa; $('#versionBusca').hidden = !v.activo; $('#versionBusca').textContent = porPoner ? `Actualizar a la ${v.nueva}` : 'Buscar actualización';
  $('#version').textContent = v.error || (v.completa ? `Tiene la ${v.version}. La ${v.nueva} necesita el instalador completo.` : v.nueva ? `Tiene la ${v.version}. ${v.notas || ''}` : `${v.version}${!v.activo ? ', copia de desarrollo' : buscada ? ', es la última' : ''}`);
}
$('#versionBusca').onclick = async () => { const b = $('#versionBusca'); b.disabled = true; if (porPoner) $('#version').textContent = 'Descargando. Jarvis se reiniciará solo.'; const v = await api.invoke(porPoner ? 'versionPone' : 'versionBusca'); b.disabled = false; version(v, true); };
api.invoke('version').then(version); api.on('version', version);
api.on('go', go); api.on('config', paint); api.on('status', status); api.on('apps', apps); api.on('history', () => { if ($('#historial').classList.contains('sel')) history(); });
api.invoke('state').then((s) => {
  const list = (l) => l.map((v) => {
    const b = el('button', 'item voice'), l = el('span'); l.append(el('b', '', v.name), el('small', '', v.desc)); b.append(l); b.dataset.v = v.id;
    b.onclick = async () => { await set(v.en ? { vozIngles: v.id, vozOnlineIngles: '', habla: 'en' } : { voz: v.id, vozOnline: '', habla: 'es' }); api.send('testVoice'); }; return b;
  });
  $('#voces').replaceChildren(...list(s.voices.filter((v) => !v.en))); $('#vocesEn').replaceChildren(...list(s.voices.filter((v) => v.en)));
  paint(s.config); status(s.status); apps(s.apps);
  if (s.config.bienvenida) set({ bienvenida: false });
});

// ---------- Miniaturas animadas ----------
const t0 = performance.now();
(function loop(now) {
  const on = !document.hidden && document.hasFocus();
  if (on && cfg) {
    const t = now / 1000, level = 0.35 + 0.25 * Math.sin(t * 5) * Math.sin(t * 13), bands = [0, 1, 2, 3, 4, 5, 6].map((i) => 0.45 + 0.4 * Math.sin(t * (6 + i) + i));
    const base = { t, level, bands, phase: 'speaking', accent: cfg.acento, ...arm, age: (now - t0) / 1000 };
    if ($('#aspecto').classList.contains('sel')) $$('[data-anim]').forEach((c) => drawVisual(c, c.dataset.anim, base));
    drawVisual($('#orb'), cfg.nucleo, { ...base, level: 0.15 });
  }
  setTimeout(() => requestAnimationFrame(loop), on ? 25 : 400);
})(t0);
