'use strict';
// Datos que el usuario pidió recordar. Solo se guarda lo que él dice expresamente.
const { norm } = require('./intents');
const { writeJson } = require('./config');
const fs = require('fs');
const MAX = 60;
const SECRET = /\b(?:contrasena|password|pin|clave|cvv|codigo de seguridad|numero de (?:la |mi )?(?:tarjeta|cuenta))\b.*\d|\b(?:mi )?(?:contrasena|password) es\b|(?:\d[ -]?){13,}/;
const words = (s) => norm(s).split(/[^a-z0-9ñ]+/).filter((w) => w.length > 2 && !/^(?:que|los|las|del|mis|sobre|para|con|una|uno)$/.test(w));

class Memory {
  constructor(file) { this.file = file; try { this.items = JSON.parse(fs.readFileSync(file, 'utf8')).filter((x) => typeof x?.t === 'string'); } catch { this.items = []; } }
  save() { writeJson(this.file, this.items); }
  /** 'ok', 'secreto' o 'lleno'. */
  add(text, now = Date.now()) {
    const t = String(text).trim().replace(/[.\s]+$/, '').slice(0, 240);
    if (SECRET.test(norm(t))) return 'secreto';
    this.items = this.items.filter((x) => norm(x.t) !== norm(t));
    if (this.items.length >= MAX) return 'lleno';
    this.items.push({ t, at: now }); this.save(); return 'ok';
  }
  remove(at) { this.items = this.items.filter((x) => x.at !== at); this.save(); }
  /** Olvida lo que más se parece a lo dicho. Devuelve el dato o null. */
  forget(text) {
    const w = words(text), best = this.items.map((x) => { const y = words(x.t); return { x, s: w.filter((a) => y.some((b) => a.slice(0, 6) === b.slice(0, 6))).length / (w.length || 1) }; }).sort((a, b) => b.s - a.s)[0];
    if (!best || best.s < 0.6) return null;
    this.remove(best.x.at); return best.x.t;
  }
  clear() { const n = this.items.length; this.items = []; this.save(); return n; }
  /** Para las instrucciones del modelo. La fecha permite entender "el viernes". */
  prompt(limit = MAX) {
    return this.items.slice(-limit).map((x) => `- ${x.t} (dicho el ${new Date(x.at).toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })})`).join('\n');
  }
}
module.exports = { Memory };
