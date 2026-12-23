'use strict';
const clip = require('./clip');
const w = require('./win32');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Inserta texto en la app con el foco. Todo pasa por una cola para respetar el orden.
let chain = Promise.resolve();
const enqueue = (fn) => (chain = chain.then(fn, fn));

async function waitModifiers() {
  // Con Ctrl/Alt pulsados las letras serían atajos: se espera a que se suelten.
  for (let i = 0; i < 1500; i++) {
    if (![w.VK.SHIFT, w.VK.CONTROL, w.VK.MENU, w.VK.LWIN].some(w.isDown)) return;
    await sleep(10);
  }
  throw new Error('Suelta las teclas para poder escribir');
}

const insert = (text, method = 'teclear') => enqueue(async () => {
  if (!text) return;
  await waitModifiers();
  if (method === 'pegar') {
    const saved = await clip.save();
    await clip.writeText(text, true);
    await sleep(40);
    const ok = w.combo(w.VK.CONTROL, w.VK.V);
    await sleep(350);
    await clip.restore(saved);
    if (!ok) throw new Error('Windows bloqueó la escritura en esa ventana');
    return;
  }
  const ev = w.charEvents(text);
  for (let i = 0; i < ev.length; i += 32) {
    if (!w.sendKeys(ev.slice(i, i + 32))) throw new Error('Windows bloqueó la escritura en esa ventana');
    await sleep(6);
  }
});

const backspace = (n) => enqueue(async () => {
  await waitModifiers();
  for (let i = 0; i < n; i += 16) {
    const k = [];
    for (let j = i; j < Math.min(n, i + 16); j++) k.push({ vk: w.VK.BACK }, { vk: w.VK.BACK, up: true });
    w.sendKeys(k);
    await sleep(6);
  }
});

/** Copia la selección de la app activa y devuelve el texto ('' si no hay nada seleccionado). */
const readSelection = () => enqueue(async () => {
  await waitModifiers();
  const saved = await clip.save();
  await clip.clear();
  w.combo(w.VK.CONTROL, w.VK.C);
  let text = '';
  for (let i = 0; i < 25 && !text; i++) { await sleep(30); text = await clip.readText(); }
  await clip.restore(saved);
  return text.trim();
});

module.exports = { insert, backspace, readSelection };
