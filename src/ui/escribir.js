// Mensaje por escrito con archivos: se eligen, se arrastran o se pegan.
const api = window.jarvis, $ = (s) => document.querySelector(s), text = $('#t'), MAX = 5;
let list = [], busy = false;
const say = (m = '') => { $('#m').textContent = m; size(); };
function size() { text.style.height = 'auto'; text.style.height = Math.max(46, Math.min(150, text.scrollHeight)) + 'px'; api.send('writeSize', Math.ceil($('#f').getBoundingClientRect().height)); }
function draw() {
  $('#l').replaceChildren(...list.map((x) => { const s = document.createElement('span'), b = document.createElement('b'), q = document.createElement('button'); if (x.image) { const i = new Image(); i.src = 'data:image/jpeg;base64,' + x.image; i.alt = ''; s.append(i); } b.textContent = b.title = x.name; q.type = 'button'; q.textContent = '×'; q.setAttribute('aria-label', 'Quitar ' + x.name); q.onclick = () => { list = list.filter((y) => y !== x); draw(); text.focus(); }; s.append(b, q); return s; }));
  size();
}
/** Como mucho 1600 px de lado, como las capturas. */
async function shrink(f) {
  const b = await createImageBitmap(f), k = Math.min(1, 1600 / Math.max(b.width, b.height)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(b.width * k)); c.height = Math.max(1, Math.round(b.height * k));
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(b, 0, 0, c.width, c.height); b.close(); return c.toDataURL('image/jpeg', 0.85).split(',')[1];
}
async function add(files) {
  if (busy) return; busy = true; let m = '';
  for (const f of files) {
    if (list.length >= MAX) { m = `Puede adjuntar hasta ${MAX} archivos a la vez.`; break; }
    try { if (f.type.startsWith('image/') && f.type !== 'image/svg+xml') list.push({ name: f.name || 'Imagen', image: await shrink(f) }); else { const path = api.pathOf(f); if (!path) throw 0; if (!list.some((x) => x.path === path)) list.push({ name: f.name, path }); } } catch { m = `No pude abrir ${f.name || 'esa imagen'}.`; }
  }
  busy = false; draw(); say(m); text.focus();
}
const close = () => api.send('writeClose');
$('#a').onclick = () => $('#i').click(); $('#x').onclick = close;
$('#i').onchange = (e) => { add([...e.target.files]); e.target.value = ''; };
text.oninput = size;
text.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); $('#f').requestSubmit(); } };
addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
addEventListener('paste', (e) => { const f = [...e.clipboardData.files]; if (f.length) { e.preventDefault(); add(f); } });
addEventListener('dragover', (e) => { e.preventDefault(); document.body.classList.add('sobre'); });
addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('sobre'); });
addEventListener('drop', (e) => { e.preventDefault(); document.body.classList.remove('sobre'); add([...e.dataTransfer.files]); });
$('#f').onsubmit = async (e) => { e.preventDefault(); if (busy || (!text.value.trim() && !list.length)) return; busy = true; const r = await api.invoke('writeSend', { text: text.value, list }); busy = false; if (r !== true) say(r); };
const c = await api.invoke('state'); document.documentElement.style.setProperty('--accent', c.config.acento); text.placeholder = `Escriba a ${c.config.nombre}, o arrastre aquí un archivo`; text.ariaLabel = `Mensaje para ${c.config.nombre}`; size(); text.focus(); api.send('writeReady');
