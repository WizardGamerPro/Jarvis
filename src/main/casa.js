'use strict';
// Google Home desde el PC: Google solo deja manejarlo desde un celular, así que la orden viaja firmada por el WiFi de casa hasta Jarvis en el teléfono (Puente.java), que la cumple.
const net = require('net'), crypto = require('crypto'), { neighbours } = require('./celular');
const PORT = 47812;
let ultima = '';
const firma = (clave, aparato, accion, t = Date.now()) => {
  const k = crypto.createHash('sha256').update('jarvis-casa|' + clave).digest(), m = [aparato, accion].map((x) => x.replace(/[\t\r\n]/g, ' ')).join('\t') + '\t' + t;
  return m + '\t' + crypto.createHmac('sha256', k).update(m).digest('hex');
};
/** Sin línea: solo comprueba si hay alguien. Con línea: la respuesta, o null. */
const habla = (host, port, linea, ms) => new Promise((ok) => {
  const s = net.connect({ host, port }); let buf = ''; const fin = (v) => { s.destroy(); ok(v); };
  s.setTimeout(ms, () => fin(null)); s.on('error', () => fin(null)); s.on('close', () => ok(null));
  s.on('connect', () => (linea ? s.write(linea + '\n') : fin(true)));
  s.on('data', (d) => { buf += d; const i = buf.indexOf('\n'); if (i >= 0) fin(buf.slice(0, i).trim()); else if (buf.length > 5000) fin(null); });
});
/** "ok|nombres", "permiso", "nada|disponibles", "error|motivo" o "lejos" si el teléfono no está en el WiFi. */
async function pide(clave, aparato, accion, { port = PORT, hosts } = {}) {
  const envia = (ip) => habla(ip, port, firma(clave, aparato, accion), 25000); // el teléfono espera a Google hasta 20 s
  if (ultima) { const r = await envia(ultima); if (r) return r; ultima = ''; }
  const l = hosts || neighbours(), busca = () => Promise.all(l.map((h) => habla(h, port, '', 2500))); let hay = await busca(), r = 'lejos';
  if (!hay.some(Boolean)) hay = await busca(); // con la pantalla apagada, el teléfono a veces no contesta a la primera
  for (const h of l.filter((_, i) => hay[i])) { r = await envia(h) || r; if (r !== 'lejos' && r !== 'error|firma') { ultima = h; return r; } }
  return r;
}
module.exports = { firma, pide };
