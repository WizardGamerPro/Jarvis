'use strict';
// Voz a texto local: detector de voz Silero + NVIDIA Parakeet v3 (sherpa-onnx).
const path = require('path');
const fs = require('fs');
const os = require('os');
const sherpa = require('sherpa-onnx-node');
const intents = require('../main/intents'), { spoken } = require('../main/en');
const { arbitrate, difieren } = require('./vote'), nombres = require('../main/nombres');
const port = process.parentPort;
const send = (m) => port.postMessage(m);
const M = path.join(__dirname, '..', '..', 'models');
const SR = 16000, WIN = 512;

let rec, vad, arbiter = null, inited = false, waiting = [], s = null, chain = Promise.resolve(), pending = 0;

async function init() {
  const d = path.join(M, 'sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8');
  rec = await sherpa.OfflineRecognizer.createAsync({
    featConfig: { sampleRate: SR, featureDim: 80 },
    modelConfig: {
      transducer: { encoder: path.join(d, 'encoder.int8.onnx'), decoder: path.join(d, 'decoder.int8.onnx'), joiner: path.join(d, 'joiner.int8.onnx') },
      tokens: path.join(d, 'tokens.txt'), numThreads: Math.max(2, Math.min(6, os.cpus().length >> 1)), provider: 'cpu', modelType: 'nemo_transducer',
    },
  });
  vad = nuevoVad();
  await decode(new Float32Array(SR)); // calentamiento
  inited = true;
  send({ t: 'ready' });
  for (const m of waiting.splice(0)) handle(m); // lo que se dijo mientras cargaba
  // Árbitro de español: evita que una frase corta se transcriba en otro idioma.
  const f = path.join(M, 'sherpa-onnx-nemo-fast-conformer-transducer-es-1424-int8');
  const threads = Math.max(2, Math.min(6, os.cpus().length >> 1));
  if (fs.existsSync(f)) try { arbiter = await sherpa.OfflineRecognizer.createAsync({
    featConfig: { sampleRate: SR, featureDim: 80 },
    modelConfig: { transducer: { encoder: path.join(f, 'encoder.int8.onnx'), decoder: path.join(f, 'decoder.int8.onnx'), joiner: path.join(f, 'joiner.int8.onnx') }, tokens: path.join(f, 'tokens.txt'), modelType: 'nemo_transducer', numThreads: threads, provider: 'cpu' },
  }); } catch (e) { send({ t: 'error', msg: 'árbitro: ' + e.message }); } // sin él se sigue funcionando
}

/** Transcripción definitiva: si la frase es corta, la revisa el árbitro de español. */
async function transcribe(samples, ses) {
  const main = await decode(samples), foreign = /[^\p{Script=Latin}\p{N}\p{P}\p{S}\s]/u.test(main);
  if (ses.lang === 'ambos' && !foreign && spoken(main) === 'en') { // el árbitro saca español claro solo si de verdad lo era
    if (!arbiter || samples.length > SR * 7 || intents.parse(main)) return main;
    const alt = await decode(samples, arbiter); return spoken(alt) === 'es' ? alt : main;
  }
  if (!['es', 'ambos'].includes(ses.lang) || !arbiter || (samples.length > SR * 7 && !foreign)) return main;
  const agent = ses.mode === 'agente';
  if (agent && intents.parse(main)) return main;
  const alt = await decode(samples, arbiter);
  return agent && intents.parse(alt) ? alt : arbitrate(main, alt);
}
async function decode(samples, rec_ = rec) {
  const rec = rec_, st = rec.createStream();
  st.acceptWaveform({ samples, sampleRate: SR });
  const r = await rec.decodeAsync(st);
  return ((r && r.text) ?? rec.getResult(st).text ?? '').trim();
}
const join = (chunks) => { let n = 0; for (const c of chunks) n += c.length; const o = new Float32Array(n); n = 0; for (const c of chunks) { o.set(c, n); n += c.length; } return o; };

const nuevoVad = () => new sherpa.Vad({ sileroVad: { model: path.join(M, 'silero_vad.onnx'), threshold: 0.45, minSilenceDuration: 0.2, minSpeechDuration: 0.12, windowSize: WIN, maxSpeechDuration: 60 }, sampleRate: SR, numThreads: 1, provider: 'cpu' }, 70);
/** Modo clase: escucha aparte, con su propio detector de voz, para que hablar con Jarvis no la corte. */
let clase = null;
function escucha(m) {
  if (m.on) { clase ||= { mode: 'clase', lang: 'es', silence: 0.9, maxSeg: 20, vad: nuevoVad(), pre: [], seg: null, quiet: 0, rest: new Float32Array(0), seq: 0 }; return; }
  if (clase) finalize(clase); if (!m.ya) clase = null;
  chain = chain.then(() => send({ t: 'clase', fin: true }));
}

