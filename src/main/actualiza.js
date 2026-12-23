'use strict';
// Actualizaciones desde GitHub Releases. Solo se acepta lo firmado con la clave privada del autor (dev/publica.js); GitHub solo guarda los archivos.
const fs = require('fs'), path = require('path'), crypto = require('crypto'), zlib = require('zlib');
const CLAVE = 'MCowBQYDK2VwAyEALR/bGE6B9aIL7n/bfjyQzVJFs8wp2HEW5CuG5v893Xw=';
const VERSION = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/, RUTA = /^(?:package\.json|(?:src|assets)(?:\/[\w-][\w.-]*)+)$/;
const mayor = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number), i = x.findIndex((n, k) => n !== y[k]); return i >= 0 && x[i] > y[i]; };
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
/** Descarga con tope, para no llenar la memoria si la dirección devuelve otra cosa. */
async function baja(url, max, ms) {
  const r = await fetch(url, { signal: AbortSignal.timeout(ms) }); if (!r.ok) throw Object.assign(new Error('respondió ' + r.status), { status: r.status });
  const l = []; let n = 0; for await (const x of r.body) { n += x.length; if (n > max) throw new Error('la descarga es demasiado grande'); l.push(x); }
  return Buffer.concat(l);
}
class Actualiza {
  constructor({ root, base, clave = CLAVE }) {
    this.root = root; this.clave = clave; this.pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
    this.version = this.pkg.version; this.base = base || (this.pkg.actualizaciones ? `https://github.com/${this.pkg.actualizaciones}/releases` : '');
    this.lista = path.join(root, '..', 'instalacion.txt');
  }
  /** Solo la copia instalada: en la carpeta donde se programa, una actualización borraría el trabajo. */
  get activo() { return !!this.base && !!this.clave && fs.existsSync(this.lista); }
  get fallida() { try { return fs.readFileSync(path.join(this.root, 'fallida'), 'utf8').trim(); } catch { return ''; } }
  /** La versión publicada si es más nueva, o null. completa: cambió el motor y hace falta el instalador. */
  async busca() {
    let b; try { b = await baja(`${this.base}/latest/download/version.json`, 65536, 15000); } catch (e) { if (e.status === 404) return null; throw e; }
    const { datos, firma } = JSON.parse(b.toString('utf8'));
    if (!crypto.verify(null, Buffer.from(String(datos)), crypto.createPublicKey({ key: Buffer.from(this.clave, 'base64'), format: 'der', type: 'spki' }), Buffer.from(String(firma), 'base64'))) throw new Error('la firma no es válida');
    const v = JSON.parse(datos); if (!VERSION.test(v.version) || !/^[0-9a-f]{64}$/.test(v.sha)) throw new Error('los datos de la versión no son válidos');
    if (!mayor(v.version, this.version)) return null;
    // shortcut: un modelo de voz nuevo no se detecta; al añadir uno, subir también una dependencia o repartir el instalador.
    return { ...v, notas: String(v.notas || '').slice(0, 500), completa: JSON.stringify(v.motor) !== JSON.stringify(this.pkg.dependencies) };
  }
  /** Descarga, comprueba y deja lista la versión en «nueva/»; arranque.js la coloca al reiniciar. */
  async prepara(v) {
    const b = await baja(`${this.base}/download/v${v.version}/codigo.gz`, 30e6, 120000); if (sha(b) !== v.sha) throw new Error('la descarga llegó alterada o incompleta');
    const f = JSON.parse(zlib.gunzipSync(b, { maxOutputLength: 90e6 }).toString('utf8')), N = path.join(this.root, 'nueva'), l = Object.keys(f);
    if (!l.every((p) => RUTA.test(p) && !p.includes('..')) || !['package.json', 'src/main/main.js'].every((p) => l.includes(p)) || JSON.parse(Buffer.from(f['package.json'], 'base64')).version !== v.version) throw new Error('el contenido no es válido');
    fs.rmSync(N, { recursive: true, force: true }); fs.mkdirSync(path.join(N, 'assets'), { recursive: true });
    for (const p of l) { const d = path.join(N, p); fs.mkdirSync(path.dirname(d), { recursive: true }); fs.writeFileSync(d, Buffer.from(f[p], 'base64')); }
    const antes = fs.readFileSync(this.lista, 'utf8').split(/\r?\n/).filter(Boolean), ya = new Set(antes.map((x) => x.toLowerCase())); // para que el desinstalador también borre lo nuevo
    const mas = l.map((p) => 'app\\' + p.replace(/\//g, '\\')).filter((x) => !ya.has(x.toLowerCase())); if (mas.length) fs.writeFileSync(this.lista, [...antes, ...mas, ''].join('\r\n'));
    fs.writeFileSync(path.join(N, 'lista'), v.version);
  }
  /** La versión nueva arrancó bien: ya no hace falta la anterior. Devuelve true si acaba de actualizarse. */
  confirma() {
    const m = path.join(this.root, 'probando'); if (!fs.existsSync(m)) return false;
    for (const x of ['probando', 'fallida', 'anterior']) fs.rmSync(path.join(this.root, x), { recursive: true, force: true }); return true;
  }
}
module.exports = { Actualiza, mayor, sha, RUTA };
