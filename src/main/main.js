'use strict';
const { app, BrowserWindow, Tray, Menu, ipcMain, screen, session, protocol, desktopCapturer, nativeImage, shell, safeStorage, net, dialog, powerSaveBlocker } = require('electron');
const fs = require('fs');
const files = require('./files');
const path = require('path');
const cfg = require('./config');
const { NOMBRE, trato, frase } = require('../workers/persona');
const { Actualiza } = require('./actualiza');

const ROOT = path.join(__dirname, '..', '..');
const UI = path.join(ROOT, 'src', 'ui');
const complementos = require('./complementos'); let extras = [];
const TEST = process.env.JARVIS_TEST;
app.setPath('userData', path.join(cfg.DATA, TEST ? 'electron-test' : 'electron'));
app.setAppUserModelId('local.jarvis.voice');
if (!TEST && !app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }

app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion,HardwareMediaKeyHandling');
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('disable-component-update');
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

// ---------- Registro ----------
const LOG = path.join(cfg.DATA, 'jarvis.log');
fs.mkdirSync(cfg.DATA, { recursive: true });
try { if (fs.statSync(LOG).size > 1e6) fs.renameSync(LOG, LOG + '.1'); } catch { /* aún no existe */ }
function log(msg) {
  const line = `${new Date().toISOString()} ${msg}\n`;
  if (TEST) process.stdout.write(line);
  fs.appendFile(LOG, line, () => {});
}
process.on('uncaughtException', (e) => log('EXCEPCIÓN ' + (e.stack || e)));
process.on('unhandledRejection', (e) => log('PROMESA ' + (e?.stack || e)));

const Worker = require('./worker');
const { Hotkeys, etiquetas } = require('./hotkeys');
const win32 = require('./win32');
const tools = require('./tools');
const Assistant = require('./assistant');
const { Disk, drives, gb } = require('./disk');
const { honor, speak } = require('./en'), { order } = require('./rutinas'), { Fish } = require('./fish'), { Search } = require('./busca'), { Memory } = require('./memory'), celular = require('./celular'), { Accounts } = require('./accounts');
const { Online, MODEL: ONLINE_MODEL } = require('./online');
const funciones = require('./funciones'), { DECLARATIONS } = require('./skills');

const BASE_W = 760, BASE_H = 340;
let memory, accounts, search, fish, disk, secretos, warned = 0, notch, hoja, informe, despierto = 0, ajustes, central, circulo, escribir, tray, jarvis, online, quitting = false;
const stt = new Worker('voz-a-texto', 'stt.js'), tts = new Worker('voz', 'tts.js'), llm = new Worker('cerebro', 'llm.mjs'), palabra = new Worker('palabra', 'palabra.js');
const hotkeys = new Hotkeys(win32); hotkeys.teclas({ agente: cfg.get().atajoAgente, dictado: cfg.get().atajoDictado });

const ui = (ch, data) => { if (ch === 'hoja') return openSheet(data); if (ch === 'informe') return openReport(data); if (ch === 'clase') enClase(data); if (ch === 'config' && informe) informe.webContents.send('ui:config', data); if (ch === 'config' && hoja) hoja.webContents.send('ui:config', data); if (notch && !notch.isDestroyed()) notch.webContents.send('ui:' + ch, data); if (ch === 'history') toSettings('history'); if (DE_CENTRAL.has(ch)) toCentral(ch, data); };
const DE_CENTRAL = new Set(['view', 'partial', 'speech', 'paso', 'history', 'config', 'ready']), toCentral = (ch, data) => { if (central && !central.isDestroyed()) central.webContents.send('ui:' + ch, data); };
const toSettings = (ch, data) => { if (ajustes && !ajustes.isDestroyed()) ajustes.webContents.send('ui:' + ch, data); };
const status = () => ({ propias: { apoyos: online.apoyos.map((a) => ({ id: a.id, error: a.error || '' })), cerebro: !!secretos.get('cerebro'), funciones: cfg.get().funciones.filter((f) => secretos.get('f_' + f.id)).map((f) => f.id) }, search: { hasKey: search.hasKey, error: search.error }, accounts: accounts.status, memory: memory.items, fish: { hasKey: fish.hasKey, error: fish.error }, online: { hasKey: online.hasKey, error: online.error, model: ONLINE_MODEL }, ...Object.fromEntries(Object.entries({ stt, tts, llm }).map(([k, w]) => [k, { ready: w.ready, error: w.error, resting: !w.proc && !w.error }])) });
const apoyos = require('./apoyos'), { APOYOS } = apoyos, ponApoyos = async () => online.setApoyos(await apoyos.lista((id) => secretos.get('apoyo_' + id)));
/** El proveedor propio, si el usuario lo eligió. */
const altDe = (c) => (c.cerebro === 'propio' ? { url: c.cerebroUrl, modelo: c.cerebroModelo, clave: secretos.get('cerebro') } : null);
const allReady = () => [stt, tts].every((w) => w.ready || !w.proc);

// ---------- Memoria: cada motor se libera cuando lleva un rato sin usarse ----------
const REST_MS = +process.env.JARVIS_REPOSO || 5 * 60000;
function manageMemory() {
  const mode = cfg.get().memoria;
  if (mode === 'rapido') { for (const w of [stt, tts, llm]) if (!w.proc && !w.error) w.start(); return; }
  if (jarvis.phase !== 'idle') { for (const w of mode === 'minimo' ? [stt, tts] : []) w.lastUse = Date.now(); if (jarvis.asks.size) llm.lastUse = Date.now(); return; }
  const rest = (w) => { if (w.proc && Date.now() - w.lastUse > REST_MS) { log(`${w.name}: liberado`); w.stop(); } };
  rest(llm);
  if (mode === 'minimo') { rest(stt); rest(tts); } else for (const w of [stt, tts]) if (!w.proc && !w.error) w.start();
}

// ---------- Ventana del notch ----------
function display() { return cfg.get().pantalla === 'cursor' ? screen.getDisplayNearestPoint(screen.getCursorScreenPoint()) : screen.getPrimaryDisplay(); }
let current = null;
function placeNotch(force) {
  if (!notch || notch.isDestroyed()) return;
  const d = display(), k = cfg.get().tamano, w = Math.round(BASE_W * k), h = Math.round(BASE_H * k);
  const b = { x: Math.round(d.bounds.x + (d.bounds.width - w) / 2), y: d.bounds.y, width: w, height: h };
  const key = JSON.stringify([b, d.id, d.scaleFactor, k]);
  if (key === current && !force) return;
  current = key;
  notch.setBounds(b); notch.setBounds(b); // dos veces: al cambiar de monitor Windows reescala en la primera
  notch.webContents.setZoomFactor(k);
  ui('areaChanged');
}
function protect() { const c = cfg.get(); notch.setContentProtection(c.cristalReal && c.estilo !== 'negro'); }

