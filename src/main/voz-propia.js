'use strict';
// Reconoce un nombre tal como lo dice el usuario: compara el comienzo de cada frase con sus propias repeticiones (MFCC + alineación temporal).
// No depende del idioma. Solo se guardan rasgos numéricos; el audio de las repeticiones no se conserva.
const SR = 16000, N = 512, WIN = 400, HOP = 160, MEL = 26, C = 13, TAU = Math.PI * 2;
const ham = Float32Array.from({ length: WIN }, (_, i) => 0.54 - 0.46 * Math.cos((TAU * i) / (WIN - 1)));
const mel = (f) => 2595 * Math.log10(1 + f / 700), hz = (m) => 700 * (10 ** (m / 2595) - 1);
const bancos = (() => { const a = mel(100), b = mel(7000), p = Array.from({ length: MEL + 2 }, (_, i) => (hz(a + ((b - a) * i) / (MEL + 1)) * N) / SR);
  return Array.from({ length: MEL }, (_, m) => { const l = []; for (let k = Math.ceil(p[m]); k <= p[m + 2]; k++) l.push([k, k < p[m + 1] ? (k - p[m]) / (p[m + 1] - p[m]) : (p[m + 2] - k) / (p[m + 2] - p[m + 1])]); return l; }); })();
const dct = Array.from({ length: C - 1 }, (_, c) => Float32Array.from({ length: MEL }, (_, m) => Math.cos((Math.PI * (c + 1) * (m + 0.5)) / MEL)));
const giro = Array.from({ length: N / 2 }, (_, i) => [Math.cos((TAU * i) / N), -Math.sin((TAU * i) / N)]);
function fft(re, im) {
  for (let i = 1, j = 0; i < N; i++) { let b = N >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { const t = re[i]; re[i] = re[j]; re[j] = t; } }
  for (let l = 2; l <= N; l <<= 1) for (let i = 0; i < N; i += l) for (let k = 0; k < l / 2; k++) {
    const [c, s] = giro[(k * N) / l], a = i + k, b = a + l / 2, x = re[b] * c - im[b] * s, y = re[b] * s + im[b] * c;
    re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y;
  }
}
/** Rasgos de un trozo de voz: cepstrales normalizados y su cambio, un vector cada 10 ms. */
function rasgos(x) {
  const T = Math.floor((x.length - WIN) / HOP) + 1, F = []; if (T < 8) return [];
  for (let t = 0; t < T; t++) {
    const re = new Float64Array(N), im = new Float64Array(N), o = t * HOP;
    for (let i = 0; i < WIN; i++) re[i] = (x[o + i] - 0.97 * (o + i ? x[o + i - 1] : 0)) * ham[i];
    fft(re, im);
    const e = bancos.map((l) => { let s = 1e-9; for (const [k, w] of l) s += w * (re[k] * re[k] + im[k] * im[k]); return Math.log(s); });
    F.push(dct.map((d) => { let s = 0; for (let m = 0; m < MEL; m++) s += d[m] * e[m]; return s; }));
  }
  for (let c = 0; c < C - 1; c++) { // media y desviación: quita el efecto del micrófono y del volumen
    let m = 0, v = 0; for (const f of F) m += f[c]; m /= T; for (const f of F) v += (f[c] - m) ** 2; v = Math.sqrt(v / T) || 1; for (const f of F) f[c] = (f[c] - m) / v;
  }
  return F.map((f, t) => { const a = F[Math.max(0, t - 2)], b = F[Math.min(T - 1, t + 2)]; return Float32Array.from([...f, ...f.map((_, c) => (b[c] - a[c]) * 0.7)]); });
}
/** Distancia media por paso al alinear dos palabras completas; solo mira alineaciones parecidas a la diagonal. `tope`: deja de calcular si ya lo supera. */
let fa = new Float64Array(0), fb = fa;
function compara(a, b, tope = Infinity) {
  const n = a.length, m = b.length, D = 2 * (C - 1); if (!n || !m || n > 1.7 * m || m > 1.7 * n) return Infinity;
  if (fa.length <= m) { fa = new Float64Array(m + 1); fb = new Float64Array(m + 1); }
  let p = fa, q = fb; p.fill(Infinity); p[0] = 0; const banda = Math.max(10, 0.22 * m), corta = tope * (n + m);
  for (let i = 1; i <= n; i++) {
    q.fill(Infinity); const x = a[i - 1], c = (i * m) / n, fin = Math.min(m, Math.ceil(c + banda)); let min = Infinity;
    for (let j = Math.max(1, Math.floor(c - banda)); j <= fin; j++) { const y = b[j - 1]; let d = 0; for (let k = 0; k < D; k++) { const e = x[k] - y[k]; d += e * e; } d = Math.sqrt(d); const v = Math.min(p[j - 1] + 2 * d, p[j] + d, q[j - 1] + d); q[j] = v; if (v < min) min = v; }
    if (min > corta) return Infinity;
    const t = p; p = q; q = t;
  }
  return p[m] / (n + m);
}
const media = (l) => l.reduce((x, y) => x + y, 0) / l.length, cerca = (f, tomas, tope) => media(tomas.map((t) => compara(f, t, tope)).sort((x, y) => x - y).slice(0, 3));
/** Con las repeticiones calcula cuánto varía el usuario y hasta dónde aceptar. Descarta las que no se parecen a las demás; `otras`: rasgos de habla corriente que no debe confundir. */
function aprende(audios, otras = []) {
  let F = audios.map(rasgos).filter((f) => f.length);
  const notas = F.map((f, i) => cerca(f, F.filter((_, j) => j !== i))), med = [...notas].sort((a, b) => a - b)[notas.length >> 1];
  F = F.filter((_, i) => notas[i] <= med * 1.35); if (F.length < 4 || !Number.isFinite(med)) return null;
  const n = F.map((f, i) => cerca(f, F.filter((_, j) => j !== i)));
  const umbral = Math.min(Math.max(...n) * 1.06, ...otras.map((f) => cerca(f, F, Math.max(...n) * 1.2) * 0.97));
  return { tomas: F.map((f) => f.map((v) => Array.from(v, (x) => Math.round(x * 1000) / 1000))), umbral, aciertos: n.filter((x) => x <= umbral).length / audios.length };
}
const VEN = 512, PRE = 5, LECCION = [['JARVIS', 8], ['ULTRON', 8], ['VISION', 8], ['lectura', 10]]; // lectura: segundos de habla corriente
const une = (l) => { const o = new Float32Array(l.length * VEN); l.forEach((w, i) => o.set(w, i * VEN)); return o; };
const comienzos = (seg, modelo) => Object.values(modelo).flatMap((m) => { const n = largo(m); return [0.75, 0.85, 0.95, 1.05, 1.15, 1.3].map((k) => Math.round(n * k)); }).filter((n) => n <= seg.length);
const largo = (m) => { const l = m.tomas.map((t) => t.length).sort((a, b) => a - b); return Math.round((l[l.length >> 1] * HOP + WIN) / VEN); }; // en ventanas
/** Recibe el micrófono ventana a ventana, con lo que dice el detector de voz, y avisa cuando una frase empieza por un nombre aprendido. */
class Oyente {
  set modelo(m) { this._m = m && Object.fromEntries(Object.entries(m).map(([k, v]) => [k, { ...v, tomas: v.tomas.map((t) => t.map((f) => Float32Array.from(f))) }])); }
  get modelo() { return this._m; }
  constructor(modelo = null) { this.modelo = modelo; this.leccion = null; this.pre = []; this.seg = null; }
  empieza() { this.leccion = { paso: 0, tomas: { JARVIS: [], ULTRON: [], VISION: [], lectura: [] } }; this.seg = null; return this.estado(); }
  estado() { const { paso, tomas } = this.leccion, [k, de] = LECCION[paso]; return { t: 'leccion', paso: k, n: k === 'lectura' ? Math.min(de, Math.floor(tomas.lectura.reduce((a, s) => a + s.length, 0) * VEN / SR)) : tomas[k].length, de }; }
  entra(w, on) {
    if (!this.seg) { this.pre.push(w); if (this.pre.length > PRE) this.pre.shift(); if (on) { this.seg = this.pre; this.pre = []; this.probado = false; } return null; }
    this.seg.push(w); const seg = this.seg;
    if (on) {
      if (this.leccion && LECCION[this.leccion.paso][0] === 'lectura' && seg.length % 31 === 0) { // el contador avanza mientras lee
        const e = this.estado(), n = e.n + Math.floor((seg.length * VEN) / SR); if (n < e.de) return { ...e, n }; this.seg = null; return this.anota(seg);
      }
      if (this.leccion || !this.modelo || this.probado || seg.length < 1.35 * Math.max(...Object.values(this.modelo).map(largo))) { if (seg.length > 600 && !this.leccion) this.seg.length = 90; return null; }
      this.probado = true; const r = this.mejor(comienzos(seg, this.modelo).map((n) => seg.slice(0, n))); if (!r) return null;
      this.seg = null; return { t: 'oido', k: r.k, resto: une(seg.slice(r.n)) };
    }
    this.seg = null; const voz = seg.slice(0, -PRE); // el detector tarda 0,2 s en dar por terminada la voz
    if (this.leccion) return this.anota(voz);
    if (!this.modelo || voz.length < 8 || voz.length > 62) return null;
    const r = this.mejor([voz]); return r && { t: 'oido', k: r.k };
  }
  mejor(trozos) {
    let r = null; for (const s of trozos) { const f = rasgos(une(s)); if (f.length) for (const [k, m] of Object.entries(this.modelo)) { const d = cerca(f, m.tomas, m.umbral * 1.5) / m.umbral; if (d <= 1 && (!r || d < r.d)) r = { k, d, n: s.length }; } }
    return r;
  }
  anota(voz) {
    const l = this.leccion, [k, de] = LECCION[l.paso]; if (voz.length < 8 || (k !== 'lectura' && voz.length > 62)) return null;
    l.tomas[k].push(voz); if (this.estado().n < de) return this.estado();
    if (++l.paso < LECCION.length) return this.estado();
    this.leccion = null; const m = {};
    for (const n of ['JARVIS', 'ULTRON', 'VISION']) {
      const a = l.tomas[n].map(une), base = aprende(a); if (!base) return { t: 'aprendido', modelo: null, falla: n };
      const otras = l.tomas.lectura.flatMap((s) => [...comienzos(s, { base }).map((x) => s.slice(0, x)), ...(s.length <= 62 ? [s] : [])]).map((s) => rasgos(une(s))).filter((f) => f.length);
      m[n] = aprende(a, otras); if (m[n].aciertos < 0.5) return { t: 'aprendido', modelo: null, falla: n };
    }
    this.modelo = m; return { t: 'aprendido', modelo: m, aciertos: Math.min(...Object.values(m).map((x) => x.aciertos)) };
  }
}
module.exports = { SR, rasgos, compara, cerca, aprende, Oyente };
