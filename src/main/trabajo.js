'use strict';
// Manos del piloto fuera de la pantalla: leer páginas, descargar y ordenar archivos. Nunca sobrescribe, borra ni ejecuta nada.
const fs = require('fs'), fsp = fs.promises, path = require('path'), os = require('os'), dns = require('dns').promises, net = require('net');
const { pipeline } = require('stream/promises'), { Readable, Transform } = require('stream');
const MAX = 2 * 1024 ** 3, UA = { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140 Safari/537.36' };

const privada = (ip) => { const v = ip.replace(/^::ffff:/i, ''); return net.isIPv4(v) ? /^(?:0|10|127)\.|^169\.254\.|^192\.168\.|^172\.(?:1[6-9]|2\d|3[01])\.|^100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|^(?:22[4-9]|2[3-5]\d)\./.test(v) : /^(?:::1?$|f[cd]|fe[89ab])/i.test(v); };
/** Sigue las redirecciones comprobando cada salto: solo https y nunca un equipo de la red de la casa. */
async function pide(url, { local = false, ms = 20000, signal } = {}) {
  for (let i = 0, u = new URL(url); i < 8; i++) {
    if (u.username || (u.protocol !== 'https:' && !(local && u.hostname === '127.0.0.1'))) throw new Error('solo abro direcciones https');
    if (!local && (await dns.lookup(u.hostname.replace(/^\[|\]$/g, ''), { all: true })).some((a) => privada(a.address))) throw new Error('esa dirección es de una red privada');
    const corta = new AbortController(), tm = setTimeout(() => corta.abort(), ms);
    let r; try { r = await fetch(u, { redirect: 'manual', headers: UA, signal: AbortSignal.any([corta.signal, ...(signal ? [signal] : [])]) }); } finally { clearTimeout(tm); }
    if (r.status >= 300 && r.status < 400 && r.headers.get('location')) { await r.body?.cancel(); u = new URL(r.headers.get('location'), u); continue; }
    if (!r.ok) { await r.body?.cancel(); throw new Error('la página respondió ' + r.status); }
    return { r, url: u };
  }
  throw new Error('demasiadas redirecciones');
}
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const llano = (s) => s.replace(/<[^>]*>/g, ' ').replace(/&#(\d+);/g, (_, n) => { try { return String.fromCodePoint(+n); } catch { return ''; } }).replace(/&(\w+);/g, (m, k) => ENT[k] ?? m).replace(/\s+/g, ' ').trim();
/** Un JSON largo, recortado: textos de 300 letras y listas de 8. */
const poda = (v) => (typeof v === 'string' ? v.slice(0, 300) : Array.isArray(v) ? v.slice(0, 8).map(poda) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([, x]) => x != null && x !== '').map(([k, x]) => [k, poda(x)])) : v);
const UTIL = /descarg|download|versi|release|file|archivo|\.(?:jar|zip|exe|msi|7z|mrpack|pdf)\b|instal/i;
/** HTML → { title, text, links }. Los enlaces de descarga van primero. */
function pagina(html, base) {
  const h = html.replace(/<(script|style|noscript|svg|template)\b[\s\S]*?<\/\1>|<!--[\s\S]*?-->/gi, ' '), seen = new Set(), links = [];
  for (const [, at, t] of h.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)) {
    const href = at.match(/href\s*=\s*(?:"([^"]*)"|'([^']*)')/i); let u; try { u = new URL(llano(href?.[1] ?? href?.[2] ?? ''), base); } catch { continue; }
    u.hash = ''; if (!/^https?:$/.test(u.protocol) || seen.has(u.href) || u.href === String(base)) continue;
    seen.add(u.href); links.push({ name: (llano(t) || llano(at.match(/(?:aria-label|title)="([^"]*)"/i)?.[1] || '')).slice(0, 80), url: u.href });
  }
  const peso = (l) => (UTIL.test(l.name + ' ' + l.url) ? 0 : 1);
  return { title: llano(h.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || ''), text: llano(h.replace(/<head[\s\S]*?<\/head>/i, ' ')).slice(0, 6000), links: links.sort((a, b) => peso(a) - peso(b)).slice(0, 45) };
}
async function lee(url, o) {
  const { r, url: u } = await pide(url, o), tipo = r.headers.get('content-type') || '';
  if (!/text|json|xml/.test(tipo)) { await r.body?.cancel(); return `${u.href} es un archivo (${tipo || 'tipo desconocido'}), no una página: use descargar.`; }
  let raw = '', n = 0; const dec = new TextDecoder();
  for await (const c of r.body) { n += c.length; raw += dec.decode(c, { stream: true }); if (n > 4e6) break; }
  if (/json/.test(tipo)) { try { return JSON.stringify(poda(JSON.parse(raw))).slice(0, 9000); } catch { return raw.slice(0, 6000); } }
  const p = pagina(raw, u); return `${p.title}\n${p.text}\nEnlaces:\n${p.links.map((l) => `- ${l.name || 'sin nombre'} → ${l.url}`).join('\n')}`;
}

// ---------- Archivos ----------
const VETADA = /\\(?:windows|program files(?: \(x86\))?|programdata|\$recycle\.bin|system volume information|microsoft|startup|\.ssh|\.gnupg|\.aws|\.claude|jarvis-voice|user data)(?:\\|$)/i;
/** Ruta en la que el piloto puede mirar o guardar, o null. "~" y %APPDATA% se entienden. */
function ruta(p, home = os.homedir()) {
  let t = String(p || '').trim().replace(/^~(?=[\\/]|$)/, home).replace(/^%appdata%/i, path.join(home, 'AppData', 'Roaming')).replace(/^%userprofile%/i, home).replace(/\//g, '\\');
  if (!/^[a-z]:\\/i.test(t) || /[\x00-\x1f"<>|?*]/.test(t) || t.indexOf(':', 2) >= 0) return null;
  t = path.win32.resolve(t);
  const linux = path.relative(home, t), roaming = path.join(home, 'AppData', 'Roaming', linux), base = linux.split('\\')[0]; // ~/.minecraft es la costumbre de Linux: en Windows vive en Roaming
  if (/^\.[^.]/.test(base) && !fs.existsSync(path.join(home, base)) && fs.existsSync(path.join(home, 'AppData', 'Roaming', base))) t = roaming;
  let real = t, resto = ''; // la parte que ya existe se resuelve: un acceso directo no puede llevar a otro sitio
  for (;;) { try { real = path.join(fs.realpathSync.native(real), resto); break; } catch { const up = path.dirname(real); if (up === real) return null; resto = path.join(path.basename(real), resto); real = up; } }
  const casa = path.relative(home.toLowerCase(), real.toLowerCase()), dentro = !casa.startsWith('..') && !path.isAbsolute(casa);
  if (VETADA.test(real) || (/^c:/i.test(real) && !dentro) || /^appdata(?:$|\\(?!roaming\\[^\\]))/i.test(casa)) return null;
  return real;
}
const exige = (p, home) => { const r = ruta(p, home); if (!r) throw new Error('por seguridad no uso esa carpeta'); return r; };
const peso = (n) => (n > 1e9 ? (n / 1e9).toFixed(1) + ' GB' : n > 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB');
async function carpeta(p, home) {
  const d = exige(p, home); let l; try { l = await fsp.readdir(d, { withFileTypes: true }); } catch { return `${d} no existe`; }
  const x = await Promise.all(l.slice(0, 80).map(async (e) => (e.isDirectory() ? `[carpeta] ${e.name}` : `${e.name} (${peso((await fsp.stat(path.join(d, e.name)).catch(() => ({ size: 0 }))).size)})`)));
  return `${d}: ${l.length ? x.join('; ') : 'vacía'}${l.length > 80 ? `; y ${l.length - 80} más` : ''}`;
}
async function crea(p, home) { const d = exige(p, home); await fsp.mkdir(d, { recursive: true }); return d; }
/** Copia sin pisar nada: si ya hay uno con ese nombre, lo dice. */
async function copia(a, b, home) {
  const de = exige(a, home); let a2 = exige(b, home); if (!(await fsp.stat(de)).isFile()) throw new Error('solo copio archivos sueltos');
  if (!path.extname(a2) || (await fsp.stat(a2).catch(() => null))?.isDirectory()) { await fsp.mkdir(a2, { recursive: true }); a2 = path.join(a2, path.basename(de)); }
  try { await fsp.copyFile(de, a2, fs.constants.COPYFILE_EXCL); } catch (e) { if (e.code === 'EEXIST') throw new Error('ya hay un archivo con ese nombre en ' + path.dirname(a2)); throw e; }
  return a2;
}
/** Nombre seguro para guardar lo que llega de internet. */
function nombre(r, u) {
  const cd = r.headers.get('content-disposition') || '', m = cd.match(/filename\*=(?:UTF-8'')?([^;]+)/i) || cd.match(/filename="?([^";]+)/i); let n = m?.[1] || path.posix.basename(u.pathname);
  try { n = decodeURIComponent(n); } catch { /* se queda como vino */ }
  return n.replace(/[\x00-\x1f"<>|?*:\\/]/g, '_').replace(/^\.+|[. ]+$/g, '').slice(-120) || 'descarga';
}
async function descarga(url, dir, o = {}) {
  const { r, url: u } = await pide(url, { ...o, ms: 30000 });
  if (/text\/html|application\/json/.test(r.headers.get('content-type') || '') && !/attachment/i.test(r.headers.get('content-disposition') || '')) { await r.body?.cancel(); throw Object.assign(new Error('eso es una página, no un archivo'), { kind: 'pagina' }); }
  if (+r.headers.get('content-length') > MAX) { await r.body?.cancel(); throw new Error('pesa más de 2 GB'); }
  await fsp.mkdir(dir, { recursive: true });
  const base = nombre(r, u), ext = path.extname(base), tallo = base.slice(0, base.length - ext.length); let f = path.join(dir, base);
  for (let i = 2; fs.existsSync(f); i++) f = path.join(dir, `${tallo} (${i})${ext}`);
  const tmp = f + '.parcial'; let n = 0, visto = Date.now(); const corta = new AbortController(), vigila = setInterval(() => { if (Date.now() - visto > 30000) corta.abort(); }, 5000);
  try {
    await pipeline(Readable.fromWeb(r.body), new Transform({ transform(c, _e, cb) { n += c.length; visto = Date.now(); o.avance?.(n); cb(n > MAX ? new Error('pesa más de 2 GB') : null, c); } }), fs.createWriteStream(tmp, { flags: 'wx' }), { signal: AbortSignal.any([corta.signal, ...(o.signal ? [o.signal] : [])]) });
    await fsp.rename(tmp, f);
  } catch (e) { await fsp.rm(tmp, { force: true }); throw corta.signal.aborted ? new Error('la descarga se quedó parada') : e; } finally { clearInterval(vigila); }
  await fsp.writeFile(f + ':Zone.Identifier', `[ZoneTransfer]\r\nZoneId=3\r\nHostUrl=${u.origin}/\r\n`).catch(() => {}); // Windows sabrá que vino de internet
  return { file: f, size: peso(n) };
}
module.exports = { privada, pagina, poda, lee, ruta, carpeta, crea, copia, descarga };
