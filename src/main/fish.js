'use strict';
// Voces en línea de Fish Audio. Solo recibe el texto que Jarvis va a decir; si algo falla, quien llama usa la voz local.
const fs = require('fs');
const RATE = 24000, MODEL = 's2.1-pro-free'; // sin costo; s3-pro-free tardaba 21-27 s por frase y este 1-2 s (dic 27). Medir con: electron dev/fish-real

class Fish {
  /** crypto: { encrypt(texto) → Buffer, decrypt(Buffer) → texto } */
  constructor({ file, crypto, log = () => {}, base = 'https://api.fish.audio', maxMs = 15000, primeroMs = 6000, isOnline = () => true }) {
    Object.assign(this, { file, crypto, log, base, maxMs, primeroMs, isOnline });
    this.colgadas = 0; this.error = null; this.pausedUntil = 0; this.ctl = new AbortController(); this.cache = new Map(); this.key = '';
    try { this.key = crypto.decrypt(fs.readFileSync(file)); } catch { /* sin clave guardada, o de otro usuario de Windows */ }
  }
  get hasKey() { return !!this.key; }
  available() { return this.hasKey && !this.error && Date.now() >= this.pausedUntil && this.isOnline(); }
  failure(status) {
    if (status === 401) return Object.assign(new Error('Fish Audio no reconoce la clave.'), { kind: 'clave' });
    const msg = { 402: 'Fish Audio pide saldo para esta voz.', 403: 'La clave de Fish Audio no tiene permiso para esto.', 404: 'Fish Audio no encuentra esa voz.', 429: 'Se alcanzó el límite de Fish Audio.' }[status];
    return Object.assign(new Error(msg || `Fish Audio respondió con el error ${status}.`), { kind: [402, 403, 404, 429].includes(status) ? 'limite' : 'servicio' });
  }
  async get(url, key = this.key) {
    let r;
    try { r = await fetch(this.base + url, { headers: { authorization: 'Bearer ' + key }, signal: AbortSignal.timeout(10000) }); } catch { throw Object.assign(new Error('No pude conectar con Fish Audio.'), { kind: 'red' }); }
    if (!r.ok) throw this.failure(r.status);
    return r.json();
  }
  /** Voces propias de la cuenta. */
  async mine(key) { return ((await this.get('/model?self=true&page_size=20', key)).items || []).filter((v) => v.type === 'tts' && v.state === 'trained').map((v) => ({ id: v._id, name: v.title })); }
  /** Comprueba la clave y solo entonces la guarda cifrada. Devuelve las voces de la cuenta. */
  async setKey(raw) {
    const key = String(raw || '').trim();
    if (!/^[\x21-\x7e]{16,300}$/.test(key)) throw Object.assign(new Error('Eso no parece una clave de Fish Audio.'), { kind: 'clave' });
    const list = await this.mine(key);
    fs.writeFileSync(this.file, this.crypto.encrypt(key)); this.key = key; this.error = null; this.pausedUntil = 0;
    return list;
  }
  clearKey() { this.abort(); fs.rmSync(this.file, { force: true }); this.key = ''; this.error = null; this.cache.clear(); }
  /** Acepta el identificador o el enlace de la voz. */
  async find(text) {
    const id = /(?<![0-9a-f])[0-9a-f]{32}(?![0-9a-f])/i.exec(String(text || ''))?.[0].toLowerCase();
    if (!id) throw Object.assign(new Error('Pegue el ID o el enlace de una voz de Fish Audio.'), { kind: 'voz' });
    const v = await this.get('/model/' + id);
    if (v.type !== 'tts' || v.state !== 'trained') throw Object.assign(new Error('Esa voz todavía no está lista.'), { kind: 'voz' });
    return { id, name: v.title };
  }
  abort() { this.ctl.abort(); this.ctl = new AbortController(); }
  // shortcut: siempre a velocidad normal, los modelos gratis responden 400 a cualquier otra; pasarla en prosody si algún día se usa uno de pago.
  /** onTrozo(samples): la frase según va llegando, para empezar a hablar sin esperarla entera (0,4 s en vez de 2,4 s en una larga). */
  async synth(text, voice, onTrozo) {
    const k = `${voice}|${text}`, hit = this.cache.get(k);
    if (hit) { this.cache.delete(k); this.cache.set(k, hit); return { ...hit, samples: hit.samples.slice() }; }
    const stop = this.ctl.signal, mudo = new AbortController(), signal = AbortSignal.any([stop, mudo.signal, AbortSignal.timeout(this.maxMs)]), reloj = setTimeout(() => mudo.abort(new DOMException('', 'TimeoutError')), this.primeroMs); // sin primer sonido a tiempo, habla la voz local
    try {
      if (!this.available()) throw new Error('Fish Audio en pausa.');
      const ask = () => fetch(this.base + '/v1/tts', {
        method: 'POST', signal,
        headers: { authorization: 'Bearer ' + this.key, 'content-type': 'application/json', model: MODEL },
        body: JSON.stringify({ text: text.replace(/[[\]<>|]/g, ' '), reference_id: voice, format: 'pcm', sample_rate: RATE, latency: 'balanced' }),
      });
      // Un tropiezo de red, del servicio o de exceso de peticiones se reintenta una vez antes de pasar a la voz local.
      let r = await ask().catch((e) => { if (signal.aborted) throw e; return null; });
      if (!r || r.status === 429 || r.status >= 500) { await new Promise((ok) => setTimeout(ok, Math.min(1000, this.maxMs / 4))); r = await ask(); }
      if (!r.ok) throw this.failure(r.status);
      const aMuestras = (b) => { const s = new Float32Array(b.length >> 1); for (let i = 0; i < s.length; i++) s[i] = b.readInt16LE(i * 2) / 32768; return s; };
      const todo = []; let cola = Buffer.alloc(0), dicho = false;
      for await (const p of r.body) {
        clearTimeout(reloj); todo.push(Buffer.from(p)); if (!onTrozo) continue;
        cola = Buffer.concat([cola, p]); if (cola.length < RATE * (dicho ? 0.6 : 1)) continue; // medio segundo para empezar; luego, de a 0,3 s
        const s = aMuestras(cola); let n = s.length; for (let i = s.length - 1, m = Infinity; i > s.length - RATE / 40; i--) if (Math.abs(s[i]) < m) { m = Math.abs(s[i]); n = i; } // se corta donde casi no hay sonido, para que la unión no se oiga
        cola = cola.subarray(n * 2); dicho = true; onTrozo(s.slice(0, n));
      }
      const b = Buffer.concat(todo), samples = aMuestras(b); this.colgadas = 0;
      if (samples.length < RATE / 20) throw new Error('Fish Audio no devolvió audio.');
      if (dicho) onTrozo(aMuestras(cola), true);
      const out = { samples, sampleRate: RATE };
      if (text.length < 80) { this.cache.set(k, { ...out, samples: samples.slice() }); if (this.cache.size > 60) this.cache.delete(this.cache.keys().next().value); }
      return out;
    } catch (e) {
      if (!stop.aborted) { if (e.kind === 'clave') this.error = e.message; if (e.kind === 'limite' || (e.name === 'TimeoutError' && ++this.colgadas > 1)) this.pausedUntil = Date.now() + 60000; // dos colgadas seguidas: no hacer esperar en cada respuesta
        this.log('voz en línea: ' + (e.name === 'TimeoutError' ? 'tardó demasiado' : e.message) + '; sigue la voz local'); }
      throw e;
    } finally { clearTimeout(reloj); }
  }
}
module.exports = { Fish };
