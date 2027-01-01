'use strict';
// Detecta «Jarvis», «Hey Jarvis», «Ok Jarvis» y también «Hey» u «Ok» con Ultron o Vision (palabras.txt; «Ultron» solo se confunde con «electrones» u «otro») dentro del PC (sherpa-onnx, el mismo modelo que el celular). No envía audio.
const path = require('path');
const sherpa = require('sherpa-onnx-node');
const { Oyente } = require('../main/voz-propia');
const port = process.parentPort;
const send = (m) => port.postMessage(m);
const d = path.join(__dirname, '..', '..', 'models', 'kws');

let kws, st, vad = null, seguido = 0, resto = new Float32Array(0); const oyente = new Oyente(); // oyente: el nombre como lo dice el usuario
const conVad = () => { vad ||= new sherpa.Vad({ sileroVad: { model: path.join(d, '..', 'silero_vad.onnx'), threshold: 0.45, minSilenceDuration: 0.2, minSpeechDuration: 0.12, windowSize: 512, maxSpeechDuration: 60 }, sampleRate: 16000, numThreads: 1, provider: 'cpu' }, 70); };
/** Devuelve el nombre reconocido, si lo hubo. */
function propia(x) {
  const all = new Float32Array(resto.length + x.length); all.set(resto); all.set(x, resto.length); let i = 0, r = null;
  for (; i + 512 <= all.length; i += 512) { const w = all.slice(i, i + 512); vad.acceptWaveform(w); const on = vad.isDetected(); while (!vad.isEmpty()) vad.pop(); seguido = on ? seguido + 1 : 0; if (seguido > 900) { vad.reset(); seguido = 0; } /* 29 s sin pausa son música o televisión: el detector lo acumularía todo */ const e = oyente.entra(w, on); if (e?.t === 'oido') r ||= e; else if (e) send(e); }
  resto = all.slice(i); return r;
}
try {
  kws = new sherpa.KeywordSpotter({
    featConfig: { sampleRate: 16000, featureDim: 80 },
    modelConfig: { transducer: { encoder: path.join(d, 'encoder.onnx'), decoder: path.join(d, 'decoder.onnx'), joiner: path.join(d, 'joiner.onnx') }, tokens: path.join(d, 'tokens.txt'), numThreads: 1, provider: 'cpu', debug: 0 },
    keywordsFile: path.join(__dirname, 'palabras.txt'),
  });
  st = kws.createStream();
  send({ t: 'ready' });
} catch (e) { send({ t: 'fatal', msg: e.message }); }

port.on('message', (e) => {
  const m = e.data;
  if (!kws) return;
  if (m.t === 'propia') { oyente.modelo = m.modelo; if (m.modelo) conVad(); return; }
  if (m.t === 'leccion') { if (m.on) { conVad(); send(oyente.empieza()); } else oyente.leccion = null; return; }
  if (m.t === 'reset') { kws.reset(st); return; }
  if (m.t !== 'audio') return;
  const mio = vad && (oyente.modelo || oyente.leccion) ? propia(m.samples) : null;
  if (oyente.leccion) return;
  if (mio) { kws.reset(st); send(mio); return; }
  st.acceptWaveform({ samples: m.samples, sampleRate: 16000 });
  while (kws.isReady(st)) kws.decode(st);
  const k = kws.getResult(st).keyword;
  if (k) { kws.reset(st); oyente.seg = null; send({ t: 'oido', k }); }
});