function createNotch() {
  notch = new BrowserWindow({
    width: BASE_W, height: BASE_H, show: false, frame: false, transparent: true, resizable: false, movable: false, minimizable: false, maximizable: false, fullscreenable: false,
    focusable: false, skipTaskbar: true, hasShadow: false, roundedCorners: false, thickFrame: false, alwaysOnTop: true, title: 'Jarvis', enableLargerThanScreen: true,
    webPreferences: { preload: path.join(ROOT, 'src', 'preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false, spellcheck: false },
  });
  notch.setAlwaysOnTop(true, 'screen-saver');
  notch.setIgnoreMouseEvents(true, { forward: true });
  require('./clip').setOwner(Number(notch.getNativeWindowHandle().readBigUInt64LE()));
  protect();
  notch.webContents.on('did-finish-load', () => { placeNotch(true); notch.showInactive(); });
  notch.webContents.on('render-process-gone', (_e, d) => { log('notch caído: ' + d.reason); if (!quitting) setTimeout(() => notch.reload(), 500); });
  if (TEST) notch.webContents.on('console-message', (e) => log('[ui] ' + e.message));
  notch.on('close', (e) => { if (!quitting) e.preventDefault(); });
  notch.loadURL('app://notch/notch.html');
}

// ---------- Pantalla ----------
// getSources bloquea este proceso, y con él el mouse de Windows, hasta varios segundos: se llama lo menos posible.
let pantallas = null; // identificador de captura de cada pantalla; se olvida al conectar o quitar una
const deLista = (list, d) => list.find((x) => x.display_id === String(d.id)) || list[screen.getAllDisplays().findIndex((x) => x.id === d.id)] || list[0];
async function idPantalla(d) {
  if (screen.getAllDisplays().length === 1) return 'screen:0:0';
  pantallas ||= desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } }).catch(() => { pantallas = null; return []; });
  return deLista(await pantallas, d)?.id;
}
async function foto(d) {
  const w = Math.round(d.size.width * d.scaleFactor), h = Math.round(d.size.height * d.scaleFactor);
  try {
    const b = await Promise.race([notch.webContents.executeJavaScript(`__notch.foto(${JSON.stringify({ id: await idPantalla(d), w, h })})`), new Promise((_, no) => setTimeout(() => no(new Error('tardó demasiado')), 6000))]);
    const img = nativeImage.createFromBuffer(Buffer.from(b)), s = img.getSize(); if (s.width === w && s.height === h) return img;
    throw new Error(`midió ${s.width}×${s.height}`);
  } catch (e) { log('captura directa: ' + e.message); }
  const s = deLista(await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: w, height: h } }), d);
  if (!s || s.thumbnail.isEmpty()) throw new Error('no se pudo capturar la pantalla');
  return s.thumbnail;
}
async function grab() { const cursor = screen.getCursorScreenPoint(), d = screen.getDisplayNearestPoint(cursor); return { img: await foto(d), d, cursor }; }
/** Como mucho 1600 px de lado: suficiente para leer la interfaz y ligero de enviar. */
function jpeg(img) {
  const { width: w, height: h } = img.getSize(), k = Math.min(1, 1600 / Math.max(w, h));
  return (k < 1 ? img.resize({ width: Math.round(w * k), height: Math.round(h * k), quality: 'best' }) : img).toJPEG(82).toString('base64');
}
async function capture() {
  const { img, d, cursor } = await grab();
  const pc = (v, a, n) => Math.round(((v - a) / n) * 100);
  return { image: jpeg(img), hint: `\n(El cursor está al ${pc(cursor.x, d.bounds.x, d.bounds.width)} % del ancho y al ${pc(cursor.y, d.bounds.y, d.bounds.height)} % del alto; "esto" suele ser lo que hay ahí.)` };
}
/** Imagen de la ventana que maneja el piloto (rect en píxeles físicos) y una miniatura para saber si algo cambió. */
async function ventana([x, y, width, height]) {
  const dip = screen.screenToDipRect(null, { x, y, width, height }), d = screen.getDisplayMatching(dip), k = d.scaleFactor;
  const img = await foto(d), { width: W, height: H } = img.getSize();
  const o = { x: Math.round((dip.x - d.bounds.x) * k), y: Math.round((dip.y - d.bounds.y) * k) }, r = { x: Math.max(0, o.x), y: Math.max(0, o.y), width: Math.min(W, o.x + width) - Math.max(0, o.x), height: Math.min(H, o.y + height) - Math.max(0, o.y) };
  if (Math.abs(r.width - width) > 24 || Math.abs(r.height - height) > 24) return null; // cortada entre pantallas: las coordenadas no servirían
  const c = img.crop(r); return { image: jpeg(c), huella: c.resize({ width: 48, height: 48 }).toBitmap() };
}
let circleShot = null;
function closeCircle() { circleShot = null; if (circulo && !circulo.isDestroyed()) circulo.destroy(); circulo = null; }
async function openCircle() {
  if (circulo) return closeCircle();
  const { img, d } = await grab();
  if (circulo) return;
  circleShot = img;
  const win = circulo = new BrowserWindow({
    ...d.bounds, show: false, frame: false, resizable: false, movable: false, skipTaskbar: true, hasShadow: false, roundedCorners: false, thickFrame: false, alwaysOnTop: true, enableLargerThanScreen: true, backgroundColor: '#000000', title: 'Rodear con Jarvis',
    webPreferences: { preload: path.join(ROOT, 'src', 'preload.js'), contextIsolation: true, sandbox: true, spellcheck: false },
  });
  win.setAlwaysOnTop(true, 'screen-saver'); win.setBounds(d.bounds);
  win.on('closed', () => { if (circulo === win) { circulo = null; circleShot = null; } });
  win.webContents.on('render-process-gone', closeCircle);
  if (TEST) win.webContents.on('console-message', (e) => log('[circulo] ' + e.message));
  win.loadURL('app://circulo/circulo.html');
}
/** Atajo, botón o bandeja: avisa si no puede ver antes de tapar la pantalla. */
function startCircle() {
  if (circulo) return closeCircle();
  jarvis.interrupt(); jarvis.mode = 'agente'; jarvis.said = [];
  const no = jarvis.blind();
  if (no) return jarvis.say(no);
  jarvis.toIdle(); openCircle().catch((e) => log('rodear: ' + e.message));
}
function pickCircle(p) {
  const img = circleShot;
  if (!img || !['que', 'preguntar', 'traducir', 'buscar'].includes(p?.action) || ![p.x, p.y, p.w, p.h].every((v) => Number.isFinite(v) && v >= 0 && v <= 1)) return;
  closeCircle();
  const { width: W, height: H } = img.getSize(), m = 0.015 * W; // un poco de margen alrededor del trazo
  const x = Math.max(0, Math.round(p.x * W - m)), y = Math.max(0, Math.round(p.y * H - m));
  const r = { x, y, width: Math.min(W - x, Math.round(p.w * W + 2 * m)), height: Math.min(H - y, Math.round(p.h * H + 2 * m)) };
  jarvis.circled(p.action, jpeg(img.crop(r)));
}

