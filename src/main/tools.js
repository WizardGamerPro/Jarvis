'use strict';
const { shell } = require('electron');
const { execFile, spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const w = require('./win32');
const { norm, lev, wordsToNumbers } = require('./intents');
const cfg = require('./config'), spotify = require('./spotify'), ubicacion = require('./ubicacion');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Ejecuta PowerShell. Los datos del usuario viajan por variables de entorno, nunca dentro del script. */
function ps(script, env = {}, timeout = 15000) {
  return new Promise((resolve, reject) => {
    const full = '[Console]::OutputEncoding=[Text.Encoding]::UTF8;$ErrorActionPreference="Stop";' + script;
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', full],
      { env: { ...process.env, ...env }, windowsHide: true, timeout, maxBuffer: 4e6, encoding: 'utf8' },
      (err, out, stderr) => (err ? reject(new Error((stderr || err.message).split('\n')[0])) : resolve(out.trim())));
  });
}

// ---------- Aplicaciones ----------
const APPS_FILE = path.join(cfg.DATA, 'aplicaciones.json');
let apps = cfg.readJson(APPS_FILE, []);
async function refreshApps() {
  const out = await ps('ConvertTo-Json -Compress @(Get-StartApps | Select-Object Name,AppID)', {}, 60000);
  const skip = /^(https?:|steam:\/\/open)|\.(txt|chm|url|html?|pdf)$/i;
  const noise = /desinstalar|uninstall|release notes|documentation|website|manual|faqs|ayuda |help/i;
  const list = JSON.parse(out).filter((x) => x.Name && x.AppID && !skip.test(x.AppID) && !noise.test(x.Name))
    .map((x) => ({ name: x.Name.trim(), id: x.AppID }));
  if (list.length) { apps = list; cfg.writeJson(APPS_FILE, list); }
  return apps.length;
}

const ALIAS = {
  'navegador': 'google chrome', 'el navegador': 'google chrome', 'internet': 'google chrome', 'crom': 'google chrome', 'notepad': 'bloc de notas', 'block de notas': 'bloc de notas', 'libreta': 'bloc de notas',
  'explorador': 'explorador de archivos', 'archivos': 'explorador de archivos', 'mis archivos': 'explorador de archivos', 'vs code': 'visual studio code', 'vscode': 'visual studio code', 'code': 'visual studio code', 'visual studio': 'visual studio code',
  'consola': 'terminal', 'la terminal': 'terminal', 'calendario': 'outlook', 'ajustes': 'configuracion', 'configuracion de windows': 'configuracion', 'whatsap': 'whatsapp', 'wasap': 'whatsapp', 'guasap': 'whatsapp', 'epic': 'epic games launcher', 'edge': 'microsoft edge', 'tienda': 'microsoft store', 'recortes': 'herramienta recortes', 'vlc': 'vlc media player', 'power point': 'powerpoint', 'minecraft': 'minecraft launcher',
};
const compact = (s) => s.replace(/[^a-z0-9]/g, '');
/** Aproximación de cómo suena en español: "Crom" y "Chrome", "Espotifai" y "Spotify". */
const sound = (s) => s.replace(/^e(?=s[^aeiou])/, '').replace(/ph/g, 'f').replace(/ch(?=r)|qu|c(?![eih])|q/g, 'k').replace(/c(?=[ei])|z/g, 's').replace(/h/g, '').replace(/y/g, 'i').replace(/v/g, 'b').replace(/ai$/, 'i').replace(/(.)\1+/g, '$1').replace(/e$/, '');
function score(query, name) {
  const q = norm(query).trim(), n = norm(name).trim(), cq = compact(q), cn = compact(n);
  if (!cq || !cn) return 0;
  if (cq === cn) return 1;
  const penal = Math.min(0.1, Math.abs(cn.length - cq.length) / 200);
  const words = n.split(/[^a-z0-9]+/);
  if (cq.length >= 3 && cn.startsWith(cq)) return 0.95 - penal;
  if (words.includes(q)) return 0.92 - penal;
  const qt = q.split(/\s+/).filter((x) => x.length > 2);
  if (qt.length && qt.every((x) => words.includes(x))) return 0.9 - penal;
  if (cq.length >= 4 && cn.includes(cq)) return 0.85 - penal;
  const sim = 1 - lev(cq, cn) / Math.max(cq.length, cn.length);
  const bestWord = Math.max(...words.filter((x) => x.length > 3).map((x) => 1 - lev(cq, x) / Math.max(cq.length, x.length)), 0);
  const sq = sound(cq), son = Math.max(0, ...[cn, ...words.filter((x) => x.length > 3)].map((x) => { const y = sound(x); return 1 - lev(sq, y) / Math.max(sq.length, y.length, 1); }));
  const best = Math.max(sim, bestWord - 0.05, cq.length > 3 ? son - 0.05 : 0);
  return best >= 0.72 ? best * 0.9 : 0;
}
function findApp(query) {
  const q = ALIAS[norm(query).trim()] || query;
  let best = null;
  for (const a of apps) { const s = score(q, a.name); if (s > 0.62 && (!best || s > best.s)) best = { ...a, s }; }
  return best;
}

