'use strict';
const { validos } = require('./hotkeys');
const funciones = require('./funciones');
const fs = require('fs');
const path = require('path');

const rutinas = require('./rutinas');

const DATA = (process.env.JARVIS_TEST && process.env.JARVIS_DATA) || (process.env.NODE_TEST_CONTEXT && path.join(require('os').tmpdir(), 'jarvis-pruebas', String(process.pid))) || path.join(__dirname, '..', '..', 'data'); // JARVIS_DATA: pruebas sin tocar los datos del usuario
const FILE = path.join(DATA, 'ajustes.json');

const DEFAULTS = {
  // Apariencia
  forma: 'notch',          // notch | isla | gota | orbe | linea
  estilo: 'cristal',       // cristal | cristalOscuro | negro | ironman
  animacion: 'ondas',      // ondas | barras | orbe | reactor | holograma
  movimiento: 'elastico',  // suave | elastico | rapido
  acento: '#5ac8fa',
  colores: {},             // el acento y el brillo que el usuario dejó en cada armadura
  paleta: 'mark',          // mark (se muestra como «Jarvis») | ultron | vision: armadura de toda la aplicación
  nucleo: 'holograma',     // holograma | reactor: centro de la ventana principal
  moverSiempre: true,      // el centro se mueve aunque Windows tenga apagadas las animaciones
  brillo: '',              // color del brillo del borde; vacío = automático
  tamano: 1,
  cristalReal: true,
  ocultarEnReposo: false,
  pantalla: 'principal',   // principal | cursor
  // Voz
  voz: 'piper:es_ES-miro-high', // voz local; también es el respaldo de la voz en línea
  habla: 'es',             // es | en: idioma en que responde Jarvis
  seguirIdioma: true,      // responde en el idioma en que se le habla (cambia habla solo)
  vozIngles: 'piper:jarvis-medium-en', // voz local del modo inglés
  vozOnline: '',           // ID de una voz de Fish Audio, o vacío
  vozOnlineIngles: '',     // lo mismo para cuando habla inglés
  vozUltron: '',           // voz de Fish Audio con la armadura Ultron; vacío: la de siempre
  vozUltronIngles: '',
  vocesFish: [],           // [{ id, name }]
  velocidad: 1,
  volumenVoz: 0.9,
  efectoJarvis: false,
  hablar: true,
  sonidos: true,
  // Agente
  tratamiento: 'señor',
  atajoAgente: ['ControlLeft', 'AltLeft'], // códigos de tecla (KeyboardEvent.code); ver hotkeys.js
  atajoDictado: ['ControlLeft', 'ShiftLeft'],
  palabra: true,           // escucha «Jarvis», «Hey Jarvis» u «Ok Jarvis» con el micrófono abierto; se detecta dentro del PC
  oidoOnline: true,        // si no reconoce una orden clara, el modelo en línea recibe también el audio de esa frase
  documentos: 'auto',      // auto | local: quién lee los documentos
  ciudad: '',              // para el clima
  piloto: true,            // manejar ventanas con mouse y teclado cuando el usuario lo pide
  ubicacionAuto: false,    // usa la ciudad donde está el equipo; si falla, la de arriba
  rutinas: rutinas.DEFAULT, // ver rutinas.js
  conversacion: 'local',   // local | auto (en línea si hay conexión)
  cerebro: 'gemini',       // gemini | propio: otro proveedor compatible con OpenAI (su clave va cifrada en claves-propias.bin)
  cerebroUrl: '',
  cerebroModelo: '',
  funciones: [],           // funciones propias: direcciones web que el modelo en línea puede llamar (ver funciones.js)
  carpetas: [],            // vacío: Documentos, Descargas, Escritorio y las de EXTRA en files.js
  continua: false,
  silencioAgente: 0.9,
  // Dictado
  insercion: 'teclear',    // teclear | pegar
  ordenesDictado: true,
  quitarMuletillas: true,
  silencioDictado: 0.8,
  autoDetener: 20,
  guardarHistorial: true,
  // General
  idioma: 'es',            // es | auto
  microfono: '',
  memoria: 'equilibrado',  // minimo | equilibrado | rapido
  actualizar: true,        // busca versiones nuevas y avisa; solo se instalan si el usuario lo pide
  iniciarConWindows: false,
  bienvenida: true,
};

