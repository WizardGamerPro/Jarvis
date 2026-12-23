// La página se comporta como la ventana de Jarvis: mismo holograma, mismas armaduras y unas cuantas órdenes de verdad.
import { drawVisual, holograma } from './visuals.js';
const $ = (id) => document.getElementById(id), $$ = (s) => [...document.querySelectorAll(s)], el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x) e.textContent = x; return e; };
const quieto = matchMedia('(prefers-reduced-motion:reduce)'), espera = (ms) => new Promise((r) => setTimeout(r, ms)), lleno = (r) => r.style.setProperty('--v', ((r.value - r.min) / (r.max - r.min)) * 100 + '%');
const visible = (e, f) => new IntersectionObserver((l) => f(l.at(-1).isIntersecting)).observe(e);

// ---------- Armaduras ----------
const NOMBRES = { mark: 'Mark', ultron: 'Ultron', vision: 'Vision', guerra: 'Máquina de Guerra' }, arm = $$('.armaduras button'); let colores = {};
function armadura(p) {
  if (document.body.dataset.paleta !== p) desde = performance.now(); document.body.dataset.paleta = p; arm.forEach((b) => { const on = b.dataset.p === p; b.ariaChecked = String(on); b.tabIndex = on ? 0 : -1; });
  const cs = getComputedStyle(document.body); colores = Object.fromEntries(['energia', 'metal', 'trazo', 'holo'].map((k) => [k, cs.getPropertyValue('--' + k).trim()]));
  try { localStorage.armadura = p; } catch { /* sin almacenamiento: vale para esta visita */ } pinta(); vozes();
}
function flechas(l) { l.forEach((b, i) => b.addEventListener('keydown', (e) => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (d) { e.preventDefault(); const x = l[(i + d + l.length) % l.length]; x.click(); x.focus(); } })); }
arm.forEach((b) => { b.onclick = () => armadura(b.dataset.p); }); flechas(arm);

// ---------- Holograma (el de src/ui/central.js; los cuatro arcos marcan cuánto ha recorrido de la página) ----------
const lienzo = $('reactor'), g = lienzo.getContext('2d'), TAU = Math.PI * 2;
const FASES = { idle: 'A su disposición', listening: 'Le escucho', thinking: 'Pensando', speaking: 'Hablando' };
let fase = 'idle', nivel = 0, suave = 0, cuadro = 0, pausa = 0, seVe = true, antes = performance.now(), desde = antes, tiempo = 0;
function arco(r, a, b, w, c, alfa = 1) { g.globalAlpha = alfa; g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.arc(0, 0, r, a, b); g.stroke(); }
function pinta(ahora = performance.now()) {
  cancelAnimationFrame(cuadro); clearTimeout(pausa); if (document.hidden || !seVe) return;
  const k = devicePixelRatio, W = lienzo.clientWidth, H = lienzo.clientHeight, vivo = fase !== 'idle';
  if (lienzo.width !== Math.round(W * k) || lienzo.height !== Math.round(H * k)) { lienzo.width = Math.round(W * k); lienzo.height = Math.round(H * k); }
  if (fase === 'speaking') nivel = Math.max(nivel, 0.35 + 0.5 * Math.abs(Math.sin(ahora / 130) * Math.sin(ahora / 410)));
  suave += (nivel - suave) * (nivel > suave ? 0.5 : 0.15); nivel *= 0.94;
  const R = Math.min(W, H) / 2 - 10, { energia: E, metal: M, trazo: T } = colores, s = new Date().getSeconds();
  g.setTransform(k, 0, 0, k, (W * k) / 2, (H * k) / 2); g.clearRect(-W, -H, 2 * W, 2 * H); if (R < 40) return;
  for (let i = 0; i < 60; i++) { const a = (i / 60) * TAU - TAU / 4, on = i <= s; arco(R, a - 0.012, a + 0.012, i % 5 ? R * 0.022 : R * 0.042, on ? M : T, on ? 0.95 : 0.8); }
  const leido = Math.min(1, scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight)) * 4;
  for (let i = 0; i < 4; i++) { const a0 = -TAU / 4 + (i * TAU) / 4, m = 0.07, v = Math.max(0, Math.min(1, leido - i)); arco(R * 0.87, a0 + m, a0 + TAU / 4 - m, R * 0.035, T, 0.75); if (v) arco(R * 0.87, a0 + m, a0 + m + (TAU / 4 - 2 * m) * v, R * 0.035, E); }
  // Holograma: la marca de Jarvis, con el color de la armadura. Su tiempo se acumula para que no salte al cambiar de fase.
  const pensando = fase === 'thinking', d = R * 1.6; tiempo += Math.min(0.1, (ahora - antes) / 1000) * (quieto.matches ? 0 : pensando ? 2.2 : vivo ? 1 : 0.5); antes = ahora;
  g.globalAlpha = 1; g.save(); g.translate(-d / 2, -d / 2); holograma(g, d, d, { phase: fase, level: suave, t: tiempo / (pensando ? 2.2 : 1), age: quieto.matches ? 9 : (ahora - desde) / 1000, holo: colores.holo }); g.restore();
  g.globalAlpha = 1; if (vivo || suave > 0.01 || ahora - desde < 800) cuadro = requestAnimationFrame(pinta); else if (!quieto.matches) pausa = setTimeout(pinta, 40);
}
setInterval(() => { if (fase === 'idle') pinta(); }, 1000); addEventListener('scroll', () => { if (fase === 'idle') pinta(); }, { passive: true });
new ResizeObserver(() => pinta()).observe(lienzo); document.addEventListener('visibilitychange', () => { pinta(); vozes(); }); visible(lienzo, (v) => { seVe = v; pinta(); });

