'use strict';
// Busca archivos por nombre, tipo y fecha. Solo lee nombres y fechas: nunca el contenido, y nada sale del equipo.
const fs = require('fs');
const path = require('path');
const { norm, lev, wordsToNumbers } = require('./intents');

const TYPES = {
  pdf: ['pdf'], word: ['docx', 'doc', 'odt', 'rtf'], excel: ['xlsx', 'xls', 'csv', 'ods'], powerpoint: ['pptx', 'ppt', 'ppsx', 'odp'], texto: ['txt', 'md'],
  imagen: ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'heic'], video: ['mp4', 'mkv', 'mov', 'avi', 'webm'], audio: ['mp3', 'wav', 'm4a', 'flac', 'ogg', 'opus'], zip: ['zip', 'rar', '7z'],
};
TYPES.documento = ['pdf', 'word', 'excel', 'powerpoint', 'texto'].flatMap((k) => TYPES[k]);
// Lista cerrada: un programa o script nunca se abre por voz desde aquí.
const SAFE = new Set(Object.values(TYPES).flat());
const KIND = [[/^pdfs?$/, 'pdf'], [/^word$/, 'word'], [/^(?:excel|hoja de calculo)$/, 'excel'], [/^(?:powerpoint|power point|presentacion|diapositivas?)$/, 'powerpoint'], [/^(?:foto|imagen)$/, 'imagen'], [/^video$/, 'video'], [/^(?:audio|grabacion)$/, 'audio'], [/^(?:zip|comprimido)$/, 'zip'], [/^documento$/, 'documento'], [/^carpeta$/, 'carpeta']];
const STOP = new Set('a al archivo archivos baje con computador computadora cree de del descargada descargado bajado bajada descargue edite el ella en equipo es esta este guarde hice la las lo los llamado llamada mas mi mis modifique nombre para pc por que reciente recientes se sobre su tengo titulado titulada ultima ultimo un una y'.split(' '));
const DAY = 86400000;
/** Carpetas que el usuario tiene en otros discos, además de las de Windows. */
const EXTRA = { descargas: ['D:\\Descargas'], documentos: ['D:\\Documentos', 'E:\\Documentos'] };
const withExtra = (roots) => Object.fromEntries(Object.entries(roots).map(([k, d]) => [k, [d, ...(EXTRA[k] || [])].filter(Boolean)]));
const onDrive = (roots, drive) => (drive ? Object.fromEntries(Object.entries(roots).map(([k, d]) => [k, [d].flat().filter((x) => x && x[0].toUpperCase() === drive)])) : roots);

/** "anatomía que descargué ayer" → palabras, fechas y carpeta. */
function query(text, kind, now = Date.now()) {
  let n = wordsToNumbers(norm(text).replace(/[^a-z0-9ñ ]/g, ' ').replace(/ +/g, ' ').trim());
  const today = new Date(now).setHours(0, 0, 0, 0);
  const q = { type: (KIND.find(([re]) => re.test(norm(kind || ''))) || [])[1] || null, from: 0, to: Infinity, folder: null, newest: false, drive: null };
  const take = (re, fn) => { const m = n.match(re); if (m) { fn(m); n = n.replace(re, ' '); } };
  take(/\b(?:de )?(?:hoy)\b/, () => { q.from = today; });
  take(/\b(?:de )?(?:antier|anteayer)\b/, () => { q.from = today - 2 * DAY; q.to = today - DAY; });
  take(/\b(?:de )?ayer\b/, () => { q.from = today - DAY; q.to = today; });
  take(/\b(?:de )?(?:esta semana|la semana pasada)\b/, (m) => { q.from = today - (/pasada/.test(m[0]) ? 14 : 7) * DAY; });
  take(/\b(?:de|en|del) (?:el |la )?(?:disco|unidad) ([c-z])\b/, (m) => { q.drive = m[1].toUpperCase(); });
  take(/\b(descargas|documentos|escritorio) (?:de|en) ([d-z])\b/, (m) => { q.folder = m[1]; q.drive = m[2].toUpperCase(); });
  take(/\b(?:de|en|del) (?:(?:la|mi) carpeta (?:de )?|mis? |el |las? )?(descargas|documentos|escritorio)\b/, (m) => { q.folder = m[1]; });
  if (/\b(?:ultim[oa]|mas reciente)\b/.test(n)) q.newest = true;
  if (/\b(?:descargue|baje|descargad[oa]s?|bajad[oa]s?)\b/.test(n)) q.folder ||= 'descargas';
  q.words = n.split(' ').filter((x) => x && !STOP.has(x));
  return q;
}