const SITES = {
  youtube: 'https://www.youtube.com', google: 'https://www.google.com', gmail: 'https://mail.google.com', 'google drive': 'https://drive.google.com', drive: 'https://drive.google.com', 'google calendar': 'https://calendar.google.com', 'google maps': 'https://maps.google.com', netflix: 'https://www.netflix.com', facebook: 'https://www.facebook.com', instagram: 'https://www.instagram.com', twitter: 'https://x.com', x: 'https://x.com', tiktok: 'https://www.tiktok.com', linkedin: 'https://www.linkedin.com', github: 'https://github.com', chatgpt: 'https://chatgpt.com', wikipedia: 'https://es.wikipedia.org', amazon: 'https://www.amazon.com', 'mercado libre': 'https://www.mercadolibre.com.co', mercadolibre: 'https://www.mercadolibre.com.co', twitch: 'https://www.twitch.tv', reddit: 'https://www.reddit.com', 'whatsapp web': 'https://web.whatsapp.com', whatsapp: 'https://web.whatsapp.com', wasap: 'https://web.whatsapp.com', guasap: 'https://web.whatsapp.com', canva: 'https://www.canva.com', pinterest: 'https://www.pinterest.com', 'disney plus': 'https://www.disneyplus.com', 'youtube music': 'https://music.youtube.com',
};
const ON_DISK = /^(descargas|documentos) (?:del|de|en)(?: el| la)?(?: disco| unidad)? ([d-z])$/; // "documentos del disco E"
const FOLDERS = { descargas: 'downloads', documentos: 'documents', escritorio: 'desktop', imagenes: 'pictures', fotos: 'pictures', videos: 'videos', musica: 'music' };

