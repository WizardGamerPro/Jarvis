'use strict';
// Búsqueda en internet con Tavily (clave gratuita del usuario). Solo recibe la consulta; las respuestas las redacta Gemini.
const fs = require('fs');

class Search {
  /** crypto: { encrypt(texto) → Buffer, decrypt(Buffer) → texto } */
  constructor({ file, crypto, base = 'https://api.tavily.com' }) {
    Object.assign(this, { file, crypto, base }); this.error = null; this.key = '';
    try { this.key = crypto.decrypt(fs.readFileSync(file)); } catch { /* sin clave guardada, o de otro usuario de Windows */ }
  }
  get hasKey() { return !!this.key; }
  async call(url, body, key = this.key) {
    const bad = (kind, msg) => Object.assign(new Error(msg), { kind }); let r;
    try { r = await fetch(this.base + url, { method: body ? 'POST' : 'GET', headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(12000) }); } catch { throw bad('red', 'No pude conectar con Tavily.'); }
    if (r.status === 401 || r.status === 403) throw bad('clave', 'Tavily no reconoce la clave.');
    if ([429, 432, 433].includes(r.status)) throw bad('limite', 'Se acabaron las búsquedas gratuitas de este mes, o fueron demasiadas seguidas.');
    if (!r.ok) throw bad('servicio', `Tavily respondió con el error ${r.status}.`);
    return r.json();
  }
  /** Comprueba la clave, sin gastar búsquedas, y solo entonces la guarda cifrada. */
  async setKey(raw) {
    const key = String(raw || '').trim();
    if (!/^[\x21-\x7e]{16,300}$/.test(key)) throw Object.assign(new Error('Eso no parece una clave de Tavily.'), { kind: 'clave' });
    await this.call('/usage', null, key);
    fs.writeFileSync(this.file, this.crypto.encrypt(key)); this.key = key; this.error = null;
  }
  clearKey() { fs.rmSync(this.file, { force: true }); this.key = ''; this.error = null; }
  /** [{ title, site, url, text }] con el texto de las páginas, no solo el fragmento. Una segunda consulta amplía la búsqueda. */
  async find(...queries) {
    try {
      const all = await Promise.allSettled(queries.filter(Boolean).slice(0, 2).map((q) => this.call('/search', { query: String(q).slice(0, 380), max_results: 5, search_depth: 'basic', include_raw_content: 'text' })));
      const ok = all.filter((r) => r.status === 'fulfilled').flatMap((r) => r.value.results || []); if (!ok.length && all[0]?.reason) throw all[0].reason; this.error = null;
      const una = (t) => String(t || '').replace(/\s+/g, ' ').trim();
      return ok.filter((x, i) => ok.findIndex((y) => y.url === x.url) === i).map((x) => ({ title: String(x.title || '').slice(0, 200), site: host(x.url), url: String(x.url || ''), text: (una(x.content).slice(0, 1600) + (x.raw_content ? `\n(Página) ${una(x.raw_content).slice(0, 4000)}` : '')).trim() })).filter((x) => x.text && x.site);
    } catch (e) { if (e.kind === 'clave') this.error = e.message; throw e; }
  }
}
const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
module.exports = { Search };
