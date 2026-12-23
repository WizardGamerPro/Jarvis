const api = window.jarvis, $ = (s) => document.querySelector(s), el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
const size = (n) => (n >= 1073741824 ? (n / 1073741824).toLocaleString('es-CO', { maximumFractionDigits: 1 }) + ' GB' : Math.max(1, Math.round(n / 1048576)) + ' MB');
const GROUPS = [['temporales', 'Seguro de borrar', 'Temporales y cachés: los programas los recrean solos'], ['instaladores', 'Instaladores', 'Revíselos: suelen sobrar después de instalar'], ['repetidos', 'Repetidos', 'Mismo contenido; siempre se conserva una copia'], ['descargas', 'Descargas antiguas', 'Revíselas: más de 3 meses'], ['grandes', 'Grandes y sin cambios', 'Revíselos: más de 200 MB y 6 meses']];
const marked = new Set(), closed = new Set(); let st = null, note = '';
function total() { const l = (st?.items || []).filter((x) => marked.has(x.id)); $('#sel').textContent = l.length ? `${l.length} marcados, ${size(l.reduce((a, x) => a + x.size, 0))}` : 'Nada marcado'; $('#trash').disabled = !l.length; }
function paint(s) {
  const was = st?.phase; st = s;
  $('#drives').replaceChildren(...s.drives.map((d) => { const b = el('div', 'drive' + (d.free / d.total < 0.1 ? ' low' : ''), `${d.root[0]}:  ${size(d.free)} libres de ${size(d.total)}`), i = el('i'), f = el('b'); f.style.width = 100 * (1 - d.free / d.total) + '%'; i.append(f); b.append(i); return b; }));
  $('#again').disabled = s.phase === 'scan';
  $('#state').textContent = note || (s.phase === 'scan' ? `Analizando… ${s.files.toLocaleString('es-CO')} archivos. ${s.dir}` : s.phase === 'error' ? 'El análisis falló. Inténtelo de nuevo.' : s.phase === 'done' ? `${s.files.toLocaleString('es-CO')} archivos revisados.${s.partial.length ? ' Análisis incompleto por tiempo en: ' + s.partial.join(', ') + '.' : ''} Nada se borra hasta que usted lo marque y confirme.` : '');
  if (s.phase === 'scan') { if (was !== 'scan') { marked.clear(); $('#list').replaceChildren(); } return total(); }
  const ids = new Set(s.items.map((x) => x.id)); for (const i of marked) if (!ids.has(i)) marked.delete(i);
  const box = (key, title, sub, rows) => { const d = el('details'), h = el('summary', '', title); h.append(el('small', '', sub)); d.open = !closed.has(key); d.ontoggle = () => (d.open ? closed.delete(key) : closed.add(key)); d.append(h, ...rows); return d; };
  const out = GROUPS.flatMap(([k, t, sub]) => { const l = s.items.filter((x) => x.group === k); return l.length ? [box(k, `${t}: ${size(l.reduce((a, x) => a + x.size, 0))}`, sub, l.map((x) => {
    const r = el('label', 'row'), c = el('input'), n = el('span'), b = el('button', '', 'Ver'), m = el('small', '', x.why + ' · ' + x.file); c.type = 'checkbox'; c.checked = marked.has(x.id); c.onchange = () => { c.checked ? marked.add(x.id) : marked.delete(x.id); total(); };
    if (x.cloud) m.prepend(el('em', '', 'OneDrive: se borra también de la nube · ')); n.title = x.file + '\n' + x.why; n.append(x.name || x.file.split('\\').pop(), m); b.onclick = (e) => { e.preventDefault(); api.send('diskReveal', x.id); }; r.append(c, n, el('b', '', size(x.size)), b); return r;
  }))] : []; });
  if (s.folders?.length) out.push(box('carpetas', 'Lo que más ocupa', 'Solo informativo: no borre carpetas de programas a mano', s.folders.map((f) => { const r = el('div', 'row'); r.append(el('span', '', f.file), el('b', '', size(f.size))); return r; })));
  $('#list').replaceChildren(...out); total();
}
$('#trash').onclick = async () => { const r = await api.invoke('diskTrash', [...marked]); if (r) { note = `${r.ok} enviados a la papelera (${size(r.freed)})${r.fail ? `, ${r.fail} no se pudieron mover` : ''}. Vacíe la papelera para liberar el espacio.`; paint(await api.invoke('diskState')); note = ''; } };
$('#again').onclick = () => api.send('diskStart'); $('#bin').onclick = () => api.send('diskBin'); $('#clean').onclick = () => api.send('diskClean');
api.on('disk', paint); paint(await api.invoke('diskState'));