// ---------- Órdenes para la página ----------
const norm = (t) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f¿?¡!.,]/g, '').trim(), ir = (id, t) => ({ di: t, ya: () => $(id).scrollIntoView() });
const ORDENES = [
  [/\bhora\b/, () => { const d = new Date(), h = d.getHours() % 12 || 12, m = d.getMinutes(); return { di: `${h === 1 ? 'Es la' : 'Son las'} ${h}${m ? ` y ${m}` : ' en punto'} de la ${d.getHours() < 12 ? 'mañana' : d.getHours() < 19 ? 'tarde' : 'noche'}.` }; }],
  [/\b(fecha|que dia|dia es)\b/, () => ({ di: `Hoy es ${new Date().toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '')}.` })],
  [/\b(mark|iron ?man)\b/, () => ({ di: 'Armadura Mark lista.', ya: () => armadura('mark') })], [/ultron/, () => ({ di: 'Armadura Ultron lista.', ya: () => armadura('ultron') })],
  [/\bvision\b/, () => ({ di: 'Armadura Vision lista.', ya: () => armadura('vision') })], [/guerra|war machine/, () => ({ di: 'Máquina de Guerra lista.', ya: () => armadura('guerra') })],
  [/piloto|mod\b|minecraft/, () => ir('piloto', 'Por aquí, así trabaja el piloto.')], [/privacidad|datos|segur|espia/, () => ir('privacidad', 'Esto es lo que sale de su equipo.')],
  [/descarg|instal|tener|consigo|bajar/, () => ir('tenerlo', 'Le muestro cómo tenerlo.')], [/lectura|largo|texto|lee\b/, () => ir('lectura', 'Así trato las respuestas largas.')],
  [/puedes|haces|ayuda|sabes|sirves/, () => ir('ordenes', 'De todo un poco. Mire estos ejemplos.')], [/quien eres|como te llamas/, () => ({ di: 'Soy Jarvis, un asistente de voz para Windows.' })],
  [/^(hola|buen[oa]s|hey|ok jarvis|jarvis)/, () => ({ di: 'A su disposición.' })], [/gracias/, () => ({ di: 'Con gusto.' })],
];
let turno = 0;
function pon(f, vivo) { fase = f; document.body.dataset.fase = f; $('estado').textContent = FASES[f]; if (vivo != null) $('vivo').textContent = vivo; pinta(); }
async function orden(t) {
  const yo = ++turno, r = (ORDENES.find(([re]) => re.test(norm(t))) || [0, () => ({ di: 'Eso lo hace el Jarvis de verdad. En esta página pídame la hora, una armadura o una sección.' })])[1]();
  globalThis.speechSynthesis?.cancel(); pon('thinking', t); await espera(quieto.matches ? 200 : 850); if (yo !== turno) return;
  pon('speaking', r.di); const fin = (ms) => espera(ms).then(() => { if (yo === turno) pon('idle'); });
  if ($('voz').checked && globalThis.speechSynthesis) { const u = new SpeechSynthesisUtterance(r.di); u.lang = 'es-CO'; u.onend = u.onerror = () => fin(100); speechSynthesis.speak(u); } else fin(Math.max(1500, r.di.length * 55));
  if (r.ya) { await espera(quieto.matches ? 0 : 700); if (yo === turno) r.ya(); }
}
$('f').onsubmit = (e) => { e.preventDefault(); const t = $('t').value.trim(); if (!t) return $('t').focus(); $('t').value = ''; orden(t); };
$('t').oninput = () => { if (fase !== 'thinking') pon('listening'); nivel = 0.7; }; $('t').onblur = () => { if (fase === 'listening') pon('idle'); };
$$('#prueba button').forEach((b) => { b.onclick = () => orden(b.textContent); });
const EJ = ['¿Qué hora es?', 'Hola, Jarvis', '¿Qué día es hoy?', 'Ponte la armadura de Vision', '¿Quién eres?', 'Ponte la armadura de Máquina de Guerra', 'Ponte la armadura Mark']; let ej = 0;
lienzo.onclick = () => orden(EJ[ej++ % EJ.length]); lienzo.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); lienzo.click(); } };

