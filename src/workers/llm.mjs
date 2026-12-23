// Cerebro local: Gemma 4 E2B con llama.cpp. Sin red.
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { getLlama, LlamaChatSession, Gemma4ChatWrapper } from 'node-llama-cpp';
import shared from './persona.js';
const { persona: base, como, EDITOR } = shared;

const port = process.parentPort;
const send = (m) => port.postMessage(m);
const MODEL = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'models', 'gemma-4-E2B-it-Q4_K_M.gguf');

let chat, task, seqTask, abort = null, honor = 'señor', paleta = 'mark', chain = Promise.resolve(), turns = 0, skip = 0;
const persona = (h) => como(base(h), paleta);
const wrapper = () => new Gemma4ChatWrapper({ reasoning: false });


async function resetChat() {
  chat.setChatHistory([{ type: 'system', text: persona(honor) }]);
  turns = 0;
  await chat.preloadPrompt('');
}
/** Las instrucciones ya procesadas se guardan en disco: cargar tarda segundos en vez de ~20. */
async function warm() {
  const tag = createHash('sha1').update(persona(honor) + fs.statSync(MODEL).size).digest('hex').slice(0, 12);
  const dir = path.join(path.dirname(MODEL), '..', 'data'), file = path.join(dir, `contexto-${tag}.bin`), inUse = file + '.cargando';
  if (fs.existsSync(file)) {
    // Se renombra antes de leer: si el archivo estuviera dañado, el siguiente arranque lo regenera.
    try { fs.renameSync(file, inUse); await chat.sequence.loadStateFromFile(inUse, { acceptRisk: true }); await resetChat(); fs.renameSync(inUse, file); return; } catch { await chat.sequence.clearHistory(); }
  }
  await resetChat();
  try {
    for (const f of fs.readdirSync(dir)) if (/^contexto-.*\.bin/.test(f)) fs.unlinkSync(path.join(dir, f));
    await chat.sequence.saveStateToFile(file);
  } catch { /* sin caché: solo tardará más en cargar */ }
}
async function init() {
  const llama = await getLlama({ gpu: false, build: 'never', logLevel: 'error', progressLogs: false });
  const model = await llama.loadModel({ modelPath: MODEL, gpuLayers: 0 });
  const ctx = await model.createContext({ contextSize: 4096, sequences: 2, batchSize: 128, threads: Math.max(2, Math.min(8, os.cpus().length >> 1)) });
  chat = new LlamaChatSession({ contextSequence: ctx.getSequence(), chatWrapper: wrapper(), systemPrompt: persona(honor) });
  seqTask = ctx.getSequence();
  task = new LlamaChatSession({ contextSequence: seqTask, chatWrapper: wrapper(), systemPrompt: EDITOR });
  await warm();
  send({ t: 'ready' });
}
port.on('message', ({ data: m }) => {
  if (m.t === 'abort') { skip = Math.max(skip, m.id); abort?.abort(); return; }
  if (m.t === 'honor') { if (m.v !== honor || m.paleta !== paleta) { honor = m.v; paleta = m.paleta; if (chat) chain = chain.then(resetChat).catch(() => {}); } return; }
  if (m.t === 'reset') { chain = chain.then(resetChat).catch(() => {}); return; }
  if (m.t !== 'ask' && m.t !== 'task') return;
  chain = chain.then(async () => {
    if (m.id <= skip) return;
    const ctl = new AbortController(); abort = ctl;
    try {
      const s = m.t === 'ask' ? chat : task;
      if (m.t === 'task') s.resetChatHistory(); else if (++turns > 16) await resetChat(); // conversación larga: empezar ligera
      const text = await s.prompt(m.text, {
        signal: ctl.signal, stopOnAbortSignal: true, maxTokens: m.max || 260, temperature: m.t === 'ask' ? 0.7 : 0.3, topP: 0.95, topK: 64,
        repeatPenalty: { penalty: 1.05, lastTokens: 64 },
        onTextChunk: (c) => send({ t: 'chunk', id: m.id, text: c }),
      });
      send({ t: 'end', id: m.id, text, aborted: ctl.signal.aborted });
    } catch (e) { send({ t: 'end', id: m.id, text: '', aborted: ctl.signal.aborted, error: ctl.signal.aborted ? null : e.message }); }
    if (abort === ctl) abort = null;
  });
});
chain = init().catch((e) => { send({ t: 'fatal', msg: e.message }); throw e; });
