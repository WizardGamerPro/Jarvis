'use strict';
// Calendario (dirección iCal privada) y correo (IMAP), solo lectura. Credenciales cifradas; nada de esto se envía a Google Gemini ni a Fish Audio.
const fs = require('fs'), dns = require('dns').promises;
const { norm, lev } = require('./intents');
const DAY = 86400000;
const HOSTS = [[/@(?:gmail|googlemail)\./, 'imap.gmail.com'], [/@yahoo\./, 'imap.mail.yahoo.com'], [/@(?:icloud|me|mac)\.com$/, 'imap.mail.me.com'], [/@aol\./, 'imap.aol.com']];
/** Quién lleva el correo de un dominio propio (universidad, empresa), según su registro MX. */
const MX = [[/(?:google|googlemail)\.com$/, 'imap.gmail.com'], [/\.outlook\.com$|\.office365\.us$/, 'microsoft'], [/yahoodns\.net$/, 'imap.mail.yahoo.com'], [/icloud\.com$/, 'imap.mail.me.com'], [/zoho\.com$/, 'imap.zoho.com'], [/zoho\.eu$/, 'imap.zoho.eu'], [/hostinger\.com$/, 'imap.hostinger.com']];
const MICROSOFT = 'Ese correo es de Microsoft, que ya no permite conectarlo con contraseña. Puede reenviarlo a un Gmail y conectar ese; su calendario de Outlook sí funciona.';
const fail = (msg) => Object.assign(new Error(msg), { kind: 'cuenta' });

// Los calendarios de Fórmula 1 vienen en inglés y con siglas ("SRQ: 2027 Bahrain Grand Prix"); Jarvis los dice en español.
const F1 = { GP: 'Carrera de Fórmula 1', Q: 'Clasificación de Fórmula 1', SR: 'Sprint de Fórmula 1', SRQ: 'Clasificación al sprint de Fórmula 1', FP1: 'Práctica 1 de Fórmula 1', FP2: 'Práctica 2 de Fórmula 1', FP3: 'Práctica 3 de Fórmula 1' };
const GP = { Bahrain: 'Baréin', 'Saudi Arabian': 'Arabia Saudita', Australian: 'Australia', Japanese: 'Japón', Chinese: 'China', Miami: 'Miami', Canadian: 'Canadá', Monaco: 'Mónaco', Portuguese: 'Portugal', British: 'Gran Bretaña', Austrian: 'Austria', Belgian: 'Bélgica', Hungarian: 'Hungría', Italian: 'Italia', Spanish: 'España', Azerbaijan: 'Azerbaiyán', Turkish: 'Turquía', Singapore: 'Singapur', 'United States': 'Estados Unidos', Mexican: 'México', 'Mexico City': 'México', Brazilian: 'Brasil', 'São Paulo': 'Brasil', Dutch: 'Países Bajos', 'Emilia Romagna': 'Emilia Romaña', Qatar: 'Catar', 'Abu Dhabi': 'Abu Dabi' };
const titulo = (t) => { const m = /^(GP|Q|SRQ?|FP[123]): (?:\d{4} )?(.+) Grand Prix$/.exec(t); return m ? `${F1[m[1]]}, Gran Premio de ${GP[m[2]] || m[2]}` : t; };
/** ¿El evento es de lo que se busca? Las opciones van separadas por "|"; en cada una deben estar todas las palabras. */
const VACIAS = new Set('de del la el los las mi mis en con al a para un una gp evento eventos proximo proxima siguiente ultimo ultima'.split(' '));
function coincide(e, buscar, flojo) { // flojo: admite una letra equivocada en las palabras largas
  const en = ' ' + norm(`${e.title} ${e.original} ${e.place} ${(e.cal || '').replace(/festivos?/i, '')}${e.festivo ? ' festivo feriado' : ''}${/domingo de ramos|(?:jueves|viernes) santo/i.test(e.title) ? ' semana santa' : ''}${/f[oó]rmula (?:1|one)/i.test(`${e.title} ${e.cal}`) ? ' f1 formula uno' : ''}`).replace(/[^a-z0-9ñ]+/g, ' ');
  return buscar.split('|').some((o) => { const w = norm(o).split(/[^a-z0-9ñ]+/).filter((x) => x && !VACIAS.has(x)).map((x) => (x.length > 4 ? x.replace(/(?:es|s)$/, '') : x)); return !w.length ? !norm(o).trim() || /evento/.test(norm(o)) : w.every((x) => en.includes(' ' + x) || (flojo && x.length > 4 && en.split(' ').some((y) => lev(x, y) <= 1))); });
}