const SKIP = /^(?:\.|\$|~\$|node_modules$|appdata$|__pycache__$|venv$)/i;
/** Recorre las carpetas con límites de profundidad, cantidad y tiempo. */
async function list(roots, { max = 40000, depth = 7, ms = 6000, all = false } = {}) {
  const out = [], end = Date.now() + ms, seen = new Set();
  let level = Object.entries(roots).flatMap(([root, d]) => [d].flat().filter(Boolean).map((dir) => ({ root, dir })));
  for (let i = 0; i <= depth && level.length; i++) {
    const next = [];
    for (const { root, dir } of level) {
      if (out.length >= max || Date.now() > end) { out.cut = true; return out; }
      if (seen.has(dir.toLowerCase())) continue; seen.add(dir.toLowerCase());
      let items; try { items = await fs.promises.readdir(dir, { withFileTypes: true }); } catch { continue; }
      for (const it of items) {
        if (SKIP.test(it.name) || it.isSymbolicLink()) continue;
        const file = path.join(dir, it.name), ext = path.extname(it.name).slice(1).toLowerCase();
        if (it.isDirectory()) { next.push({ root, dir: file }); out.push({ root, file, name: it.name, ext: '', dir: true }); } else if (all ? !/^(?:desktop\.ini|thumbs\.db)$/i.test(it.name) : SAFE.has(ext)) out.push({ root, file, name: ext ? it.name.slice(0, -ext.length - 1) : it.name, ext });
      }
    }
    level = next;
  }
  return out;
}

const tokens = (s) => wordsToNumbers(norm(s.replace(/([a-zñáéíóú])([A-ZÑÁÉÍÓÚ])/g, '$1 $2').replace(/(\p{L})(\d)|(\d)(\p{L})/gu, '$1$3 $2$4')).replace(/[^a-z0-9ñ]+/g, ' ').trim()).split(' ').filter(Boolean);
function near(a, b) {
  if (a === b) return 1;
  if (/^\d+$/.test(a) || /^\d+$/.test(b) || a.length < 4 || b.length < 4) return 0;
  if (b.startsWith(a) || a.startsWith(b)) return 0.92;
  const s = 1 - lev(a, b) / Math.max(a.length, b.length);
  return s >= 0.72 ? s * 0.95 : 0;
}
function score(words, it) {
  if (!words.length) return 1;
  const name = tokens(it.name), parent = tokens(path.basename(path.dirname(it.file)));
  const s = words.map((x) => Math.max(0, ...name.map((y) => near(x, y)), ...parent.map((y) => near(x, y) * 0.6)));
  if (!name.some((y) => words.some((x) => near(x, y)))) return 0;
  const extra = name.filter((y) => !STOP.has(y) && !words.some((x) => near(x, y))).length;
  return s.reduce((a, b) => a + b, 0) / s.length - Math.min(0.08, extra * 0.015);
}
/** Los mejores resultados, del más parecido y reciente al menos. */
async function find(text, kind, roots, now, exact) {
  const q = exact ? { ...exact, words: tokens(text).filter((x) => !STOP.has(x)) } : query(text, kind, now);
  if (!q.words.length && !q.newest && !q.from && !q.drive) return { vague: true, hits: [] };
  roots = onDrive(roots, q.drive);
  const all = await list(q.folder ? { [q.folder]: roots[q.folder] } : roots), exts = q.type && TYPES[q.type];
  let hits = all.filter((it) => (q.type === 'carpeta' ? it.dir : !it.dir && (!exts || exts.includes(it.ext)))).map((it) => ({ ...it, s: score(q.words, it) })).filter((it) => it.s >= 0.68);
  hits.sort((a, b) => b.s - a.s);
  if (q.words.length) hits = hits.slice(0, 400);
  await Promise.all(hits.map(async (h) => { try { const t = await fs.promises.stat(h.file); h.at = Math.max(t.mtimeMs, t.birthtimeMs); h.days = [t.mtimeMs, t.birthtimeMs]; } catch { h.at = 0; h.days = []; } }));
  hits = hits.filter((h) => h.days.some((t) => t >= q.from && t < q.to));
  if (!hits.length) return { hits };
  const top = hits[0].s; // a parecido casi igual, primero el más reciente
  hits = hits.filter((h) => h.s >= top - 0.06).sort((a, b) => b.at - a.at);
  return { hits, sure: q.newest || hits.length === 1 };
}

