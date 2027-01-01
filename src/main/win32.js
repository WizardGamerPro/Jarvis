'use strict';
// Acceso directo a Win32: estado de teclas, envío de texto y volumen.
const koffi = require('koffi');
const user32 = koffi.load('user32.dll');
const ole32 = koffi.load('ole32.dll');
const energia = koffi.load('kernel32.dll').func('int __stdcall GetSystemPowerStatus(_Out_ uint8_t *estado)');
/** { pct, charging } o null si no hay batería. Al instante: preguntarlo con PowerShell tardaba de 2 a 9 s. */
function bateria() { const b = Buffer.alloc(12); return !energia(b) || b[1] & 128 || b[2] > 100 ? null : { pct: b[2], charging: b[0] === 1 }; }

const GetAsyncKeyState = user32.func('short __stdcall GetAsyncKeyState(int vKey)');
const SendInput = user32.func('uint32 __stdcall SendInput(uint32 n, void *inputs, int size)');

const GetForegroundWindow = user32.func('intptr_t __stdcall GetForegroundWindow()');
const foreground = () => Number(GetForegroundWindow());

const VK = {
  BACK: 8, TAB: 9, RETURN: 0x0d, SHIFT: 0x10, CONTROL: 0x11, MENU: 0x12, ESCAPE: 0x1b, SNAPSHOT: 0x2c,
  LWIN: 0x5b, F4: 0x73, LSHIFT: 0xa0, RSHIFT: 0xa1, LCONTROL: 0xa2, RCONTROL: 0xa3, LMENU: 0xa4, RMENU: 0xa5,
  NEXT: 0xb0, PREV: 0xb1, STOP: 0xb2, PLAY: 0xb3, UP: 0x26, DOWN: 0x28, C: 0x43, D: 0x44, V: 0x56, Z: 0x5a,
};
const EXTENDED = new Set([VK.LWIN, VK.SNAPSHOT, VK.NEXT, VK.PREV, VK.PLAY, VK.STOP, VK.UP, VK.DOWN, VK.RMENU, VK.RCONTROL, 0x21, 0x22, 0x23, 0x24, 0x25, 0x27, 0x2e]);
const isDown = (vk) => (GetAsyncKeyState(vk) & 0x8000) !== 0;

const GetCursorPos = user32.func('int __stdcall GetCursorPos(void *p)'), SetCursorPos = user32.func('int __stdcall SetCursorPos(int x, int y)');
const mouse = {
  pos: () => { const b = Buffer.alloc(8); GetCursorPos(b); return { x: b.readInt32LE(0), y: b.readInt32LE(4) }; },
  move: (x, y) => SetCursorPos(x, y),
  /** Rueda del mouse: positivo sube, negativo baja. */
  wheel: (n) => { const b = Buffer.alloc(SIZE); b.writeInt32LE(n * 120, 16); b.writeUInt32LE(0x800, 20); return SendInput(1, b, SIZE) === 1; },
  click: (twice) => { const l = twice ? [2, 4, 2, 4] : [2, 4], b = Buffer.alloc(SIZE * l.length); l.forEach((f, i) => b.writeUInt32LE(f, i * SIZE + 20)); return SendInput(l.length, b, SIZE) === l.length; },
};

const SIZE = 40; // sizeof(INPUT) en x64
function sendKeys(events) {
  if (!events.length) return true;
  const buf = Buffer.alloc(SIZE * events.length);
  events.forEach((e, i) => {
    const o = i * SIZE;
    buf.writeUInt32LE(1, o);
    buf.writeUInt16LE(e.vk || 0, o + 8);
    buf.writeUInt16LE(e.ch || 0, o + 10);
    let flags = e.up ? 2 : 0;
    if (e.ch) flags |= 4;
    if (EXTENDED.has(e.vk)) flags |= 1;
    buf.writeUInt32LE(flags, o + 12);
  });
  return SendInput(events.length, buf, SIZE) === events.length;
}
/** Pulsa una combinación: combo(VK.CONTROL, VK.C) */
function combo(...vks) {
  return sendKeys([...vks.map((vk) => ({ vk })), ...vks.slice().reverse().map((vk) => ({ vk, up: true }))]);
}
function charEvents(text) {
  const ev = [];
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c === 13) continue;
    if (c === 10) { // Mayús+Intro: salta de línea sin enviar mensajes en los chats
      ev.push({ vk: VK.SHIFT }, { vk: VK.RETURN }, { vk: VK.RETURN, up: true }, { vk: VK.SHIFT, up: true });
    } else ev.push({ ch: c }, { ch: c, up: true });
  }
  return ev;
}

