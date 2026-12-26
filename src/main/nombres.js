'use strict';
// Nombres que se dicen en inglés hablando español. Públicos en src/nombres/nombres.txt; los del usuario, uno por línea, en data/nombres.txt. Tras «|», qué es, si hace falta.
const fs = require('fs'), path = require('path'), { norm } = require('./intents');
const lee = (...p) => { try { return fs.readFileSync(path.join(__dirname, '..', '..', ...p), 'utf8').split(/\r?\n/).map((x) => x.trim()).filter(Boolean); } catch { return []; } };
const todo = [...new Set([...lee('src', 'nombres', 'nombres.txt'), ...lee('data', 'nombres.txt')])], lista = todo.map((x) => x.split('|')[0].trim()), limpio = (t) => norm(t).replace(/[^a-z0-9ñ ]+/g, ' ').replace(/\s+/g, ' ').trim(), claves = new Set(lista.map(limpio));
/** Si el texto es, entero, uno de esos nombres: el oído local ya lo escribió bien. */
const conocido = (t) => claves.has(limpio(t));
const PISTA = `(El texto es una transcripción automática que falla con los nombres, sobre todo en inglés. Si no cuadra con la grabación, haz caso a la grabación. Nombres que suele decir, a menudo con pronunciación española: ${todo.map((x) => x.replace(/\s*\|\s*(.+)/, ' ($1)')).join(', ')}. Usa uno solo si suena parecido; si pregunta por algo que no conoces, búscalo en internet y no supongas que es otra cosa.)\n`;
module.exports = { lista, conocido, PISTA };
