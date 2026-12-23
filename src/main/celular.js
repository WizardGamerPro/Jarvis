'use strict';
// Pasa las claves y los ajustes a Jarvis en el celular, por el WiFi de casa y cifrados con el código que muestra el celular.
const net = require('net'), os = require('os'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const PORT = 47811, AJUSTES = ['tratamiento', 'ciudad', 'habla', 'seguirIdioma', 'vozOnline', 'vozOnlineIngles', 'velocidad', 'volumenVoz', 'ubicacionAuto', 'continua', 'rutinas', 'vocesFish', 'cerebro', 'cerebroUrl', 'cerebroModelo', 'funciones', 'vozUltron', 'vozUltronIngles'];
const fail = (msg) => Object.assign(new Error(msg), { kind: 'celular' });

function cleanCode(t) {
  const c = String(t || '').toUpperCase().replace(/[\s-]/g, '');
  if (!/^[A-HJ-NP-Z2-9]{12}$/.test(c)) throw fail('El código tiene 12 letras y números; cópielo tal como sale en el celular.');
  return c;
}
/** iv (12) + cifrado + marca (16), en base64. */
function seal(code, salt, data) {
  const key = crypto.pbkdf2Sync(code, salt, 210000, 32, 'sha256'), iv = crypto.randomBytes(12), c = crypto.createCipheriv('aes-256-gcm', key, iv);
  return Buffer.concat([iv, c.update(JSON.stringify(data), 'utf8'), c.final(), c.getAuthTag()]).toString('base64');
}
/** Lo que viaja: claves, ajustes, memoria y la música de las rutinas. */
function pack(config, keys, memory, musicDir) {
  const ajustes = Object.fromEntries(AJUSTES.map((k) => [k, config[k]])), musica = {};
  for (const r of config.rutinas) if (r.musica) try { musica[r.musica] = fs.readFileSync(path.join(musicDir, r.musica)).toString('base64'); } catch { /* sin el archivo, la rutina va sin música */ }
  return { claves: Object.fromEntries(Object.entries(keys).filter(([, v]) => v)), ajustes: { ...ajustes, memoria: memory }, musica };
}
/** Equipos de las redes domésticas a las que está conectado este PC. */
function neighbours(ifaces = os.networkInterfaces()) {
  const own = Object.values(ifaces).flat().filter((a) => a && a.family === 'IPv4' && !a.internal && /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(a.address)).map((a) => a.address);
  return [...new Set(own.map((a) => a.replace(/\d+$/, '')))].flatMap((b) => Array.from({ length: 254 }, (_, i) => b + (i + 1))).filter((a) => !own.includes(a));
}
/** null si ahí no espera un celular; si no, true o false según aceptó el código. */
function offer(host, code, data, port = PORT) {
  return new Promise((done) => {
    const s = net.connect({ host, port }); let buf = '', sent = false; const end = (v) => { s.destroy(); done(v); };
    s.setTimeout(2500, () => end(sent ? false : null)); s.on('error', () => end(sent ? false : null)); s.on('close', () => done(sent ? false : null));
    s.on('data', (d) => {
      buf += d; if (buf.length > 200) return end(null); const i = buf.indexOf('\n'); if (i < 0) return;
      const line = buf.slice(0, i); buf = buf.slice(i + 1); if (sent) return end(line === 'OK');
      const salt = Buffer.from(/^JARVIS1 ([A-Za-z0-9+/=]{24})$/.exec(line)?.[1] || '', 'base64'); if (salt.length !== 16) return end(null);
      sent = true; s.setTimeout(30000); s.write(seal(code, salt, data) + '\n');
    });
  });
}
async function send(text, data, hosts = neighbours(), port = PORT) {
  const code = cleanCode(text); if (!Object.keys(data.claves).length) throw fail('Este PC no tiene claves guardadas.');
  const r = await Promise.all(hosts.map((h) => offer(h, code, data, port)));
  if (r.includes(true)) return; if (r.includes(false)) throw fail('El celular no aceptó el código. Pulse otra vez “Recibir claves” y use el nuevo.');
  throw fail('No encuentro el celular. Deje abierto el código en su pantalla y use el mismo WiFi.');
}
module.exports = { cleanCode, seal, pack, neighbours, send };