// ---------- Escribir y adjuntar ----------
function openWriter() {
  if (escribir) { escribir.focus(); return; }
  const d = display(), k = cfg.get().tamano, w = 560;
  const win = escribir = new BrowserWindow({
    x: Math.round(d.bounds.x + (d.bounds.width - w) / 2), y: Math.round(d.bounds.y + 150 * k), width: w, height: 150, show: false, frame: false, resizable: false, maximizable: false, fullscreenable: false, alwaysOnTop: true, backgroundColor: '#151924', title: 'Escribir a Jarvis', icon: path.join(ROOT, 'assets', 'jarvis.ico'),
    webPreferences: { preload: path.join(ROOT, 'src', 'preload.js'), contextIsolation: true, sandbox: true },
  });
  win.on('closed', () => { if (escribir === win) escribir = null; });
  if (TEST) win.webContents.on('console-message', (e) => log('[escribir] ' + e.message));
  win.loadURL('app://escribir/escribir.html');
}
const closeWriter = () => { if (escribir && !escribir.isDestroyed()) escribir.destroy(); escribir = null; };
/** true, o por qué no se pudo enviar. */
function sendWritten(p) {
  const text = String(p?.text || '').trim().slice(0, 30000), list = [];
  for (const x of Array.isArray(p?.list) ? p.list.slice(0, 5) : []) {
    const name = path.basename(String(x?.name || 'archivo')).slice(0, 120);
    if (typeof x?.image === 'string' && /^[A-Za-z0-9+/=]{1,12000000}$/.test(x.image)) { list.push({ name, image: x.image }); continue; }
    let s = null; try { s = path.isAbsolute(x.path) && fs.statSync(x.path); } catch { /* ya no está */ }
    if (!s || !s.isFile()) return s ? `${name} es una carpeta; adjunte los archivos.` : `No encuentro ${name}.`;
    list.push({ name, path: x.path });
  }
  if (!text && !list.length) return 'Escriba algo o adjunte un archivo.';
  closeWriter(); if (list.length) jarvis.attached(text, list); else { jarvis.interrupt(); jarvis.process(text); }
  return true;
}

// ---------- Panel de lectura ----------
/** d: { frases… } abre o reemplaza; { mas } o { va } actualizan; null cierra. Nunca toma el foco: se sigue hablando o escribiendo igual. */
function openSheet(d) {
  if (hoja) { if (!d) { hoja.destroy(); hoja = null; } else { hoja.webContents.send('ui:hoja', d); if (d.frases && !hoja.isVisible()) hoja.showInactive(); } return; }
  if (!d?.frases) return;
  const a = display().workArea, w = Math.min(500, a.width - 32), h = Math.min(420, a.height - 120);
  const win = hoja = new BrowserWindow({
    x: a.x + a.width - w - 16, y: a.y + 90, width: w, height: h, minWidth: 340, minHeight: 220, show: false, frame: false, maximizable: false, fullscreenable: false, alwaysOnTop: true, skipTaskbar: true, backgroundColor: '#061420', title: 'Lectura de Jarvis', icon: path.join(ROOT, 'assets', 'jarvis.ico'),
    webPreferences: { preload: path.join(ROOT, 'src', 'preload.js'), contextIsolation: true, sandbox: true, spellcheck: false },
  });
  win.on('closed', () => { if (hoja === win) hoja = null; });
  if (TEST) win.webContents.on('console-message', (e) => log('[hoja] ' + e.message));
  win.loadURL('app://hoja/hoja.html');
}

// ---------- Informes de investigación ----------
/** d: { paso, sigue } | { r, foco } | { lista }; null cierra. El avance no reabre una ventana que el usuario cerró. */
function openReport(d) {
  if (informe) { if (!d) { informe.destroy(); informe = null; } else { informe.webContents.send('ui:informe', d); if (!d.sigue) { if (informe.isMinimized()) informe.restore(); informe.showInactive(); informe.moveTop(); } } return; }
  if (!d || d.sigue) return;
  const a = display().workArea, w = Math.min(1180, a.width - 60), h = Math.min(820, a.height - 60);
  const win = informe = new BrowserWindow({
    x: a.x + Math.round((a.width - w) / 2), y: a.y + Math.round((a.height - h) / 2), width: w, height: h, minWidth: 460, minHeight: 420, show: false, title: 'Informe de Jarvis', backgroundColor: '#061420', icon: path.join(ROOT, 'assets', 'jarvis.ico'),
    titleBarStyle: 'hidden', titleBarOverlay: { color: '#00000000', symbolColor: '#ffffff', height: 46 }, autoHideMenuBar: true,
    webPreferences: { preload: path.join(ROOT, 'src', 'preload.js'), contextIsolation: true, sandbox: true, spellcheck: false },
  });
  win.on('closed', () => { if (informe === win) informe = null; });
  if (TEST) win.webContents.on('console-message', (e) => log('[informe] ' + e.message));
  win.loadURL('app://informe/informe.html');
}
// ---------- Modo clase ----------
/** Mientras transcribe, el equipo no se suspende y el menú ofrece terminar. */
function enClase(v) {
  if (v && !despierto) despierto = powerSaveBlocker.start('prevent-app-suspension') + 1; else if (!v && despierto) { powerSaveBlocker.stop(despierto - 1); despierto = 0; }
  refreshTray(v);
}
// ---------- Ventana principal ----------
function openCentral(paleta) {
  if (typeof paleta === 'string' && paleta) applyConfig({ paleta });
  if (central && !central.isDestroyed()) { if (central.isMinimized()) central.restore(); central.show(); central.focus(); return; }
  const win = central = new BrowserWindow({
    width: 1240, height: 780, minWidth: 700, minHeight: 560, show: false, title: 'Jarvis', backgroundColor: '#061420', icon: path.join(ROOT, 'assets', 'jarvis.ico'),
    titleBarStyle: 'hidden', titleBarOverlay: { color: '#00000000', symbolColor: '#ffffff', height: 46 }, autoHideMenuBar: true,
    webPreferences: { preload: path.join(ROOT, 'src', 'preload.js'), contextIsolation: true, sandbox: true, spellcheck: false },
  });
  let bat, batAt = 0; // sin definir hasta la primera medida; null: no hay batería
  const mide = async () => {
    if (win.isDestroyed() || win.isMinimized() || !win.isVisible()) return;
    if (Date.now() - batAt > 60000) { batAt = Date.now(); tools.battery().then((b) => { bat = b; }).catch(() => {}); } // consulta más pesada: una vez por minuto
    try { toCentral('pc', { ...await tools.usage(), bat: bat === undefined ? undefined : bat?.pct ?? null, carga: !!bat?.charging }); } catch (e) { log('instrumentos: ' + e.message); }
  };
  const reloj = setInterval(mide, 3000);
  win.once('ready-to-show', () => { win.show(); mide(); });
  win.on('closed', () => { clearInterval(reloj); if (central === win) central = null; });
  if (TEST) win.webContents.on('console-message', (e) => log('[central] ' + e.message));
  win.loadURL('app://central/central.html');
}

