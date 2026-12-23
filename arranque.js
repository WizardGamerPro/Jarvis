'use strict';
// Lo primero que se ejecuta. Coloca la versión descargada (ver src/main/actualiza.js) y, si no llega a funcionar, vuelve a la anterior.
// No se actualiza a sí mismo: por eso es corto y no usa nada de src/.
const fs = require('fs'), path = require('path');
const PARTES = ['src', 'assets', 'package.json'];
const borra = (p) => fs.rmSync(p, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
/** Un antivirus o un proceso que aún se cierra puede retener la carpeta unos segundos. */
function mueve(a, b) { for (let i = 0; ; i++) try { return fs.renameSync(a, b); } catch (e) { if (i >= 24) throw e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 250); } }
function vuelve(R) {
  const A = path.join(R, 'anterior'), marca = path.join(R, 'probando');
  try { fs.copyFileSync(marca, path.join(R, 'fallida')); } catch { /* sin versión anotada */ }
  for (const p of PARTES) if (fs.existsSync(path.join(A, p))) { borra(path.join(R, p)); mueve(path.join(A, p), path.join(R, p)); }
  borra(marca); borra(A);
}
/** «probando» existe desde antes del cambio hasta que la versión nueva confirma que arrancó: encontrarlo aquí es que algo falló. */
function prepara(R, args) {
  const N = path.join(R, 'nueva'), A = path.join(R, 'anterior'), marca = path.join(R, 'probando');
  if (fs.existsSync(marca)) { vuelve(R); return 'vuelta'; }
  if (!args.includes('--actualizar') || !fs.existsSync(path.join(N, 'lista'))) return null;
  borra(A); fs.mkdirSync(A); fs.copyFileSync(path.join(N, 'lista'), marca);
  try { for (const p of PARTES) { mueve(path.join(R, p), path.join(A, p)); mueve(path.join(N, p), path.join(R, p)); } } catch { vuelve(R); return 'vuelta'; }
  borra(N); return 'nueva';
}
module.exports = { prepara, vuelve };

if (process.versions.electron && process.type === 'browser') {
  const { app } = require('electron');
  if (!process.env.JARVIS_TEST) { // el mismo candado de main.js: abrirlo dos veces no puede cambiar archivos bajo el que ya está abierto
    app.setPath('userData', path.join(__dirname, 'data', 'electron'));
    if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }
  }
  prepara(__dirname, process.argv);
  try { require('./src/main/main.js'); } catch (e) {
    if (!fs.existsSync(path.join(__dirname, 'probando'))) throw e;
    vuelve(__dirname); app.relaunch({ args: process.argv.slice(1).filter((x) => x !== '--actualizar') }); app.exit(0);
  }
}
