'use strict';
// Portapapeles nativo: permite guardar y devolver TODO lo copiado (texto, HTML, imágenes, archivos).
const koffi = require('koffi');
const u = koffi.load('user32.dll'), k = koffi.load('kernel32.dll');
const OpenClipboard = u.func('int __stdcall OpenClipboard(intptr_t hwnd)');
const CloseClipboard = u.func('int __stdcall CloseClipboard()');
const EmptyClipboard = u.func('int __stdcall EmptyClipboard()');
const EnumClipboardFormats = u.func('uint32 __stdcall EnumClipboardFormats(uint32 f)');
const GetClipboardData = u.func('intptr_t __stdcall GetClipboardData(uint32 f)');
const SetClipboardData = u.func('intptr_t __stdcall SetClipboardData(uint32 f, intptr_t h)');
const RegisterClipboardFormatW = u.func('uint32 __stdcall RegisterClipboardFormatW(str16 name)');
const GlobalAlloc = k.func('intptr_t __stdcall GlobalAlloc(uint32 flags, size_t n)');
const GlobalFree = k.func('intptr_t __stdcall GlobalFree(intptr_t h)');
const GlobalLock = k.func('intptr_t __stdcall GlobalLock(intptr_t h)');
const GlobalUnlock = k.func('int __stdcall GlobalUnlock(intptr_t h)');
const GlobalSize = k.func('size_t __stdcall GlobalSize(intptr_t h)');
const copyOut = k.func('void __stdcall RtlMoveMemory(_Out_ uint8 *dst, intptr_t src, size_t n)');
const copyIn = k.func('void __stdcall RtlMoveMemory(intptr_t dst, const uint8 *src, size_t n)');

const CF_UNICODETEXT = 13;
// Formatos que son identificadores gráficos y no bloques de memoria; Windows los regenera a partir de CF_DIB.
const SKIP = new Set([2, 3, 9, 14, 0x80, 0x82, 0x83, 0x8e]);
const NO_HISTORY = ['ExcludeClipboardContentFromMonitorProcessing', 'CanIncludeInClipboardHistory', 'CanUploadToCloudClipboard'].map((n) => RegisterClipboardFormatW(n));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let owner = 0;

async function withClipboard(fn) {
  for (let i = 0; i < 40; i++) {
    if (OpenClipboard(owner)) { try { return fn(); } finally { CloseClipboard(); } }
    await sleep(15); // otra aplicación lo está usando
  }
  throw new Error('El portapapeles está ocupado por otra aplicación');
}
function read(f) {
  const h = GetClipboardData(f); if (!h) return null;
  const n = Number(GlobalSize(h)); if (!n || n > 2e8) return null;
  const p = GlobalLock(h); if (!p) return null;
  const b = Buffer.alloc(n);
  try { copyOut(b, p, n); } finally { GlobalUnlock(h); }
  return b;
}
function write(f, buf) {
  const h = GlobalAlloc(2, buf.length); if (!h) return false;
  const p = GlobalLock(h); copyIn(p, buf, buf.length); GlobalUnlock(h);
  if (SetClipboardData(f, h)) return true;
  GlobalFree(h); return false;
}
const textOf = (b) => { if (!b) return ''; const s = b.toString('utf16le'), i = s.indexOf('\0'); return i < 0 ? s : s.slice(0, i); };

module.exports = {
  setOwner(h) { owner = h; },
  readText: () => withClipboard(() => textOf(read(CF_UNICODETEXT)).replace(/\r\n/g, '\n')),
  clear: () => withClipboard(() => { EmptyClipboard(); }),
  /** temp: no aparece en el historial de Windows (Win+V) */
  writeText: (t, temp = false) => withClipboard(() => {
    EmptyClipboard();
    const ok = write(CF_UNICODETEXT, Buffer.from(t.replace(/\r?\n/g, '\r\n') + '\0', 'utf16le'));
    if (temp) for (const f of NO_HISTORY) write(f, Buffer.alloc(4));
    if (!ok) throw new Error('No se pudo usar el portapapeles');
  }),
  save: () => withClipboard(() => {
    const out = []; let f = 0;
    while ((f = EnumClipboardFormats(f))) { if (SKIP.has(f)) continue; const b = read(f); if (b) out.push([f, b]); }
    return out;
  }),
  restore: (list) => withClipboard(() => { EmptyClipboard(); for (const [f, b] of list) write(f, b); if (list.length) for (const f of NO_HISTORY) if (!list.some((x) => x[0] === f)) write(f, Buffer.alloc(4)); }),
};
