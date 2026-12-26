'use strict';
const { EventEmitter } = require('events');

const HOLD_MS = 350;

// Teclas que se pueden usar en un atajo: código de KeyboardEvent → [tecla virtual de Windows, nombre]. Esc no: cancela.
const TECLAS = { ControlLeft: [0xa2, 'Ctrl izq'], ControlRight: [0xa3, 'Ctrl der'], AltLeft: [0xa4, 'Alt izq'], AltRight: [0xa5, 'Alt der'], ShiftLeft: [0xa0, 'Mayús izq'], ShiftRight: [0xa1, 'Mayús der'],
  MetaLeft: [0x5b, 'Win'], MetaRight: [0x5c, 'Win der'], Space: [0x20, 'Espacio'], CapsLock: [0x14, 'Bloq Mayús'], Insert: [0x2d, 'Insert'], Pause: [0x13, 'Pausa'], ScrollLock: [0x91, 'Bloq Despl'] };
for (let i = 1; i <= 24; i++) TECLAS['F' + i] = [0x6f + i, 'F' + i];
for (let i = 0; i < 26; i++) TECLAS['Key' + String.fromCharCode(65 + i)] = [65 + i, String.fromCharCode(65 + i)];
for (let i = 0; i < 10; i++) TECLAS['Digit' + i] = [0x30 + i, String(i)];
const GENERICA = { 0xa0: 0x10, 0xa1: 0x10, 0xa2: 0x11, 0xa3: 0x11, 0xa4: 0x12, 0xa5: 0x12 }; // Windows también marca Mayús/Ctrl/Alt sin lado
const ATAJOS = { agente: ['ControlLeft', 'AltLeft'], dictado: ['ControlLeft', 'ShiftLeft'] };
const union = (a, d) => [...new Set([...a, ...d])];
/** Una o dos teclas conocidas y distintas; una letra, número o espacio solo no (saltaría al escribir); ningún atajo dentro del otro. */
function validos(a, d) {
  const ok = (l) => Array.isArray(l) && l.length >= 1 && l.length <= 2 && new Set(l).size === l.length && l.every((k) => TECLAS[k]) && (l.length === 2 || !/^(Key|Digit|Space)/.test(l[0]));
  return ok(a) && ok(d) && !a.every((k) => d.includes(k)) && !d.every((k) => a.includes(k));
}
const etiqueta = (l) => l.map((k) => TECLAS[k][1]).join(' + ');
const etiquetas = (c) => ({ agente: etiqueta(c.atajoAgente), dictado: etiqueta(c.atajoDictado), circulo: etiqueta(union(c.atajoAgente, c.atajoDictado)) });

/**
 * Máquina de estados de los atajos, sin dependencias de Windows para poder probarla.
 *  - Toque corto  -> 'tap'   (empieza o termina)
 *  - Mantener     -> 'hold' y 'release' (pulsar para hablar)
 *  - Las teclas de ambos atajos a la vez -> 'circulo' al soltar (rodear algo en la pantalla)
 *  - Si entra otra tecla (Ctrl+Mayús+T, Ctrl+Alt+Supr...) no se activa nada.
 */
class ChordMachine extends EventEmitter {
  constructor(t = ATAJOS) { super(); this.mode = null; this.t0 = 0; this.teclas(t); }
  teclas({ agente, dictado }) { this.k = { agente, dictado, todas: union(agente, dictado) }; this.state = 'dead'; }
  /** down: códigos de las teclas de los atajos que están pulsadas. */
  que(down) { const igual = (l) => l.length === down.size && l.every((k) => down.has(k)); return { mode: igual(this.k.agente) ? 'agente' : igual(this.k.dictado) ? 'dictado' : null, all: igual(this.k.todas) }; }
  update({ down, other }, now) {
    const { mode, all } = this.que(down), anyMod = down.size > 0;
    switch (this.state) {
      case 'idle':
        if (all && !other) { this.state = 'trio'; return; }
        if (!mode) return;
        if (other) { this.state = 'dead'; return; }
        this.state = 'armed'; this.mode = mode; this.t0 = now;
        this.emit('armed', mode);
        return;
      case 'armed':
        if (other || all) { this.state = other ? 'dead' : 'trio'; this.emit('disarmed'); return; }
        if (mode !== this.mode) { this.state = anyMod ? 'dead' : 'idle'; this.emit('tap', this.mode); return; }
        if (now - this.t0 >= HOLD_MS) { this.state = 'hold'; this.emit('hold', this.mode); }
        return;
      case 'trio':
        if (other) this.state = 'dead';
        else if (!all) { this.state = anyMod ? 'dead' : 'idle'; this.emit('circulo'); }
        return;
      case 'hold':
        if (other) { this.state = 'dead'; this.emit('abort', this.mode); return; }
        if (mode !== this.mode) { this.state = anyMod ? 'dead' : 'idle'; this.emit('release', this.mode); }
        return;
      case 'dead':
        if (!anyMod) this.state = 'idle';
    }
  }
}

class Hotkeys extends ChordMachine {
  constructor(win32) { super(); this.w = win32; this.pausa = false; this.escEnabled = false; this.escWas = false; this.quiet = 0; } // quiet: un Escape que pulsa el propio piloto no cancela
  /** En reposo mira menos a menudo; con una tecla del atajo pulsada o Jarvis activo, cada 12 ms. */
  start() { const go = () => { this.poll(); this.timer = setTimeout(go, this.state !== 'idle' || this.escEnabled || this.near ? 12 : 25); }; go(); }
  stop() { clearTimeout(this.timer); }
  otherPressed(flush) {
    const { GetAsyncKeyState } = this.w, skip = new Set(this.k.todas.flatMap((k) => [TECLAS[k][0], GENERICA[TECLAS[k][0]]]));
    let hit = false;
    for (let vk = 1; vk < 0xff; vk++) {
      if (skip.has(vk)) continue;
      const s = GetAsyncKeyState(vk);
      // Bit bajo: se pulsó desde la última lectura (por si soltó entre dos sondeos).
      if ((s & 0x8000) || (!flush && (s & 1))) hit = true;
    }
    return hit;
  }
  poll() {
    const { VK, isDown } = this.w;
    if (this.pausa) return; // ajustes está grabando un atajo nuevo
    const down = new Set(this.k.todas.filter((k) => isDown(TECLAS[k][0]))), { mode, all } = this.que(down);
    this.near = down.size > 0;
    const relevant = this.state !== 'idle' ? this.state !== 'dead' : !!(mode || all);
    this.update({ down, other: relevant ? this.otherPressed(this.state === 'idle') : false }, Date.now());
    const esc = isDown(VK.ESCAPE);
    if (esc && !this.escWas && !(Date.now() < this.quiet)) { if (Date.now() - this.escAt < 500) this.emit('freno'); this.escAt = Date.now(); if (this.escEnabled) this.emit('escape'); } // dos veces seguidas: detiene todo
    this.escWas = esc;
  }
  modifiersDown() { const { VK, isDown } = this.w; return [VK.SHIFT, VK.CONTROL, VK.MENU, VK.LWIN].some(isDown); }
}
module.exports = { ChordMachine, Hotkeys, HOLD_MS, TECLAS, ATAJOS, validos, etiquetas };
