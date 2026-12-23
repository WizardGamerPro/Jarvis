'use strict';
// Lectura de documentos del usuario para resumirlos o responder sobre ellos.
const { Worker } = require('worker_threads');
const path = require('path');
const { norm } = require('./intents');

function read(file, ms = 45000) {
  return new Promise((resolve, reject) => {
    const w = new Worker(path.join(__dirname, '..', 'workers', 'read-doc.mjs'), { workerData: { file }, resourceLimits: { maxOldGenerationSizeMb: 768 } });
    const end = (f, v) => { clearTimeout(t); w.terminate(); f(v); }, t = setTimeout(() => end(reject, new Error('tiempo')), ms);
    w.on('message', (m) => (m.error ? end(reject, new Error(m.error)) : end(resolve, m.r))); w.on('error', (e) => end(reject, e));
  });
}
const COMMON = new Set('a al como con cual cuales cuando cuanto de del dice documento donde el en es esta este hay la las lo los me mi para pdf por que quien resume resumen se sobre su tiene un una y'.split(' '));
/** Parte del texto que cabe en el modelo local: lo más relacionado con la pregunta o, si pide un resumen, el principio y el final. */
function excerpt(text, question, max = 6000) {
  if (text.length <= max) return { text, partial: false };
  const words = norm(question).split(/[^a-z0-9ñ]+/).filter((w) => w.length > 2 && !COMMON.has(w)), size = 700, parts = [];
  for (let i = 0; i < text.length; i += size) { const t = norm(text.slice(i, i + size + 150)); parts.push({ i, s: words.reduce((a, w) => a + (t.includes(w.slice(0, 7)) ? 1 : 0), 0) }); }
  const best = parts.filter((p) => p.s).sort((a, b) => b.s - a.s || a.i - b.i).slice(0, Math.floor(max / (size + 150))).sort((a, b) => a.i - b.i);
  return { partial: true, text: best.length ? best.map((p) => text.slice(p.i, p.i + size + 150)).join('\n…\n') : text.slice(0, max * 0.75) + '\n…\n' + text.slice(-max * 0.25) };
}
/** "qué dice el contrato de arriendo sobre la mora" → "contrato de arriendo" */
const named = (t) => norm(t || '').match(/\b(?:dice|resum\w*|lee(?:me)?|trata|explica(?:me)?|segun|en|del|de) ?(?:el|la|mi|los|las|l) ([a-z0-9ñ ]+?)(?= (?:sobre|acerca|respecto|en privado|y)\b|[^a-z0-9ñ ]|$)/)?.[1] || '';
module.exports = { named, read, excerpt };
/** Respuesta del tutor: "BIEN|PARCIAL|MAL", lo que se dice y, si la hay, la siguiente pregunta. */
function calificacion(r) {
  const nota = (r.match(/\b(BIEN|PARCIAL|MAL)\b/) || [])[1] || 'PARCIAL';
  const pregunta = (r.match(/PREGUNTA\s*:\s*(.+)/i) || [])[1]?.trim() || '';
  // El modelo local a veces añade preguntas a la corrección: se quitan, la siguiente va aparte.
  const dicho = r.split('\n').map((l) => l.trim()).filter((l) => l && !/^PREGUNTA\s*:/i.test(l)).join(' ').replace(/^(?:BIEN|PARCIAL|MAL)\b[\s.:,-]*/, '').replace(/\*\*/g, '').replace(/¿[^?]*\?|[^.!?¿]+\?/g, '').replace(/\s+/g, ' ').replace(/\s*(?:Siguiente|Next)\s*:?\s*$/i, '').trim();
  return { nota, dicho, pregunta };
}
/** Solo la primera pregunta, sin «Pregunta:» delante. */
const unaPregunta = (p) => { p = p.replace(/^\s*PREGUNTA\s*:\s*/i, '').trim(); return (p.match(/¿[^?]*\?|^[^?]*\?/) || [p])[0].trim(); };
module.exports.calificacion = calificacion; module.exports.unaPregunta = unaPregunta;
