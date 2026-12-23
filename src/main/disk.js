'use strict';
// Ventana y acciones del análisis de disco. Borrar = enviar a la papelera, siempre con confirmación en pantalla.
const { BrowserWindow, dialog, shell, app } = require('electron');
const { Worker } = require('worker_threads'), { spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const GB = 1073741824;
const gb = (n) => (n >= GB ? (n / GB).toLocaleString('es-CO', { maximumFractionDigits: 1 }) + ' gigas' : Math.round(n / 1048576) + ' megas');

/** Discos fijos (se ignoran los de red y los USB no conectados). */
function drives() { return 'CDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((l) => l + ':\\').flatMap((root) => { try { const s = fs.statfsSync(root); return s.blocks ? [{ root, free: s.bavail * s.bsize, total: s.blocks * s.bsize }] : []; } catch { return []; } }); }
function caches() {
  const L = process.env.LOCALAPPDATA || '', out = [{ dir: os.tmpdir(), name: 'Temporales de Windows' }, { dir: path.join(L, 'CrashDumps'), name: 'Informes de fallos' }, { dir: path.join(L, 'npm-cache'), name: 'Caché de npm' }, { dir: path.join(L, 'pip', 'cache'), name: 'Caché de pip' }];
  for (const [n, p] of [['Chrome', 'Google\\Chrome'], ['Edge', 'Microsoft\\Edge']]) for (const c of ['Cache', 'Code Cache']) out.push({ dir: path.join(L, p, 'User Data', 'Default', c), name: `Caché de ${n}${c === 'Cache' ? '' : ' (código)'}` });
  return out.filter((c) => fs.existsSync(c.dir));
}
class Disk {
  constructor({ preload, log, onDone, test }) { Object.assign(this, { preload, log, onDone, test }); this.state = { phase: 'idle' }; this.items = []; this.worker = null; }
  send() { if (this.win && !this.win.isDestroyed()) this.win.webContents.send('ui:disk', this.view()); }
  view() { return { ...this.state, drives: drives(), items: this.items.map(({ list, ...x }, id) => ({ id, ...x })).filter((x) => !x.gone) }; }
  open() {
    if (this.win && !this.win.isDestroyed()) { this.win.show(); this.win.focus(); return; }
    this.win = new BrowserWindow({ width: 980, height: 700, minWidth: 760, minHeight: 520, title: 'Análisis de disco', backgroundColor: '#12151f', autoHideMenuBar: true, icon: path.join(__dirname, '..', '..', 'assets', 'jarvis.ico'), webPreferences: { preload: this.preload, contextIsolation: true, sandbox: true, spellcheck: false } });
    if (this.test) this.win.webContents.on('console-message', (e) => this.log('[disco] ' + e.message));
    this.win.loadURL('app://disco/disco.html');
  }
  /** letra: 'C' o vacío para todos. */
  start(letter, override) {
    this.open();
    if (this.worker) return true;
    const list = drives().map((d) => d.root).filter((r) => !letter || r[0] === letter.toUpperCase());
    if (!list.length && !override) return false;
    this.items = []; this.state = { phase: 'scan', files: 0, dir: '' }; this.send();
    const t0 = Date.now(), w = this.worker = new Worker(path.join(__dirname, '..', 'workers', 'disk.js'), { workerData: { drives: list, downloads: app.getPath('downloads'), caches: caches(), cloud: [process.env.OneDrive], ...override } });
    w.on('message', (m) => {
      if (m.t === 'progress') { Object.assign(this.state, { files: m.files, dir: m.dir }); return this.send(); }
      this.items = m.r.items; this.state = { phase: 'done', files: m.r.files, folders: m.r.folders, partial: m.r.partial };
      this.log(`disco: ${m.r.files} archivos en ${Math.round((Date.now() - t0) / 1000)} s`); this.send(); this.onDone(this.summary());
    });
    w.on('error', (e) => { this.log('disco: ' + e.message); this.state = { phase: 'error' }; this.send(); });
    w.on('exit', () => { this.worker = null; });
    return true;
  }
  summary() {
    const sum = (g) => this.items.filter((x) => g.includes(x.group)).reduce((a, x) => a + x.size, 0), safe = sum(['temporales']), rev = sum(['instaladores', 'repetidos', 'descargas', 'grandes']), c = drives().find((d) => d.root[0] === 'C');
    if (!safe && !rev) return 'Terminé el análisis y no encontré nada claro para borrar%.';
    return `Terminé el análisis%. ${safe ? `Hay ${gb(safe)} de temporales que puede borrar sin problema` : 'No hay temporales que valga la pena borrar'}${rev ? `, y ${gb(rev)} que conviene que usted revise` : ''}.${c ? ` Al disco C le quedan ${gb(c.free)} libres.` : ''} Marque en la ventana lo que quiera enviar a la papelera.`;
  }
  async trash(ids) {
    const pick = [...new Set(Array.isArray(ids) ? ids : [])].map((i) => this.items[i]).filter((x) => x && !x.gone);
    if (!pick.length || this.busy) return null;
    this.busy = true;
    try {
      const cloud = pick.filter((x) => x.cloud).length, size = pick.reduce((a, x) => a + x.size, 0);
      const { response } = await dialog.showMessageBox(this.win, { type: 'warning', buttons: ['Cancelar', 'Enviar a la papelera'], defaultId: 0, cancelId: 0, title: 'Jarvis', message: `¿Enviar ${pick.length} ${pick.length === 1 ? 'elemento' : 'elementos'} (${gb(size)}) a la papelera?`, detail: 'Podrá recuperarlos desde la papelera. El espacio se libera al vaciarla.' + (cloud ? `\n\nAtención: ${cloud} están en OneDrive y también se quitarán de la nube.` : '') });
      if (response !== 1) return null;
      let ok = 0, fail = 0, freed = 0;
      for (const x of pick) {
        if (x.keep && !fs.existsSync(x.keep)) { fail++; continue; } // ya no hay otra copia: no se toca
        let bad = 0;
        for (const f of x.list || [x]) try {
          const s = fs.lstatSync(f.file); if (s.mtimeMs !== f.mtime) throw new Error('cambió'); // se modificó después del análisis
          await shell.trashItem(f.file); freed += f.size;
        } catch { bad++; }
        if (bad && !x.list) fail++; else { ok++; x.gone = true; }
      }
      this.log(`disco: ${ok} elementos a la papelera, ${fail} sin mover`); this.send();
      return { ok, fail, freed };
    } finally { this.busy = false; }
  }
  reveal(id) { const x = this.items[id]; if (x) shell.showItemInFolder(x.file); }
  bin() { spawn('explorer.exe', ['shell:RecycleBinFolder'], { detached: true, stdio: 'ignore' }).unref(); }
  cleaner() { shell.openExternal('ms-settings:storagesense'); }
}
module.exports = { Disk, drives, gb };