function start(m) {
  vad.reset();
  s = { vad, id: m.id, mode: m.mode, lang: m.lang, silence: m.silence, maxSeg: m.maxSeg || 14, pre: [], seg: null, quiet: 0, rest: new Float32Array(0), lastPartial: 0, partialBusy: false, seq: 0, any: false };
}
function finalize(ses) {
  if (!ses.seg) return;
  const samples = join(ses.seg), ya = ses.pronto; ses.seg = null; ses.quiet = 0; ses.pronto = null; if (ya) ya.usa = true;
  const seq = ses.seq++;
  ses.any = true; pending++;
  chain = chain.then(async () => {
    let text = '', duda = false, dudoso = false;
    try { if (!ses.dead) ({ text, duda, dudoso } = ya?.r || await oye(samples, ses)); } catch (e) { send({ t: 'error', msg: e.message }); }
    pending--;
    if (ses.mode === 'clase') { if (text) send({ t: 'clase', text }); } else if (!ses.dead) send({ t: 'final', id: ses.id, seq, text, ...(duda ? { samples, dudoso } : {}) }); // si no es una orden clara, quien interpreta podrá oírla
  });
}
/** duda: no es una orden clara. dudoso: es una orden, pero los dos oídos no coinciden en lo que hay que buscar o abrir. */
async function oye(samples, ses) {
  const text = await transcribe(samples, ses); if (ses.mode !== 'agente' || !text) return { text, duda: false, dudoso: false };
  const acts = intents.parse(text); if (!acts) return { text, duda: true, dudoso: false };
  const libre = acts.some((x) => typeof x.v === 'string' && x.v.length > 3 && intents.norm(text).includes(intents.norm(x.v)) && !nombres.conocido(x.v));
  const dudoso = libre && !!arbiter && ['es', 'ambos'].includes(ses.lang) && samples.length < SR * 7 && difieren(text, await decode(samples, arbiter));
  return { text, duda: dudoso, dudoso };
}
/** Transcribe ya en la pausa final, sin esperar a que se confirme el silencio; si sigue hablando, se descarta. Idea de Freefall (MIT). */
function adelanta(ses) {
  const p = ses.pronto = { r: null }, samples = join(ses.seg);
  chain = chain.then(async () => { if (ses.dead || ses.pronto !== p && !p.usa) return; try { p.r = await oye(samples, ses); } catch { /* se repite al final */ } });
}
function partial(ses) {
  ses.partialBusy = true; ses.lastPartial = Date.now();
  const seq = ses.seq, samples = join(ses.seg);
  chain = chain.then(async () => {
    try {
      if (ses.dead || ses.seq !== seq || pending) return;
      const t0 = Date.now();
      const text = await decode(samples);
      ses.gap = Math.max(700, (Date.now() - t0) * 1.6); // en equipos lentos, menos parciales
      if (!ses.dead && ses.seq === seq && text) send({ t: 'partial', id: ses.id, text });
    } catch { /* un parcial fallido no importa */ } finally { ses.partialBusy = false; }
  });
}
function audio(chunk, s) {
  if (!s) return;
  const { vad } = s, di = (on) => { if (s.mode !== 'clase') send({ t: 'speech', id: s.id, on }); };
  const all = new Float32Array(s.rest.length + chunk.length); all.set(s.rest); all.set(chunk, s.rest.length);
  let i = 0;
  for (; i + WIN <= all.length; i += WIN) {
    const w = all.slice(i, i + WIN);
    vad.acceptWaveform(w);
    const on = vad.isDetected();
    while (!vad.isEmpty()) vad.pop();
    if (!s.seg) {
      s.pre.push(w); if (s.pre.length > 16) s.pre.shift(); // ~0,5 s previos para no cortar la primera sílaba
      if (on) { s.seg = s.pre; s.pre = []; s.quiet = 0; s.lastPartial = Date.now(); di(true); }
      continue;
    }
    s.seg.push(w);
    s.quiet = on ? 0 : s.quiet + WIN / SR; if (on) s.pronto = null; else if (s.mode === 'agente' && !s.pronto && s.quiet >= 0.3) adelanta(s);
    const len = (s.seg.length * WIN) / SR;
    if (s.quiet + 0.2 >= s.silence || (len > s.maxSeg * 0.7 && s.quiet > 0.05) || len > s.maxSeg) { finalize(s); di(false); }
  }
  s.rest = all.slice(i);
  if (s.mode !== 'clase' && s.seg && !s.pronto && !s.partialBusy && !pending && Date.now() - s.lastPartial > (s.gap || 800)) partial(s);
}
function stop() {
  if (!s) return;
  const ses = s; s = null;
  finalize(ses);
  chain = chain.then(() => { if (!ses.dead) send({ t: 'done', id: ses.id }); });
  current = ses;
}
let current = null;
port.on('message', ({ data: m }) => { if (inited) handle(m); else waiting.push(m); });
function handle(m) {
  try {
    if (m.t === 'start') { if (s) s.dead = true; if (current) current.dead = true; start(m); } else if (m.t === 'audio') audio(m.samples, s); else if (m.t === 'clase') escucha(m); else if (m.t === 'audioClase') audio(m.samples, clase);
    else if (m.t === 'stop') stop();
    else if (m.t === 'cancel') { if (s) s.dead = true; if (current) current.dead = true; s = null; }
  } catch (e) { send({ t: 'error', msg: e.message }); }
}
init().catch((e) => { send({ t: 'fatal', msg: e.message }); });
