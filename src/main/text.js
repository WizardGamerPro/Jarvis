'use strict';
// Utilidades de texto puras (probadas en test/).
const { norm } = require('./intents');

/** Trocea un flujo de texto en frases para empezar a hablar cuanto antes. */
class SentenceSplitter {
  constructor() { this.buf = ''; this.first = true; }
  push(chunk) {
    this.buf += chunk;
    const out = [];
    for (;;) {
      let cut = 0;
      for (const m of this.buf.matchAll(/[.!?…]+["»)]?(?=\s)|\n+/g)) {
        const end = m.index + m[0].length, head = this.buf.slice(0, end);
        if (head.trim().length < 2 || /(?:^|\s)(?:Sr|Sra|Dr|Dra|Mr|Mrs|Ms|ej|núm|pág)\.$/.test(head) || /^\s*\d+\.$/.test(head)) continue;
        cut = end; break;
      }
      if (!cut && this.buf.length > (this.first ? 70 : 160)) {
        const c = this.buf.slice(0, -1).lastIndexOf(', ');
        if (c > 25) cut = c + 1;
      }
      if (!cut) break;
      const s = this.buf.slice(0, cut).trim();
      this.buf = this.buf.slice(cut).replace(/^\s+/, '');
      if (s) { out.push(s); this.first = false; }
    }
    return out;
  }
  end() { const s = this.buf.trim(); this.buf = ''; return s ? [s] : []; }
}
const split = (t) => { const s = new SentenceSplitter(); return [...s.push(t), ...s.end()]; };

/** Texto → frases para el panel de lectura; p: empieza párrafo. */
const frases = (t) => t.split(/\n+/).flatMap((l) => { let n = 0, fin = true; return split(l).map((x, i) => { const p = !i || (n > 320 && fin); n = p ? x.length : n + x.length; fin = /[.!?…]["»)]?$/.test(x); return { t: x, p }; }); });

/** Deja el texto listo para leerlo en voz alta. */
function speakable(t) {
  return t.replace(/```[\s\S]*?```/g, ' ').replace(/https?:\/\/\S+/g, ' enlace ').replace(/[*_#`~|<>[\]{}]/g, '')
    .replace(/\p{Extended_Pictographic}|‍|️/gu, '').replace(/(\d) ?%/g, '$1 por ciento').replace(/\bGB\b/g, 'gigas')
    .replace(/(\d)\.(?=\d{3}(?!\d))/g, '$1').replace(/(\d),(\d)/g, '$1 coma $2').replace(/\s+/g, ' ').trim();
}

/** Limpieza de un fragmento dictado. Devuelve {text} o {cmd}. */
function dictation(raw, { ordenes = true, muletillas = true } = {}) {
  let t = raw.replace(/\s+/g, ' ').trim();
  if (muletillas) {
    t = t.replace(/(^|[\s,.¿¡])(?:e+h+m*|e+m+|m{2,}|u+h+m*|u+m+|a+h+m+)(?=[\s,.?!]|$)[,.]?/gi, '$1')
      .replace(/\s+([,.?!])/g, '$1').replace(/^[\s,.]+/, '').replace(/ {2,}/g, ' ').trim();
    if (t && /^\p{Lu}/u.test(raw.trim())) t = t[0].toUpperCase() + t.slice(1);
  }
  if (!ordenes) return { text: t };
  const n = norm(t).replace(/[^a-z ]/g, '').trim();
  if (/^(?:borra eso|borra (?:esto|lo ultimo)|elimina eso)$/.test(n)) return { cmd: 'borrar' };
  if (/^(?:deten(?:er)? (?:el )?dictado|termina(?:r)? (?:el )?dictado|fin del dictado|para el dictado)$/.test(n)) return { cmd: 'detener' };
  t = t.replace(/[\s,.;]*\bpunto y aparte\b[\s,.;]*/gi, '.\n')
    .replace(/[\s,;]*\bnuevo p[aá]rrafo\b[\s,.;]*/gi, '\n\n')
    .replace(/[\s,;]*\bnueva l[ií]nea\b[\s,.;]*/gi, '\n')
    .replace(/\n(\p{Ll})/gu, (_, c) => '\n' + c.toUpperCase());
  return { text: t };
}

const plural = (n, s) => `${n === 1 ? (s === 'hora' ? 'una' : 'un') : n} ${n === 1 ? s : s + 's'}`;
function duration(ms) {
  const s = Math.round(ms / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60, p = [];
  if (h) p.push(plural(h, 'hora'));
  if (m) p.push(plural(m, 'minuto'));
  if (r && !h) p.push(plural(r, 'segundo'));
  return p.length > 1 ? p.slice(0, -1).join(', ') + ' y ' + p.at(-1) : p[0] || 'un instante';
}
function clock(d) {
  const h = d.getHours(), m = d.getMinutes(), h12 = h % 12 || 12;
  const part = h < 5 ? 'de la madrugada' : h < 12 ? 'de la mañana' : h < 13 ? 'del mediodía' : h < 19 ? 'de la tarde' : 'de la noche';
  const min = m === 0 ? (h % 12 === 0 ? '' : ' en punto') : m === 15 ? ' y cuarto' : m === 30 ? ' y media' : ` y ${m}`;
  return `${h12 === 1 ? 'la una' : 'las ' + h12}${min} ${part}`;
}
module.exports = { SentenceSplitter, split, frases, speakable, dictation, duration, clock };
