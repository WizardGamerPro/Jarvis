'use strict';
// Funciones propias: direcciones web que el usuario añade y que el modelo en línea puede llamar. Y las claves de lo que el usuario añade (proveedor y funciones), cifradas.
const fs = require('fs');

const ID = /^[a-z0-9]{1,12}$/, WEB = /^https?:\/\/[^\s]+$/i, MAX = 15;
const txt = (v, n) => String(v ?? '').replace(/[\r\n]+/g, ' ').trim().slice(0, n);
/** Deja solo funciones bien formadas: sin dirección web no sirve. */
function sanitize(list) {
  return (Array.isArray(list) ? list : []).filter((f) => f && ID.test(f.id)).slice(0, MAX).map((f) => ({
    id: f.id, nombre: txt(f.nombre, 40) || 'Función', descripcion: txt(f.descripcion, 300),
    url: WEB.test(txt(f.url, 500)) ? txt(f.url, 500) : '', metodo: f.metodo === 'POST' ? 'POST' : 'GET',
    cabecera: f.cabecera === 'x-api-key' ? 'x-api-key' : 'bearer', confirmar: f.confirmar !== false,
  })).filter((f, i, l) => l.findIndex((g) => g.id === f.id) === i);
}
/** Lo que ve el modelo: una herramienta por función lista (con dirección y descripción). */
function declaraciones(list) {
  return list.filter((f) => f.url && f.descripcion).map((f) => ({
    name: 'propia_' + f.id, description: `${f.descripcion} (función «${f.nombre}» que añadió el usuario)`,
    parameters: { type: 'OBJECT', properties: { texto: { type: 'STRING', description: 'El dato que necesita la función, tomado de lo que pidió el usuario; vacío si no hace falta ninguno' } } },
  }));
}
/** Llama a la función: {texto} y {clave} en la dirección se reemplazan; POST envía {"texto": ...}. Devuelve el texto de la respuesta, recortado. */
async function llama(f, texto, clave, fetchFn = fetch) {
  const url = f.url.replaceAll('{texto}', encodeURIComponent(texto || '')).replaceAll('{clave}', encodeURIComponent(clave || ''));
  if (!WEB.test(url)) throw new Error('la dirección no es una dirección web');
  const headers = { accept: 'application/json, text/plain;q=0.9, */*;q=0.5' };
  if (clave && !f.url.includes('{clave}')) Object.assign(headers, f.cabecera === 'x-api-key' ? { 'x-api-key': clave } : { authorization: 'Bearer ' + clave });
  const o = { method: f.metodo, headers, signal: AbortSignal.timeout(15000) };
  if (f.metodo === 'POST') { headers['content-type'] = 'application/json'; o.body = JSON.stringify({ texto: texto || '' }); }
  let r; try { r = await fetchFn(url, o); } catch { throw new Error('no respondió'); }
  const t = (await r.text().catch(() => '')).trim().slice(0, 4000);
  if (!r.ok) throw new Error(`respondió con el error ${r.status}`);
  return t || 'Hecho, sin texto de respuesta.';
}

/** Claves cifradas de lo que el usuario añade: 'cerebro' y 'f_<id>'. */
class Secretos {
  constructor({ file, crypto }) { Object.assign(this, { file, crypto }); this.m = {}; try { this.m = JSON.parse(crypto.decrypt(fs.readFileSync(file))) || {}; } catch { /* sin claves, o de otro usuario de Windows */ } }
  get(k) { return this.m[k] || ''; }
  set(k, v) { if (v) this.m[k] = String(v).trim().slice(0, 500); else delete this.m[k]; fs.writeFileSync(this.file, this.crypto.encrypt(JSON.stringify(this.m))); }
  /** Quita las claves de funciones que ya no existen. */
  poda(ids) { const sobra = Object.keys(this.m).filter((k) => k.startsWith('f_') && !ids.includes(k.slice(2))); for (const k of sobra) this.set(k, ''); }
}
module.exports = { sanitize, declaraciones, llama, Secretos };
