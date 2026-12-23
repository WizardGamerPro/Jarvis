'use strict';
// Detecta «Jarvis», «Hey Jarvis», «Ok Jarvis» y también «Hey Ultron» y «Ok Ultron» (palabras.txt; «Ultron» solo se confunde con «electrones» u «otro») dentro del PC (sherpa-onnx, el mismo modelo que el celular). No envía audio.
const path = require('path');
const sherpa = require('sherpa-onnx-node');
const port = process.parentPort;
const send = (m) => port.postMessage(m);
const d = path.join(__dirname, '..', '..', 'models', 'kws');

let kws, st;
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
  if (m.t === 'reset') { kws.reset(st); return; }
  if (m.t !== 'audio') return;
  st.acceptWaveform({ samples: m.samples, sampleRate: 16000 });
  while (kws.isReady(st)) kws.decode(st);
  const k = kws.getResult(st).keyword;
  if (k) { kws.reset(st); send({ t: 'oido', k }); }
});