function launchApp(app) {
  spawn('explorer.exe', [`shell:AppsFolder\\${app.id}`], { detached: true, stdio: 'ignore' }).unref();
}
/** "WhatsApp en el navegador, por favor" → { q: 'WhatsApp', web: true }; "localhost 3001" o una dirección → { url }. */
function destino(query) {
  let q = String(query).trim().replace(/[\s,]*\b(?:tambi[eé]n|por favor|por ejemplo|porfa(?:vor)?|ahora(?: mismo)?)[\s.,!]*$/i, '').trim();
  const url = q.match(/^https?:\/\/[^\s"<>]+$/i), loc = q.match(/^(?:https?:\/\/)?(?:local ?host|127\.0\.0\.1)(?:(?:\s*:\s*|\s+dos puntos\s+|\s+(?:puerto\s+)?)(\d{2,5}))?(\/\S*)?$/i);
  if (loc) return { q, url: `http://localhost${loc[1] ? ':' + loc[1] : ''}${loc[2] || ''}` };
  if (url) return { q, url: url[0] };
  const s = q.replace(/\s+(?:en|desde|por|con)\s+(?:(?:el|mi|la|un)\s+)?(?:navegador|web|internet|chrome|brave|edge)(?:\s+web)?$/i, '');
  return { q: s, web: s !== q };
}
/** ¿Es un sitio conocido o una dirección? Entonces se abre directo, sin preguntarle al modelo. */
const conocido = (t) => { const d = destino(t); return !!d.url || !!SITES[norm(d.q).trim()]; };
/** Abre carpeta, aplicación o sitio. Devuelve el nombre de lo abierto o null. */
async function open(texto, electronApp) {
  const { q: query, url, web } = destino(texto);
  if (url) { await shell.openExternal(url); return url.replace(/^https?:\/\//, ''); }
  const q = norm(query).trim().replace(/^(?:la carpeta(?: de)?|mis?|el|la|los|las)\s+/, '');
  const onDisk = q.match(ON_DISK);
  if (onDisk) { const dir = `${onDisk[2].toUpperCase()}:\\${onDisk[1] === 'descargas' ? 'Descargas' : 'Documentos'}`; return !fs.existsSync(dir) || await shell.openPath(dir) ? null : `la carpeta ${onDisk[1]} del disco ${onDisk[2].toUpperCase()}`; }
  if (FOLDERS[q]) { await shell.openPath(electronApp.getPath(FOLDERS[q])); return `la carpeta ${query}`; }
  if (/^papelera/.test(q)) { spawn('explorer.exe', ['shell:RecycleBinFolder'], { detached: true, stdio: 'ignore' }).unref(); return 'la papelera'; }
  const site = SITES[q], hit = web && site ? null : findApp(query) || findApp(q);
  if (site && !(hit && hit.s >= 0.95)) { await shell.openExternal(site); return query; }
  if (hit) { launchApp(hit); return hit.name; }
  const dom = q.replace(/\s*punto\s*/g, '.').replace(/\s+/g, '');
  if (/^(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|co|es|org|net|io|ai|dev|app|edu|gov|tv|mx|ar)(?:\.[a-z]{2})?$/.test(dom)) { await shell.openExternal('https://' + dom); return dom; }
  return null;
}

/** Pide a la app que se cierre (como pulsar la X: deja guardar cambios). */
async function closeApp(query) {
  const alias = ALIAS[norm(query).trim()] || query;
  const list = JSON.parse(await ps('ConvertTo-Json -Compress @(Get-Process | Where-Object {$_.MainWindowHandle -ne 0} | Select-Object Id,ProcessName,MainWindowTitle,Description)') || '[]');
  let best = null;
  for (const p of list) {
    if (p.Id === process.pid) continue;
    const title = p.MainWindowTitle || '';
    const s = Math.max(score(alias, p.ProcessName), score(alias, p.Description || ''), score(alias, title.split(/ [-—–] /).pop()));
    if (s > 0.62 && (!best || s > best.s)) best = { ...p, s };
  }
  if (!best) return null;
  await ps('[void](Get-Process -Id ([int]$env:J_PID)).CloseMainWindow()', { J_PID: String(best.Id) });
  return best.ProcessName === 'ApplicationFrameHost' ? best.MainWindowTitle : best.Description || best.ProcessName;
}

const SEARCH = {
  google: ['Google', 'https://www.google.com/search?q='], youtube: ['YouTube', 'https://www.youtube.com/results?search_query='], wikipedia: ['Wikipedia', 'https://es.wikipedia.org/w/index.php?search='],
  maps: ['Google Maps', 'https://www.google.com/maps/search/'], spotify: ['Spotify', 'spotify:search:'], amazon: ['Amazon', 'https://www.amazon.com/s?k='], mercadolibre: ['Mercado Libre', 'https://listado.mercadolibre.com.co/'],
};
async function search(site, q) { const [name, url] = SEARCH[site] || SEARCH.google; await shell.openExternal(url + encodeURIComponent(q)); return name; }

// ---------- Sistema ----------
async function brightness({ v, d }) {
  return Number(await ps(`$b=(Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness | Select-Object -First 1).CurrentBrightness
$t=if($env:J_V){[int]$env:J_V}else{[int]$b+[int]$env:J_D}; $t=[Math]::Max(5,[Math]::Min(100,$t))
$m=Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightnessMethods | Select-Object -First 1
[void](Invoke-CimMethod -InputObject $m -MethodName WmiSetBrightness -Arguments @{Timeout=[uint32]1;Brightness=[byte]$t}); $t`, { J_V: v == null ? '' : String(v), J_D: String(d || 0) }));
}
async function battery() { return w.bateria(); }
function cpuTimes() { return os.cpus().reduce((a, c) => { const t = c.times; a.idle += t.idle; a.all += t.user + t.nice + t.sys + t.irq + t.idle; return a; }, { idle: 0, all: 0 }); }
async function usage() {
  const a = cpuTimes(); await sleep(600); const b = cpuTimes();
  const cpu = Math.round(100 * (1 - (b.idle - a.idle) / Math.max(1, b.all - a.all)));
  const st = fs.statfsSync('C:\\');
  return { cpu, ram: Math.round(100 * (1 - os.freemem() / os.totalmem())), disk: Math.round((st.bavail * st.bsize) / 1073741824), discoPct: Math.round(100 * (1 - st.bavail / st.blocks)) };
}
async function system() { return { ...await usage(), horas: Math.floor(os.uptime() / 3600), bat: await battery().catch(() => null) }; }
const power = {
  apaga: () => spawn('shutdown.exe', ['/s', '/t', '3'], { windowsHide: true }),
  reinicia: () => spawn('shutdown.exe', ['/r', '/t', '3'], { windowsHide: true }),
  cerrar_sesion: () => spawn('shutdown.exe', ['/l'], { windowsHide: true }),
  suspende: () => spawn('rundll32.exe', ['powrprof.dll,SetSuspendState', '0,1,0'], { windowsHide: true }),
};
const lock = () => spawn('rundll32.exe', ['user32.dll,LockWorkStation'], { windowsHide: true });

// ---------- Notas ----------
const NOTES = path.join(cfg.DATA, 'notas.md');
function addNote(text) {
  fs.mkdirSync(cfg.DATA, { recursive: true });
  const d = new Date();
  fs.appendFileSync(NOTES, `- ${d.toLocaleDateString('es-CO')} ${d.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })} — ${text[0].toUpperCase()}${text.slice(1)}\n`, 'utf8');
}
const readNotes = () => { try { return fs.readFileSync(NOTES, 'utf8').split('\n').filter(Boolean).map((l) => l.replace(/^- .*? — /, '')); } catch { return []; } };
/** Los textos se abren con Notepad++ si está instalado; si no, con lo que Windows tenga asignado. Devuelve '' o el error, como shell.openPath. */
async function abreArchivo(f) {
  if (!/\.(?:txt|md)$/i.test(f)) return shell.openPath(f);
  const { execFile, spawn } = require('child_process'), sal = await new Promise((ok) => { execFile('reg', ['query', 'HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\Notepad++', '/v', 'DisplayIcon'], { windowsHide: true, timeout: 5000 }, (e, s) => ok(e ? '' : s)); });
  const exe = sal.match(/REG_SZ\s+(.+?\.exe)/i)?.[1]; if (!exe || !fs.existsSync(exe)) return shell.openPath(f);
  return new Promise((ok) => { const p = spawn(exe, [f], { detached: true, stdio: 'ignore' }); p.on('error', () => ok(shell.openPath(f))); p.on('spawn', () => { p.unref(); ok(''); }); });
}
async function openNotes() { if (!fs.existsSync(NOTES)) fs.writeFileSync(NOTES, '', 'utf8'); await abreArchivo(NOTES); }

module.exports = { here: (log) => ubicacion.here(ps, require('./web').get, log), playSpotify: (q) => spotify.play(ps, q), ON_DISK, score, w, sleep, refreshApps, findApp, destino, conocido, open, closeApp, search, brightness, battery, system, usage, power, lock, addNote, readNotes, openNotes, abreArchivo, wordsToNumbers, appCount: () => apps.length };
