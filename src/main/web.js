'use strict';
// Información actual de fuentes abiertas, sin clave: Open-Meteo (clima), datos.gov.co (dólar) y Google Noticias (titulares).
const { norm } = require('./intents'), { clock } = require('./text');
const SKY = [[0, 'despejado'], [2, 'parcialmente nublado'], [3, 'nublado'], [48, 'con niebla'], [57, 'con llovizna'], [67, 'con lluvia'], [77, 'con nieve'], [82, 'con aguaceros'], [86, 'con nieve'], [99, 'con tormenta']];
const sky = (c) => SKY.find(([n]) => c <= n)?.[1] || 'variable';
const DAYS = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
async function get(url, type = 'json') { const r = await fetch(url, { signal: AbortSignal.timeout(8000) }); if (!r.ok) throw new Error('respondió ' + r.status); return r[type](); }

/** "mañana en Cali" → { day: 'AAAA-MM-DD', city: 'Cali' } */
function when(text, now = new Date()) {
  const raw = String(text || '').replace(/[¿?.,]/g, ' ').trim(), n = norm(raw).replace(/\b(?:en|por|de) la manana\b/g, ' '), add = (k) => { const d = new Date(now); d.setDate(d.getDate() + k); return iso(d); };
  const wd = DAYS.findIndex((d) => new RegExp(`\\b${d}\\b`).test(n));
  const day = /\bpasado manana\b/.test(n) ? add(2) : /\bmanana\b/.test(n) ? add(1) : wd >= 0 ? add((wd - now.getDay() + 7) % 7 || 7) : add(0);
  const m = raw.match(/\ben ((?!la (?:mañana|tarde|noche))[\p{L} ]+?)(?: (?:hoy|mañana|pasado|ahora|este|esta|el)\b.*)?$/iu);
  return { day, city: m ? m[1].trim() : '' };
}
/** "Malibú" o "Cartagena, España" → lugar. Entre homónimos gana el más poblado, con ventaja para Colombia. */
async function place(text) {
  if (text?.latitude != null) return text; // ya es un lugar: la ubicación del equipo
  const [city, ...more] = String(text).split(',').map((x) => x.trim()), zone = norm(more.join(' ')).trim();
  const g = (await get(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=10&language=es`)).results || [];
  const l = zone ? g.filter((x) => norm(`${x.admin1 || ''} ${x.country || ''}`).includes(zone)) : g, w = (x) => (x.population || 1) * (x.country_code === 'CO' ? 20 : 1);
  return l.sort((a, b) => w(b) - w(a))[0] || null;
}
const local = (s) => { const [y, m, d, h, i] = s.match(/\d+/g).map(Number); return new Date(y, m - 1, d, h, i); }; // hora del lugar, tal cual
const tall = (h) => { const r = Math.round(h * 2) / 2; return r < 0.5 ? 'menos de medio metro' : r === 0.5 ? 'medio metro' : r === 1 ? 'un metro' : r === 1.5 ? 'metro y medio' : `${Math.floor(r)} metros${r % 1 ? ' y medio' : ''}`; };
/** Estimación orientativa para surfear: altura de ola en metros, periodo en segundos, viento en km/h. */
const surf = (h, period, wind) => (h > 2.5 || wind > 45 ? 'peligrosas' : h < 0.5 ? 'flojas' : h >= 0.7 && period >= 8 && wind < 25 ? 'buenas' : 'aceptables');
/** Altura de ola contada como los surfistas, igual que en la película. */
const body = (h) => (h < 0.5 ? 'hasta la rodilla' : h < 0.9 ? 'hasta la cintura' : h < 1.5 ? 'de la cintura a los hombros' : h < 2 ? 'por encima de la cabeza' : 'de ' + tall(h));
/** Próxima marea alta a partir del nivel del mar hora a hora, o null si apenas hay marea. */
function tide(times, level, now) {
  if (Math.max(...level) - Math.min(...level) < 0.15) return null;
  for (let i = 1; i < level.length - 1; i++) {
    const [a, b, c] = [level[i - 1], level[i], level[i + 1]]; if (!(b >= a && b > c)) continue;
    const at = new Date(local(times[i]).getTime() + (a - c) / (2 * (a - 2 * b + c)) * 3600000); // vértice de la parábola
    if (at > now) return at;
  }
  return null;
}
/** Olas y marea, o null si el lugar no tiene costa. */
async function sea(city, film) {
  const p = await place(city); if (!p) return null;
  const at = `latitude=${p.latitude}&longitude=${p.longitude}&timezone=auto`;
  const [m, f] = await Promise.all([get(`https://marine-api.open-meteo.com/v1/marine?${at}&current=wave_height&daily=wave_height_max,wave_period_max&hourly=sea_level_height_msl&forecast_days=2&cell_selection=sea`), get(`https://api.open-meteo.com/v1/forecast?${at}&daily=wind_speed_10m_max&forecast_days=1`)]);
  const h = m.daily.wave_height_max[0]; if (h == null) return null;
  const now = local(m.current.time), high = m.hourly.sea_level_height_msl.includes(null) ? null : tide(m.hourly.time, m.hourly.sea_level_height_msl, now);
  if (film) return `Las condiciones del mar son ${surf(h, m.daily.wave_period_max[0], f.daily.wind_speed_10m_max[0])}, con olas ${body(h)}.` + (high ? ` La marea alta será ${high.getDate() === now.getDate() ? '' : 'mañana '}a ${clock(high)}.` : '');
  return `Las condiciones para surfear son ${surf(h, m.daily.wave_period_max[0], f.daily.wind_speed_10m_max[0])}, con olas de ${tall(h).startsWith('menos') ? '' : 'hasta '}${tall(h)}.` + (high ? ` La marea alta será ${high.getDate() === now.getDate() ? '' : 'mañana '}a ${clock(high)}.` : '');
}
/** Clima de ahora y olas (sin costa, la previsión del día), breve como el saludo de la película: la escena original dura 11 segundos. */
const SCENE = { despejado: 'con cielo despejado', 'parcialmente nublado': 'con nubes dispersas', nublado: 'con cielo nublado', variable: 'con cielo variable' };
async function scene(city, coast) {
  const p = await place(city); if (!p) return null;
  const [f, waves] = await Promise.all([get(`https://api.open-meteo.com/v1/forecast?latitude=${p.latitude}&longitude=${p.longitude}&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=1`), coast ? sea(city, true).catch(() => null) : null]);
  const r = Math.round, d = f.daily, s = sky(f.current.weather_code), rain = d.precipitation_probability_max[0];
  return `El clima en ${p.name} es de ${r(f.current.temperature_2m)} grados ${SCENE[s] || s}. ` + (waves || `Hoy irá de ${r(d.temperature_2m_min[0])} a ${r(d.temperature_2m_max[0])} grados${rain == null ? '' : `, con ${rain} por ciento de probabilidad de lluvia`}.`);
}
/** Índice ultravioleta y puesta del sol, o null si ya anocheció. */
async function sun(city) {
  const p = await place(city); if (!p) return null;
  const f = await get(`https://api.open-meteo.com/v1/forecast?latitude=${p.latitude}&longitude=${p.longitude}&timezone=auto&current=uv_index&daily=uv_index_max,sunset&forecast_days=1`);
  const uv = Math.round(f.daily.uv_index_max[0]), set = local(f.daily.sunset[0]), now = local(f.current.time); if (now >= set) return null;
  return (now.getHours() < 15 ? `El índice ultravioleta llegará a ${uv}, ${uv < 3 ? 'bajo' : uv < 6 ? 'moderado' : uv < 8 ? 'alto' : uv < 11 ? 'muy alto' : 'extremo'}.${uv >= 6 ? ' Use protector solar.' : ''} ` : '') + `El sol se pondrá a ${clock(set)}.`;
}
/** Devuelve la frase lista, o null si no encuentra la ciudad. */
async function weather(city, day, now = new Date()) {
  const p = await place(city); if (!p) return null;
  const f = await get(`https://api.open-meteo.com/v1/forecast?latitude=${p.latitude}&longitude=${p.longitude}&current=temperature_2m,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&forecast_days=14`);
  const i = f.daily.time.indexOf(day); if (i < 0) return `Solo tengo el pronóstico de ${p.name} para las próximas dos semanas%.`;
  const r = Math.round, rain = f.daily.precipitation_probability_max[i], today = day === iso(now), d = new Date(day + 'T12:00');
  const tomorrow = new Date(now); tomorrow.setDate(tomorrow.getDate() + 1);
  const name = today ? 'hoy' : day === iso(tomorrow) ? 'mañana' : 'el ' + d.toLocaleDateString('es-CO', { weekday: 'long' });
  return (today ? `En ${p.name} hay ${r(f.current.temperature_2m)} grados y está ${sky(f.current.weather_code)}%. Hoy` : `En ${p.name}, ${name} estará ${sky(f.daily.weather_code[i])}%,`)
    + ` ${today ? 'irá' : 'con temperaturas'} de ${r(f.daily.temperature_2m_min[i])} a ${r(f.daily.temperature_2m_max[i])} grados` + (rain == null ? '.' : `, con ${rain} por ciento de probabilidad de lluvia.${rain >= 50 ? ' Le conviene llevar sombrilla.' : ''}`);
}
async function dollar() {
  const [d] = await get('https://www.datos.gov.co/resource/32sa-8pi3.json?$limit=1&$order=vigenciadesde%20DESC');
  const date = new Date(d.vigenciadesde), v = Number(d.valor); if (!(v > 0)) throw new Error('sin dato');
  return `La TRM del dólar es de ${Math.round(v).toLocaleString('es-CO')} pesos colombianos%, vigente desde el ${date.toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long' })}.`;
}
const text = (s) => s.replace(/<!\[CDATA\[|\]\]>/g, '').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/<[^>]+>/g, '').trim();
function parseNews(xml, max = 15) {
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, max).map(([, b]) => {
    const f = (t) => text(b.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`))?.[1] || ''), source = f('source'), title = f('title');
    return { title: source && title.endsWith(' - ' + source) ? title.slice(0, -source.length - 3) : title, source, at: Date.parse(f('pubDate')) || 0 };
  }).filter((x) => x.title);
}
/** Titulares recientes: los generales del país o los de un tema. */
async function news(query) {
  if (/^(?:noticias )?(?:internacional(?:es)?|del? mundo|mundial(?:es)?|mundo)$/.test(norm(query || '').trim())) return parseNews(await get('https://news.google.com/rss/headlines/section/topic/WORLD?hl=es-419&gl=CO&ceid=CO:es-419', 'text'));
  const q = query ? `/search?q=${encodeURIComponent(query + ' when:14d')}&` : '?', tail = 'hl=es-419&gl=CO&ceid=CO:es-419';
  return parseNews(await get(`https://news.google.com/rss${q}${tail}`, 'text'));
}
module.exports = { get, body, scene, sea, sun, surf, tall, tide, when, weather, dollar, news, parseNews };
