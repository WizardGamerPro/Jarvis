'use strict';
// God's Eye View (github.com/bilawalsidhu/gods-eye-view), instalado aparte, en la carpeta «gods-eye-view» junto a la de Jarvis: enciende su servidor solo cuando hace falta y le pregunta por su conexión para asistentes (MCP por stdin).
const { spawn } = require('child_process'), path = require('path'), fs = require('fs');
const DIR = path.join(__dirname, '..', '..', '..', '..', 'gods-eye-view'), PUERTO = 4173, URL = `http://127.0.0.1:${PUERTO}`;
const ARRANQUE = 90000; // con el PC ocupado, 30 s no alcanzaban
const pausa = (ms) => new Promise((ok) => { setTimeout(ok, ms); });

class Globo {
  constructor({ dir = DIR, log = () => {}, lanza = spawn, red = fetch, descanso = 10 * 60000 } = {}) { Object.assign(this, { dir, log, lanza, red, descanso }); this.pide = new Map(); this.n = 0; this.ocupado = () => false; }
  get instalado() { return fs.existsSync(path.join(this.dir, 'server', 'mcp', 'stdio.js')) && fs.existsSync(path.join(this.dir, 'dist', 'index.html')); }
  vivo() { return this.red(URL + '/', { signal: AbortSignal.timeout(3000) }).then((r) => r.ok, () => false); }
  /** Listo para preguntar. Se apaga solo tras un rato sin uso: ocupa unos 400 MB. */
  prende() { this.usa(); return this.va ||= this.enciende().catch((e) => { this.apaga(); throw e; }); }
  async enciende() {
    const o = { cwd: this.dir, windowsHide: true }, cae = (p) => () => { if (p === this.web || p === this.mcp) this.apaga(); }, vivo = await this.vivo(); // el cierre tardío de uno viejo no apaga al nuevo
    if (!vivo) { this.web = this.lanza('node', ['node_modules/vite/bin/vite.js', 'preview', '--configLoader', 'native', '--host', '127.0.0.1', '--port', String(PUERTO), '--strictPort'], { ...o, stdio: 'ignore' }); this.web.on('error', cae(this.web)); this.web.on('exit', cae(this.web)); }
    const m = this.mcp = this.lanza('node', ['server/mcp/stdio.js', '--api-base', URL], { ...o, stdio: ['pipe', 'pipe', 'ignore'] }); let b = ''; m.on('error', cae(m)); m.on('exit', cae(m)); m.stdin.on('error', () => {});
    m.stdout.setEncoding('utf8'); m.stdout.on('data', (d) => { b += d; const l = b.split('\n'); b = l.pop(); for (const x of l) try { const r = JSON.parse(x); this.pide.get(r.id)?.(r); } catch { /* no es una respuesta */ } });
    const saluda = this.manda('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'jarvis', version: '1' } }, ARRANQUE), sirve = async () => { for (const t = Date.now(); !vivo && !await this.vivo(); await pausa(150)) if (m !== this.mcp || Date.now() - t > ARRANQUE) throw new Error('el globo no arrancó'); };
    await Promise.all([saluda, sirve()]); // arrancan a la vez
  }
  manda(method, params, ms = 25000) {
    const id = ++this.n; return new Promise((ok, mal) => {
      const fin = (f, v) => { clearTimeout(t); this.pide.delete(id); f(v); }, t = setTimeout(() => fin(mal, new Error('el globo no contestó')), ms);
      this.pide.set(id, (r) => (r.error ? fin(mal, new Error(r.error.message)) : fin(ok, r.result))); this.mcp.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    });
  }
  /** { resumen, datos, url } de una herramienta. */
  async consulta(name, args) {
    await this.prende(); const r = await this.manda('tools/call', { name, arguments: args }), [a, d] = (r.content || []).map((c) => c.text || ''); if (r.isError) throw Object.assign(new Error(a), { clave: /\bkey\b/i.test(a) });
    let o = {}; try { o = JSON.parse(d); } catch { /* sin datos, solo el resumen */ } const url = o.url || o.view?.url; const { view, ...datos } = o; return { resumen: a, datos, url: url?.startsWith(URL + '/') ? url : '' };
  }
  usa() { clearTimeout(this.reloj); this.reloj = setTimeout(() => (this.ocupado() ? this.usa() : this.apaga()), this.descanso); this.reloj.unref?.(); }
  apaga() { clearTimeout(this.reloj); const v = [this.mcp, this.web]; this.va = this.mcp = this.web = null; for (const p of v) p?.kill(); for (const f of [...this.pide.values()]) f({ error: { message: 'el globo se apagó' } }); }
}
module.exports = { Globo, URL };