/** Cuenta archivos de cualquier tipo, con subcarpetas. Devuelve [{ root, dir, n }] y si el recorrido quedó a medias. */
async function count(text, kind, roots, now, exact, inFolder) {
  const q = exact ? { ...exact, words: tokens(text).filter((x) => !STOP.has(x)) } : query(text, kind, now);
  let use = onDrive(q.folder ? { [q.folder]: roots[q.folder] } : roots, q.drive), words = q.words.filter((x) => x !== 'carpeta');
  if (words.length && inFolder) { // "en la carpeta de anatomía"
    const f = (await find(words.join(' '), 'carpeta', use)).hits[0];
    if (!f) return { places: [], words, missing: true };
    use = { [f.name]: f.file }; words = [];
  }
  const places = [], exts = q.type && TYPES[q.type]; let cut = false;
  for (const [root, d] of Object.entries(use)) for (const dir of [d].flat().filter(Boolean)) {
    const all = await list({ [root]: dir }, { all: true }); cut ||= !!all.cut;
    let l = all.filter((it) => (q.type === 'carpeta' ? it.dir : !it.dir && (!exts || exts.includes(it.ext))) && (!words.length || score(words, it) >= 0.68));
    if (q.from || q.to < Infinity) l = (await Promise.all(l.map(async (it) => { try { const t = await fs.promises.stat(it.file); return [t.mtimeMs, t.birthtimeMs].some((x) => x >= q.from && x < q.to); } catch { return false; } }))).filter(Boolean);
    places.push({ root, dir, n: l.length });
  }
  return { places, words, type: q.type, cut };
}

const ORD = { primer: 0, primero: 0, primera: 0, 1: 0, segundo: 1, segunda: 1, 2: 1, tercero: 2, tercera: 2, tercer: 2, 3: 2, first: 0, second: 1, third: 2 };
/** Interpreta "el segundo", "sí" o parte del nombre. Devuelve un resultado, 'no' o null. */
function choose(text, hits, yes) {
  const t = tokens(text);
  if (t.includes('no') || t.includes('ninguno') || t.includes('cancela')) return 'no';
  for (const x of t) if (x in ORD) return hits[ORD[x]] || null;
  if (yes(text)) return hits[0];
  const words = t.filter((x) => !STOP.has(x) && !/^abre/.test(x));
  const best = words.length ? hits.map((h) => ({ h, s: score(words, h) })).sort((a, b) => b.s - a.s)[0] : null;
  return best && best.s >= 0.68 ? best.h : null;
}
/** Las carpetas que eligió el usuario, agrupadas: las de Windows conservan su nombre ("en descargas") y las demás, el de la carpeta. */
function agrupa(lista, win) {
  const out = {}, igual = (a, b) => a && b && path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
  const NOM = { descargas: /^(?:descargas|downloads)$/, documentos: /^(?:documentos|documents|mis documentos)$/, escritorio: /^(?:escritorio|desktop)$/ };
  for (const d of lista) {
    const base = norm(path.basename(d) || d), k = Object.keys(NOM).find((r) => igual(d, win[r]) || NOM[r].test(base)) || base || d;
    (out[k] ||= []).push(d);
  }
  return out;
}
module.exports = { agrupa, count, withExtra, query, list, find, choose, score, SAFE };
