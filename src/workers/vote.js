'use strict';
const { norm, lev, wordsToNumbers } = require('../main/intents');
const key = (t) => wordsToNumbers(norm(t).replace(/%/g, ' por ciento ').replace(/[^\p{L}\p{N} ]/gu, '').replace(/\s+/g, ' ').trim());

/** El modelo principal escribe mejor; el árbitro solo entiende español. Si difieren mucho, el principal cambió de idioma. */
function arbitrate(main, spanish) {
  if (!key(spanish)) return /[^\p{Script=Latin}\p{N}\p{P}\p{S}\s]/u.test(main) ? '' : main;
  const a = key(main), b = key(spanish);
  const foreign = /[^\p{Script=Latin}\p{N}\p{P}\p{S}\s]/u.test(main);
  return foreign || 1 - lev(a, b) / Math.max(a.length, b.length) < 0.6 ? spanish : main;
}
/** Si los dos oídos entendieron cosas distintas. */
const difieren = (a, b) => { a = key(a); b = key(b); return !b || 1 - lev(a, b) / Math.max(a.length, b.length) < 0.95; };
module.exports = { arbitrate, difieren };