// ---------- Comparador ----------
const corte = $('corte'), ALT = { ultron: 'roja', vision: 'morada y amarilla', guerra: 'gris y plateada' };
corte.oninput = () => $('compara').style.setProperty('--x', corte.value + '%');
$$('#contra button').forEach((b) => { b.onclick = () => { $('der').src = `img/${b.dataset.c}.webp`; $('der').alt = `Ventana de Jarvis con la armadura ${NOMBRES[b.dataset.c]}: ${ALT[b.dataset.c]}`; $$('#contra button').forEach((x) => { x.ariaPressed = String(x === b); }); }; b.ariaPressed = String(b.dataset.c === 'ultron'); });

// ---------- Usted dice / Jarvis hace ----------
const TEMAS = {
  'El computador': [['Abre Spotify', 'Lo abre. “Ahora ciérralo” también funciona: sigue el hilo.'], ['Pon el volumen al 40', 'Lo cambia al instante, sin internet.'], ['Recuérdame llamar a Ana en 20 minutos', 'Pone el recordatorio y se lo dice en voz alta.'], ['¿Qué puedo borrar?', 'Revisa los discos y le muestra una lista. Usted marca, y todo va a la papelera.']],
  'Archivos': [['Abre el PDF de anatomía que descargué ayer', 'Lo busca por nombre, tipo y fecha. Si hay varios, pregunta cuál.'], ['Crea un Word sobre la fotosíntesis', 'Lo redacta con títulos y secciones, lo guarda y lo abre.'], ['¿Qué dice el contrato sobre la mora?', 'Lee el documento y le contesta. Puede seguir preguntando.'], ['Hazme un Excel con mis gastos del mes', 'Crea la hoja con encabezados, números y fórmulas.']],
  'Estudiar': [['Hazme un examen del PDF de anatomía', 'Cinco preguntas, una a una. Corrige y le dice qué repasar.'], ['Empieza un bloque de estudio de 40 minutos', 'Le avisa cuándo descansar y cuándo volver.'], ['Resume esto', 'Resume el texto que tenga seleccionado, en cualquier programa.'], ['Traduce esto al inglés', 'Lo traduce ahí mismo. También corrige y mejora.']],
  'Su día': [['¿Qué tengo mañana?', 'Lee sus calendarios. Solo mira, no cambia nada.'], ['¿Tengo correos nuevos?', 'Le dice de quién son y de qué tratan.'], ['¿Cómo está el clima mañana en Cali?', 'Consulta Open-Meteo y se lo cuenta.'], ['Buenos días', 'Una rutina: hora, clima, agenda y lo que usted elija, y después sus órdenes.']],
  'Su pantalla': [['¿Qué significa este error?', 'Mira la pantalla en ese momento y se lo explica. Necesita la conversación en línea.'], ['Rodear', 'Encierre algo con el mouse para preguntarlo, traducirlo o buscarlo.'], ['Escribe un correo a mi jefe pidiendo permiso el viernes', 'Lo escribe donde tenga el cursor. Usted decide si lo envía.'], ['Dictar', 'Convierte su voz en texto en cualquier programa.']],
};
const tabs = Object.keys(TEMAS).map((n, i) => { const b = el('button', '', n); b.role = 'tab'; b.setAttribute('aria-controls', 'charla'); b.onclick = () => { tabs.forEach((x) => { x.ariaSelected = String(x === b); x.tabIndex = x === b ? 0 : -1; }); $('charla').replaceChildren(...TEMAS[n].map(([a, r]) => { const d = el('div'); d.append(el('p', 'yo', `“${a}”`), el('p', 'el', r)); return d; })); }; return b; });
$('temas').append(...tabs); flechas(tabs); tabs[0].click();

