'use strict';
// Conversación en línea con Gemini. Envía texto y, si el usuario pregunta por su pantalla, una imagen; si algo falla, quien llama usa el modelo local.
const fs = require('fs');
const { agent, reader, attached, viewer, inEnglish, como, EDITOR } = require('../workers/persona');
const { DECLARATIONS } = require('./skills');
const { PROMPT } = require('./piloto'), { PEDIDO } = require('./informe'), { PROMPT: PAGINA } = require('./pagina'), { PROMPT: NAVEGA } = require('./tareas');

const MODEL = 'gemini-3.5-flash-lite';
// En orden: si uno está saturado, sin cupo o retirado, se prueba el siguiente. El último no admite "minimal".
const MODELS = [MODEL, 'gemini-3.1-flash-lite', 'gemini-4-hydrogen'];
/** Más capaces pero lentos y con 20 consultas al día (medido con dev/banco-piloto): solo cuando el piloto se atasca. */
const LISTOS = ['gemini-helium', ...MODELS];
/** Consultas por minuto que da gratis Google a cada modelo, menos una. Se reparten antes de chocar con el tope. */
const CUPO = (m) => (/flash-lite/.test(m) ? 14 : 4);
const IDLE_MS = 10 * 60000, KEEP = 12; // turnos recordados

