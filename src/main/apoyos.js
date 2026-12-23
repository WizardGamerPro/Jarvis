'use strict';
// Agentes de apoyo: otros servicios con uso gratuito que ayudan a Gemini cuando falla o cuando hay mucho código que escribir.
/** para: qué trabajos se les confía. aire: lugar extra para que el modelo piense antes de contestar. */
const APOYOS = {
  openrouter: { nombre: 'OpenRouter', url: 'https://openrouter.ai/api/v1', crear: 'https://openrouter.ai/settings/keys', para: ['web', 'informe', 'ask'], aire: 2000, extra: { reasoning: { effort: 'low' } }, modelos: ['z-ai/glm-5.3:free', 'nvidia/nemotron-3-ultra-550b-a55b:free', 'google/gemma-4-31b-it:free'] },
  groq: { nombre: 'Groq', url: 'https://api.groq.com/openai/v1', crear: 'https://console.groq.com/keys', para: ['ask'], aire: 500, extra: { reasoning_effort: 'low' }, modelos: ['openai/gpt-oss-120b'] }, // shortcut: 8.000 tokens por minuto en el plan gratis, no alcanza para páginas
};
const GUSTOS = [/^z-ai\/glm/, /nemotron-\d\S*-ultra/, /nemotron-\S*-super/, /gemma-\S*31b/];
/** Los modelos gratis de OpenRouter rotan: los tres mejores de los que hay hoy, nunca uno de pago. */
function elige(lista, hoy = new Date()) {
  const l = (lista || []).filter((m) => /:free$/.test(m.id) && !m.id.startsWith('~') && m.context_length >= 128000 && m.supported_parameters?.includes('tools') && !(m.expiration_date && new Date(m.expiration_date) <= hoy));
  const nota = (m) => { const i = GUSTOS.findIndex((g) => g.test(m.id)); return i < 0 ? GUSTOS.length : i; };
  return l.sort((a, b) => nota(a) - nota(b) || b.created - a.created).slice(0, 3).map((m) => m.id);
}
/** Los que tienen clave, listos para Online.setApoyos. */
async function lista(clave, fetchFn = fetch) {
  const l = Object.entries(APOYOS).map(([id, a]) => ({ ...a, id, clave: clave(id) })).filter((a) => a.clave), o = l.find((a) => a.id === 'openrouter');
  if (o) try { const m = elige((await (await fetchFn(o.url + '/models', { signal: AbortSignal.timeout(10000) })).json()).data); if (m.length) o.modelos = m; } catch { /* sin la lista del día valen los de siempre */ }
  return l;
}
module.exports = { APOYOS, elige, lista };