// ---------- Ajustes ----------
function openSettings(section) {
  const go = () => typeof section === 'string' && section && toSettings('go', section); // los menús y eventos pasan otros argumentos
  if (ajustes && !ajustes.isDestroyed()) { go(); if (ajustes.isMinimized()) ajustes.restore(); ajustes.show(); ajustes.focus(); return; }
  ajustes = new BrowserWindow({
    width: 980, height: 690, minWidth: 820, minHeight: 560, show: false, title: 'Jarvis', backgroundColor: '#00000000', backgroundMaterial: 'acrylic', icon: path.join(ROOT, 'assets', 'jarvis.ico'),
    titleBarStyle: 'hidden', titleBarOverlay: { color: '#00000000', symbolColor: '#ffffff', height: 44 }, autoHideMenuBar: true,
    webPreferences: { preload: path.join(ROOT, 'src', 'preload.js'), contextIsolation: true, sandbox: true, spellcheck: false },
  });
  ajustes.on('closed', () => { if (leccion) { leccion = false; palabra.send({ t: 'leccion', on: false }); } });
  ajustes.once('ready-to-show', () => ajustes.show()); ajustes.webContents.once('did-finish-load', go);
  if (TEST) ajustes.webContents.on('console-message', (e) => log('[ajustes] ' + e.message));
  ajustes.loadURL('app://ajustes/ajustes.html');
}

function applyConfig(patch) {
  const before = cfg.get(), c = cfg.set(patch = cfg.conArmadura(patch, before));
  if (notch) { protect(); placeNotch(); }
  if (String(before.atajoAgente) !== String(c.atajoAgente) || String(before.atajoDictado) !== String(c.atajoDictado)) hotkeys.teclas({ agente: c.atajoAgente, dictado: c.atajoDictado });
  ui('config', vista(c)); toSettings('config', vista(c));
  if (before.tratamiento !== c.tratamiento || before.paleta !== c.paleta) { llm.send({ t: 'honor', v: trato(c.tratamiento, c.paleta), paleta: c.paleta }); refreshTray(); }
  if (before.voz !== c.voz || before.habla !== c.habla || before.vozIngles !== c.vozIngles || before.velocidad !== c.velocidad || before.tratamiento !== c.tratamiento || before.paleta !== c.paleta) warmVoice();
  if (before.memoria !== c.memoria) manageMemory();
  if (before.palabra && !c.palabra) palabra.stop();
  if (['cerebro', 'cerebroUrl', 'cerebroModelo'].some((k) => before[k] !== c[k])) online?.setAlt(altDe(c));
  if (patch.funciones) secretos?.poda(c.funciones.map((f) => f.id));
  if (patch.rutinas) jarvis?.routinesSeen(...c.rutinas);
  if (before.iniciarConWindows !== c.iniciarConWindows && !TEST) app.setLoginItemSettings({ openAtLogin: c.iniciarConWindows, path: process.execPath, args: [`"${ROOT}"`] });
  refreshTray();
  return vista(c);
}
/** Lo que ven las ventanas: la configuración y cómo se llaman sus atajos. */
/** Donde busca archivos si el usuario no eligió carpetas. */
const carpetasDeSiempre = () => Object.values(files.withExtra({ documentos: app.getPath('documents'), descargas: app.getPath('downloads'), escritorio: app.getPath('desktop') })).flat().filter((d) => fs.existsSync(d));
function vista(c) { return { ...c, nombre: NOMBRE[c.paleta], teclas: etiquetas(c), carpetasDeSiempre: carpetasDeSiempre() }; }
/** Prepara la voz y deja en memoria las frases más usadas para que respondan al instante. */
function warmVoice() {
  const c = cfg.get(), en = c.habla === 'en', n = trato(c.tratamiento, c.paleta), t = en ? honor(n) : n, h = t ? `, ${t}` : '';
  ['Enseguida%.', 'Hecho%.', 'Listo%.', 'Anotado%.', '¿Para cuándo%?'].map((x) => frase(x, c.paleta).replace('%', h)).forEach((text, i) => tts.send({ t: 'warm', text: en ? speak(text)[0].text : text, voice: en ? c.vozIngles : c.voz, speed: c.velocidad, first: i === 0 }));
}

// ---------- Bandeja ----------
function refreshTray(clase = jarvis?.clase) {
  if (!tray) return;
  const c = cfg.get(), k = etiquetas(c);
  const radio = (key, list) => list.map(([v, label]) => ({ label, type: 'radio', checked: c[key] === v, click: () => applyConfig({ [key]: v }) }));
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Abrir Jarvis', click: () => openCentral() },
    ...extras.flatMap((e) => e.menu || []),
    { label: `Hablar con ${NOMBRE[c.paleta]}`, sublabel: k.agente, click: () => jarvis.tap('agente') },
    { label: 'Dictar', sublabel: k.dictado, click: () => jarvis.tap('dictado') },
    { label: 'Escribir o adjuntar archivos…', click: openWriter },
    { label: 'Analizar discos', click: () => disk.start() },
    { label: 'Mis informes', click: () => { jarvis.interrupt(); jarvis.process('mis informes'); } },
    { label: clase ? 'Terminar la clase' : 'Modo clase', click: () => { jarvis.interrupt(); jarvis.process(jarvis.clase ? 'termina la clase' : 'modo clase'); } },
    { label: 'Entrenar mi voz', click: () => openSettings('voz') },
    { label: 'Rodear en pantalla', sublabel: k.circulo, click: startCircle },
    { type: 'separator' },
    { label: `Volumen de la voz: ${Math.round(c.volumenVoz * 100)} %`, submenu: [100, 80, 60, 40, 20].map((v) => ({ label: v + ' %', click: () => applyConfig({ volumenVoz: v / 100 }) })) },
    { label: 'Armadura', submenu: radio('paleta', [['mark', 'Jarvis'], ['ultron', 'Ultron'], ['vision', 'Vision']]) },
    { label: 'Centro de la ventana principal', submenu: radio('nucleo', [['holograma', 'Holograma'], ['reactor', 'Reactor Arc']]) },
    { label: 'Forma', submenu: radio('forma', [['notch', 'Notch'], ['isla', 'Isla dinámica'], ['gota', 'Gota'], ['orbe', 'Orbe'], ['linea', 'Línea']]) },
    { label: 'Estilo', submenu: radio('estilo', [['cristal', 'Cristal'], ['cristalOscuro', 'Cristal oscuro'], ['negro', 'Negro'], ['ironman', 'Iron Man']]) },
    { type: 'separator' },
    ...(nueva && !nueva.completa ? [{ label: `Actualizar a la versión ${nueva.version}`, click: ponVersion }] : []),
    { label: 'Ajustes…', click: openSettings },
    { label: 'Salir', click: () => { log('salir desde la bandeja'); quit(); } },
  ]));
}
// ---------- Actualizaciones ----------
let nueva = null, avisada = '';
const actualiza = new Actualiza({ root: ROOT, ...(TEST && process.env.JARVIS_ACTUALIZA ? { base: process.env.JARVIS_ACTUALIZA, clave: process.env.JARVIS_ACTUALIZA_CLAVE } : {}) });
actualiza.reinicia = () => { log('reinicio para actualizar'); app.relaunch({ args: [...process.argv.slice(1).filter((x) => x !== '--actualizar'), '--actualizar'] }); quit(); };
const versionDe = (error) => ({ version: actualiza.version, activo: actualiza.activo, nueva: nueva?.version, notas: nueva?.notas, completa: nueva?.completa, error });
async function buscaVersion() {
  try { nueva = await actualiza.busca(); refreshTray(); return versionDe(); } catch (e) { log('actualización: ' + e.message); return versionDe('No se pudo buscar: ' + e.message + '.'); }
}
async function ponVersion() {
  try { nueva = await actualiza.busca(); if (!nueva || nueva.completa) return versionDe(); await actualiza.prepara(nueva); actualiza.reinicia(); return versionDe(); } catch (e) { log('actualización: ' + e.message); return versionDe('No se pudo actualizar: ' + e.message + '.'); }
}
async function vigilaVersion() {
  if (!cfg.get().actualizar || !actualiza.activo || !net.isOnline()) return;
  await buscaVersion(); toSettings('version', versionDe());
  if (!nueva || nueva.version === avisada || nueva.version === actualiza.fallida) return; avisada = nueva.version;
  tray?.displayBalloon({ title: `Hay una versión nueva de Jarvis: ${nueva.version}`, content: nueva.completa ? 'Esta necesita el instalador completo.' : `${nueva.notas || 'Mejoras y correcciones.'} Diga «Jarvis, actualízate» o use el menú de su icono.` });
}
function quit() { quitting = true; for (const e of extras) e.para?.(); hotkeys.stop(); for (const w of [stt, tts, llm, palabra]) w.stop(); app.quit(); }