// ---- Volumen maestro (Core Audio) ----
const guid = (s) => {
  const h = s.replace(/-/g, '');
  const b = Buffer.from(h, 'hex');
  b.subarray(0, 4).reverse(); b.subarray(4, 6).reverse(); b.subarray(6, 8).reverse();
  return b;
};
const CoInitializeEx = ole32.func('int __stdcall CoInitializeEx(void *r, uint32 mode)');
const CoCreateInstance = ole32.func('int __stdcall CoCreateInstance(void *clsid, void *outer, uint32 ctx, void *iid, _Out_ void **out)');
const P = {
  release: koffi.proto('uint32 __stdcall ComRelease(void *self)'),
  endpoint: koffi.proto('int __stdcall ComGetEndpoint(void *self, int flow, int role, _Out_ void **out)'),
  activate: koffi.proto('int __stdcall ComActivate(void *self, void *iid, uint32 ctx, void *p, _Out_ void **out)'),
  setF: koffi.proto('int __stdcall ComSetFloat(void *self, float v, void *ctx)'),
  getF: koffi.proto('int __stdcall ComGetFloat(void *self, _Out_ float *v)'),
  setB: koffi.proto('int __stdcall ComSetBool(void *self, int v, void *ctx)'),
  getB: koffi.proto('int __stdcall ComGetBool(void *self, _Out_ int *v)'),
};
function vcall(obj, index, proto, ...args) {
  const vtable = koffi.decode(obj, 'void *');
  const fn = koffi.decode(vtable, index * 8, 'void *');
  return koffi.call(fn, proto, obj, ...args);
}
let comReady = false;
function withVolume(cb) {
  if (!comReady) { CoInitializeEx(null, 2); comReady = true; }
  const objs = [];
  const check = (hr, what) => { if (hr < 0) throw new Error(`${what}: 0x${(hr >>> 0).toString(16)}`); };
  try {
    let out = [null];
    check(CoCreateInstance(guid('BCDE0395-E52F-467C-8E3D-C4579291692E'), null, 23, guid('A95664D2-9614-4F35-A746-DE8DB63617E6'), out), 'enumerador');
    const en = out[0]; objs.push(en);
    out = [null]; check(vcall(en, 4, P.endpoint, 0, 1, out), 'altavoz');
    const dev = out[0]; objs.push(dev);
    out = [null]; check(vcall(dev, 3, P.activate, guid('5CDF2C82-841E-4546-9722-0CF74078229A'), 23, null, out), 'volumen');
    const vol = out[0]; objs.push(vol);
    return cb(vol);
  } finally { for (const o of objs.reverse()) vcall(o, 2, P.release); }
}
const volume = {
  get: () => withVolume((v) => { const f = [0]; vcall(v, 9, P.getF, f); return Math.round(f[0] * 100); }),
  set: (pct) => withVolume((v) => { vcall(v, 7, P.setF, Math.min(100, Math.max(0, pct)) / 100, null); }),
  muted: () => withVolume((v) => { const b = [0]; vcall(v, 15, P.getB, b); return !!b[0]; }),
  mute: (on) => withVolume((v) => { vcall(v, 14, P.setB, on ? 1 : 0, null); }),
};

module.exports = { bateria, VK, foreground, GetAsyncKeyState, isDown, sendKeys, combo, charEvents, volume, mouse };
