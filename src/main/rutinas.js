'use strict';
// Rutinas: un informe hablado y órdenes, por voz o a una hora.
const { norm, clean, parse, SAFE } = require('./intents');
const PARTS = ['fecha', 'clima', 'mar', 'sol', 'agenda', 'correo', 'dolar', 'noticias'];
const GRACE = 2 * 3600000; // si el equipo estaba apagado, la dice al encenderlo dentro de las dos horas siguientes
const DEFAULT = [{ id: 'manana', nombre: 'Buenos días', programada: false, hora: '07:00', dias: [1, 2, 3, 4, 5], lugar: '', partes: ['clima', 'mar', 'sol', 'agenda', 'noticias'], ordenes: [] }];
const str = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

function sanitize(list) {
  const seen = new Set();
  return (Array.isArray(list) ? list : []).filter((r) => r && /^[\w-]{1,40}$/.test(r.id) && !seen.has(r.id) && seen.add(r.id)).slice(0, 20).map((r) => ({
    id: r.id, nombre: str(r.nombre, 40) || 'Rutina', programada: r.programada === true, hora: /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(r.hora) ? r.hora : '07:00',
    dias: [...new Set(Array.isArray(r.dias) ? r.dias : [])].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6).sort(), lugar: str(r.lugar, 60), musica: /^[\w-]{1,60}\.mp3$/.test(r.musica) ? r.musica : '', // archivo de data/musica
    volumenMusica: r.volumenMusica >= 0 && r.volumenMusica <= 1 ? +r.volumenMusica : 0.5,
    partes: PARTS.filter((p) => Array.isArray(r.partes) && r.partes.includes(p)), ordenes: (Array.isArray(r.ordenes) ? r.ordenes : []).map((o) => str(o, 200)).filter(Boolean).slice(0, 8),
  }));
}
/** Marca de "ya dicha": lleva la hora para que cambiarla a otra más tarde vuelva a valer hoy. */
const stamp = (r, d = new Date()) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()} ${r.hora}`;
/** ¿Toca decirla ahora? done: { id: marca } */
function due(r, done, now = new Date()) {
  if (!r.programada || !r.dias.includes(now.getDay()) || done[r.id] === stamp(r, now)) return false;
  const [h, m] = r.hora.split(':'), at = new Date(now); at.setHours(+h, +m, 0, 0);
  return now >= at && now - at < GRACE;
}
const key = (t) => norm(t).replace(/[^a-z0-9ñ ]/g, ' ').replace(/\s+/g, ' ').trim();
/** Rutina que nombra la frase: por su nombre exacto, o "activa la rutina…". loose: nombre dado por el modelo. */
function find(list, text, loose) {
  const n = key(clean(text).n || text), m = n.match(/^(?:(?:ejecuta|inicia|activa|pon|corre|lanza|haz|empieza|dime|start|run)(?:me)? )?(?:(?:mi|la|my|the) )?(?:rutina|routine)(?: (?:de(?: la| los)?|del))? (.+)$/), want = m ? m[1] : n;
  return list.find((r) => key(r.nombre) === want) || (want === 'good morning' && list.find((r) => key(r.nombre) === 'buenos dias'))
    || ((m || loose) && want && list.find((r) => key(r.nombre).includes(want) || want.includes(key(r.nombre)))) || null;
}
/** Acciones de una orden guardada, o null si no se entiende o no es de las que pueden hacerse sin nadie delante. */
function order(text) { const a = parse(text); return a && a.every((x) => SAFE.has(x.a)) ? a : null; }
module.exports = { PARTS, DEFAULT, sanitize, due, stamp, find, order };
