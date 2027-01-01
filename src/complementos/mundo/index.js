'use strict';
// El mundo en vivo: aviones, sismos, satélites y más, con God's Eye View. Sin él instalado, Gemini ni se entera de que existe.
const path = require('path'), { Globo } = require('./globo');
const MUNDIAL = ['sismos', 'ciclones', 'lanzamientos'], CAPA = { aviones: 'flights', militares: 'military', sismos: 'earthquakes', incendios: 'local-firms', ciclones: 'weather-cyclones', satelites: 'satellites', lanzamientos: 'rocket-launches', camaras: 'cctv', lluvia: 'weather-radar' };
const QUE = ['ver', 'aviones', 'vuelo', 'militares', 'sismos', 'incendios', 'ciclones', 'satelites', 'paso', 'lanzamientos', 'resumen', 'camaras', 'lluvia'];
/** Qué se le pregunta al globo: [herramienta, argumentos]. */
function pregunta({ que, lugar, nombre }) {
  const area = lugar ? { area: { place: lugar } } : {}, sitio = { location: { place: lugar } };
  switch (que) {
    case 'aviones': return ['aircraft_in_area', { ...area, airborne_only: true, limit: 12 }];
    case 'vuelo': return ['find_aircraft', { callsign: nombre.replace(/[^a-z0-9]/gi, '').toUpperCase(), limit: 3 }];
    case 'sismos': return ['get_earthquakes', { ...area, limit: 8 }]; case 'incendios': return ['get_active_fires', { ...area, limit: 8 }]; case 'ciclones': return ['get_cyclones', area]; case 'lanzamientos': return ['get_recent_launches', { limit: 5 }];
    case 'satelites': return ['satellites_overhead', { ...sitio, group: 'visual', limit: 8 }]; case 'paso': return ['next_satellite_pass', { ...sitio, ...(nombre ? { satellite: nombre } : {}) }]; case 'resumen': return ['situation_brief', area]; case 'camaras': return ['find_cctv_cameras', { ...area, limit: 5 }];
    default: return ['show_in_gods_eye_view', { ...(lugar ? area : { camera: { lat: 4.6, lon: -74.1, altitude_m: 15000000 } }), layers: que === 'ver' ? ['flights', 'earthquakes'] : [CAPA[que]] }];
  }
}
const herramientas = ({ fn, S }) => (!new Globo().instalado ? [] : [
  fn('mundo', "God's Eye View: el planeta en vivo en un globo 3D. Úsala para aviones que hay ahora en un lugar, dónde va un vuelo, sismos de las últimas 24 horas, huracanes activos, satélites y cuándo pasa la Estación Espacial, lanzamientos de cohetes, o si pide ver el globo. No sirve para barcos, comprar vuelos ni el clima.", {
    que: S('ver: abrir el globo en un lugar. vuelo: uno concreto. militares: aviones militares. paso: cuándo pasa un satélite. satelites: los que hay encima ahora. resumen: todo lo que ocurre en un lugar', QUE),
    lugar: S('Ciudad, país o región con su país, solo si lo menciona; vacío si es donde está el usuario o el mundo entero'), nombre: S('El vuelo en código OACI de tres letras y número (Avianca 9525 es AVA9525, LATAM Colombia es ARE), o el nombre del satélite'),
    mostrar: { type: 'BOOLEAN', description: 'true si quiere verlo: muéstrame, enséñame, abre. false si solo pregunta' }, pregunta: S('La pregunta completa del usuario'),
  }, ['que', 'mostrar', 'pregunta']),
]);
const actos = ({ str, oneOf }) => ({
  mundo: (x) => { const que = oneOf(x.que, QUE), nombre = str(x.nombre, 60) || ''; if (!que || que === 'vuelo' && nombre.length < 2) return false; return { a: 'mundo', que, lugar: str(x.lugar, 120) || '', nombre, ver: !!x.mostrar || que === 'ver', v: str(x.pregunta, 500) || que }; },
});
const reglas = () => [
  [/^(?:abre|abreme|muestra|muestrame|open|show)(?: me)?(?: (?:el|the))? (?:god ?'?s eye(?: view)?|gods eye(?: view)?|god'?s? ?(?:side|sight|ice)|ojo de dios|globo(?: 3d| terraqueo)?|globe)$/, () => ({ a: 'mundo', que: 'ver', lugar: '', nombre: '', ver: true, v: 'abre el globo' })],
  [/^(?:cierra|close)(?: (?:el|the))? (?:god ?'?s eye(?: view)?|gods eye(?: view)?|ojo de dios|globo|globe)$/, () => ({ a: 'mundo', que: 'cerrar' })],
];
const en = [
  ['Aquí tiene el globo%.', 'Here is the globe%.'], ['Cerrado%.', 'Closed%.'], ['El globo no está instalado%.', 'The globe is not installed%.'], ['No pude consultar el globo ahora mismo%.', 'I could not check the globe right now%.'],
  ['Para eso el globo necesita una clave gratuita que aún no tiene%.', 'The globe needs a free key it does not have yet for that%.'], ['¿De qué lugar%?', 'Which place%?'],
];
/** Si pide verlo, se abre aunque el modelo olvide marcarlo. */
const VER = /\b(?:muestra\w*|muestre\w*|mostrar\w*|ensena\w*|abre\w*|quiero ver\w*|dejame ver\w*|verl[oa]s?|show|open|let me see)\b/;
/** El globo da metros por segundo; convertirlos aquí evita que el modelo los lea como kilómetros por hora. */
const enKmh = (x) => (Array.isArray(x) ? x.map(enKmh) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => { const kmh = /_mps$/.test(k); return [kmh ? k.replace(/_mps$/, '_kmh') : k, !kmh ? enKmh(v) : typeof v === 'number' ? Math.round(v * 3.6) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([a, b]) => [a, typeof b === 'number' && a !== 'count' ? Math.round(b * 3.6) : b])) : v]; })) : x);
async function mundo(j, act, alive = () => true) {
  const g = j.globo; if (act.que === 'cerrar') { g.cierra(); return j.h('Cerrado%.'); } if (!g.instalado) return j.h('El globo no está instalado%.');
  j.view('thinking', { text: act.v, sub: 'mirando el mundo' });
  if (act.que === 'ver' && !g.va) g.espera?.(); // tarda en encender: que se vea que va en camino
  try {
    let { lugar } = act;
    if (!lugar && !MUNDIAL.includes(act.que) && !['vuelo', 'ver'].includes(act.que)) { const c = await j.city(); lugar = c?.name || c || ''; if (!alive()) return null; if (!lugar) return { say: j.h('¿De qué lugar%?'), listen: true, followup: (t) => [{ ...act, lugar: t.replace(/[.¿?¡!]/g, '').trim() }] }; }
    const [n, a] = pregunta({ ...act, lugar }), r = await g.consulta(n, a); if (!alive()) return null;
    if ((act.ver || VER.test(require('../../main/intents').norm(j.lastText || ''))) && r.url) g.muestra(r.url); if (n === 'show_in_gods_eye_view') return j.h('Aquí tiene el globo%.');
    if (!j.useOnline) return r.resumen; // en inglés, pero es el dato
    return await j.speakOnline('read', `Ahora son las ${new Date().toLocaleString('es-CO', { dateStyle: 'full', timeStyle: 'short' })}, hora del usuario (${Intl.DateTimeFormat().resolvedOptions().timeZone}). Petición: ${act.v}\n\nResponde de viva voz con estos datos en vivo, en una a tres frases. Las horas vienen en UTC: dilas en la hora del usuario. Redondea las cifras; las velocidades ya vienen en kilómetros por hora. Nombra la aerolínea si reconoces el código; no leas coordenadas ni códigos internos. Si dicen que se contó en un recuadro, di «alrededor de». Si los datos no bastan, dilo.\n<datos>\n${r.resumen}\n${JSON.stringify(enKmh(r.datos)).slice(0, 6000)}\n</datos>`, { max: 300, note: `(Miré el globo en vivo) ${act.v}` }, alive, () => r.resumen);
  } catch (e) { j.log('mundo: ' + e.message); if (act.que === 'ver') g.espera?.('No se pudo encender el globo. Cierre esta ventana e inténtelo de nuevo.'); return alive() ? j.h(e.clave ? 'Para eso el globo necesita una clave gratuita que aún no tiene%.' : 'No pude consultar el globo ahora mismo%.') : null; }
}
const ESPERA = (t) => 'data:text/html;charset=utf-8,' + encodeURIComponent(`<title>God's Eye View</title><body style="margin:0;height:100vh;display:grid;place-items:center;background:#000;color:#9fd8e6;font:18px Segoe UI,sans-serif"><p role="status">${t}</p>`);
function arranca({ BrowserWindow, shell, jarvis, log, ROOT }) {
  const g = jarvis.globo = new Globo({ log }); let win = null, cayo = 0; const abierta = () => win && !win.isDestroyed(); g.ocupado = abierta; g.cierra = () => { if (abierta()) win.close(); };
  g.muestra = (url) => {
    g.usa(); if (!abierta()) {
      win = new BrowserWindow({ width: 1360, height: 860, title: "God's Eye View", icon: path.join(g.dir, 'dist', 'icons', 'icon-192.png'), backgroundColor: '#000000', autoHideMenuBar: true, webPreferences: { partition: 'persist:mundo', contextIsolation: true, sandbox: true, nodeIntegration: false } });
      win.setAppDetails({ appId: 'local.jarvis.mundo', relaunchCommand: `"${process.execPath}" "${ROOT}" --globo`, relaunchDisplayName: "God's Eye View" }); // su propio lugar en la barra de tareas
      const s = win.webContents.session; s.setPermissionRequestHandler((_w, p, ok) => ok(p === 'fullscreen')); s.setPermissionCheckHandler((_w, p) => p === 'fullscreen'); // ni micrófono ni ubicación: es una página ajena
      const yo = win; yo.webContents.on('render-process-gone', (_e, d) => { // la página 3D a veces se cae: vuelve sola una vez por minuto; si insiste, se cierra
        if (d.reason === 'clean-exit' || yo.isDestroyed()) return; log(`globo caído: ${d.reason} ${d.exitCode}`); const pronto = Date.now() - cayo < 60000; cayo = Date.now(); setTimeout(() => { if (!yo.isDestroyed()) pronto ? yo.close() : yo.webContents.reload(); }, 500);
      });
      win.webContents.setWindowOpenHandler(({ url: u }) => { if (/^https:\/\//i.test(u)) shell.openExternal(u); return { action: 'deny' }; });
    }
    const v = win; v.loadURL(url).catch((e) => log('globo: ' + e.message)); if (v.isMinimized()) v.restore(); v.show(); v.focus();
  };
  g.espera = (t = 'Encendiendo el globo…') => g.muestra(ESPERA(t));
  /** Desde el menú de la bandeja o el acceso directo (--globo): la ventana sale ya y el globo llega cuando termina de encender. */
  const abre = async () => {
    g.muestra(ESPERA(g.instalado ? 'Encendiendo el globo…' : 'God\u2019s Eye View no está instalado.')); if (!g.instalado) return; const yo = win;
    try { const r = await g.consulta(...pregunta({ que: 'ver', lugar: '' })); if (!yo.isDestroyed()) g.muestra(r.url); } catch (e) { log('globo: ' + e.message); if (!yo.isDestroyed()) g.muestra(ESPERA('No se pudo encender el globo. Cierre esta ventana e inténtelo de nuevo.')); }
  };
  if (process.argv.includes('--globo')) setTimeout(abre, 800);
  return { para: () => g.apaga(), args: (argv) => argv.includes('--globo') && (abre(), true), menu: g.instalado ? [{ label: "God's Eye View", click: abre }] : [], abre };
}
module.exports = { herramientas, actos, reglas, en, haz: { mundo }, arranca, pregunta, enKmh };