// ---------- Comunicación con las ventanas ----------
// ---------- El nombre dicho en voz alta ----------
const VOZ = path.join(cfg.DATA, 'voz-propia.json'); let leccion = false; // cómo dice el usuario «Jarvis» y «Hey Ultron» (solo rasgos, sin audio)
function oyePalabra(samples) {
  if (jarvis.session) return stt.send({ t: 'audio', samples });
  if (!leccion && ((!cfg.get().palabra && !TEST) || jarvis.phase !== 'idle')) return;
  palabra.ensure(); palabra.send({ t: 'audio', samples });
}
function trasPalabra(m) {
  if (m.t === 'ready') { const modelo = cfg.readJson(VOZ, null); if (modelo) palabra.send({ t: 'propia', modelo }); }
  if (m.t === 'leccion') toSettings('leccion', m);
  if (m.t === 'aprendido') { leccion = false; if (m.modelo) cfg.writeJson(VOZ, m.modelo); log(`palabra: lección ${m.modelo ? 'aprendida, ' + Math.round(m.aciertos * 100) + ' %' : 'fallida con ' + m.falla}`); toSettings('leccion', { ok: !!m.modelo, aciertos: m.aciertos, falla: m.falla }); }
  if (m.t !== 'oido' || leccion || jarvis.phase !== 'idle' || jarvis.enLlamada > Date.now() || (!cfg.get().palabra && !TEST)) return;
  log('palabra: oí ' + m.k); const antes = cfg.get().paleta; jarvis.llaman(m.k); jarvis.tap('agente'); if (jarvis.session) jarvis.session.despierta = antes; if (m.resto?.length) stt.send({ t: 'audio', samples: m.resto }); // «Jarvis, abre…» sin pausa
}
const fromUs = (e) => e.senderFrame?.url.startsWith('app://');
const on = (ch, fn) => ipcMain.on('app:' + ch, (e, d) => { if (fromUs(e)) fn(d, e); });
const handle = (ch, fn) => ipcMain.handle('app:' + ch, (e, d) => { if (!fromUs(e)) throw new Error('origen no permitido'); return fn(d, e); });

let demoTimers = [];
function demo() {
  if (jarvis.phase !== 'idle') return;
  demoTimers.forEach(clearTimeout);
  const go = (ms, v) => demoTimers.push(setTimeout(() => { if (jarvis.phase === 'idle') ui('view', v); }, ms));
  go(0, { phase: 'listening', mode: 'agente', demo: true });
  go(2200, { phase: 'thinking', mode: 'agente', text: '¿Cómo está el sistema?' });
  go(3800, { phase: 'speaking', mode: 'agente', demo: true, text: 'Todos los sistemas funcionan con normalidad. A su disposición.' });
  go(7200, { phase: 'done', text: 'Listo' });
  go(8300, { phase: 'idle' });
}