/** "Enseguida bajo el brillo" sin llamar a la herramienta: anuncia algo que no va a pasar. */
const PROMISE = /\b(?:enseguida|de inmediato|inmediatamente|ahora mismo|procedo|perm[ií]tame|right away|at once|immediately|i(?:'|’)ll|i will|let me|allow me)\b/i, TELLING = /\b(?:cuento|explico|digo|cuente|explique|diga|decirle|contarle|explicarle|tell|explain|say)\b/i;

/** Muestras de 16 kHz → WAV en base64, para que el modelo oiga la frase. */
function wav(chunks) {
  const n = chunks.reduce((a, c) => a + c.length, 0), b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(16000, 24); b.writeUInt32LE(32000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  let o = 44; for (const c of chunks) for (const v of c) { b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), o); o += 2; }
  return b.toString('base64');
}
class OnlineError extends Error { constructor(kind, msg) { super(msg); this.kind = kind; } }
const SISTEMA = (kind, honor, facts, lang, paleta) => como({ ask: () => agent(honor, facts), read: () => reader(honor), attached: () => attached(honor), screen: () => viewer(honor), task: () => EDITOR, web: () => PAGINA, piloto: () => PROMPT, navega: () => NAVEGA, informe: () => PEDIDO(new Date().toLocaleDateString('es-CO', { dateStyle: 'full' })) }[kind]() + (lang === 'en' ? inEnglish(honor) : ''), paleta);
/** Esquema de Gemini (STRING, OBJECT…) al de JSON Schema que usan los proveedores compatibles con OpenAI. */
const esquema = (s) => (Array.isArray(s) ? s.map(esquema) : s && typeof s === 'object' ? Object.fromEntries(Object.entries(s).map(([k, v]) => [k, k === 'type' && typeof v === 'string' ? v.toLowerCase() : esquema(v)])) : s);
const idDe = (c) => c.id || 'call_' + c.name;
/** Un turno guardado (formato Gemini) en mensajes de OpenAI: así el hilo sigue al cambiar de proveedor. */
function aOpenAI(m) {
  const calls = m.parts.filter((p) => p.functionCall).map((p) => p.functionCall), back = m.parts.filter((p) => p.functionResponse).map((p) => p.functionResponse);
  if (calls.length) return [{ role: 'assistant', content: null, tool_calls: calls.map((c) => ({ id: idDe(c), type: 'function', function: { name: c.name, arguments: JSON.stringify(c.args || {}) } })) }];
  if (back.length) return back.map((b) => ({ role: 'tool', tool_call_id: idDe(b), content: JSON.stringify(b.response) }));
  return [{ role: m.role === 'model' ? 'assistant' : 'user', content: m.parts.map((p) => p.text || '').join('') }];
}

/** Si el primero no empieza en ms, un segundo modelo sale a competir y vale el que responda antes. */
async function carrera(post, [a, b], signal, ms) {
  const c = [new AbortController(), new AbortController()], va = (m, i) => post(m, AbortSignal.any([signal, c[i].signal])).then((r) => ({ r, model: m })), pa = va(a, 0);
  const pronto = await Promise.race([pa, new Promise((ok) => setTimeout(ok, ms))]); if (pronto) return pronto;
  const bueno = (p) => p.then((x) => (x.r.ok ? x : Promise.reject(x))), pb = va(b, 1);
  try { const g = await Promise.any([bueno(pa), bueno(pb)]); c[g.model === a ? 1 : 0].abort(); return g; } catch { return pa; }
}
const libre = (a) => !a.error && !(a.hasta > Date.now());
class Online {
  /** crypto: { encrypt(texto) → Buffer, decrypt(Buffer) → texto } */
  constructor({ file, crypto, log = () => {}, base = 'https://generativelanguage.googleapis.com', firstMs = 7000, stallMs = 6000, isOnline = () => true }) {
    Object.assign(this, { file, crypto, log, base, firstMs, stallMs, isOnline });
    this.history = []; this.last = 0; this.busy = {}; this.usos = {}; this.pausedUntil = 0; this.error = null; this.ctl = null; this.key = ''; this.alt = null; this.apoyos = []; this.tools = () => DECLARATIONS;
    try { this.key = crypto.decrypt(fs.readFileSync(file)); } catch { /* sin clave guardada, o de otro usuario de Windows */ }
  }
  get hasKey() { return !!this.key; }
  /** Otro proveedor compatible con OpenAI: { url, modelo, clave }; null vuelve a Gemini. */
  setAlt(alt) { this.abort(); this.alt = alt?.url && alt?.modelo ? alt : null; this.error = null; this.pausedUntil = 0; }
  get quien() { return this.alt ? 'El proveedor' : 'Google'; }
  /** Agentes de apoyo (ver apoyos.js): entran cuando el principal falla; las páginas web las escriben primero ellos. */
  setApoyos(l) { this.apoyos = l; }
  /** Consultas a ese modelo en el último minuto. */
  uso(m) { return (this.usos[m] = (this.usos[m] || []).filter((t) => t > Date.now() - 60000)).length; }
  get listo() { return (this.alt || this.hasKey) && !this.error && Date.now() >= this.pausedUntil; }
  available() { return (this.listo || this.apoyos.some((a) => libre(a))) && this.isOnline(); }
  /** Comprueba la clave con Google y solo entonces la guarda cifrada. */
  async setKey(raw) {
    const key = String(raw || '').trim();
    if (!/^[\x21-\x7e]{20,300}$/.test(key)) throw new OnlineError('clave', 'Eso no parece una clave de Google.');
    let r;
    try { r = await fetch(`${this.base}/v1beta/models/${MODEL}`, { headers: { 'x-goog-api-key': key }, signal: AbortSignal.timeout(10000) }); } catch { throw new OnlineError('red', 'No pude conectar con Google. Revise su conexión.'); }
    if (!r.ok) throw this.failure(r.status, await r.json().catch(() => null));
    fs.writeFileSync(this.file, this.crypto.encrypt(key));
    this.key = key; this.error = null; this.pausedUntil = 0;
  }
  clearKey() { this.abort(); fs.rmSync(this.file, { force: true }); this.key = ''; this.error = null; this.reset(); }
  reset() { this.history = []; }
  abort() { this.ctl?.abort(); }
  /** aparte: la señal de una tarea en segundo plano, que ni se corta al hablar ni deja en pausa la conversación si falla. */
  control(aparte) { const c = new AbortController(); if (!aparte) return (this.ctl = c); c.aparte = true; if (aparte.aborted) c.abort(); else aparte.addEventListener('abort', () => c.abort(), { once: true }); return c; }
  /** Lo que se le recuerda: el hilo completo al conversar y, al responder con fuentes, solo lo que se dijeron. */
  hilo(kind) {
    if (kind === 'ask') return this.history.flat();
    if (!['read', 'screen'].includes(kind) || Date.now() - this.last > IDLE_MS) return [];
    return this.history.slice(-4).map((t) => [t[0], t.at(-1)]).flat();
  }
  /** Anota un turno respondido por el modelo local, para no perder el hilo al volver a estar en línea. */
  note(user, model) {
    if (Date.now() - this.last > IDLE_MS) this.reset();
    this.last = Date.now();
    this.history = [...this.history, [{ role: 'user', parts: [{ text: user }] }, { role: 'model', parts: [{ text: model }] }]].slice(-KEEP);
  }
  /** Anota un turno con herramientas: el modelo debe ver qué llamó (con su firma) y qué pasó. */
  noteCalls(user, parts, result) {
    this.last = Date.now();
    const back = parts.filter((p) => p.functionCall).map(({ functionCall: c }) => ({ functionResponse: { ...(c.id ? { id: c.id } : {}), name: c.name, response: { result } } }));
    this.history = [...this.history, [{ role: 'user', parts: [{ text: user }] }, { role: 'model', parts }, { role: 'user', parts: back }, { role: 'model', parts: [{ text: result }] }]].slice(-KEEP);
  }
  failure(status, body, quien = 'Google') {
    const e = body?.error, reason = e?.details?.map((d) => d.reason).find(Boolean) || e?.status || '';
    if (status === 401 || status === 403 || /API_KEY/.test(reason)) return new OnlineError('clave', `${quien} rechazó la clave.`);
    if (status === 429) return Object.assign(new OnlineError('limite', `Se alcanzó el límite de uso de ${quien === 'Google' ? 'Google' : 'su proveedor'}.`), { espera: 1000 + 1000 * (parseFloat(e?.details?.find?.((d) => d.retryDelay)?.retryDelay) || 59) }); // Google dice cuánto falta
    if (status === 404) return new OnlineError('modelo', quien === 'Google' ? 'Google ya no ofrece este modelo.' : 'El proveedor no reconoce ese modelo o esa dirección.');
    return new OnlineError('servicio', `${quien} respondió con el error ${status}.`);
  }
  /** Va al proveedor propio salvo que haya archivos que no son imágenes y Gemini sí pueda leerlos. */
  async generate(kind, text, o = {}) {
    const docs = [o.file].flat().some((x) => x && !/^image\//.test(x.mime));
    const principal = () => (this.alt && !(docs && this.hasKey) ? this.openai(kind, text, o) : this.gemini(kind, text, o));
    const turnos = o.image || o.file ? [] : this.apoyos.filter((a) => a.para.includes(kind) && libre(a)).map((apoyo) => () => this.openai(kind, text, { ...o, facts: '', apoyo })); // ni pantallas, ni archivos, ni lo que recuerda del usuario
    if (!turnos.length) return principal();
    if (this.listo) turnos[kind === 'web' ? 'push' : 'unshift'](principal);
    for (const [i, turno] of turnos.entries()) try { return await turno(); } catch (e) {
      if (i === turnos.length - 1 || (kind === 'ask' && e.dicho)) throw e; // lo ya dicho en voz alta no se repite
      this.log('en línea: sigue otro agente');
    }
  }
  /** Devuelve { text, calls, parts } o lanza OnlineError. Si se interrumpe, { text, aborted: true }. */
  async gemini(kind, text, { max = 260, honor = '', paleta = '', audio = '', image = null, file = null, note = '', facts = '', lang = 'es', force = false, dificil = false, aparte = null, calma = ['informe', 'web'].includes(kind), onChunk = () => {} } = {}) { // calma: textos muy largos, que tardan más en empezar
    if (kind === 'ask' && Date.now() - this.last > IDLE_MS) this.reset();
    const ctl = this.control(aparte), t0 = Date.now(), rapido = kind === 'piloto' || kind === 'navega';
    let timer, late = false, full = '', held = '', first = 0, usado = '';
    const watch = (ms) => { clearTimeout(timer); timer = setTimeout(() => { late = true; ctl.abort(); }, ms); };
    const todos = dificil ? LISTOS : MODELS, ready = todos.filter((m) => !(this.busy[m] > Date.now())), hay = ready.length ? ready : todos, list = [...hay.filter((m) => this.uso(m) < CUPO(m)), ...hay.filter((m) => this.uso(m) >= CUPO(m))];
    const post = (model, signal) => (this.uso(model), this.usos[model].push(Date.now()), fetch)(`${this.base}/v1beta/models/${model}:streamGenerateContent?alt=sse`, {
        method: 'POST', signal,
        headers: { 'content-type': 'application/json', 'x-goog-api-key': this.key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SISTEMA(kind, honor, facts, lang, paleta) }] },
          contents: [...this.hilo(kind), { role: 'user', parts: [...[image].flat().filter(Boolean).map((data) => ({ inlineData: { mimeType: 'image/jpeg', data } })), ...[file].flat().filter(Boolean).map((x) => ({ inlineData: { mimeType: x.mime, data: x.data } })), ...(audio ? [{ inlineData: { mimeType: 'audio/wav', data: audio } }] : []), { text }] }],
          ...(kind === 'ask' ? { tools: [{ functionDeclarations: this.tools() }], ...(force ? { toolConfig: { functionCallingConfig: { mode: 'ANY' } } } : {}) } : {}),
          generationConfig: { maxOutputTokens: max * 2 + 300, thinkingConfig: { thinkingLevel: image || rapido || kind === 'web' || model === MODELS[2] ? 'low' : 'minimal' } },
        }),
      });
    try {
      let r, hung = 0;
      for (const [i, model] of list.entries()) {
        const limit = this.firstMs * (file || calma ? 6 : image || kind === 'read' || kind === 'attached' || rapido ? 3 : 1), slow = new AbortController(), last = i === list.length - 1;
        clearTimeout(timer);
        const tm = setTimeout(() => slow.abort(), last && !hung ? limit : limit * 0.6); // colgado: no se espera más a este modelo
        let e;
        try {
          const cual = AbortSignal.any([ctl.signal, slow.signal]), g = (rapido || (kind === 'ask' && !audio)) && !last && !dificil && this.uso(list[i + 1]) < CUPO(list[i + 1]) / 2 ? await carrera(post, [model, list[i + 1]], cual, rapido ? 1800 : 2000) : { r: await post(model, cual), model }; r = g.r;
          if (r.ok) { usado = g.model; watch(limit); break; }
          e = this.failure(r.status, await r.json().catch(() => null));
        } catch (err) {
          if (!slow.signal.aborted || ctl.signal.aborted) throw err;
          e = new OnlineError('red', 'Google tardó demasiado.');
        } finally { clearTimeout(tm); }
        if (e.kind === 'clave') throw e;
        this.busy[model] = Date.now() + (e.espera || 60000);
        if (last || (e.kind === 'red' && ++hung > 1)) throw e; // dos colgados: no hacer esperar más
        this.log(`en línea: ${model} no disponible (${e.message}); se prueba otro`);
      }
      const dec = new TextDecoder(); let buf = '', stop = ''; const calls = [], parts = [];
      for await (const part of r.body) {
        watch(this.stallMs * (calma ? 3 : 1));
        buf += dec.decode(part, { stream: true }).replace(/\r/g, '');
        for (let i; (i = buf.indexOf('\n\n')) >= 0;) {
          const data = buf.slice(0, i).split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5)).join('');
          buf = buf.slice(i + 2);
          if (!data.trim()) continue;
          const j = JSON.parse(data);
          if (j.error) throw this.failure(j.error.code, j);
          const c = j.candidates?.[0];
          stop = c?.finishReason || j.promptFeedback?.blockReason || stop;
          for (const p of c?.content?.parts || []) if (p.functionCall) { calls.push(p.functionCall); parts.push(p); first ||= Date.now() - t0; }
          const s = (c?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || '').join('');
          if (s) { first ||= Date.now() - t0; full += s; held += s; if (kind !== 'ask' || (held.length > 60 && !PROMISE.test(full.slice(0, 60)))) { onChunk(held); held = ''; } }
        }
      }
      clearTimeout(timer);
      return await this.cierre(kind, text, { max, honor, paleta, audio, facts, lang, note, force, onChunk }, { full, held, calls, parts, stop, first, t0, usado });
    } catch (e) {
      // Google aceptó y falló a mitad de respuesta: si aún no se ha dicho nada, se prueba otro modelo.
      if ((['servicio', 'limite', 'vacio'].includes(e.kind) || !(e instanceof OnlineError)) && usado && full === held && !ctl.signal.aborted) {
        this.busy[usado] = Date.now() + (e.espera || 60000);
        if (todos.some((m) => !(this.busy[m] > Date.now()))) { this.log(`en línea: ${usado} falló a mitad (${e.message}); se prueba otro`); return await this.gemini(...arguments); }
      }
      return this.falla(e, ctl, late, full, null, full !== held);
    } finally { clearTimeout(timer); if (this.ctl === ctl) this.ctl = null; }
  }
  /** Lo común al terminar: nunca un texto a medias, exige la herramienta si la prometió sin usarla, anota el hilo. */
  async cierre(kind, text, o, { full, held, calls, parts, stop, first, t0, usado }) {
    if (!full.trim() && !calls.length) throw new OnlineError('vacio', `Sin respuesta (${stop || 'vacía'}).`);
    if (!stop) throw new OnlineError('red', 'La conexión se cortó.');
    if (['task', 'piloto', 'navega', 'informe'].includes(kind) && stop !== 'STOP') throw new OnlineError('vacio', `Texto incompleto (${stop}).`); // nunca pegar un texto a medias
    if (kind === 'ask' && !calls.length && !o.force && held && full.length < 200 && PROMISE.test(full) && !TELLING.test(full)) {
      this.log('en línea: anunció una acción sin hacerla; se le exige');
      return await this.generate(kind, text, { max: o.max, honor: o.honor, paleta: o.paleta, audio: o.audio, facts: o.facts, lang: o.lang, note: o.note, onChunk: o.onChunk, force: true });
    }
    if (held) o.onChunk(held);
    if (kind === 'ask' && !calls.length) this.note(o.note || text, full);
    if ((kind === 'read' || kind === 'attached') && o.note) this.note(o.note, full);
    if (kind === 'screen') this.note(`(Sobre la pantalla) ${text}`, full);
    if (['read', 'attached', 'screen'].includes(kind) && this.history.length) this.history.at(-1).privado = true;
    this.log(`en línea (${usado}): ${first} ms hasta el primer texto, ${Date.now() - t0} ms en total`);
    return { text: full, calls, parts, stop };
  }
  falla(e, ctl, late, full, apoyo, dicho = !!full) {
    if (ctl.signal.aborted && !late) return { text: full, aborted: true };
    const err = e instanceof OnlineError ? e : new OnlineError('red', late ? `${this.quien} tardó demasiado.` : `Sin conexión con ${this.alt ? 'su proveedor' : 'Google'}.`); err.parcial = full; err.dicho = dicho;
    if (apoyo) {
      if (err.kind === 'clave' || err.kind === 'modelo') apoyo.error = err.message; else if (err.kind !== 'vacio') apoyo.hasta = Date.now() + 60000; // sus límites suelen ser por minuto
      this.log(`en línea: ${apoyo.nombre}: ${err.message}`); throw err;
    }
    if (err.kind === 'clave' || err.kind === 'modelo') this.error = err.message;
    else if (err.kind !== 'vacio' && !ctl.aparte) this.pausedUntil = Date.now() + (err.kind === 'limite' ? Math.min(err.espera || 60000, 5 * 60000) : 30000);
    this.log(`en línea: ${err.message} Sigue el modelo local.`);
    throw err;
  }
  /** Lo mismo con un proveedor compatible con OpenAI (OpenAI, Groq, DeepSeek, OpenRouter, Ollama, Claude…). */
  async openai(kind, text, { max = 260, honor = '', paleta = '', image = null, file = null, note = '', facts = '', lang = 'es', force = false, apoyo = null, aparte = null, onChunk = () => {} } = {}) {
    if (kind === 'ask' && Date.now() - this.last > IDLE_MS) this.reset();
    const ctl = this.control(aparte), t0 = Date.now(), a = apoyo || this.alt;
    let timer, late = false, full = '', held = '', first = 0; let usado = 'su proveedor';
    const watch = (ms) => { clearTimeout(timer); timer = setTimeout(() => { late = true; ctl.abort(); }, ms); };
    try {
      const files = [file].flat().filter(Boolean);
      if (files.some((x) => !/^image\//.test(x.mime))) throw new OnlineError('vacio', 'Su proveedor no lee ese tipo de archivo; con la clave de Google sí.');
      const imgs = [...[image].flat().filter(Boolean).map((d) => 'data:image/jpeg;base64,' + d), ...files.map((x) => `data:${x.mime};base64,${x.data}`)];
      const user = imgs.length ? [...imgs.map((url) => ({ type: 'image_url', image_url: { url } })), { type: 'text', text }] : text;
      const tools = this.tools().map((d) => ({ type: 'function', function: { name: d.name, description: d.description, parameters: esquema(d.parameters || { type: 'OBJECT', properties: {} }) } }));
      watch(this.firstMs * (imgs.length || kind !== 'ask' ? 6 : 3)); // modelos propios o locales suelen tardar más en empezar
      const r = await fetch(a.url.replace(/\/+$/, '') + '/chat/completions', {
        method: 'POST', signal: ctl.signal,
        headers: { 'content-type': 'application/json', ...(a.clave ? { authorization: 'Bearer ' + a.clave } : {}) },
        body: JSON.stringify({
          ...(apoyo ? { model: a.modelos[0], ...(a.modelos[1] ? { models: a.modelos } : {}), ...a.extra } : { model: a.modelo }), stream: true, max_tokens: max * 2 + 300 + (a.aire || 0),
          messages: [{ role: 'system', content: SISTEMA(kind, honor, facts, lang, paleta) }, ...(apoyo ? (kind === 'ask' ? this.history.filter((t) => t.length === 2 && !t.privado).flat() : []) : this.hilo(kind)).flatMap(aOpenAI), { role: 'user', content: user }],
          ...(kind === 'ask' ? { tools, ...(force ? { tool_choice: 'required' } : {}) } : {}),
        }),
      });
      if (!r.ok) throw this.failure(r.status, await r.json().catch(() => null), 'El proveedor');
      const dec = new TextDecoder(), acc = []; let buf = '', stop = '';
      for await (const part of r.body) {
        watch(this.stallMs * (apoyo ? 4 : 2));
        buf += dec.decode(part, { stream: true }).replace(/\r/g, '');
        for (let i; (i = buf.indexOf('\n')) >= 0;) {
          const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
          if (!line.startsWith('data:')) continue;
          const data = line.slice(5).trim();
          if (data === '[DONE]') { stop ||= 'STOP'; continue; }
          const j = JSON.parse(data);
          if (j.error) throw this.failure(+j.error.code || 500, j, 'El proveedor');
          if (apoyo && j.model) usado = `${a.nombre}, ${j.model}`;
          const ch = j.choices?.[0]; if (!ch) continue;
          if (ch.finish_reason) stop = ch.finish_reason === 'length' ? 'MAX_TOKENS' : 'STOP';
          for (const tc of ch.delta?.tool_calls || []) { const c = acc[tc.index ?? 0] ||= { id: '', name: '', args: '' }; first ||= Date.now() - t0; c.id ||= tc.id || ''; c.name += tc.function?.name || ''; c.args += tc.function?.arguments || ''; }
          const s = ch.delta?.content || '';
          if (s) { first ||= Date.now() - t0; full += s; held += s; if (kind !== 'ask' || (held.length > 60 && !PROMISE.test(full.slice(0, 60)))) { onChunk(held); held = ''; } }
        }
      }
      const args = (s) => { try { return JSON.parse(s || '{}'); } catch { return {}; } };
      const calls = acc.filter((c) => c?.name).map((c) => ({ name: c.name, args: args(c.args), id: c.id || 'call_' + c.name }));
      clearTimeout(timer);
      return await this.cierre(kind, text, { max, honor, paleta, facts, lang, note, force, onChunk }, { full, held, calls, parts: calls.map((c) => ({ functionCall: c })), stop, first, t0, usado });
    } catch (e) { return this.falla(e, ctl, late, full, apoyo); } finally { clearTimeout(timer); if (this.ctl === ctl) this.ctl = null; }
  }
  /** Prueba un proveedor antes de usarlo: una respuesta corta. */
  async pruebaAlt(alt) {
    let r;
    try {
      r = await fetch(alt.url.replace(/\/+$/, '') + '/chat/completions', { method: 'POST', signal: AbortSignal.timeout(20000), headers: { 'content-type': 'application/json', ...(alt.clave ? { authorization: 'Bearer ' + alt.clave } : {}) },
        body: JSON.stringify({ model: alt.modelo, max_tokens: 20, messages: [{ role: 'user', content: 'Responde solo: listo' }] }) });
    } catch { throw new OnlineError('red', 'No pude conectar con esa dirección.'); }
    if (!r.ok) throw this.failure(r.status, await r.json().catch(() => null), 'El proveedor');
  }
}
module.exports = { wav, Online, OnlineError, MODEL };