// ---------- Panel de lectura: la misma regla de la aplicación ----------
const FRASES = ['La fotosíntesis es el proceso con el que las plantas fabrican su alimento.', 'Usan la luz del sol, el agua que toman las raíces y el dióxido de carbono del aire.', 'Todo ocurre en los cloroplastos, unas estructuras verdes que están dentro de las hojas.', 'Allí la clorofila atrapa la luz y la convierte en energía química.', 'En la primera fase, esa energía parte las moléculas de agua y libera el oxígeno que respiramos.', 'En la segunda, la planta usa la energía guardada para unir el carbono y formar azúcares.', 'Con esos azúcares crece, florece y guarda reservas en frutos, tallos y raíces.', 'La velocidad depende de la luz, de la temperatura y de la cantidad de agua.', 'Si hace demasiado calor, la planta cierra sus poros para no secarse y produce menos.', 'Por eso muchos cultivos rinden mejor con riego y algo de sombra en zonas muy cálidas.', 'De noche, sin luz, la planta no hace fotosíntesis, pero sí sigue respirando.', 'Sin este proceso casi no habría oxígeno en la atmósfera ni alimento para los animales.'];
$('largo').oninput = () => {
  const l = FRASES.slice(0, +$('largo').value), total = l.join(' ').length, largo = total > 600; let n = l.length, s = 0;
  if (largo) { n = 0; while (n < l.length && (s += l[n].length) <= 400) n++; }
  $('largon').textContent = `${total} caracteres`; $('dice').textContent = l.slice(0, n).join(' ') + (largo ? ' Le dejo el resto en pantalla.' : '');
  $('hoja').classList.toggle('vacia', !largo); $('queda').replaceChildren(...(largo ? [el('span', '', l.slice(0, n).join(' ') + ' '), l.slice(n).join(' ')] : ['Nada: esta respuesta la dice completa.'])); lleno($('largo'));
}; $('largo').oninput();

// ---------- Piloto ----------
const PASOS = [
  ['Hace el plan', 'Buscar, descargar, copiar y comprobar', 'Primero le cuenta los pasos. Si le falta un dato, como la versión del juego, se lo pregunta.'],
  ['Investiga', 'Iris para 1.21.1 necesita Sodium', 'Lee la página del mod y descubre qué otras piezas hacen falta.'],
  ['Pide permiso', '¿Descargo de este sitio?', 'La primera descarga de cada sitio la aprueba usted. Basta con decir “sí”.', 1],
  ['Descarga', 'iris.jar y sodium.jar', 'Quedan en Descargas, dentro de la carpeta Jarvis.'],
  ['Copia', 'A la carpeta de mods', 'Nunca reemplaza un archivo que ya exista.'],
  ['Comprueba', 'Los dos están en su sitio', 'Mira la carpeta antes de decirle que terminó. Si algo falla, prueba otro camino.'],
];
const lista = PASOS.map(([n, , , p], i) => { const l = el('li', p ? 'pide' : '', n); l.onclick = () => { para(); paso(i); }; return l; }), av = $('avance'); $('pasos').append(...lista); av.max = PASOS.length - 1; let reloj = 0;
function paso(i) { av.value = i; lleno(av); lista.forEach((l, k) => { l.classList.toggle('hecho', k <= i); l.classList.toggle('ahora', k === i); }); $('que').textContent = PASOS[i][1]; $('porque').textContent = PASOS[i][2]; av.setAttribute('aria-valuetext', PASOS[i][0]); }
function para() { clearInterval(reloj); reloj = 0; $('play').textContent = 'Reproducir'; }
$('play').onclick = () => { if (reloj) return para(); if (+av.value === PASOS.length - 1) paso(0); $('play').textContent = 'Pausar'; reloj = setInterval(() => { paso(+av.value + 1); if (+av.value === PASOS.length - 1) para(); }, 2200); };
av.oninput = () => { para(); paso(+av.value); }; paso(0);