/** Eventos de un texto iCal entre dos instantes, con repeticiones y excepciones. */
async function events(ics, from, to) {
  const ICAL = (await import('ical.js')).default, root = new ICAL.Component(ICAL.parse(ics)), out = [];
  for (const z of root.getAllSubcomponents('vtimezone')) ICAL.TimezoneService.register(z);
  const all = root.getAllSubcomponents('vevent'), masters = all.filter((v) => !v.hasProperty('recurrence-id')), cambios = all.filter((v) => v.hasProperty('recurrence-id')), gone = (v) => /^cancelled$/i.test(v.getFirstPropertyValue('status') || '');
  const push = (item, start, end) => { const a = start.toJSDate().getTime(), b = end ? end.toJSDate().getTime() : a; if (a < to && (b > from || a >= from) && !gone(item.component)) out.push({ title: titulo(item.summary || 'Sin título'), original: item.summary || '', festivo: /^(?:D[ií]a festivo|Public holiday)/i.test(item.description || ''), start: a, end: b, allDay: start.isDate, place: item.location || '' }); };
  for (const v of masters) try {
    const uid = v.getFirstPropertyValue('uid'), e = new ICAL.Event(v, { exceptions: cambios.filter((x) => x.getFirstPropertyValue('uid') === uid) });
    if (!e.isRecurring()) { push(e, e.startDate, e.endDate); continue; }
    const it = e.iterator();
    for (let i = 0, n; i < 20000 && (n = it.next()); i++) { if (n.toJSDate().getTime() >= to + 31 * DAY) break; const d = e.getOccurrenceDetails(n); push(d.item, d.startDate, d.endDate); }
  } catch { /* un evento mal formado no impide leer los demás */ }
  return out.sort((a, b) => b.allDay - a.allDay || a.start - b.start);
}

