'use strict';
// Páginas y aplicaciones web de un solo archivo: el modelo las escribe por partes si hace falta, se abren a escondidas para ver si dan errores y se corrigen.
const fs = require('fs'), os = require('os'), path = require('path'), { pathToFileURL } = require('url');
const PARTES = 5, ARREGLOS = 2;
const PROMPT = `Eres un diseñador de producto y desarrollador frontend experto. Entregas aplicaciones web completas en un solo archivo HTML, con el CSS y el JavaScript dentro, sin bibliotecas ni recursos externos salvo que el usuario los pida.
Cumple todo lo que pide, punto por punto: textos, colores, medidas, datos de ejemplo y funciones. Cada botón y cada función debe funcionar de verdad; nada de "aquí iría…", código resumido ni secciones vacías.
Si guardas datos, que sobrevivan a recargar. El diseño se adapta al celular, tiene buen contraste y se puede usar con el teclado. Lo que escriba el usuario de la página se muestra como texto, nunca como HTML.
La primera línea es <!-- NOMBRE: dos a cinco palabras -->. Después, el archivo desde <!DOCTYPE html> hasta </html>. Entrega solo el código, sin explicaciones ni comillas de bloque.`;
const sinCerca = (t) => t.replace(/^\s*```[a-z]*[ \t]*\r?\n/i, '').replace(/\r?\n```\s*$/, '');
/** Une una continuación aunque repita el final de lo anterior. */
function une(a, b) { b = sinCerca(b); for (let k = Math.min(600, a.length, b.length); k > 7; k--) if (a.endsWith(b.slice(0, k))) return a + b.slice(k); return a + b; }
/** { nombre, html } o null si el archivo no está entero. */
function extrae(t) {
  const i = t.search(/<!doctype html|<html[\s>]/i), f = t.toLowerCase().lastIndexOf('</html>'); if (i < 0 || f < i) return null;
  const n = /NOMBRE:\s*(.+?)\s*-->/i.exec(t.slice(0, i)) || /<title>\s*([^<]+?)\s*<\/title>/i.exec(t); return { nombre: n ? n[1] : 'Página web', html: t.slice(i, f + 7) + '\n' };
}
/** piensa(texto) → { text, stop, aborted }; si se corta la conexión lanza un error con lo que alcanzó a llegar en «parcial». */
async function escribe(pedido, { piensa, alive }) {
  let todo = '';
  for (let i = 0; i < PARTES; i++) {
    let r; try { r = await piensa(i && todo ? `${pedido}\n\nYa escribiste esto y se cortó:\n<escrito>\n${todo}\n</escrito>\nSigue exactamente desde el carácter siguiente, sin repetir nada ni explicar.` : pedido, todo.length); } catch (e) { if (!e.parcial || e.kind !== 'red' || i === PARTES - 1) throw e; r = { text: e.parcial, stop: '' }; }
    if (!alive() || r.aborted) return null;
    todo = todo ? une(todo, r.text) : sinCerca(r.text);
    const p = extrae(todo); if (p) return p; if (r.stop === 'STOP' && i) break;
  }
  throw new Error('la página quedó incompleta');
}
/** Abre la página en una ventana oculta, sin red ni permisos, pulsa sus botones y devuelve los errores de JavaScript. */
async function prueba(html, { BrowserWindow, session }) {
  const f = path.join(os.tmpdir(), `jarvis-pagina-${process.pid}-${Date.now()}.html`), s = session.fromPartition('pagina-' + Date.now()), errores = new Set(); fs.writeFileSync(f, html);
  s.webRequest.onBeforeRequest((d, cb) => cb({ cancel: /^(?:https?|wss?|ftp):/i.test(d.url) || (/^file:/i.test(d.url) && d.url !== pathToFileURL(f).href) })); s.setPermissionRequestHandler((w, p, cb) => cb(false)); s.setPermissionCheckHandler(() => false);
  const w = new BrowserWindow({ show: false, width: 1280, height: 800, webPreferences: { session: s, sandbox: true, contextIsolation: true, nodeIntegration: false, disableDialogs: true, backgroundThrottling: false } }), wc = w.webContents;
  wc.setAudioMuted(true); wc.setWindowOpenHandler(() => ({ action: 'deny' })); wc.on('will-navigate', (e) => e.preventDefault()); s.on('will-download', (e) => e.preventDefault());
  wc.on('console-message', (e) => { if (e.level === 'error' && !/ERR_|Failed to load resource|Content Security/.test(e.message)) errores.add(`${e.message.slice(0, 300)} (línea ${e.lineNumber})`); });
  const espera = (ms) => new Promise((r) => setTimeout(r, ms));
  try {
    await Promise.race([w.loadFile(f), espera(8000)]); await espera(1200);
    const fin = await Promise.race([espera(5000).then(() => 'colgada'), wc.executeJavaScript(`for (const b of [...document.querySelectorAll('button')].slice(0, 60)) if (b.isConnected) b.click(); document.body.innerText.trim().length + document.querySelectorAll('svg,canvas,img').length`).then((n) => (n ? '' : 'vacía'), () => '')]);
    if (fin) errores.add(fin === 'vacía' ? 'la página se ve vacía' : 'la página se queda colgada al pulsar sus botones');
    await espera(800);
  } finally { if (!w.isDestroyed()) w.destroy(); fs.rmSync(f, { force: true }); }
  return [...errores].slice(0, 8);
}
/** Un trabajo largo no se pierde porque Google esté saturado un momento: espera y repite. */
const terco = (piensa, alive, paso, pausa) => async (...a) => {
  for (let i = 0; ; i++) try { return await piensa(...a); } catch (e) {
    if (!['servicio', 'limite'].includes(e.kind) || i >= (e.kind === 'limite' ? 2 : 4) || !alive()) throw e;
    paso('Google está ocupado; espero y sigo'); for (let t = 0; t < (e.kind === 'limite' ? 35 : 10) * pausa && alive(); t += 500) await new Promise((r) => setTimeout(r, 500));
  }
};
/** La página terminada: { nombre, html, errores } o null si se interrumpió. */
async function crea({ pedido, piensa, revisa, alive, paso = () => {}, pausa = 1000 }) {
  piensa = terco(piensa, alive, paso, pausa);
  let p = await escribe(pedido, { piensa, alive }); if (!p) return null;
  paso('probando la página'); p.errores = await revisa(p.html);
  if (pedido.length > 400) try { // en pedidos largos el modelo se salta puntos la primera vez
    paso('comparándola con lo que pidió');
    const q = await escribe(`Esto pidió el usuario:\n<pedido>\n${pedido}\n</pedido>\n\nEste es el archivo que escribiste:\n<archivo>\n${p.html}\n</archivo>\n\nCompáralo con el pedido punto por punto: cada sección, elemento del menú, texto, cifra, color, medida, dato de ejemplo y función. Suele faltar algo o haberse cambiado. Entrega el archivo completo con todo lo que falte añadido y lo distinto corregido, sin quitar nada de lo que ya cumple. La fecha de hoy siempre sale del reloj del equipo.`, { piensa, alive });
    if (!q) return null; q.errores = await revisa(q.html); if (q.errores.length <= p.errores.length && q.html.length > p.html.length * 0.8) p = { ...q, nombre: p.nombre };
  } catch { /* sin cupo para repasar: vale la primera */ }
  for (let i = 0; p.errores.length && i < ARREGLOS && alive(); i++) {
    paso('corrigiendo errores');
    try {
      const q = await escribe(`Esto pidió el usuario:\n${pedido}\n\nEste es el archivo:\n${p.html}\n\nAl abrirlo y pulsar sus botones da estos errores:\n- ${p.errores.join('\n- ')}\n\nDevuelve el archivo completo corregido, sin quitar nada.`, { piensa, alive }); if (!q) return null;
      q.errores = await revisa(q.html); if (q.errores.length < p.errores.length && q.html.length > p.html.length * 0.7) p = { ...q, nombre: p.nombre };
    } catch { break; } // sin cupo o sin red para corregir: vale la que hay, avisando
  }
  return alive() ? p : null;
}
module.exports = { PROMPT, une, extrae, escribe, prueba, crea };
