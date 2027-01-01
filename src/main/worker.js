'use strict';
const { utilityProcess } = require('electron');
const { EventEmitter } = require('events');
const path = require('path');

/** Proceso aislado: arranca a demanda, se libera al dejar de usarse y se reinicia solo si falla. */
class Worker extends EventEmitter {
  constructor(name, file) { super(); this.name = name; this.file = path.join(__dirname, '..', 'workers', file); this.proc = null; this.ready = false; this.crashes = []; this.error = null; this.lastUse = Date.now(); }
  get running() { return !!this.proc && !this.error; }
  /** Lo arranca si está en reposo. */
  ensure() { this.lastUse = Date.now(); if (!this.proc && this.error && Date.now() - (this.crashes.at(-1) || 0) > 30000) this.error = null; if (!this.proc && !this.error) this.start(); } // tras varias caídas, otra oportunidad al rato
  start() {
    clearTimeout(this.retry);
    const proc = this.proc = utilityProcess.fork(this.file, [], { serviceName: 'jarvis-' + this.name, stdio: 'pipe' });
    for (const st of [proc.stdout, proc.stderr]) st?.on('data', (d) => this.emit('log', `[${this.name}] ${d.toString().trim()}`));
    proc.on('message', (m) => {
      if (this.proc !== proc) return;
      if (m.t === 'ready') { this.ready = true; this.error = null; this.emit('status'); }
      if (m.t === 'fatal') { this.error = m.msg; this.emit('log', `[${this.name}] FATAL ${m.msg}`); this.emit('status'); }
      this.emit('message', m);
    });
    proc.on('exit', (code) => {
      if (this.proc !== proc) return; // se detuvo a propósito
      this.proc = null; this.ready = false;
      this.emit('log', `[${this.name}] terminó con código ${code}`);
      const now = Date.now();
      this.crashes = this.crashes.filter((t) => now - t < 120000); this.crashes.push(now);
      if (this.crashes.length <= 3) this.retry = setTimeout(() => !this.proc && this.start(), 800);
      else this.error = this.error || 'Se detuvo varias veces seguidas';
      this.emit('crash');
      this.emit('status');
    });
    this.emit('started');
    this.emit('status');
    return this;
  }
  send(m) { try { this.proc?.postMessage(m); } catch { /* el proceso se está reiniciando */ } }
  stop() {
    clearTimeout(this.retry);
    const p = this.proc; this.proc = null; this.ready = false;
    try { p?.kill(); } catch { /* ya cerrado */ }
    if (p) this.emit('status');
  }
}
module.exports = Worker;
