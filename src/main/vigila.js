'use strict';
// «Avíseme cuando…»: mira algo en internet cada varias horas y avisa solo si pasó y es nuevo. Idea de los monitores de OpenJarvis (Apache 2.0); código propio.
const HORA = 3600000, MAX = 8;
/** La que ya toca revisar, o nada. */
const toca = (l, now = Date.now()) => l.find((x) => now - x.t >= x.cada);
/** Lista con la vigilancia nueva; null si ya hay demasiadas. Cada revisión gasta una búsqueda gratuita: mínimo tres horas. */
function pon(l, { que, consulta, horas }, now = Date.now()) {
  const otras = l.filter((x) => x.que.toLowerCase() !== que.toLowerCase()); if (otras.length >= MAX) return null;
  return [...otras, { que, consulta: consulta || que, cada: Math.min(168, Math.max(3, Math.round(+horas) || 6)) * HORA, t: now - 1000 * HORA, visto: '' }];
}
/** { l, aviso }: la lista con esa revisión anotada y lo que hay que decir, si algo. */
async function revisa(l, x, { busca, piensa }, now = Date.now()) {
  let dice = '';
  try {
    const r = await busca(x.consulta);
    if (r.length) dice = (await piensa(`Hoy es ${new Date(now).toLocaleString('es-CO', { dateStyle: 'full', timeStyle: 'short' })}. El usuario pidió que le avisaras de esto: ${x.que}\nLo último que ya le avisaste: ${x.visto || 'nada'}\n\nSegún los resultados de internet de abajo, ¿ya pasó, y es distinto de lo que ya le avisaste? Si no, o si no está claro, responde solo NADA. Si sí, díselo en una o dos frases, con el dato y el sitio de donde sale.\n\n${r.map((i) => `[${i.site}] ${i.title}\n${i.text.slice(0, 1500)}`).join('\n\n')}`)).trim();
  } catch { /* sin red o sin cupo: se intenta en la siguiente */ }
  const aviso = dice && !/^\W*nada\b/i.test(dice) ? dice : '';
  return { aviso, l: l.map((o) => (o.que === x.que ? { ...o, t: now, visto: aviso || o.visto } : o)) };
}
module.exports = { toca, pon, revisa, HORA };