// ---------- Animaciones de voz ----------
const VIS = { ondas: 'Ondas', barras: 'Barras', orbe: 'Orbe', reactor: 'Reactor', holograma: 'Holograma' }, nv = $('nivel'); let vis = 'holograma', vseVe = false, vc = 0; const t0 = performance.now();
const bv = Object.entries(VIS).map(([k, n]) => { const b = el('button'); b.role = 'radio'; b.append(el('canvas'), n); b.onclick = () => { vis = k; bv.forEach((x) => { x.ariaChecked = String(x === b); x.tabIndex = x === b ? 0 : -1; }); vozes(); }; b.k = k; return b; }); $('visuales').append(...bv); flechas(bv);
function vozes() {
  cancelAnimationFrame(vc); if (!vseVe || document.hidden || !colores.energia) return;
  const t = (performance.now() - t0) / 1000, L = nv.value / 100;
  const dibuja = (c, k, q) => drawVisual(c, k, { accent: colores.energia, t: quieto.matches ? 2 : t, level: q, bands: Array.from({ length: 6 }, (_, i) => q * (0.6 + 0.4 * Math.sin(t * 6 + i))), phase: 'speaking', age: 5 });
  dibuja($('escena'), vis, L * (0.72 + 0.28 * Math.sin(t * 7) * Math.sin(t * 2.3))); for (const b of bv) dibuja(b.firstChild, b.k, 0.3);
  if (!quieto.matches) vc = requestAnimationFrame(vozes);
}
nv.oninput = () => { $('niveln').textContent = nv.value + ' %'; lleno(nv); vozes(); }; visible($('voces'), (v) => { vseVe = v; vozes(); });

// ---------- Privacidad ----------
const E = 'En su equipo', DATOS = [
  ['La palabra “Jarvis”', [E], [E]], ['Órdenes claras y dictado', [E], [E]],
  ['Lo que conversa', [E], ['Google recibe el texto', 1]], ['Su voz', [E], ['En su equipo, salvo una frase que no se entienda bien: Google recibe ese audio. Se puede apagar', 1]],
  ['Los documentos que le pide leer', [E], ['Google recibe el texto, salvo que diga “en privado”', 1]], ['Correo y calendario', [E + ', además de su propio proveedor'], ['Lo que encuentra nunca va a Google; su pregunta sí puede ir', 1]],
  ['Una clase transcrita', [E], ['El audio no sale ni se guarda; Google recibe el texto para los apuntes, salvo que diga “en privado”', 1]],
  ['Su pantalla y el piloto', ['No funcionan en este modo'], ['Google recibe la imagen de la ventana mientras lo usa. Nunca si hay un campo de contraseña a la vista', 1]], ['Sus claves', [E + ', cifradas'], [E + ', cifradas']],
];
const mb = $$('#modo button'); mb.forEach((b) => { b.onclick = () => { mb.forEach((x) => { x.ariaPressed = String(x === b); }); $('datos').replaceChildren(...DATOS.map(([q, lo, au]) => { const [t, sale] = b.dataset.m === 'local' ? lo : au, f = el('tr'), h = el('th', '', q); h.scope = 'row'; f.append(h, el('td', sale ? 'sale' : '', t)); return f; })); }; }); mb[0].click();

let inicial = 'mark'; try { if (localStorage.armadura in NOMBRES) inicial = localStorage.armadura; } catch { /* sin almacenamiento */ }
armadura(inicial); bv[4].click(); nv.oninput(); pon('idle');