/** El texto de un correo, sin etiquetas, enlaces ni lo citado de respuestas anteriores. */
async function cuerpo(c, uid) {
  const m = await c.fetchOne(String(uid), { bodyStructure: true }, { uid: true }), partes = [], ver = (n) => { if (n.childNodes) n.childNodes.forEach(ver); else if (/^text\/(?:plain|html)$/.test(n.type || '') && n.disposition !== 'attachment') partes.push(n); };
  if (m?.bodyStructure) ver(m.bodyStructure); const p = partes.find((x) => x.type === 'text/plain' && x.size > 40) || partes.find((x) => x.type === 'text/html') || partes[0]; if (!p) return '';
  const { content } = await c.download(String(uid), p.part || '1', { uid: true, maxBytes: 400000 }), b = []; for await (const x of content || []) b.push(x);
  return limpia(Buffer.concat(b).toString('utf8'), p.type === 'text/html');
}
function limpia(t, html) {
  if (html) t = t.replace(/<(style|script|head|title)\b[\s\S]*?<\/\1>|<!--[\s\S]*?-->/gi, ' ').replace(/<(?:br|\/p|\/div|\/tr|\/li|\/h\d)\b[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&#(\d+);/g, (q, n) => (n < 1114112 ? String.fromCodePoint(+n) : ' ')).replace(/&nbsp;/gi, ' ').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&quot;/gi, '"').replace(/&([aeioun])(?:acute|tilde);/gi, (q, l) => (l + (/n/i.test(l) ? '\u0303' : '\u0301')).normalize('NFC')).replace(/&amp;/gi, '&');
  return t.split(/\r?\n/).filter((l) => !/^\s*>/.test(l)).join('\n').replace(/https?:\/\/\S+/g, ' ').replace(/[\u200b-\u200f\u034f\ufeff\u00ad]/g, '').replace(/[^\S\n]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim().slice(0, 8000);
}

class Accounts {
  /** crypto: { encrypt(texto) → Buffer, decrypt(Buffer) → texto } */
  constructor({ file, crypto, log = () => {}, imap = {} }) {
    Object.assign(this, { file, crypto, log, imap, mx: (d) => dns.resolveMx(d) }); this.data = { cal: [], mail: null }; this.cache = new Map();
    try { this.data = { cal: [], mail: null, ...JSON.parse(crypto.decrypt(fs.readFileSync(file))) }; } catch { /* sin cuentas */ }
  }
  save() { if (!this.data.cal.length && !this.data.mail) fs.rmSync(this.file, { force: true }); else fs.writeFileSync(this.file, this.crypto.encrypt(JSON.stringify(this.data))); }
  /** Lo que puede mostrarse: nunca direcciones privadas ni contraseñas. */
  get status() { return { cal: this.data.cal.map((c) => c.name), mail: this.data.mail?.user || '', mails: this.mails.map((m) => m.user) }; }
  /** Todos los correos conectados. El primero sigue en `mail`, donde lo buscan las versiones anteriores. */
  get mails() { return this.data.mail ? [this.data.mail, ...(this.data.mas || [])] : []; }
  set mails(l) { [this.data.mail = null, ...this.data.mas] = l; this.save(); }
  /** ¿Eso que dijo es una de sus cuentas? «mi canal» es micanal12@… Solo si tiene varias. */
  cual(dicho) { const j = (t) => norm(t).replace(/^(?:(?:la|mi) )?cuenta (?:de )?|@.*$|[^a-zñ]/g, ''), d = j(dicho || ''); return d && this.mails.length > 1 ? this.mails.find((m) => j(m.user) === d)?.user || '' : ''; }

  async ics(url) {
    const hit = this.cache.get(url); if (hit && Date.now() - hit.at < 5 * 60000) return hit.text;
    let r; try { r = await fetch(url, { signal: AbortSignal.timeout(12000) }); } catch { throw fail('No pude conectar con el calendario.'); }
    if (!r.ok) throw fail(/calendar\.google\.com\/.*\/public\//.test(url) ? 'Esa es la dirección pública. Copie la que dice “Dirección secreta en formato iCal”.' : 'El calendario rechazó la dirección.');
    const text = await r.text(); if (!/^\s*BEGIN:VCALENDAR/.test(text)) throw fail('Esa dirección abre una página, no el calendario. Copie la que termina en .ics.');
    this.cache.set(url, { at: Date.now(), text }); return text;
  }
  async addCalendar(raw) {
    const url = String(raw || '').trim().replace(/^webcal:/i, 'https:');
    if (!/^https:\/\/\S+$/i.test(url)) throw fail('Pegue la dirección secreta en formato iCal; empieza por https.');
    if (this.data.cal.some((c) => c.url === url)) throw fail('Ese calendario ya está añadido.');
    if (this.data.cal.length >= 8) throw fail('Ya hay ocho calendarios.');
    const t = await this.ics(url);
    this.data.cal.push({ url, name: (t.match(/^X-WR-CALNAME:(.+)$/m)?.[1] || 'Calendario').trim().slice(0, 60) }); this.save();
  }
  removeCalendar(i) { this.data.cal.splice(i, 1); this.save(); }
  async agenda(from, to) {
    const got = await Promise.allSettled(this.data.cal.map(async (c) => (await events(await this.ics(c.url), from, to)).map((e) => ({ ...e, cal: c.name }))));
    if (got.every((g) => g.status === 'rejected')) throw got[0].reason;
    return { list: got.flatMap((g) => g.value || []).sort((a, b) => b.allDay - a.allDay || a.start - b.start), missing: got.filter((g) => g.status === 'rejected').length };
  }

  async imapRun(mail, fn) {
    const { ImapFlow } = require('imapflow');
    const c = new ImapFlow({ host: mail.host, port: 993, secure: true, auth: { user: mail.user, pass: mail.pass }, logger: false, connectionTimeout: 10000, greetingTimeout: 8000, socketTimeout: 20000, ...this.imap });
    c.on('error', () => {});
    try { await c.connect(); } catch (e) { c.close(); this.log(`correo: ${mail.host} ${e.authenticationFailed ? 'rechazó el acceso' : e.code || 'no respondió'}`); throw fail(e.authenticationFailed ? `El correo rechazó la dirección o la contraseña de aplicación.${mail.host === 'imap.gmail.com' && !/@g(?:oogle)?mail\./.test(mail.user) ? ' Su universidad o empresa puede tener bloqueado este acceso.' : ''}` : `No pude conectar con ${mail.host}.`); }
    try {
      await c.mailboxOpen('INBOX', { readOnly: true }); // solo lectura: no marca nada como leído
      return await fn(c);
    } catch { throw fail('No pude leer el correo.'); } finally { await c.logout().catch(() => c.close()); }
  }
  /** Servidor IMAP de una dirección, o 'microsoft'. */
  async servidor(u) {
    if (/@(?:outlook|hotmail|live|msn)\./.test(u)) return 'microsoft';
    const fijo = HOSTS.find(([re]) => re.test(u))?.[1], dom = u.split('@')[1]; if (fijo) return fijo;
    let l; try { l = await this.mx(dom); } catch (e) { throw fail(/ENOTFOUND|ENODATA/.test(e.code) ? `No encuentro el correo de ${dom}. Revise la dirección.` : 'No pude conectar con el correo.'); }
    const mx = l.sort((a, b) => a.priority - b.priority).map((x) => x.exchange.toLowerCase().replace(/\.$/, ''));
    for (const m of mx) { const hit = MX.find(([re]) => re.test(m)); if (hit) return hit[1]; }
    return 'imap.' + dom; // lo habitual en los demás proveedores; el certificado se comprueba al conectar
  }
  async setMail(user, pass) {
    const u = String(user || '').trim().toLowerCase(), p = String(pass || '').replace(/\s+/g, '');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(u) || !p) throw fail('Escriba su correo y la contraseña de aplicación.');
    const host = await this.servidor(u); if (host === 'microsoft') throw fail(MICROSOFT);
    if (host === 'imap.gmail.com' && !/^[a-z]{16}$/i.test(p)) throw fail('Esa no es una contraseña de aplicación: son 16 letras que crea Google, no su contraseña normal. Pulse “Crear contraseña”.'); // la normal ni se envía
    const mail = { user: u, pass: p, host };
    const l = this.mails, i = l.findIndex((m) => m.user === u); if (i < 0 && l.length >= 5) throw fail('Ya hay cinco correos.');
    await this.imapRun(mail, async () => {}); const ya = this.mails.filter((m) => m.user !== u); ya.splice(i < 0 ? ya.length : i, 0, mail); this.mails = ya;
  }
  clearMail(user) { this.mails = user ? this.mails.filter((m) => m.user !== user) : []; }
  /** Correos recibidos, del más nuevo al más viejo (al revés con old). Sin resultados en dos semanas, busca en toda la bandeja. leer: índice del que se quiere con su texto. */
  async inbox({ cuenta = '', leer = -1, ...q } = {}) {
    const l = this.mails.filter((m) => !cuenta || m.user === cuenta); if (l.length === 1) return this.buzon(l[0], { ...q, leer });
    const got = await Promise.allSettled(l.map(async (m) => (await this.buzon(m, q)).map((x) => ({ ...x, cuenta: m.user })))); if (got.every((g) => g.status === 'rejected')) throw got[0].reason;
    const todos = got.flatMap((g) => g.value || []).sort((a, b) => (q.old ? a.at - b.at : b.at - a.at)), m = todos[leer]; if (m) m.texto = await this.imapRun(l.find((x) => x.user === m.cuenta), (c) => cuerpo(c, m.uid));
    return Object.assign(todos, { faltan: got.some((g) => g.status === 'rejected') });
  }
  async buzon(mail, { from = '', text = '', unread = false, since = null, before = null, old = false, leer = -1, days = 14, max = 150 } = {}) {
    const palabras = (t) => t.split(/[^\p{L}\d@._-]+/u).filter((x) => x.length > 2), larga = (t) => palabras(t).sort((a, b) => b.length - a.length)[0], w = palabras(from).map(norm);
    return this.imapRun(mail, async (c) => {
      const pide = async (q) => {
        const ids = (await c.search({ ...q, ...(unread ? { seen: false } : {}), ...(since ? { since: new Date(since - DAY) } : {}), ...(before ? { before: new Date(+before + DAY) } : {}) }, { uid: true })) || [], out = [];
        if (ids.length) for await (const m of c.fetch((old ? ids.slice(0, 30) : ids.slice(-max)).join(','), { envelope: true, flags: true }, { uid: true })) {
          const f = m.envelope.from?.[0] || {}; out.push({ uid: m.uid, from: f.name || f.address || 'desconocido', address: f.address || '', subject: m.envelope.subject || 'sin asunto', at: +new Date(m.envelope.date || 0), unread: !m.flags.has('\\Seen') });
        }
        return out;
      };
      const deEl = (l) => l.filter((m) => !w.length || w.some((x) => norm(m.from + ' ' + m.address).includes(x)));
      const asunto = (l) => { const t = palabras(text).map(norm); return l.filter((m) => !t.length || t.every((x) => norm(m.subject + ' ' + m.from).includes(x))); };
      let l = old || since ? [] : asunto(deEl(await pide({ since: new Date(Date.now() - days * DAY) })));
      if (!l.length && (old || since || !unread)) {
        const q = { all: true, ...(larga(from) ? { from: larga(from) } : {}) };
        l = deEl(await pide(larga(text) ? { ...q, subject: larga(text) } : q)); for (const donde of ['from', 'body']) if (!l.length && larga(text) && !(donde === 'from' && q.from)) l = deEl(await pide({ ...q, [donde]: larga(text) }));
      }
      if (since) l = l.filter((m) => m.at >= +since && (!before || m.at < +before)); // IMAP solo entiende días, y no los de Colombia: se pide de más y se ajusta aquí
      l.sort((a, b) => (old ? a.at - b.at : b.at - a.at)); if (l[leer]) l[leer].texto = await cuerpo(c, l[leer].uid);
      return l;
    });
  }
}
module.exports = { Accounts, events, coincide, limpia };