function wireIpc() {
  on('audio', (samples) => { if (jarvis.session) stt.send({ t: 'audio', samples }); });
  on('audioClase', (samples) => { if (jarvis.clase && jarvis.phase !== 'speaking') { stt.lastUse = Date.now(); stt.send({ t: 'audioClase', samples }); } }); // sin la voz de Jarvis
  on('claseError', () => { if (jarvis.clase) jarvis.fail('No pude abrir el micrófono para la clase. Lo sigo intentando.'); });
  // Micrófono en espera de «Jarvis»: al oírla, lo que sigue ya va a la transcripción.
  on('atajoPausa', (v) => { hotkeys.pausa = !!v; hotkeys.state = 'dead'; }); // mientras se graba un atajo nuevo no salta el viejo
  on('palabra', oyePalabra);
  handle('leccion', (v) => {
    if (v === 'olvida') { fs.rmSync(VOZ, { force: true }); palabra.send({ t: 'propia', modelo: null }); }
    if (v === 'empieza') { if (!cfg.get().palabra && !TEST) applyConfig({ palabra: true }); palabra.ensure(); }
    if (v === 'empieza' || v === 'cancela') { leccion = v === 'empieza'; palabra.send({ t: 'leccion', on: leccion }); }
    return fs.existsSync(VOZ);
  });
  on('micError', (msg) => { if (jarvis.session) jarvis.fail(msg); });
  on('played', (m) => jarvis.playedOne(m.id));
  on('solid', (v) => notch.setIgnoreMouseEvents(!v, { forward: true }));
  on('log', (m) => log('[ui] ' + String(m).slice(0, 500)));
  on('action', (a) => {
    if (a === 'ajustes') openSettings();
    else if (a === 'circulo') startCircle();
    else if (a === 'escribir') openWriter();
    else if (a === 'agente' || a === 'dictado') jarvis.tap(a);
    else if (a === 'clic') { if (jarvis.phase === 'listening') jarvis.finish(); else jarvis.cancel(); }
  });
  handle('circleInit', () => circleShot && { image: 'data:image/jpeg;base64,' + circleShot.toJPEG(92).toString('base64'), accent: cfg.get().acento });
  on('circleReady', () => { if (circulo) { circulo.show(); circulo.focus(); } });
  on('circleClose', closeCircle); on('circlePick', pickCircle);
  handle('hoja', () => ({ hoja: jarvis.hoja, paleta: cfg.get().paleta })); on('hojaLista', () => hoja?.showInactive()); on('hojaCerrar', () => openSheet(null));
  on('hojaAlto', (n) => { if (!hoja || !(n > 0)) return; const b = hoja.getBounds(), a = screen.getDisplayMatching(b).workArea, h = Math.round(Math.min(Math.max(n, 220), a.height * 0.72)); if (h > b.height) hoja.setBounds({ ...b, y: Math.min(b.y, a.y + a.height - h - 16), height: h }); });
  on('hojaLeer', () => { jarvis.interrupt(); jarvis.process('léelo completo'); });
  handle('hojaCopiar', () => require('./clip').writeText((jarvis.hoja?.frases || []).map((f, i) => (i ? (f.p ? '\n\n' : ' ') : '') + f.t).join('')));
  handle('informe', () => ({ informe: jarvis.informe, paleta: cfg.get().paleta })); on('informeListo', () => { if (informe && !informe.isVisible()) informe.showInactive(); });
  on('informeFuente', (n) => { const u = jarvis.informe?.r?.fuentes[n]?.url; if (/^https?:\/\//i.test(u || '')) shell.openExternal(u); });
  on('informeFoco', (n) => jarvis.enfoca(Number.isInteger(n) ? n : -1)); on('informeAbre', (id) => jarvis.abreInforme(String(id))); on('informeLista', () => jarvis.listaInformes());
  handle('informeWord', () => jarvis.informeWord());
  handle('version', () => versionDe()); handle('versionBusca', buscaVersion); handle('versionPone', ponVersion);
  handle('writeSend', sendWritten); on('writeClose', closeWriter); on('writeReady', () => { if (escribir) { escribir.show(); escribir.focus(); } });
  on('writeSize', (h) => { if (escribir && h > 0) escribir.setContentSize(560, Math.min(420, Math.round(h))); });
  handle('diskState', () => disk.view()); handle('diskTrash', (ids) => disk.trash(ids));
  on('diskStart', () => disk.start()); on('diskReveal', (id) => disk.reveal(id)); on('diskBin', () => disk.bin()); on('diskClean', () => disk.cleaner());
  handle('init', () => ({ config: vista(cfg.get()), ready: allReady(), clase: !!jarvis.clase, timer: jarvis.timers.slice().sort((a, b) => a.at - b.at)[0] || null }));
  handle('screenSource', async () => {
    const b = notch.getBounds(), d = screen.getDisplayMatching(b);
    const id = await idPantalla(d);
    return id && { id, width: d.size.width, height: d.size.height, x: b.x - d.bounds.x, y: b.y - d.bounds.y, w: b.width, h: b.height };
  });
  handle('state', () => ({ config: vista(cfg.get()), defaults: cfg.DEFAULTS, status: status(), apps: tools.appCount(), voices: voices() }));
  handle('set', (patch) => applyConfig(patch));
  handle('reset', () => { const { rutinas, vocesFish, vozOnline, vozOnlineIngles, vozUltron, vozUltronIngles } = cfg.get(); return applyConfig({ ...cfg.DEFAULTS, rutinas, vocesFish, vozOnline, vozOnlineIngles, vozUltron, vozUltronIngles, bienvenida: false }); }); // lo que añadió el usuario no es un «valor inicial»
  handle('setKey', async (key) => {
    try { await online.setKey(key); applyConfig({ conversacion: 'auto' }); toSettings('status', status()); return { ok: true }; } catch (e) { return { ok: false, msg: e.kind ? e.message : 'No se pudo guardar la clave en este equipo.' }; }
  });
  // Rutinas
  handle('routineOrders', (l) => (Array.isArray(l) ? l : []).slice(0, 8).map((o) => !!order(String(o))));
  on('routineTry', (id) => { jarvis.interrupt(); jarvis.runRoutine(String(id)); });
  // Memoria, calendario y correo
  handle('memDel', (at) => { memory.remove(at); online.reset(); toSettings('status', status()); });
  const falta = (m) => Object.assign(new Error(m), { kind: 'propio' });
  handle('cerebroGuardar', (clave) => safe(async () => {
    const c = cfg.get(), k = String(clave || '').trim(), alt = { url: c.cerebroUrl, modelo: c.cerebroModelo, clave: k || secretos.get('cerebro') };
    if (!alt.url || !alt.modelo) throw falta('Escriba primero la dirección y el modelo.');
    await online.pruebaAlt(alt); if (k) secretos.set('cerebro', k); online.setAlt(altDe(c));
  }));
  handle('cerebroQuitar', () => { secretos.set('cerebro', ''); online.setAlt(altDe(cfg.get())); toSettings('status', status()); });
  handle('apoyoGuardar', async (d) => { let nota = ''; const r = await safe(async () => {
    const a = APOYOS[d?.id], k = String(d?.clave || '').trim(); if (!a) return;
    if (!k) throw falta('Pegue primero la clave.');
    const [p] = await apoyos.lista((id) => (id === d.id ? k : '')); nota = await apoyos.comprueba(p); if (nota) log(`${a.nombre}: ${nota}`); secretos.set('apoyo_' + d.id, k); await ponApoyos();
  }); return { ...r, nota }; });
  handle('apoyoQuitar', async (id) => { if (APOYOS[id]) { secretos.set('apoyo_' + id, ''); await ponApoyos(); toSettings('status', status()); } }); on('apoyoCrear', (id) => APOYOS[id] && shell.openExternal(APOYOS[id].crear));
  handle('elegirCarpeta', async (d, e) => { const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), { title: 'Carpeta donde Jarvis puede buscar', properties: ['openDirectory'] }); return r.canceled ? '' : r.filePaths[0] || ''; });
  handle('funcionClave', (d) => { if (cfg.get().funciones.some((f) => f.id === d?.id)) secretos.set('f_' + d.id, String(d.clave || '')); toSettings('status', status()); });
  handle('calAdd', (u) => safe(() => accounts.addCalendar(u))); handle('calDel', (i) => { accounts.removeCalendar(+i); toSettings('status', status()); });
  handle('mailSet', (d) => safe(() => accounts.setMail(d?.user, d?.pass))); handle('mailClear', (u) => { accounts.clearMail(String(u || '')); toSettings('status', status()); });
  on('openCalHelp', () => shell.openExternal('https://calendar.google.com/calendar/u/0/r/settings')); on('openMailHelp', () => shell.openExternal('https://myaccount.google.com/apppasswords'));
  // Voces de Fish Audio
  const addVoices = (l) => applyConfig({ vocesFish: [...cfg.get().vocesFish, ...l] }), safe = async (f) => { try { await f(); toSettings('status', status()); return { ok: true }; } catch (e) { return { ok: false, msg: e.kind ? e.message : 'No se pudo completar en este equipo.' }; } };
  handle('fishKey', (key) => safe(async () => { addVoices(await fish.setKey(key)); }));
  handle('fishClear', () => { fish.clearKey(); applyConfig({ vozOnline: '', vozOnlineIngles: '', vozUltron: '', vozUltronIngles: '' }); toSettings('status', status()); });
  handle('fishAdd', (t) => safe(async () => { const v = await fish.find(t); addVoices([v]); applyConfig({ [(cfg.get().paleta === 'ultron' ? 'vozUltron' : 'vozOnline') + (cfg.get().habla === 'en' ? 'Ingles' : '')]: v.id }); }));
  handle('searchKey', (key) => safe(() => search.setKey(key))); handle('searchClear', () => { search.clearKey(); toSettings('status', status()); });
  handle('phoneSend', (code) => safe(() => celular.send(code, celular.pack(cfg.get(), { google: online.key, fish: fish.key, busqueda: search.key, cerebro: secretos.get('cerebro'), ...Object.fromEntries(cfg.get().funciones.map((f) => ['f_' + f.id, secretos.get('f_' + f.id)])) }, memory.items.map((x) => x.t), path.join(cfg.DATA, 'musica')))));
  on('openSearchKeys', () => shell.openExternal('https://app.tavily.com/home'));
  on('openFishKeys', () => shell.openExternal('https://fish.audio/app/api-keys/'));
  handle('clearKey', () => { online.clearKey(); applyConfig({ conversacion: 'local' }); toSettings('status', status()); });
  on('openKeyPage', () => shell.openExternal('https://aistudio.google.com/api-keys'));
  handle('history', () => jarvis.history);
  on('nivel', (v) => toCentral('nivel', Math.min(1, Math.max(0, +v || 0))));
  handle('central', () => { const s = jarvis.trabajo?.state; return { config: vista(cfg.get()), ready: allReady(), fase: jarvis.phase, trabajo: s && { tarea: s.want, plan: s.plan, pasos: s.done, parado: jarvis.phase === 'idle', pide: jarvis.trabajo.pide ? jarvis.trabajo.que : '' } }; });
  handle('clearHistory', () => jarvis.clearHistory());
  handle('refreshApps', () => tools.refreshApps());
  on('demo', demo);
  on('testVoice', () => { jarvis.interrupt(); jarvis.mode = 'agente'; jarvis.said = []; jarvis.say(jarvis.h('Buenas%. Todos los sistemas están en línea. ¿En qué puedo ayudarle?')); });
  on('command', (t) => { const text = String(t || '').trim().slice(0, 30000); if (text) { jarvis.interrupt(); jarvis.process(text); } });
  on('openNotes', () => tools.openNotes());
  on('openData', () => shell.openPath(cfg.DATA));
}
function voices() {
  const list = [['piper:es_ES-miro-high', 'Miro', 'España · grave · muy rápida'], ['piper:es_ES-davefx-medium', 'Dave', 'España · neutra · muy rápida'], ['piper:es_MX-ald-medium', 'Aldo', 'México · cálida · muy rápida']]
    .filter(([id]) => fs.existsSync(path.join(ROOT, 'models', 'vits-piper-' + id.slice(6))));
  if (fs.existsSync(path.join(ROOT, 'models', 'sherpa-onnx-supertonic-3-tts-int8-2026-05-11'))) {
    list.push(['super:6', 'Atlas', 'Natural · muy grave · más lenta'], ['super:9', 'Orión', 'Natural · grave · más lenta'], ['super:7', 'Héctor', 'Natural · grave · más lenta'], ['super:8', 'Leo', 'Natural · media · más lenta'], ['super:2', 'Vera', 'Natural · femenina · más lenta'], ['super:1', 'Nora', 'Natural · femenina aguda · más lenta']);
  }
  const eng = [['piper:jarvis-medium-en', 'Jarvis', 'Inglés británico · rápida'], ['piper:jarvis-high-en', 'Jarvis HD', 'Inglés británico · más lenta, con pausas']].filter(([id]) => fs.existsSync(path.join(ROOT, 'models', 'vits-piper-' + id.slice(6))));
  return [...list, ...eng].map(([id, name, desc]) => ({ id, name, desc, en: id.endsWith('-en') }));
}

// ---------- Arranque ----------
app.on('second-instance', (_e, argv) => { if (!extras.some((e) => e.args?.(argv))) openCentral(); });
app.on('window-all-closed', () => {});
app.on('child-process-gone', (_e, d) => log(`proceso caído: ${d.type} ${d.name || ''} ${d.reason} ${d.exitCode}`));
app.on('before-quit', () => { log('cerrando'); quitting = true; hotkeys.stop(); for (const w of [stt, tts, llm, palabra]) w.stop(); });

app.whenReady().then(() => {
  const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml' };
  protocol.handle('app', async (req) => {
    const rel = decodeURIComponent(new URL(req.url).pathname).replace(/^\/+/, '');
    const raiz = extras.find((e) => e.host === new URL(req.url).hostname)?.raiz || UI, file = path.resolve(raiz, rel);
    if (!file.startsWith(raiz + path.sep) || !fs.existsSync(file)) return new Response('', { status: 404 });
    const csp = "default-src 'none'; script-src 'self'; worker-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self' blob: mediastream:; connect-src 'self'";
    return new Response(await fs.promises.readFile(file), { headers: { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'content-security-policy': csp, 'cache-control': 'no-store' } });
  });
  // 100 % local: la interfaz no puede hacer ninguna petición a la red.
  session.defaultSession.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !/^(app|devtools|blob|data):/.test(d.url) }));
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => { const ok = ['media', 'display-capture'].includes(perm) && wc.getURL().startsWith('app://'); if (!ok) log('permiso denegado: ' + perm); cb(ok); });
  session.defaultSession.setPermissionCheckHandler((wc, perm, origin) => { const ok = ['media', 'display-capture'].includes(perm) && (String(origin).startsWith('app://') || !!wc?.getURL().startsWith('app://')); return ok; });
  app.on('web-contents-created', (_e, wc) => { wc.setWindowOpenHandler(() => ({ action: 'deny' })); wc.on('will-navigate', (e) => e.preventDefault()); });

  fish = new Fish({
    file: path.join(cfg.DATA, TEST ? 'clave-prueba-fish.bin' : 'clave-fish.bin'), log, isOnline: () => net.isOnline(),
    crypto: { encrypt: (t) => safeStorage.encryptString(t), decrypt: (b) => safeStorage.decryptString(b) },
    ...(TEST && process.env.JARVIS_FISH ? { base: process.env.JARVIS_FISH } : {}),
  });
  search = new Search({ file: path.join(cfg.DATA, TEST ? 'clave-prueba-busqueda.bin' : 'clave-busqueda.bin'), crypto: { encrypt: (t) => safeStorage.encryptString(t), decrypt: (b) => safeStorage.decryptString(b) }, ...(TEST && process.env.JARVIS_BUSCA ? { base: process.env.JARVIS_BUSCA } : {}) });
  memory = new Memory(path.join(cfg.DATA, TEST ? 'memoria-prueba.json' : 'memoria.json'));
  accounts = new Accounts({ file: path.join(cfg.DATA, TEST ? 'cuentas-prueba.bin' : 'cuentas.bin'), log, crypto: { encrypt: (t) => safeStorage.encryptString(t), decrypt: (b) => safeStorage.decryptString(b) } });
  online = new Online({
    file: path.join(cfg.DATA, TEST ? 'clave-prueba.bin' : 'clave-google.bin'), log, isOnline: () => net.isOnline(),
    crypto: { encrypt: (t) => safeStorage.encryptString(t), decrypt: (b) => safeStorage.decryptString(b) },
    ...(TEST && process.env.JARVIS_GOOGLE ? { base: process.env.JARVIS_GOOGLE } : {}),
  });
  secretos = new funciones.Secretos({ file: path.join(cfg.DATA, TEST ? 'claves-propias-prueba.bin' : 'claves-propias.bin'), crypto: { encrypt: (t) => safeStorage.encryptString(t), decrypt: (b) => safeStorage.decryptString(b) } });
  online.tools = () => [...DECLARATIONS, ...funciones.declaraciones(cfg.get().funciones)]; online.setAlt(altDe(cfg.get())); ponApoyos(); setInterval(ponApoyos, 12 * 3600000);
  disk = new Disk({ preload: path.join(ROOT, 'src', 'preload.js'), log, test: TEST, onDone: (text) => { if (jarvis.phase === 'idle') { jarvis.mode = 'agente'; jarvis.said = []; jarvis.say(jarvis.h(text), { quick: true }); } } });
  // Poco espacio: un aviso de Windows al día, sin interrumpir con la voz.
  const lowSpace = () => { const l = drives().filter((d) => d.free < 5 * 1073741824 && d.total > 30 * 1073741824); if (l.length && Date.now() - warned > 86400000) { warned = Date.now(); tray?.displayBalloon({ title: 'Queda poco espacio', content: l.map((d) => `${d.root[0]}: ${gb(d.free)} libres`).join(', ') + '. Diga "analiza mi disco".' }); } };
  if (!TEST) { setTimeout(lowSpace, 120000); setInterval(lowSpace, 3600000); }
  jarvis = new Assistant({ actualiza, secretos, search, analyzeDisk: (l) => disk.start(l), app, stt, tts, fish, memory, accounts, llm, online, log, hotkeys, openSettings, openCentral, capture, camara: async () => Buffer.from(await Promise.race([notch.webContents.executeJavaScript('__notch.camara()'), new Promise((_, no) => setTimeout(() => no(new Error('la cámara no respondió')), 9000))])).toString('base64'), ventana, ventanaTarea: (...a) => require('./tareas').ventana({ BrowserWindow, session, screen, log }, ...a), openCircle, onAppearance: applyConfig, ui: (ch, d) => { if (ch === 'view' && d.phase === 'listening' && cfg.get().pantalla === 'cursor') placeNotch(); if (ch === 'view' && d.phase !== 'idle') { demoTimers.forEach(clearTimeout); notch?.moveTop(); } ui(ch, d); } });
  extras = complementos.filter((c) => c.arranca).map((c) => c.arranca({ app, BrowserWindow, shell, dialog, safeStorage, handle, on, jarvis, online, accounts, secretos, cfg, log, TEST, ROOT }));
  wireIpc();
  for (const w of [stt, tts, llm]) {
    w.on('log', log);
    w.on('status', () => { toSettings('status', status()); ui('ready', allReady()); log(`${w.name}: ${w.ready ? 'listo' : w.error || (w.proc ? 'cargando' : 'en reposo')}`); });
  }
  palabra.on('log', log);
  palabra.on('message', trasPalabra);
  tts.on('started', () => {}); tts.on('message', (m) => { if (m.t === 'up') warmVoice(); });
  llm.on('started', () => { const c = cfg.get(); llm.send({ t: 'honor', v: trato(c.tratamiento, c.paleta), paleta: c.paleta }); });
  createNotch();
  tts.start(); stt.start(); // la conversación se carga la primera vez que hace falta
  stt.on('message', (m) => { if (m.t === 'ready') manageMemory(); });
  setInterval(manageMemory, Math.min(15000, REST_MS / 2));

  const icon = nativeImage.createFromPath(path.join(ROOT, 'assets', 'bandeja.png'));
  tray = new Tray(icon); tray.setToolTip('Jarvis'); tray.on('click', () => openCentral()); refreshTray();
  for (const ev of ['display-added', 'display-removed', 'display-metrics-changed']) screen.on(ev, () => { pantallas = null; setTimeout(() => placeNotch(true), 400); });
  // Otras ventanas "siempre visibles" pueden taparlo; se reafirma de vez en cuando.
  setInterval(() => { if (notch && !notch.isDestroyed()) notch.setAlwaysOnTop(true, 'screen-saver'); }, 5000);

  hotkeys.on('armed', () => jarvis.armed()); hotkeys.on('disarmed', () => jarvis.disarmed());
  hotkeys.on('tap', (m) => jarvis.tap(m)); hotkeys.on('hold', (m) => jarvis.hold(m));
  hotkeys.on('release', () => jarvis.release()); hotkeys.on('abort', () => jarvis.abort());
  hotkeys.on('circulo', startCircle);
  hotkeys.on('escape', () => jarvis.cancel()); hotkeys.on('freno', () => { if (jarvis.tareas.vivas.length) { jarvis.tareas.hace({ que: 'todo' }); jarvis.cancel(); jarvis.flash('Todo detenido'); } });
  if (!TEST) hotkeys.start();

  if (cfg.get().ubicacionAuto) setTimeout(() => tools.here(log), 12000); // así la primera pregunta no espera
  setTimeout(() => tools.refreshApps().then((n) => { log(`aplicaciones: ${n}`); toSettings('apps', n); }).catch((e) => log('aplicaciones: ' + e.message)), tools.appCount() ? 20000 : 1500);
  if (cfg.get().bienvenida && !TEST) openSettings();
  log('Jarvis iniciado'); jarvis.recuperaClase();
  notch.webContents.once('did-finish-load', () => setTimeout(() => { if (!actualiza.confirma()) return; log('actualizado a ' + actualiza.version); if (!TEST) tray.displayBalloon({ title: 'Jarvis está al día', content: `Ya tiene la versión ${actualiza.version}.` }); }, 1500));
  if (!TEST) { setTimeout(vigilaVersion, 45000); setInterval(vigilaVersion, 12 * 3600000); }
  if (TEST) require(path.resolve(TEST))({ oyePalabra, extras, secretos, search, app, jarvis, disk, fish, memory, accounts, online, startCircle, openWriter, get escribir() { return escribir; }, capture, get hoja() { return hoja; }, get informe() { return informe; }, get circulo() { return circulo; }, stt, tts, llm, cfg, applyConfig, openSettings, log, hotkeys, demo, quit, get notch() { return notch; }, get ajustes() { return ajustes; }, openCentral, ventana, get central() { return central; } });
});
