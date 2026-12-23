// Tablero de un informe de investigación: avance, bloques con gráficas, análisis y fuentes. Todo se escribe como texto, nunca como HTML.
const api = window.jarvis, $ = (id) => document.getElementById(id);
let d = null;
const el = (t, p = {}, ...h) => { const e = Object.assign(document.createElement(t), p); e.append(...h.filter((x) => x != null)); return e; };
const S = (t, a = {}, txt) => { const e = document.createElementNS('http://www.w3.org/2000/svg', t); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); if (txt != null) e.textContent = txt; return e; };
const num = (v) => v.toLocaleString('es-CO', { maximumFractionDigits: 4 }), corto = (v) => (Math.abs(v) >= 1e4 ? v.toLocaleString('es-CO', { notation: 'compact', maximumFractionDigits: 1 }) : num(v));
const fecha = (t) => new Date(t).toLocaleString('es-CO', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' });
const conUnidad = (b, v) => `${num(v)} ${b.unidad || ''}`.trim();

function nota(e, b, x, f) {
  const n = $('nota'); n.replaceChildren(el('b', { textContent: conUnidad(b, x.valor) }), x.etiqueta, el('br'), 'Fuente: ' + (f[x.fuente - 1]?.site || '')); n.hidden = false;
  n.style.left = Math.min(e.clientX + 14, innerWidth - n.offsetWidth - 12) + 'px'; n.style.top = Math.max(8, e.clientY - n.offsetHeight - 12) + 'px';
}
const sinNota = () => { $('nota').hidden = true; };
function barras(b, f) {
  const v = b.datos.map((x) => x.valor), lo = Math.min(0, ...v), hi = Math.max(0, ...v), k = 100 / (hi - lo || 1);
  return el('div', { className: 'barras' }, ...b.datos.flatMap((x) => {
    const a = (Math.min(0, x.valor) - lo) * k, w = Math.abs(x.valor) * k, i = el('i', { className: x.valor < 0 ? 'neg' : '' }), t = el('b', { textContent: num(x.valor) }), p = el('div', { className: 'pista' }, i, t);
    i.style.left = a + '%'; i.style.width = `max(2px, ${w}%)`; t.style.left = a + w + '%';
    p.onpointermove = (e) => nota(e, b, x, f); p.onpointerleave = sinNota;
    return [el('span', { className: 'n', textContent: x.etiqueta }), p];
  }));
}
/** Marcas redondas (1, 2, 2,5 o 5 por potencia de diez) que cubren los datos. */
function marcas(lo, hi) {
  const bruto = (hi - lo || Math.abs(hi) || 1) / 4, p = 10 ** Math.floor(Math.log10(bruto)), paso = [1, 2, 2.5, 5, 10].map((x) => x * p).find((x) => x >= bruto), l = [];
  for (let v = Math.floor(lo / paso) * paso; ; v += paso) { l.push(+v.toPrecision(12)); if (v >= hi) return l; }
}
function linea(b, f, W, H) {
  const v = b.datos.map((x) => x.valor), min = Math.min(...v), max = Math.max(...v), m = marcas(min >= 0 && min < max * 0.7 ? 0 : min, max), lo = m[0], hi = m.at(-1);
  const L = Math.max(...m.map((x) => corto(x).length)) * 8 + 10, R = 24, T = 26, B = 26, n = v.length, x = (i) => L + (i * (W - L - R)) / (n - 1), y = (a) => T + ((hi - a) / (hi - lo)) * (H - T - B), pts = v.map((a, i) => `${x(i)},${y(a)}`);
  const s = S('svg', { viewBox: `0 0 ${W} ${H}`, height: H, role: 'img', 'aria-label': `${b.titulo}. De ${conUnidad(b, v[0])} en ${b.datos[0].etiqueta} a ${conUnidad(b, v.at(-1))} en ${b.datos.at(-1).etiqueta}` });
  for (const a of m) s.append(S('line', { class: 'reja', x1: L, x2: W - R, y1: y(a), y2: y(a) }), S('text', { x: L - 8, y: y(a) + 4, 'text-anchor': 'end' }, corto(a)));
  const cada = Math.ceil((Math.max(...b.datos.map((q) => q.etiqueta.length)) * 7.5 + 14) / ((W - L - R) / (n - 1)));
  b.datos.forEach((q, i) => { if ((n - 1 - i) % cada === 0) s.append(S('text', { x: x(i), y: H - 6, 'text-anchor': i === n - 1 ? 'end' : i ? 'middle' : 'start' }, q.etiqueta)); });
  s.append(S('path', { class: 'area', d: `M${pts.join('L')}L${x(n - 1)},${y(lo)}L${L},${y(lo)}Z` }), S('polyline', { class: 'linea', points: pts.join(' ') }));
  const cruz = S('line', { class: 'cruz', y1: T, y2: H - B, visibility: 'hidden' }), punto = S('circle', { r: 5, cx: x(n - 1), cy: y(v.at(-1)) });
  s.append(cruz, punto, S('text', { class: 'fin', x: x(n - 1), y: y(v.at(-1)) - 12, 'text-anchor': 'end' }, num(v.at(-1))));
  s.addEventListener('pointermove', (e) => { const r = s.getBoundingClientRect(), i = Math.max(0, Math.min(n - 1, Math.round((((e.clientX - r.left) * W) / r.width - L) / ((W - L - R) / (n - 1))))); cruz.setAttribute('x1', x(i)); cruz.setAttribute('x2', x(i)); cruz.setAttribute('visibility', 'visible'); punto.setAttribute('cx', x(i)); punto.setAttribute('cy', y(v[i])); nota(e, b, b.datos[i], f); });
  s.addEventListener('pointerleave', () => { cruz.setAttribute('visibility', 'hidden'); punto.setAttribute('cx', x(n - 1)); punto.setAttribute('cy', y(v.at(-1))); sinNota(); });
  return s;
}
const tabla = (c, filas) => el('div', { className: 'tabla' }, el('table', {}, el('thead', {}, el('tr', {}, ...c.map((x) => el('th', { textContent: x, scope: 'col' })))), el('tbody', {}, ...filas.map((f) => el('tr', {}, ...f.map((x) => el('td', { textContent: x })))))));
const puntos = (l) => el('ul', {}, ...l.map((x) => el('li', { textContent: x })));
function bloque(b, i, r, foco) {
  const f = r.fuentes, grafica = b.tipo === 'barras' || b.tipo === 'linea', usa = [...new Set(b.datos ? b.datos.map((x) => x.fuente) : b.fuentes || [])].filter(Boolean);
  const caja = el('article', { className: 'bloque b-' + b.tipo }, el('div', {}, el('h2', { textContent: b.titulo }), foco ? null : el('button', { className: 'mas', textContent: 'Agrandar', ariaLabel: 'Agrandar ' + b.titulo, onclick: () => api.send('informeFoco', i) })), b.unidad ? el('p', { className: 'unidad', textContent: b.unidad }) : null);
  caja.pinta = () => { // necesita el ancho real, así que se dibuja ya colocada
    if (b.tipo === 'cifras') caja.append(el('div', { className: 'valores' }, ...b.datos.map((x) => el('p', {}, el('b', { textContent: x.valor }), el('span', { textContent: x.etiqueta })))));
    if (b.tipo === 'barras') caja.append(barras(b, f));
    if (b.tipo === 'linea') caja.append(linea(b, f, Math.max(280, caja.clientWidth - (foco ? 64 : 40)), foco ? Math.max(300, innerHeight - 330) : 240));
    if (b.tipo === 'tabla') caja.append(tabla(b.columnas, b.filas));
    if (b.tipo === 'texto') caja.append(puntos(b.puntos));
    const pie = el('div', { className: 'pie' }, usa.length ? 'Fuentes:' : null, ...usa.map((n) => el('button', { textContent: f[n - 1].site || f[n - 1].title, title: f[n - 1].title, onclick: () => api.send('informeFuente', n - 1) })));
    if (grafica) pie.append(el('details', {}, el('summary', { textContent: 'Ver los datos en tabla' }), tabla(['', b.unidad || 'Valor', 'Fuente'], b.datos.map((x) => [x.etiqueta, num(x.valor), f[x.fuente - 1].site]))));
    if (pie.childNodes.length) caja.append(pie);
  };
  return caja;
}
function informe(r, foco) {
  document.title = r.titulo;
  if (r.bloques[foco]) { const c = bloque(r.bloques[foco], foco, r, true); $('cuerpo').replaceChildren(c); return c.pinta(); }
  const sec = (t, ...h) => el('section', {}, el('h2', { textContent: t }), ...h), cajas = r.bloques.map((b, i) => bloque(b, i, r)); let col = 0;
  cajas.forEach((c, i) => { if (r.bloques[i].tipo === 'cifras') { if (col && i) cajas[i - 1].classList.add('ancho'); col = 0; } else col ^= 1; }); if (col) cajas.at(-1).classList.add('ancho'); // sin huecos en la rejilla
  $('cuerpo').replaceChildren(el('h1', { textContent: r.titulo }), el('p', { className: 'sub', textContent: `${r.fuentes.length} fuentes consultadas, ${fecha(r.fecha)}` }), el('div', { className: 'resumen' }, el('p', { textContent: r.resumen })), el('div', { className: 'bloques' }, ...cajas),
    el('div', { className: 'lectura' }, el('div', {}, r.analisis.length ? sec('Análisis', ...r.analisis.map((x) => el('p', { textContent: x }))) : null), el('div', {}, r.conclusiones.length ? sec('Conclusiones', puntos(r.conclusiones)) : null, r.dudas.length || r.quitadas ? sec('Con cautela', puntos([...r.dudas, ...(r.quitadas ? [`Descarté ${r.quitadas === 1 ? 'una cifra' : r.quitadas + ' cifras'} que no encontré en la fuente citada.`] : []), 'El análisis lo escribió un modelo a partir de estas fuentes; confirme lo importante en el original.'])) : null)),
    el('div', { className: 'fuentes' }, el('h2', { textContent: 'Fuentes' }), el('ol', {}, ...r.fuentes.map((x, i) => el('li', {}, el('button', { onclick: () => api.send('informeFuente', i) }, x.title || x.site, el('small', { textContent: x.site })))))));
  for (const c of cajas) c.pinta();
}
function avance(p) {
  document.title = 'Investigando'; const h = p.hechas || 0, FASE = { plan: 'Preparando las búsquedas', fuentes: 'Leyendo las fuentes', analisis: 'Comparando las fuentes y armando el informe' };
  const viejas = document.querySelectorAll('.fuente').length;
  $('cuerpo').replaceChildren(el('h1', { textContent: p.tema }), el('p', { className: 'sub', role: 'status', textContent: FASE[p.fase] }), el('div', { className: 'avance' },
    el('div', {}, el('h2', { textContent: 'Búsquedas' }), el('ol', {}, ...p.busquedas.map((q, i) => el('li', { className: i < h ? 'ya' : '', textContent: q })))),
    el('div', {}, el('h2', { textContent: 'Fuentes' }), el('ol', {}, ...p.fuentes.map((x, i) => el('li', { className: i < viejas ? 'ya' : 'ya fuente', textContent: x.site }))))));
}
function pinta(x, arriba) {
  d = x; if (!x) return; sinNota(); $('aviso').textContent = '';
  $('volver').hidden = !(x.r && x.foco >= 0); $('word').hidden = !x.r; $('lista').hidden = !!x.paso; document.body.classList.toggle('foco', !!x.r && x.foco >= 0);
  if (x.paso) avance(x.paso); else if (x.r) informe(x.r, x.foco ?? -1);
  else if (x.lista) { document.title = 'Mis informes'; $('cuerpo').replaceChildren(el('h1', { textContent: 'Mis informes' }), x.lista.length ? el('ul', { className: 'guardados' }, ...x.lista.map((r) => el('li', {}, el('button', { onclick: () => api.send('informeAbre', r.id) }, r.titulo, el('small', { textContent: fecha(r.fecha) }))))) : el('p', { className: 'sub', textContent: 'Todavía no hay ninguno. Diga «investiga» y el tema.' })); }
  if (arriba) $('cuerpo').scrollTop = 0;
}
api.on('informe', (x) => pinta(x, true)); api.on('config', (c) => { document.body.dataset.paleta = c.paleta; });
$('lista').onclick = () => api.send('informeLista'); $('volver').onclick = () => api.send('informeFoco', -1);
$('word').onclick = async () => { $('word').disabled = true; $('aviso').textContent = await api.invoke('informeWord'); $('word').disabled = false; };
addEventListener('keydown', (e) => { if (e.key === 'Escape' && d?.foco >= 0) api.send('informeFoco', -1); });
let t; addEventListener('resize', () => { clearTimeout(t); t = setTimeout(() => d?.r && pinta(d), 120); });
const i = await api.invoke('informe'); document.body.dataset.paleta = i.paleta; pinta(i.informe, true); api.send('informeListo');
