'use strict';
// Analiza discos en un hilo aparte. Solo lee: no borra nada y nada sale del equipo.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { parentPort, workerData } = require('worker_threads');
const DAY = 86400000, MB = 1048576;
const USER = new Set('pdf doc docx odt rtf xls xlsx csv ppt pptx txt jpg jpeg png gif webp bmp heic tif psd raw cr2 nef mp4 mkv mov avi webm wmv m4v mp3 wav m4a flac ogg opus zip rar 7z tar gz iso'.split(' '));
const INSTALL = /\.(?:exe|msi|msix|iso|dmg|apk|appx)$/i;
const SKIP = /^(?:\$.*|system volume information|windows|recovery|perflogs|config\.msi|windows\.old|msocache)$/i;
const PROGRAM = /^(?:program files.*|programdata|appdata|node_modules|steamlibrary|steam|steamapps|epic games|xboxgames|riot games|\..+)$/i;
const CODE = /^(?:\.git|package\.json|node_modules|pyvenv\.cfg|.+\.(?:dll|sln))$/i;
const low = (s) => path.resolve(s).toLowerCase();

function scan({ drives, downloads, caches, cloud = [], now = Date.now(), maxMs = 480000 }, progress = () => {}) {
  const dl = low(downloads), clouds = cloud.filter(Boolean).map(low);
  const folders = [], bySize = new Map(), items = [], used = new Set(), partial = [];
  let files = 0, tick = 0;
  const inCloud = (f) => clouds.some((c) => low(f).startsWith(c + path.sep));
  const add = (group, f, why, extra) => { if (used.has(f.file)) return; used.add(f.file); items.push({ group, file: f.file, size: f.size, mtime: f.mtime, why, cloud: inCloud(f.file), ...extra }); };
  const old = [], big = [], inst = [];
  for (const drive of drives) {
    const end = Date.now() + maxMs, root = { dir: drive, depth: 0, prog: false, top: null }, stack = [root], later = []; // los programas al final: si falta tiempo, solo queda corta la lista de tamaños
    while (stack.length || later.length) {
      if (Date.now() > end) { partial.push(drive); break; }
      const d = stack.pop() || later.pop(); let list; try { list = fs.readdirSync(d.dir, { withFileTypes: true }); } catch { continue; }
      const isDl = low(d.dir) === dl, prog = !isDl && (d.prog || (d.depth > 0 && list.some((e) => CODE.test(e.name))));
      for (const e of list) {
        const file = path.join(d.dir, e.name);
        if (e.isSymbolicLink()) continue;
        if (e.isDirectory()) {
          if (d.depth === 0 && SKIP.test(e.name)) continue;
          const n = { dir: file, depth: d.depth + 1, prog: prog || PROGRAM.test(e.name), top: d.depth < 2 ? { file, size: 0, up: d.top } : d.top };
          if (d.depth < 2) folders.push(n.top);
          (n.prog ? later : stack).push(n); continue;
        }
        if (!e.isFile()) continue;
        let st; try { st = fs.lstatSync(file); } catch { continue; }
        const size = Math.min(st.size, st.blocks * 512) || 0; // lo que ocupa de verdad: un archivo solo en la nube ocupa 0
        files++; for (let t = d.top; t; t = t.up) t.size += size;
        if (Date.now() - tick > 300) { tick = Date.now(); progress({ files, dir: d.dir }); }
        if (prog || size < MB) continue;
        const ext = path.extname(e.name).slice(1).toLowerCase(), f = { file, size, len: st.size, mtime: st.mtimeMs, at: Math.max(st.mtimeMs, st.birthtimeMs), dl: low(file).startsWith(dl + path.sep) };
        if (f.dl && INSTALL.test(e.name)) { if (now - f.at > 14 * DAY) inst.push(f); continue; }
        if (!USER.has(ext)) continue;
        (bySize.get(st.size) || bySize.set(st.size, []).get(st.size)).push(f);
        if (f.dl && now - f.at > 90 * DAY) old.push(f); else if (size >= 200 * MB && now - f.at > 180 * DAY) big.push(f);
      }
    }
  }
  // Repetidos: mismo tamaño, mismo principio y, por último, mismo contenido completo.
  progress({ files, dir: 'Comparando archivos repetidos…' });
  const hash = (f, max) => { const h = crypto.createHash('sha1'), b = Buffer.allocUnsafe(MB), fd = fs.openSync(f.file, 'r'); try { let n, t = 0; while (t < max && (n = fs.readSync(fd, b, 0, MB, null)) > 0) { h.update(b.subarray(0, n)); t += n; } } finally { fs.closeSync(fd); } return h.digest('hex'); };
  const split = (g, max) => { const m = new Map(); for (const f of g) try { const k = hash(f, max); (m.get(k) || m.set(k, []).get(k)).push(f); } catch { /* en uso */ } return [...m.values()].filter((x) => x.length > 1); };
  const end = Date.now() + maxMs;
  for (const g of [...bySize.values()].filter((x) => x.length > 1).sort((a, b) => b[0].size - a[0].size)) {
    if (Date.now() > end) { partial.push('repetidos'); break; }
    for (const same of split(g, MB).flatMap((x) => split(x, Infinity))) {
      same.sort((a, b) => a.dl - b.dl || a.at - b.at); // se conserva el que no está en Descargas o el más antiguo
      for (const f of same.slice(1)) add('repetidos', f, 'Igual a ' + same[0].file, { keep: same[0].file });
      used.add(same[0].file); // la copia que queda no se sugiere borrar en ningún grupo
    }
  }
  const months = (f) => Math.round((now - f.at) / (30 * DAY));
  for (const f of inst) add('instaladores', f, 'Instalador en Descargas');
  for (const f of old) add('descargas', f, `En Descargas desde hace ${months(f)} meses`);
  for (const f of big) add('grandes', f, `Sin cambios desde hace ${months(f)} meses`);
  for (const c of caches) { // temporales: un elemento por carpeta, con sus archivos viejos
    const list = []; let size = 0; const st = [c.dir];
    while (st.length) { const d = st.pop(); let l; try { l = fs.readdirSync(d, { withFileTypes: true }); } catch { continue; } for (const e of l) { const file = path.join(d, e.name); if (e.isSymbolicLink()) continue; if (e.isDirectory()) st.push(file); else try { const s = fs.lstatSync(file); if (now - Math.max(s.mtimeMs, s.birthtimeMs) > 7 * DAY) { list.push({ file, size: s.size, mtime: s.mtimeMs }); size += s.size; } } catch { /* en uso */ } } }
    if (size > MB) items.push({ group: 'temporales', file: c.dir, name: c.name, size, why: `${list.length} archivos de más de 7 días`, list, cloud: false });
  }
  items.sort((a, b) => b.size - a.size);
  return { items: ['temporales', 'instaladores', 'repetidos', 'descargas', 'grandes'].flatMap((g) => items.filter((x) => x.group === g).slice(0, 150)), folders: folders.sort((a, b) => b.size - a.size).slice(0, 14).map(({ file, size }) => ({ file, size })), files, partial };
}
module.exports = { scan };
if (parentPort && workerData?.drives) parentPort.postMessage({ t: 'done', r: scan(workerData, (p) => parentPort.postMessage({ t: 'progress', ...p })) });
