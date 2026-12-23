// Panel de lectura: el texto completo de lo que es demasiado largo para decirlo. No toma el foco ni corta la voz.
const api = window.jarvis, $ = (id) => document.getElementById(id);
let spans = [], leyendo = false, tocado = 0;
function anade(l) { for (const { t, p } of l) { const s = document.createElement('span'); s.textContent = t; if (p || !$('texto').lastElementChild) $('texto').append(document.createElement('p')); else $('texto').lastElementChild.append(' '); $('texto').lastElementChild.append(s); spans.push(s); } alto(); }
function va(n) {
  document.querySelector('.va')?.classList.remove('va'); leyendo = n >= 0 && !!spans[n]; $('leer').textContent = leyendo ? 'Detener la voz' : 'Leer en voz alta';
  if (!leyendo) return; spans[n].classList.add('va'); if (Date.now() - tocado > 6000) spans[n].scrollIntoView({ block: 'nearest' }); // si está leyendo por su cuenta, no se le mueve
}
const alto = () => api.send('hojaAlto', document.querySelector('header').offsetHeight + document.querySelector('footer').offsetHeight + [...$('texto').children].reduce((a, p) => a + p.offsetHeight + 14, 24));
function abre(h) { if (!h) return; $('titulo').textContent = h.titulo; $('sub').textContent = h.sub || ''; $('aviso').textContent = ''; $('texto').replaceChildren(); spans = []; anade(h.frases); $('texto').scrollTop = 0; va(h.va ?? -1); }
api.on('hoja', (d) => { if (d.frases) abre(d); if (d.mas) anade(d.mas); if ('va' in d && !d.frases) va(d.va); });
api.on('config', (c) => { document.body.dataset.paleta = c.paleta; });
for (const e of ['wheel', 'pointerdown', 'keydown']) $('texto').addEventListener(e, () => { tocado = Date.now(); }, { passive: true });
$('leer').onclick = () => (leyendo ? api.send('action', 'clic') : api.send('hojaLeer'));
$('copiar').onclick = async () => { await api.invoke('hojaCopiar'); $('aviso').textContent = 'Copiado'; setTimeout(() => { $('aviso').textContent = ''; }, 2000); };
$('cerrar').onclick = () => api.send('hojaCerrar'); addEventListener('keydown', (e) => { if (e.key === 'Escape') api.send('hojaCerrar'); });
const i = await api.invoke('hoja'); document.body.dataset.paleta = i.paleta; abre(i.hoja); api.send('hojaLista');
