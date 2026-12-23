'use strict';
// Texto a voz local: Piper (muy rápida) y Supertonic 3 (más natural).
const path = require('path');
const fs = require('fs');
const sherpa = require('sherpa-onnx-node');
const port = process.parentPort;
const send = (m) => port.postMessage(m);
const M = path.join(__dirname, '..', '..', 'models');

// Voces en inglés: más pausadas. El motor recorta por defecto las pausas al 20 % (silenceScale 0,2).
const CALM = { speed: 0.88, silenceScale: 1.25, noiseScale: 0.667, noiseScaleW: 0.85 }, calm = (voice) => /-en$/.test(voice);
const engines = new Map(), cache = new Map();
let gen = 0, chain = Promise.resolve();

async function engine(voice) {
  const [kind, name] = voice.split(':');
  const key = kind === 'super' ? 'super' : voice;
  if (engines.has(key)) { const e = engines.get(key); engines.delete(key); engines.set(key, e); return e; }
  let model;
  if (kind === 'super') {
    const d = path.join(M, 'sherpa-onnx-supertonic-3-tts-int8-2026-05-11');
    model = { supertonic: { durationPredictor: path.join(d, 'duration_predictor.int8.onnx'), textEncoder: path.join(d, 'text_encoder.int8.onnx'), vectorEstimator: path.join(d, 'vector_estimator.int8.onnx'), vocoder: path.join(d, 'vocoder.int8.onnx'), ttsJson: path.join(d, 'tts.json'), unicodeIndexer: path.join(d, 'unicode_indexer.bin'), voiceStyle: path.join(d, 'voice.bin') }, numThreads: 4, provider: 'cpu' };
  } else {
    const d = path.join(M, 'vits-piper-' + name);
    if (!/^[\w-]+$/.test(name) || !fs.existsSync(d)) throw new Error('Voz no instalada: ' + name);
    model = { vits: { model: path.join(d, name + '.onnx'), tokens: path.join(d, 'tokens.txt'), dataDir: path.join(M, 'vits-piper-es_ES-miro-high', 'espeak-ng-data'), noiseScale: calm(name) ? CALM.noiseScale : 0.6, noiseScaleW: calm(name) ? CALM.noiseScaleW : 0.7, lengthScale: 1 }, numThreads: /-high-en$/.test(name) ? 4 : 2, provider: 'cpu' };
  }
  const tts = await sherpa.OfflineTts.createAsync({ model, maxNumSentences: 1 });
  engines.set(key, tts);
  if (engines.size > 2) engines.delete(engines.keys().next().value); // dos como mucho: el modo inglés usa también la española
  return tts;
}
/** Cada voz viene grabada a un volumen distinto: lleva la frase a LEVEL, sin contar las pausas ni pasar de PEAK. */
const LEVEL = 0.16, PEAK = 0.97;
function even(s, rate) {
  const w = Math.round(rate / 50); let peak = 0, e = 0, n = 0;
  for (const x of s) peak = Math.max(peak, Math.abs(x));
  if (peak < 0.001) return; // silencio: no amplificar ruido
  for (let i = 0; i + w <= s.length; i += w) { let k = 0; for (let j = i; j < i + w; j++) k += s[j] ** 2; if (Math.sqrt(k / w) > peak * 0.05) { e += k; n += w; } }
  const g = Math.min(n ? LEVEL / Math.sqrt(e / n) : 1, PEAK / peak);
  for (let i = 0; i < s.length; i++) s[i] *= g;
}
async function synth(text, voice, speed) {
  const k = `${voice}|${speed}|${text}`;
  if (cache.has(k)) { const v = cache.get(k); cache.delete(k); cache.set(k, v); return v; }
  const tts = await engine(voice);
  const [kind, id] = voice.split(':');
  const req = { text, sid: 0, speed, enableExternalBuffer: false };
  if (kind === 'super') { req.sid = +id; req.generationConfig = { sid: +id, speed, numSteps: 4, extra: { lang: 'es' } }; }
  if (calm(voice)) req.generationConfig = { sid: 0, speed: req.speed = speed * CALM.speed, silenceScale: CALM.silenceScale };
  const a = await tts.generateAsync(req), rest = calm(voice) ? Math.round(a.sampleRate * (/[,;:]$/.test(text) ? 0.1 : 0.32)) : 0; // respiro tras la frase
  const samples = new Float32Array(a.samples.length + rest); samples.set(a.samples); even(samples, a.sampleRate);
  const out = { samples, sampleRate: a.sampleRate };
  if (text.length < 80) { cache.set(k, out); if (cache.size > 60) cache.delete(cache.keys().next().value); }
  return out;
}
port.on('message', ({ data: m }) => {
  if (m.t === 'cancel') { gen++; return; }
  if (m.t !== 'say' && m.t !== 'warm') return;
  const g = gen;
  chain = chain.then(async () => {
    if (g !== gen && m.t === 'say') return;
    try {
      const a = await synth(m.text, m.voice, m.speed);
      if (m.t === 'say' && g === gen) send({ t: 'pcm', id: m.id, n: m.n, ...a });
      if (m.t === 'warm' && m.first) send({ t: 'ready' });
    } catch (e) { send({ t: m.t === 'warm' ? 'fatal' : 'error', id: m.id, n: m.n, msg: e.message }); }
  });
});
send({ t: 'up' });