const ENUMS = {
  paleta: ['mark', 'ultron', 'vision'],
  nucleo: ['holograma', 'reactor'],
  forma: ['notch', 'isla', 'gota', 'orbe', 'linea'],
  estilo: ['cristal', 'cristalOscuro', 'negro', 'ironman'],
  animacion: ['ondas', 'barras', 'orbe', 'reactor', 'holograma'],
  movimiento: ['suave', 'elastico', 'rapido'],
  pantalla: ['principal', 'cursor'],
  idioma: ['es', 'auto'],
  habla: ['es', 'en'],
  conversacion: ['local', 'auto'],
  cerebro: ['gemini', 'propio'],
  documentos: ['auto', 'local'],
  memoria: ['minimo', 'equilibrado', 'rapido'],
  insercion: ['teclear', 'pegar'],
};
/** Color de acento de cada armadura (la energía de paleta.css). */
const ACENTO = { mark: '#5ac8fa', ultron: '#ff5a45', vision: '#ffd84a' };
/** Al ponerse una armadura vuelven los colores que el usuario le dejó o, si nunca los cambió, los suyos. */
const conArmadura = (p, c = {}) => (p && ACENTO[p.paleta] && !('acento' in p) && p.paleta !== c.paleta ? { ...p, ...(c.colores?.[p.paleta] || { acento: ACENTO[p.paleta], brillo: p.paleta === 'mark' ? '' : ACENTO[p.paleta] }) } : p);
const RANGES = {
  tamano: [0.8, 1.4], velocidad: [0.7, 1.5], volumenVoz: [0, 1],
  silencioAgente: [0.5, 2], silencioDictado: [0.4, 2], autoDetener: [5, 120],
};

const HEX = /^#[0-9a-f]{6}$/i;
const FISH_ID = /^[0-9a-f]{32}$/;
function sanitize(input, prev = DEFAULTS) {
  if (input?.paleta === 'guerra') input = { ...input, paleta: 'mark', acento: ACENTO.mark, brillo: '' }; // armadura retirada
  const out = {};
  for (const [k, def] of Object.entries(DEFAULTS)) {
    let v = input && k in input ? input[k] : def;
    if (k === 'rutinas') { out[k] = rutinas.sanitize(v); continue; }
    if (typeof v !== typeof def || Array.isArray(def) !== Array.isArray(v)) v = def;
    if (ENUMS[k] && !ENUMS[k].includes(v)) v = def;
    if (RANGES[k]) v = Number.isFinite(v) ? Math.min(RANGES[k][1], Math.max(RANGES[k][0], v)) : def;
    if (k === 'colores') v = Object.fromEntries(Object.keys(ACENTO).filter((a) => HEX.test(v?.[a]?.acento)).map((a) => [a, { acento: v[a].acento, brillo: HEX.test(v[a].brillo) ? v[a].brillo : '' }]));
    if (k === 'acento' && !HEX.test(v)) v = def;
    if (k === 'brillo' && !/^#[0-9a-f]{6}$/i.test(v)) v = '';
    if (/^voz(?:Online|Ultron)/.test(k) && !FISH_ID.test(v)) v = '';
    if (k === 'vocesFish') v = (Array.isArray(v) ? v : []).filter((x, i, l) => x && FISH_ID.test(x.id) && l.findIndex((y) => y?.id === x.id) === i).slice(0, 30).map((x) => ({ id: x.id, name: String(x.name || 'Voz').slice(0, 60) }));
    if (k === 'ciudad') v = v.trim().slice(0, 60);
    if (k === 'tratamiento') v = v.slice(0, 30);
    if (k === 'cerebroUrl') v = /^https?:\/\/\S+$/i.test(v.trim()) ? v.trim().slice(0, 200) : '';
    if (k === 'cerebroModelo') v = v.trim().slice(0, 100);
    if (k === 'funciones') v = funciones.sanitize(v);
    if (k === 'carpetas') v = v.filter((d, i, l) => typeof d === 'string' && d.length <= 260 && path.win32.isAbsolute(d) && /^[a-z]:\\|^\\\\/i.test(d) && l.findIndex((x) => typeof x === 'string' && x.toLowerCase() === d.toLowerCase()) === i).slice(0, 30);
    out[k] = v;
  }
  if (!validos(out.atajoAgente, out.atajoDictado)) for (const k of ['atajoAgente', 'atajoDictado']) out[k] = validos(prev.atajoAgente, prev.atajoDictado) ? prev[k] : DEFAULTS[k]; // uno inválido: se quedan los de antes
  return out;
}

function readJson(file, fallback) {
  let v; try { v = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { if (e instanceof SyntaxError) try { fs.copyFileSync(file, file + '.roto'); } catch { /* sin copia */ } return fallback; } // dañado: se guarda aparte antes de que se escriba encima
  if (fallback && (v == null || Array.isArray(v) !== Array.isArray(fallback) || typeof v !== typeof fallback)) return fallback;
  return Array.isArray(v) ? v.filter((x) => x != null) : v;
}
// Escritura atómica: un corte de luz no deja el archivo a medias.
function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2));
  for (let i = 0; ; i++) try { return fs.renameSync(tmp, file); } catch (e) { if (i > 4) { fs.copyFileSync(tmp, file); return; } } // el antivirus a veces lo tiene tomado un instante
}

let current = sanitize(readJson(FILE, {}));
/** Voz en línea que toca según el idioma y la armadura. */
const vozFish = (c, en) => { const k = en ? 'Ingles' : ''; return (c.paleta === 'ultron' && c['vozUltron' + k]) || c['vozOnline' + k]; };
module.exports = {
  vozFish,
  conArmadura,
  DATA, DEFAULTS, sanitize, readJson, writeJson,
  get: () => current,
  set(patch) { current = sanitize({ ...current, ...patch }, current); current.colores = { ...current.colores, [current.paleta]: { acento: current.acento, brillo: current.brillo } }; writeJson(FILE, current); return current; },
};
