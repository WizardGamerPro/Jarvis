'use strict';
// Reconoce órdenes habladas en español sin usar el modelo de lenguaje (respuesta inmediata).

/** minúsculas y sin tildes, conservando la longitud para poder recortar el texto original */
function norm(s) {
  let out = '';
  for (const c of String(s ?? "")) {
    const b = c.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    out += b.length === c.length ? b : c;
  }
  return out;
}

function lev(a, b) {
  const d = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0]; d[0] = i;
    for (let j = 1; j <= b.length; j++) { const t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = t; }
  }
  return d[b.length];
}

const UNITS = { cero: 0, un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, trece: 13, catorce: 14, quince: 15, dieciseis: 16, diecisiete: 17, dieciocho: 18, diecinueve: 19, veinte: 20, veintiun: 21, veintiuno: 21, veintiuna: 21, veintidos: 22, veintitres: 23, veinticuatro: 24, veinticinco: 25, veintiseis: 26, veintisiete: 27, veintiocho: 28, veintinueve: 29 };
const TENS = { treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90 };
const HUND = { cien: 100, ciento: 100, doscientos: 200, trescientos: 300, cuatrocientos: 400, quinientos: 500, seiscientos: 600, setecientos: 700, ochocientos: 800, novecientos: 900 };

/** "treinta y cinco minutos" -> "35 minutos". Espera texto ya normalizado. */
function wordsToNumbers(text) {
  const tokens = text.split(/\s+/);
  const out = [];
  let i = 0;
  while (i < tokens.length) {
    let total = 0, cur = 0, used = 0, j = i, level = 4;
    while (j < tokens.length) {
      const t = tokens[j];
      if (t in HUND && level > 3) { cur += HUND[t]; level = 3; } else if (t in TENS && level > 2) { cur += TENS[t]; level = 2; } else if (t === 'y' && level === 2 && UNITS[tokens[j + 1]] >= 1 && UNITS[tokens[j + 1]] <= 9) { cur += UNITS[tokens[j + 1]]; level = 0; j++; } else if (t in UNITS && level > 2) { cur += UNITS[t]; level = 0; } else if (t === 'mil' && total === 0) { total = (cur || 1) * 1000; cur = 0; level = 4; } else break;
      j++; used = j - i;
    }
    if (used) { out.push(String(total + cur)); i += used; } else out.push(tokens[i++]);
  }
  return out.join(' ');
}

/** "1 hora y media" -> ms */
function parseDuration(n) {
  const t = ' ' + wordsToNumbers(n.replace(/[,.](?!\d)/g, ' ')) + ' ';
  let ms = 0, hit = false;
  const add = (re, f) => { const m = t.match(re); if (m) { ms += (m[1] ? parseFloat(m[1].replace(',', '.')) : 1) * f; hit = true; } };
  if (/\bmedia hora\b/.test(t)) { ms += 18e5; hit = true; }
  if (/\b(1 )?cuarto de hora\b/.test(t)) { ms += 9e5; hit = true; }
  add(/(\d+(?:[.,]\d+)?) ?(?:h\b|horas?\b)/, 36e5);
  if (/\bhoras? y media\b/.test(t)) ms += 18e5;
  add(/(\d+(?:[.,]\d+)?) ?min(?:utos?)?\b/, 6e4);
  if (/\bminutos? y medio\b/.test(t)) ms += 3e4;
  add(/(\d+(?:[.,]\d+)?) ?seg(?:undos?)?\b/, 1e3);
  return hit && ms > 0 ? ms : null;
}

/** "a las 5 y media de la tarde" -> Date futura */
function parseClock(n, now = new Date()) {
  const t = wordsToNumbers(n.replace(/[,.]/g, ' '));
  const m = t.match(/\ba las? (\d{1,2})(?::(\d{2})| y (media|cuarto|\d{1,2})| menos (cuarto|\d{1,2})| (\d{2})\b)?/);
  if (!m) return null;
  let h = +m[1], min = 0;
  if (h > 23) return null;
  const part = { media: 30, cuarto: 15 };
  if (m[2] || m[5]) min = +(m[2] || m[5]);
  if (m[3]) min = part[m[3]] ?? +m[3];
  if (m[4]) { min = 60 - (part[m[4]] ?? +m[4]); h = (h + 23) % 24; }
  if (min > 59) return null;
  const pm = /de la (tarde|noche)|\bp ?m\b/.test(t), am = /de la (manana|madrugada)|\ba ?m\b/.test(t);
  if (pm && h < 12) h += 12;
  if (am && h === 12) h = 0;
  const d = new Date(now); d.setHours(h, min, 0, 0);
  if (/\bmanana a las?\b|\bpara manana\b/.test(t)) d.setDate(d.getDate() + 1);
  else if (d <= now && !pm && !am && h < 12) { d.setHours(h + 12); if (d <= now) { d.setHours(h); d.setDate(d.getDate() + 1); } } else if (d <= now) d.setDate(d.getDate() + 1);
  return d;
}

/** Aritmética segura (sin eval). Devuelve null si no es una cuenta. */
function calc(n) {
  let t = ' ' + n.replace(/(\d)\.(\d{3})(?!\d)/g, '$1$2').replace(/(\d),(\d)/g, '$1.$2').replace(/[¿?¡!]/g, ' ').replace(/[.,](?!\d)/g, ' ') + ' ';
  t = wordsToNumbers(t.replace(/\bpor ?ciento\b/g, ' % ').replace(/^\s*(?:el|la)\s/, ' ').replace(/ +/g, ' ').trim());
  t = t.replace(/(?:la )?raiz cuadrada de/g, ' sqrt ')
    .replace(/(\d+(?:\.\d+)?) ?% de/g, ' $1 / 100 * ')
    .replace(/elevado a(?: la)?|\^/g, ' ^ ').replace(/al cuadrado/g, ' ^ 2 ').replace(/al cubo/g, ' ^ 3 ')
    .replace(/multiplicado por|\bpor\b|×|(?<=\d) ?x ?(?=\d)/g, ' * ')
    .replace(/dividido (?:entre|por|en)|\bentre\b|÷/g, ' / ')
    .replace(/\bmas\b/g, ' + ').replace(/\bmenos\b/g, ' - ');
  const toks = t.match(/sqrt|\d+(?:\.\d+)?|[-+*/^()]|\S+/g) || [];
  if (toks.length < 2 || !toks.some((x) => /^(sqrt|[-+*/^])$/.test(x))) return null;
  if (toks.some((x) => !/^(sqrt|\d+(\.\d+)?|[-+*/^()])$/.test(x))) return null;
  let p = 0;
  const expr = () => { let v = term(); while (toks[p] === '+' || toks[p] === '-') v = toks[p++] === '+' ? v + term() : v - term(); return v; };
  const term = () => { let v = pow(); while (toks[p] === '*' || toks[p] === '/') v = toks[p++] === '*' ? v * pow() : v / pow(); return v; };
  const pow = () => { const b = unary(); if (toks[p] === '^') { p++; return b ** pow(); } return b; };
  const unary = () => {
    if (toks[p] === '-') { p++; return -unary(); }
    if (toks[p] === 'sqrt') { p++; return Math.sqrt(unary()); }
    if (toks[p] === '(') { p++; const v = expr(); if (toks[p++] !== ')') throw 0; return v; }
    if (!/^\d/.test(toks[p] || '')) throw 0;
    return parseFloat(toks[p++]);
  };
  try { const v = expr(); return p === toks.length ? v : null; } catch { return null; }
}

const FILLER = /^(?:(?:oye|hey|ey|hola|ok|okay|vale|bueno|por favor|jarvis|yarvis|jarbis|yarbis|harvis|charvis|quiero que|necesito que|(?:me )?(?:puedes|podrias|puede|podria)|ahora|entonces)[\s,.:;!]+)+/;
const TAIL = /(?:[\s,.!?¡¿]+(?:por favor|jarvis|gracias))*[\s,.!?¡¿]*$/;

const LLAMA = '(?:[,.:;!]+\\s*|\\s+(?!(?:es|era|fue|tiene|y|de|contra|aparece|muere)\\b))(?=\\S)', ULTRON = new RegExp('^ultr[oa][nm]' + LLAMA);
/** «Visión» sola es una palabra corriente: solo cuenta con «hey» u «ok» delante. */
const VISION = /^(?:(?:oye|hey|ey|ok|okay|hola)[\s,.]+)+(?:vision|vishon|bision)(?=$|[\s,.:;!?])/;
/** Con qué nombre empieza la frase: JARVIS, ULTRON, VISION o vacío. */
function nombre(text) {
  const todo = norm(text.normalize('NFC')).replace(/^[¿¡\s]+/, '').replace(/[\s.!?]+$/, ''), n = todo.replace(/^(?:(?:oye|hey|ey|ok|okay|hola)[\s,.]+)+/, '');
  if (VISION.test(todo)) return 'VISION';
  return ULTRON.test(n) || /^ultr[oa][nm]$/.test(n) ? 'ULTRON' : new RegExp('^(?:jarvis|yarvis|jarbis|yarbis|harvis|charvis)' + LLAMA).test(n) || /^(?:jarvis|yarvis|jarbis|yarbis|harvis|charvis)$/.test(n) ? 'JARVIS' : '';
}
/** Quita muletillas y palabras de cortesía; devuelve {raw, n} alineados. */
function clean(text) {
  let raw = text.normalize('NFC').trim().replace(/^[¿¡\s]+/, '');
  let m;
  const strip = () => { while ((m = norm(raw).match(FILLER)) && m[0].length < raw.length) raw = raw.slice(m[0].length).replace(/^[¿¡\s]+/, ''); };
  m = norm(raw).match(VISION); if (m && m[0].length < raw.replace(/[\s.!?]+$/, '').length) raw = raw.slice(m[0].length).replace(/^[\s,.:;!?¿¡]+/, '');
  strip();
  // "Harvis, abre…": el nombre puede llegar mal transcrito.
  m = norm(raw).match(/^([a-z]{4,8})([,.]?)\s+(?=\S)/);
  if (m && lev(m[1], 'jarvis') <= (m[2] ? 3 : 2)) { raw = raw.slice(m[0].length).replace(/^[¿¡\s]+/, ''); strip(); }
  // Con la armadura Ultron también se le llama así. «Ultron es el villano…» no es una llamada.
  m = norm(raw).match(ULTRON);
  if (m) { raw = raw.slice(m[0].length).replace(/^[¿¡\s]+/, ''); strip(); }
  const cut = norm(raw).search(TAIL);
  const end = (raw.slice(cut).match(/^[?!]/) || [''])[0];
  raw = raw.slice(0, cut);
  return { raw, n: norm(raw), end };
}

const SEL = '(?:esto|este texto|el texto(?: seleccionado)?|(?:lo|la)(?: que tengo)? (?:seleccionado|seleccion)|la seleccion|lo que (?:tengo )?(?:seleccionado|seleccione)|el portapapeles|lo que copie|lo copiado)';
const LANGS = 'ingles|espanol|frances|aleman|italiano|portugues|japones|chino|ruso|catalan';

// [expresión, constructor(m, {grupo: texto original})]
const RULES = [
  [/^(?:para|parar|detente|callate|silencio|nada|olvidalo|cancela|cancelar|dejalo|eso es todo|ya esta|gracias)$/, () => ({ a: 'descartar' })],
  [/^(?:jarvis )?(?:desconectate|desconectese|desconectar|desconexion|disconnect|go offline|log off|sign off|that is all for now)$/, () => ({ a: 'desconectar' })],
  [/^(?:quien eres|como te llamas|que eres|presentate)$/, () => ({ a: 'identidad' })],
  [/^(?:que (?:puedes|sabes) hacer|ayuda|ayudame|que comandos (?:hay|tienes)|en que (?:me )?puedes ayudar(?:me)?)$/, () => ({ a: 'ayuda' })],
  [/^(?:nueva conversacion|borra la conversacion|empieza de nuevo|olvida (?:todo|la conversacion|lo anterior))$/, () => ({ a: 'reiniciar_chat' })],
  [/^(?:abre|abrir|muestra|ve a)(?: tus| los| tu| la)? (?:ajustes|configuracion|preferencias) (?:de jarvis|tuy[oa]s?)$|^(?:abre|muestra) tus ajustes$|^abre tu configuracion$/, () => ({ a: 'ajustes' })],
  [/^(?:(?:activa|pon(?:me)?|cambia|usa|muestra|vuelve|regresa|quiero)(?: (?:a|en))?(?: (?:poner|de vuelta|otra vez))? ?(?:el|al|tu) reactor(?: arc)?|cambia el holograma por el reactor)(?: (?:otra vez|de nuevo|de vuelta|en (?:el centro|la ventana(?: principal)?)))?$/, () => ({ a: 'nucleo', v: 'reactor' })],
  [/^(?:(?:pon(?:me)?|vuelve a poner|quiero) el holograma en (?:el centro|la ventana(?: principal)?)|(?:vuelve|regresa) al holograma|cambia el reactor por el holograma)$/, () => ({ a: 'nucleo', v: 'holograma' })],
  [/^(?:activa|pon(?:me|te)?|cambia(?:te)?|usa|muestra)?(?: ?(?:a|en|el|al|tu|modo|estilo|animacion|interfaz))* ?(?:de )?(?:holograma|holografic[oa])(?: naranja)?$/, () => ({ a: 'estilo', v: 'holograma' })],
  [/^(?:activa |pon |cambia a |cambia al |usa )?(?:el )?(?:modo|estilo|tema|aspecto|diseno) (?:de )?(iron ?man|hierro|cristal oscuro|cristal|negro|oscuro|claro)$/, (m) => ({ a: 'estilo', v: /iron|hierro/.test(m[1]) ? 'ironman' : /cristal oscuro|^oscuro/.test(m[1]) ? 'cristalOscuro' : /negro/.test(m[1]) ? 'negro' : 'cristal' })],
  [/^(?:cambia(?:te)? a|pon|usa|modo|ponte en)(?: el| la| modo| forma de| en)* (notch|isla(?: dinamica)?|dynamic island|gota|orbe|linea)$/, (m) => ({ a: 'forma', v: /isla|island/.test(m[1]) ? 'isla' : m[1] })],

  [/^(?:que hora es|(?:dime|dame|me dices) la hora|la hora|que horas son)$/, () => ({ a: 'hora' })],
  [/^(?:que (?:dia|fecha) es(?: hoy)?|a que (?:dia|fecha) estamos(?: hoy)?|(?:dime|dame) la fecha|que fecha es hoy|a cuanto estamos)$/, () => ({ a: 'fecha' })],
  [/^(?:como (?:esta|va)|cuanta|que|nivel de|cuanto(?: porcentaje)?)(?: de| la| tengo)* bateria(?: (?:tengo|queda|me queda|hay|tiene.*))?$|^cuanto (?:queda|le queda) (?:de|a la) bateria$/, () => ({ a: 'bateria' })],
  [/^(?:(?:dime |dame )?(?:el )?(?:estado|informe|reporte|diagnostico)(?: del?(?: sistema| equipo| computador| pc| ordenador)| general)?|como (?:esta|va|anda) (?:el|mi) (?:sistema|equipo|computador|computadora|pc|ordenador))$/, () => ({ a: 'sistema' })],

  [/^(?:habla(?:me)?|responde(?:me)?|contesta(?:me)?|cambia(?:te)?|pasa(?:te)?|quiero que hables|vuelve a hablar(?:me)?)(?: (?:ahora|otra vez|de nuevo|solo|en|a|al))*(?: idioma)? (ingles|espanol)(?: (?:por favor|de ahora en adelante|desde ahora))?$|^(?:please )?(?:speak|talk|answer|switch)(?: (?:in|to|back|me))* (english|spanish)(?:,? please)?$/, (m) => ({ a: 'habla', v: /^(?:ingles|english)$/.test(m[1] || m[2]) ? 'en' : 'es' })],
  [/^(?:(?:habla|responde|contesta)(?:me)? (?:en (?:el|mi) (?:mismo )?idioma(?: (?:en )?(?:el )?que (?:yo )?(?:te )?hable)?|en (?:los dos|ambos) idiomas)|(?:pon|activa)(?: el)? idioma automatico|(?:detecta|sigue)(?: el| mi)? idioma)$|^(?:answer|reply|speak) in (?:my language|the language i speak|both languages)$/, () => ({ a: 'habla', v: 'auto' })],
  // La voz de Jarvis va antes que el volumen del sistema.
  [/^habla(?:me)?(?: un poco| mucho)? mas (alto|fuerte|duro|bajo|bajito|suave|pasito)$/, (m) => voz(null, /^(alto|fuerte|duro)$/.test(m[1]) ? 'sube' : 'baja')],
  [/^(sube|subele|aumenta|baja|bajale|reduce|disminuye|pon|ajusta|deja)(?: un poco)?(?: a| al| el)?(?: volumen (?:de|a))? (?:la|tu|su) voz(?: un poco)?(?: (?:al|a|en|hasta)(?: el)? (.+?)(?: ?%| ?por ?ciento)?)?$/, (m) => voz(m[2], /^(sube|aumenta)/.test(m[1]) ? 'sube' : /^(pon|ajusta|deja)/.test(m[1]) ? 'nada' : 'baja')],
  [/^(?:sube|aumenta|subele|subir|mas)(?:le)?(?: a| al| el| un poco)* (?:volumen|sonido)(?: (?:al|a|hasta)(?: el)? (.+?)(?: ?%| ?por ?ciento)?)?$/, (m) => vol(m[1], 'sube')],
  [/^(?:baja|disminuye|reduce|bajale|bajar|menos)(?:le)?(?: a| al| el| un poco)* (?:volumen|sonido)(?: (?:al|a|hasta)(?: el)? (.+?)(?: ?%| ?por ?ciento)?)?$/, (m) => vol(m[1], 'baja')],
  [/^(?:pon|ajusta|coloca|deja|fija)?(?: ?el)? ?volumen (?:al|a|en)(?: el)? (.+?)(?: ?%| ?por ?ciento)?$/, (m) => vol(m[1], 'nada')],
  [/^(?:silencia|mutea|quita|apaga)(?:r)?(?: el| la| todo)*(?: (?:sonido|volumen|audio|pc|computador|equipo))?$/, (m) => (/^(quita|apaga)/.test(m[0]) && !/(sonido|volumen|audio)$/.test(m[0]) ? null : { a: 'silenciar', v: true })],
  [/^(?:activa|desmutea|enciende|devuelve|quita el silencio|reactiva|pon)(?:(?: el)? (?:sonido|audio|volumen))?$/, (m) => (/sonido|audio|volumen|desmutea|silencio/.test(m[0]) ? { a: 'silenciar', v: false } : null)],
  [/^(sube|aumenta|baja|disminuye|reduce)(?:le)?(?: a| al| el| un poco)* brillo(?: (?:al|a|hasta)(?: el)? (.+?)(?: ?%| ?por ?ciento)?)?$/, (m) => { const v = m[2] ? num(m[2]) : null; return m[2] && v == null ? null : { a: 'brillo', v, d: /sube|aumenta/.test(m[1]) ? 20 : -20 }; }],
  [/^(?:pon|ajusta)?(?: ?el)? ?brillo (?:al|a|en)(?: el)? (.+?)(?: ?%| ?por ?ciento)?$/, (m) => { const v = num(m[1]); return v == null ? null : { a: 'brillo', v }; }],

  [/^(?:pausa|pausar|apaga|reproduce|reanuda|continua|dale play|play|deten|para|pon|quita)(?:(?: la| el)? (?:musica|cancion|reproduccion|video|audio))?$/, (m) => (/^(pon|quita|deten|para|continua|apaga)$/.test(m[0]) || /^(?:quita|apaga).*(audio)/.test(m[0]) ? null : { a: 'media', v: 'PLAY' })],
  [/^(?:(?:pon |pasa )?(?:a )?(?:la )?)?siguiente(?: cancion| tema| video| pista)?$|^(?:pasa|cambia|salta)(?: de| la| esta)* (?:cancion|tema|pista)$/, () => ({ a: 'media', v: 'NEXT' })],
  [/^(?:(?:pon |vuelve a )?(?:la )?)?(?:cancion |pista |tema )?anterior(?: cancion| tema| pista)?$/, () => ({ a: 'media', v: 'PREV' })],

  [/^(?:haz|toma|saca|hacer|tomar)(?: una| un)? (?:captura|pantallazo|foto)(?: de(?: la)? pantalla)?$|^captura(?: de)?(?: la)? pantalla$/, () => ({ a: 'captura' })],
  // Ver la pantalla: preguntas sobre lo que se ve, o rodear algo con el ratón.
  [/^(?:modo )?(?:circulo|rodear|rodea)$|^(?:quiero |voy a |dejame )?(?:rodear|encerrar|senalar)(?: algo| una cosa| esto)?(?: en (?:la|mi) pantalla)?$|^(?:busca|mira|que es) lo que (?:senale|rodee|encierre|voy a (?:senalar|rodear|encerrar))$/, () => ({ a: 'circulo' })],
  [/^(?:que|como|donde|cual|quien|cuanto|por que|para que|mira|ve|observa|analiza|revisa|lee|leeme|explica|explicame|describe|describeme|resume|resumeme|traduce|traduceme|ayudame|dime)\b.*\b(?:en|de|a|con) (?:mi|la|esta) pantalla\b(?! (?:grande|chica)).*$|^.*\b(?:mira|mirando|revisa|viendo|observa) (?:mi|la|esta) pantalla\b.*$|^(?:mira|ve|observa|analiza|revisa|lee|leeme|explica|explicame|describe|describeme|resume|traduce) (?:mi|la|esta) pantalla\b.*$/, (m, g) => (/\b(?:brillo|captura|pantallazo|resolucion)\b/.test(m[0]) ? null : { a: 'pantalla', v: g(0) })],
  [/^(?:(?:ya |me |tu )?(?:ves|vez|ve usted)|(?:me )?(?:puedes|puede|podrias|podria|logras|alcanzas a) (?:ver|mirar|leer|revisar|analizar)|ver|mirar|leer|revisar|analizar|estas viendo|echa(?:le)? un vistazo a|fijate en) (?:lo que (?:hay|sale|aparece|se ve|tengo) en )?(?:mi|la|esta) pantalla\b.*$|^(?:que|como|donde|cual|explica|explicame|lee|leeme|dime|describe)\b.* en pantalla$/, (m, g) => ({ a: 'pantalla', v: g(0) })],
  [/^que es (?:esto|eso)(?: de aqui| de aca| que (?:ves|veo|sale|aparece|se ve|senalo).*)?$/, (m, g) => ({ a: 'pantalla', v: g(0) })],
  [/^(?:que (?:es|significa|hace|dice) (?:este|esta|ese|esa) (?:boton|icono|error|mensaje|ventana|aviso|imagen|grafica|grafico|simbolo|opcion|menu|programa|pagina)|que (?:estoy viendo|hago aqui|ves|ves aqui|dice aqui|pone aqui)|como (?:hago|uso|arreglo|soluciono|resuelvo|lleno|configuro) (?:esto|este error|este problema|este programa|esta pagina|este formulario)|donde (?:hago|doy|tengo que hacer|debo hacer) clic)\b.*$/, (m, g) => ({ a: 'pantalla', v: g(0) })],
  [/^(?:bloquea|bloquear)(?: (?:el|la|mi))?(?: (?:pc|computador|computadora|equipo|pantalla|ordenador|sesion))?$/, () => ({ a: 'bloquear' })],
  // Investigar, informes guardados y modo clase.
  [/^(?:(?:investiga|investigar|investigame)(?: a fondo)?|(?:haz|hazme|crea|creame|prepara|preparame|genera|generame|quiero)(?: (?:un|una))? (?:investigacion|analisis|informe|reporte)|analiza|analizame|analizar)(?: (?:sobre|acerca de|del?))? (.+)$/, (m, g) => (/^analiz/.test(m[0]) && /^(?:(?:el|la|los|las|mis?|este|esta|estos|estas|ese|esa|un|una)? ?(?:ultim[oa] )?(?:discos?|almacenamiento|espacio|pantalla|pdf|word|excel|powerpoint|presentacion|documentos?|archivos?|correos?|texto|imagen|foto|ventana|pagina|codigo|sistema|equipo|computador|pc)\b|(?:esto|eso|lo que)\b)/.test(m[1]) || /^(?:(?:mis?|el|los|al) )?(?:discos?|sistema|equipo|pc|computador|almacenamiento)\b/.test(m[1]) || /^(?:esto|eso)$/.test(m[1]) ? null : { a: 'investigar', v: g(1) })],
  [/^(?:(?:que|cuales) (?:informes|reportes|investigaciones)(?: (?:tengo|hay|tienes|has hecho|guardaste))?|(?:abre|muestra|muestrame|ensename|lista)(?: (?:mis|los|todos los|todos mis))? (?:informes|reportes|investigaciones)(?: guardad[oa]s)?)$/, () => ({ a: 'informe', que: 'lista' })],
  [/^(?:abre|abreme|muestra|muestrame|ensename|trae|traeme|recupera)(?: (?:el|la|mi|tu))?( ultim[oa])? (?:informe|reporte|investigacion|analisis)(?: (?:que hiciste|que hicimos))?(?: (?:sobre|acerca de|del?))?(?: (.+))?$/, (m, g) => ({ a: 'informe', que: 'abrir', v: g(2), dicho: g(0) })],
  [/^(?:vuelve|volver|regresa) (?:al|a el) (?:informe|reporte|tablero)(?: completo)?$/, () => ({ a: 'informe', que: 'volver' })],
  [/^(?:cierra|quita|oculta) (?:el|los|mis) (?:informes?|reportes?|tablero)$/, () => ({ a: 'informe', que: 'cerrar' })],
  [/^(?:(?:agranda|amplia|agrandame|ampliame|maximiza|haz mas grande)(?!(?:r)?(?: (?:esto|la ventana|esta ventana|la pantalla|la letra))?$)(?: (?:el|la|los|las))?) (.+)$/, (m, g) => ({ a: 'informe', que: 'agrandar', v: g(1) })],
  [/^(?:(?:activa|pon|ponme|empieza|inicia|comienza|arranca|usa|entra en|graba|transcribe)(?: (?:el|la|mi|una|esta))? )?(?:modo (?:de )?(?:clase|reunion)|(?<=[a-z] )(?:clase|reunion))(?: (?:de|del|con|sobre)(?: la)? (.+?))?( en privado)?$/, (m, g) => ({ a: 'clase', que: 'empezar', v: g(1), privado: !!m[2] })],
  [/^(?:termina|terminar|finaliza|acaba|deten|para|cierra|desactiva|quita|sal del?)(?: (?:el|la|de la))? (?:modo (?:de )?(?:clase|reunion)|clase|reunion|transcripcion)$|^(?:se )?(?:termino|acabo|ya termino|ya acabo) la (?:clase|reunion)$/, () => ({ a: 'clase', que: 'terminar' })],
  [/^(?:que (?:es lo que )?(?:acaba(?:n|ron)? de decir|dijo|dijeron|estaba diciendo|explico)(?: (?:el|la|los|mi) (?:profe|profes|profesor|profesora|profesores|docente|maestro|maestra))?(?: (?:ahora|ahorita|hace un momento|de eso))?|(?:resume|resumeme|que va|explicame)(?: lo que (?:va|llevamos))?(?: de)? la clase|que (?:me )?perdi(?: de la clase)?)$/, (m, g) => ({ a: 'clase', que: 'preguntar', v: g(0) })],
  [/^(?:minimiza|minimizar)(?: todo| todas las ventanas| las ventanas)$|^(?:muestra|ensename|ve al|mostrar)(?: el)? escritorio$/, () => ({ a: 'escritorio' })],
  [/^minimiza(?:r)?(?: (?:esto|la ventana|esta ventana))?$/, () => ({ a: 'minimizar' })],
  [/^maximiza(?:r)?(?: (?:esto|la ventana|esta ventana))?$/, () => ({ a: 'maximizar' })],
  [/^cambia(?:r)? de (?:ventana|aplicacion|app)$/, () => ({ a: 'cambiar_ventana' })],
  // Al instante y sin modelo, como Freefall: la rueda, las pestañas y las teclas sueltas.
  [/^(?:(baja|sube)(?:le|me)?(?: (?:un poco|mas|otro poco))?(?: (?:a|en))? (?:la |esta )?(?:pagina|hoja)(?: (?:un poco|mas|otro poco))?|(?:desplaza(?:te)?|haz scroll|scroll)(?: (?:un poco|mas))?(?: (?:hacia|para))? (abajo|arriba|down|up))$/, (m) => ({ a: 'rueda', v: /^(?:sube|arriba|up)$/.test(m[1] || m[2]) ? 1 : -1 })],
  [/^(?:ve|vete|sube|baja|ir|vamos)(?: hasta)? (?:al?|el) (principio|inicio|comienzo|final|fondo) de (?:la |esta )?pagina$/, (m) => ({ a: 'pulsa', k: [0x11, /^f/.test(m[1]) ? 0x23 : 0x24] })],
  [/^(?:(?:pasa|ve|cambia|vuelve) a )?(?:la )?(?:(siguiente|proxima|anterior) pestana|pestana (siguiente|anterior))$/, (m) => ({ a: 'pulsa', k: (m[1] || m[2]) === 'anterior' ? [0x11, 0x10, 0x09] : [0x11, 0x09] })],
  [/^(?:(cierra)(?: (?:la|esta))?|(abre|abreme)(?: una)?(?: nueva)?|(reabre|recupera|vuelve a abrir)(?: la)?(?: ultima)?) pestana(?: nueva| cerrada| que cerre)?$/, (m) => ({ a: 'pulsa', k: m[1] ? [0x11, 0x57] : m[2] ? [0x11, 0x54] : [0x11, 0x10, 0x54] })],
  [/^(?:pulsa|presiona|oprime|aprieta|dale a|dale)(?: (?:la|el))?(?: tecla)? (intro|enter|escape|esc|espacio|tab|tabulador)$/, (m) => ({ a: 'pulsa', k: [{ i: 0x0d, t: 0x09 }[m[1][0]] || (m[1] === 'enter' ? 0x0d : m[1] === 'espacio' ? 0x20 : 0x1b)] })],
  [/^cierra(?:r)?(?: (?:esto|la ventana|esta ventana|la aplicacion|esta aplicacion|el programa|este programa))$/, () => ({ a: 'cerrar_ventana' })],
  [/^(apaga|apague|apara|apare|praga|traga|raga|reinicia|suspende|hiberna|cierra(?= sesion))(?:r)? ?(?:(?:el|la|mi) )?(?:pc|computador|computadora|equipo|ordenador|sistema|windows|portatil|sesion)$/, (m) => ({ a: 'energia', v: m[1] === 'cierra' ? 'cerrar_sesion' : m[1] === 'hiberna' ? 'suspende' : /^(reinicia|suspende)$/.test(m[1]) ? m[1] : 'apaga' })],

  [/^(?:abre|abreme|muestra|muestrame|ensename|ve a|open|show)(?: me)? (?:la |the )?(?:carpeta|folder) (?:(?:en (?:la )?que|en donde|donde|a donde|where) .*\b(?:descarg|guard|copi|pus|dej|instal|download|saved|put)\w*\b.*|de (?:la|tu|su) ultima descarga)$/, () => ({ a: 'ultima_carpeta' })],
  [/^(?:abre|abreme|muestra|muestrame|open|show)(?: me)? (?:la |the )?(?:carpeta (?:de )?(?:los )?mods|mods folder)(?: (?:de|del|en) (?:minecraft|juego))?$/, () => ({ a: 'mods' })],
  [/^(?:cancela|quita|borra|elimina|deten|para)(?:r)?(?: (?:el|los|la|las|todos los|todas las|mis))? (?:temporizador(?:es)?|alarmas?|recordatorios?|cronometros?)$/, () => ({ a: 'cancelar_temporizadores' })],
  [/^(?:(?:lee|leeme|leelo|leemelo)(?: (?:todo|completo|entero))+(?: en voz alta)?|(?:lee|leeme)(?: todo)? (?:el texto|lo que esta en pantalla|la hoja)(?: completo| completa)?)$/, () => ({ a: 'panel', v: 'todo' })],
  [/^(?:(?:lee|leeme|dime|sigue con|continua con) (?:el resto|lo demas|lo que falta)|(?:sigue|continua) leyendo|leelo en voz alta)$/, () => ({ a: 'panel', v: 'resto' })],
  [/^(?:cierra|quita|oculta) (?:el texto|la hoja|la lectura|el panel de lectura)$/, () => ({ a: 'panel', v: 'cerrar' })],
  [/^(?:(?:ponlo|ponmelo|muestralo|muestramelo|dejamelo|damelo|escribemelo)(?: (?:en (?:la )?pantalla|en texto|por escrito))|(?:muestra|muestrame|ensename|pon|ponme) (?:el texto|la respuesta|eso)(?: (?:en (?:la )?pantalla|en texto|por escrito|completo|completa))?)$/, () => ({ a: 'panel', v: 'mostrar' })],
  [/^(?:actualizate|(?:actualiza|actualizar)(?: a)? jarvis|(?:busca|hay|tienes)(?: (?:una|alguna))? (?:actualizacion|actualizaciones|version nueva|nueva version)(?: (?:tuya|de jarvis|disponible))?|instala la (?:actualizacion|version nueva|nueva version))$/, (m) => ({ a: 'actualizar', v: /^(?:busca|hay|tienes)/.test(m[0]) ? 'buscar' : '' })],
  [/^(?:abre|abrir|muestra|muestrame|ensename)(?: (?:a|el|la|tu|su|tus))*(?: (?:panel|centro de mando|jarvis|ventana principal|pantalla principal|ventana de jarvis|panel de jarvis|interfaz de jarvis))$/, () => ({ a: 'central' })],
  [/^(?:(?:ponte|usa|activa|cambia a|pon|quiero) (?:el|la|tu) (?:armadura|traje)(?: de)?|(?:cambia(?:te)?|vuelve|regresa) a|(?:switch|change|go back) to)$/, () => ({ a: 'central', v: 'mark' })], // «…de Jarvis»: el nombre del final ya se quitó
  [/^(?:(?:cambi(?:a|ate|es|ar|arte)|vuelve|regresa|pasa|pasate) (?:a|al)|(?:switch|change|go back) to|ponte|activa|usa)(?: (?:el|la|modo|armadura|traje|aspecto|de|the))* (iron ?man|ultron|vision)$/, (m) => ({ a: 'central', v: /ultron|vision/.test(m[1]) ? m[1] : 'mark' })],
  [/^(?:(?:ponte|usa|activa|cambia a|pon|quiero) )?(?:(?:el|la|tu) )?(?:armadura|traje|modo|aspecto)(?: de)?(?: la)? (mark|jarvis|iron ?man|ultron|vision)$/, (m) => ({ a: 'central', v: /ultron/.test(m[1]) ? 'ultron' : /vision/.test(m[1]) ? 'vision' : 'mark' })],
  [/^(?:crea|crear|creame|haz|hazme|anade|agrega|configura|edita|cambia|abre|muestrame|quiero)(?: (?:crear|anadir|editar|una|mis?|las?|otra|nueva))* rutinas?(?: .*)?$/, () => ({ a: 'ajustes', v: 'rutinas' })],
  [/^(?:ejecuta|inicia|activa|pon|corre|lanza|empieza|start|run)(?: (?:mi|la|my|the))? (?:rutina|routine)(?: (?:de(?: la| los)?|del))? (.+)$/, (m, g) => ({ a: 'rutina', v: g(1) })],
  [/^(?:que|cuales)(?: son)?(?: mis)? rutinas(?: (?:tengo|hay|tienes))?$/, () => ({ a: 'rutinas' })],
  [/^(?:que|cuales) (?:sabes|recuerdas|cosas sabes|cosas recuerdas|datos (?:mios )?(?:tienes|guardas))(?: (?:de|sobre) mi)?$/, () => ({ a: 'recuerdos' })],
  [/^olvida(?:te)? (?:todo )?lo que (?:sabes|recuerdas)(?: (?:de|sobre) mi)?$/, () => ({ a: 'olvidar_todo' })],
  [/^olvida(?:te)?(?: de)? (?:que|lo de(?:l)?|el dato de(?:l)?) (.+)$/, (m, g) => ({ a: 'olvidar', v: g(1) })],
  [/^(?:recuerda|acuerdate(?: de)?|ten en cuenta|memoriza|guarda en (?:tu|la) memoria) que (.+)$/, (m, g) => (/\b(?:a las? (?:\d|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce)|en \w+ (?:minutos?|horas?|segundos?))\b/.test(m[1]) ? reminder(' que ' + m[1], 'que ' + g(1)) : { a: 'recordar', v: g(1) })],
  [/^(?:recuerdame|avisame|recordarme|recuerda)\b(.*)$/, (m, g) => reminder(m[1], g(1))],
  [/^(?:pon(?:me|ga|game|e)?|crea|inicia|programa|activa|configura)?(?: ?(?:un|una|el|la))? ?(temporizador|alarma|cronometro|cuenta atras|recordatorio)\b(.*)$/, (m, g) => reminder(m[2], g(2))],
  [/^(?:despiertame|levantame) (.*)$/, (m, g) => reminder(m[1], g(1))],

  ...require('./complementos').flatMap((c) => c.reglas?.({ wordsToNumbers }) || []),

  [/^(?:lee|leeme|dime|cuales son|muestrame|que dicen)(?: mis| las| todas mis)* notas$/, () => ({ a: 'leer_notas' })],
  [/^abre(?: mis| las)* notas$/, () => ({ a: 'abrir_notas' })],
  [/^(?:anota|apunta|toma nota(?: de)?|crea una nota|nueva nota|agrega una nota|haz una nota)(?: que| de que| con| diciendo)?[\s:,]+(.+)$/, (m, g) => ({ a: 'nota', v: g(1) })],

  [new RegExp(`^(?:traduce|traduceme|traducir|pasa)(?:me)?(?: ${SEL})?(?: (?:al|a) (${LANGS}))(?: ${SEL})?$`), (m) => ({ a: 'transformar', v: 'traducir', idioma: m[1] })],
  [new RegExp(`^(?:corrige|corrigeme|arregla|revisa)(?:me)? (?:${SEL}|la ortografia(?: de ${SEL})?)$`), () => ({ a: 'transformar', v: 'corregir' })],
  [new RegExp(`^(?:mejora|reescribe|pule|redacta mejor|haz mas formal|formaliza)(?:me)? ${SEL}$`), (m) => ({ a: 'transformar', v: /formal/.test(m[0]) ? 'formal' : 'mejorar' })],
  [new RegExp(`^(?:resume|resumeme|resumir|haz un resumen de|hazme un resumen de) ${SEL}$`), () => ({ a: 'transformar', v: 'resumir' })],
  [new RegExp(`^(?:explica|explicame|que significa|que dice) ${SEL}$`), () => ({ a: 'transformar', v: 'explicar' })],
  [new RegExp(`^(?:lee|leeme) ${SEL}$`), () => ({ a: 'transformar', v: 'leer' })],

  // Estudio: bloques con descanso, y preguntas sobre un documento.
  [/^(?:(?:empieza|empecemos|inicia|iniciemos|comienza|comencemos|pon(?:me)?|arranca|activa)(?: (?:un|una|el|mi))? (?:bloque de estudio|pomodoro|sesion de estudio)|vamos a estudiar)(?: (?:de|por|durante) (.+))?$/, (m) => ({ a: 'bloque_estudio', ms: (m[1] && parseDuration(m[1])) || 25 * 6e4 })],
  [/^(?:(?:hazme|haz|tomame|ponme|preparame)(?: un| una| unas| unos)? (?:examen|preguntas|quiz|prueba|evaluacion|leccion|repaso)(?: (?:de|del|sobre|acerca del?|con)(?: (?:el|la|mi|los|las|este|esta|ese|esa))? (.+))?|preguntame (?:sobre|de|del|acerca del?)(?: (?:el|la|mi|este|esta|ese|esa))? (.+)|(?:estudiemos|repasemos)(?: (?:con )?(?:el|la|mi|este|esta|ese|esa))? (.+))$/, (m, g) => {
    let v = (g(1) || g(2) || g(3)).replace(/\ben privado\b/i, '').trim(); const d = norm(v).match(/^(ultim[oa] )?(pdf|word|excel|powerpoint|presentacion|documento|archivo)\b ?(.*)$/);
    const tipo = d && d[2] !== 'archivo' ? d[2] : undefined; if (d) v = ((d[1] ? 'último ' : '') + v.slice(v.length - d[3].length)).trim();
    if (/^(?:esto|eso|lo que (?:leimos|lei|leiste))?$/.test(norm(v))) v = '';
    return { a: 'estudio', v, tipo, privado: /\ben privado\b/.test(m[0]) };
  }],
  [/^(?:resume|resumeme|haz(?:me)? un resumen de(?=l? )|lee|leeme|explica|explicame|de que (?:se )?trata|que dice)(?: |(?=l ))(?:l |el |la |mi |los |las )?(ultim[oa] )?(pdf|word|excel|powerpoint|presentacion|documento|archivo)( .+)?$/, (m, g) => ({ a: 'leer', tipo: m[2] === 'archivo' ? 'documento' : m[2], v: ((m[1] ? 'último ' : '') + (m[3] ? g(3) : '').replace(/\ben privado\b/i, '')).trim(), pregunta: g(0), privado: /\ben privado\b/.test(m[0]) })],
  [/^(?:crea|creame|hazme|haz|genera|generame|prepara|preparame|elabora|elaborame|guarda|guardame)(?:me)? (?:en )?(?:un|una) (?:archivo (?:de )?|documento de (?=word))?(word|documento|excel|hoja de calculo|archivo de texto|txt|bloc de notas|pagina web|sitio web|app web|web app|aplicacion web)\b(?: (?:de|con|sobre|para|que|acerca de|donde)\b)? ?(.*)$/, (m, g) => ({ a: 'crear', tipo: /web/.test(m[1]) ? 'web' : /excel|hoja/.test(m[1]) ? 'excel' : /texto|txt|bloc/.test(m[1]) ? 'texto' : 'word', v: m[2] ? g(2) : '' })],
  [/^(?:escribe|escribeme|redacta|redactame|hazme|haz|genera|crea)(?:me)? ((?:un|una|unos|unas|el|la) (?:\w+ )?(?:correo|email|mensaje|carta|texto|parrafo|poema|resumen|lista|respuesta|post|publicacion|articulo|descripcion|titulo|ensayo|guion|historia|cuento|invitacion|anuncio|comentario)\b.*)$/, (m, g) => ({ a: 'redactar', v: g(1) })],
  [/^(?:escribe|teclea|digita)[\s:,]+(.+)$/, (m, g) => ({ a: 'escribir', v: g(1) })],

  [/^(?:analiza|analizar|revisa|escanea|limpia|libera|haz(?:me)? un analisis de)(?:me)?(?: espacio en)?(?: (?:el|los|mi|mis|del|al))? (?:discos?|almacenamiento|espacio)(?: duros?)?(?: ([c-z]))?$|^que (?:archivos )?(?:puedo|podria|debo) (?:borrar|eliminar)\b.*$|^(?:que|cual) es lo que mas ocupa\b.*$|^que (?:esta )?(?:ocupa|ocupando) (?:mas|tanto) (?:espacio)?.*$|^(?:tengo|hay) archivos (?:repetidos|duplicados)$|^(?:libera|liberar) espacio$/, (m) => ({ a: 'disco', v: m[1] || '' })],
  [/^(?:(?:dime|sabes|me dices|quiero saber|cuentame|cuenta) )?cuant[oa]s (archivos|pdfs?|documentos|fotos|imagenes|videos|audios|carpetas|presentaciones) ((?:tengo|hay|tenemos|descargue|baje|guarde)\b.*)$/, (m) => ({ a: 'contar', tipo: { imagenes: 'imagen', presentaciones: 'presentacion' }[m[1]] || m[1].replace(/s$/, ''), v: m[2].replace(/^(?:tengo|hay|tenemos|guarde) ?/, '') })],
  [/^(?:dime |cuales son |que )?(?:las )?(?:ultimas )?(?:noticias|titulares)(?: hay| tienes| de hoy| hoy)*(?: (?:de|sobre) (.+))?$/, (m, g) => ({ a: 'noticias', v: m[1] ? g(1) : '', pregunta: g(0) })],
  [/^(?:a )?(?:cuanto|como|en cuanto) (?:esta|vale|cuesta|amanecio|cerro) el dolar(?: hoy)?$|^(?:precio|valor) del dolar(?: hoy)?$|^(?:cual es )?la trm(?: de hoy| hoy)?$/, () => ({ a: 'dolar' })],
  [/^(?:cuando|cual|que dia|a que hora|cuanto (?:falta|queda))(?: es| son| sera| cae| hay)?(?: para)? (?:el|la|mi) (?:proxim[oa]|siguiente) ((?:dia )?festivo|feriado|puente|carrera(?: de .+)?|(?:gran premio|clasificacion|cita|reunion|clase|examen|parcial|cumpleanos)(?: de .+)?|evento)$/, (m, g) => ({ a: 'agenda', cual: 'proximo', buscar: /^(?:dia festivo|puente|feriado)/.test(m[1]) ? 'festivo' : m[1] === 'evento' ? '' : g(1) })],
  [/^que (?:tengo|hay)(?: (?:para|en (?:la|mi) agenda(?: para)?|en el calendario(?: para)?|agendado(?: para)?|programado(?: para)?))? ?(hoy|manana|pasado manana|esta semana)$|^(?:como esta|lee|leeme|revisa|dime|muestrame)? ?(?:mi|la) agenda(?: (?:de|para))? ?(hoy|manana|pasado manana|esta semana)?$/, (m) => ({ a: 'agenda', cuando: m[1] || m[2] || 'hoy' })],
  [/^(?:tengo|hay|revisa(?: si tengo)?|lee|leeme|mira)(?: los| mis| algun| algunos)? (?:correos?|emails?|mails?)(?: (nuevos?|sin leer|pendientes?))?$/, () => ({ a: 'correo', de: '', nuevos: true })],
  [/^(lee|leeme|revisa|resume|resumeme|de que trata|que dice|cual es|quien envio) (?:el|mi) (?:(ultimo|primer) (?:correo|email|mail)|(?:correo|email|mail) mas (reciente|nuevo|antiguo|viejo))(?: que (?:me llego|llego|recibi|hay|tengo))?$/, (m) => ({ a: 'correo', de: '', nuevos: false, cual: m[2] === 'primer' || /antiguo|viejo/.test(m[3] || '') ? 'antiguo' : 'ultimo', leer: !/^(?:cual|quien)/.test(m[1]) })],
  [/^(?:me (?:ha escrito|escribio)|tengo (?:correos?|emails?) de|hay (?:correos?|emails?) de) (.+)$/, (m, g) => ({ a: 'correo', de: g(1), nuevos: false })],
  // Archivos del equipo. "Busca videos de…" o "…en YouTube" sigue yendo a la web.
  [/^(abre|abreme|abrir|muestrame|busca|buscame|buscar|encuentra|localiza|donde (?:esta|guarde|deje|tengo))(?: (?:el|la|mi|un|una))?( ultim[oa])? (archivo|pdf|documento|word|excel|hoja de calculo|presentacion|power ?point|diapositivas?|foto|imagen|video|audio|grabacion|zip|comprimido|carpeta)( .+)?$/, (m, g) => {
    const rest = m[4] || '', seek = !/^(?:abre|abreme|abrir|muestrame)$/.test(m[1]);
    if (/ en (?:youtube|you tube|google|internet|la web|wikipedia|spotify|amazon|mercado libre|(?:google )?maps)$/.test(rest) || (!rest.trim() && !m[2])) return null;
    if (m[3] === 'carpeta' && (!seek || /^ (?:de )?(?:descargas|documentos|escritorio|imagenes|fotos|videos|musica)$/.test(rest))) return null;
    if (/^(?:foto|imagen|video|audio)$/.test(m[3]) && /^(?:busca|buscame|buscar|encuentra)$/.test(m[1]) && !/\b(?:descargas|documentos|escritorio|computador|pc|equipo|descargue|baje|guarde)\b/.test(rest)) return null;
    return { a: 'archivo', tipo: m[3], v: ((m[2] ? 'último ' : '') + g(4)).trim().replace(/^(?:que se llam[ae]|con (?:el )?nombre|llamad[oa])\s+/i, ''), ...(seek ? { buscar: true } : {}) };
  }],
  [/^(?:busca|buscame|buscar|encuentra)(?: en)? (?:youtube|you tube)[\s:,]+(.+)$/, (m, g) => ({ a: 'buscar', sitio: 'youtube', v: g(1) })],
  // Música: con "en Spotify", o cuando la frase deja claro que es música.
  [/^(?:pon|ponme|reproduce|reproduceme|toca|quiero (?:escuchar|oir)|play|put on) (.+?) (?:en|on|de) spotify(?: please| por favor)?$/, (m, g) => ({ a: 'musica', v: g(1) })],
  [/^(?:pon|ponme|reproduce|reproduceme|toca|quiero (?:escuchar|oir)|play)(?: (?:el|la|un|una|the))? ((?:cancion|tema|album|disco|playlist|lista de reproduccion|song)(?: (?:de|del|llamad[oa]))? .+|(?:musica|algo|canciones|music) (?:de|by) .+)$/, (m, g) => (/\b(?:youtube|you tube)\b/.test(m[1]) ? null : { a: 'musica', v: g(1) })],
  [/^(?:busca|buscame|buscar|encuentra|pon|reproduce)(?: en (?:google|internet|la web))?[\s:,]+(.+?)(?: en (youtube|you tube|google|internet|la web|wikipedia|google maps|maps|el mapa|spotify|amazon|mercado libre))?$/, (m, g) => {
    if (/^(?:pon|reproduce)/.test(m[0]) && !/youtube|you tube|spotify/.test(m[2] || '')) return null;
    const s = m[2] || 'google';
    const sitio = /you/.test(s) ? 'youtube' : /wiki/.test(s) ? 'wikipedia' : /map/.test(s) ? 'maps' : /spotify/.test(s) ? 'spotify' : /amazon/.test(s) ? 'amazon' : /mercado/.test(s) ? 'mercadolibre' : 'google';
    return { a: 'buscar', sitio, v: g(1).replace(/^(?:informaci[oó]n )?(?:sobre|acerca de) /i, '') };
  }],
  [/^(?:va a (?:llover|hacer (?:frio|calor|sol))|llovera|(?:como (?:esta|estara|va a estar)|cual es|cual sera) el (?:clima|pronostico(?: del (?:tiempo|clima))?)|que (?:clima|temperatura) (?:hace|hara|hay|habra))( (?:hoy|manana|ahora|esta|este|el|en) ?.*)?$/, (m, g) => ({ a: 'clima', v: m[1] ? g(1).trim() : '' })],
  [/^(?:como (?:llego|llegar)|llevame|ruta|indicaciones)(?: a| al| para ir a| hasta| hacia) (.+)$/, (m, g) => ({ a: 'buscar', sitio: 'maps', v: g(1) })],

  [/^(?:cuanto (?:es|son|da|seria)|calcula(?:me)?|cual es el resultado de|cuanto es el)\s+(.+)$/, (m) => { const r = calc(m[1]); return r == null ? null : { a: 'calculo', v: r }; }],
  [/^((?:\d|raiz).*)$/, (m) => { const r = calc(m[1]); return r == null ? null : { a: 'calculo', v: r }; }],

  [/^(?:cierra|sierra|cerrar|termina|mata)(?: el| la| los)? (.+)$/, (m, g) => ({ a: 'cerrar_app', v: g(1) })],
  // "Abre" se oye a veces como "hambre", "madre" o "padre": solo se acepta ante nombres inequívocos.
  [/^(?:hambre|habre|sabre|madre|padre) (whats ?app|watsap|what s up|spotify|chrome|youtube|google|gmail|netflix|word|excel|telegram|discord|steam|edge|facebook|instagram)$/, (m, g) => ({ a: 'abrir', v: g(1) })],
  [/^(?:abre|abreme|abrir|abra|abres|ejecuta|inicia|lanza|entra (?:a|en)|ve a|open|muestrame|arranca)(?: (?:el|la|los|las|mi|mis|una?))?(?: (?:aplicacion|app|programa|carpeta|pagina|sitio|web)(?: (?:de|del))?)? (.+)$/, (m, g) => ({ a: 'abrir', v: g(1), soft: /^(muestrame|ve a|entra)/.test(m[0]) })],
];

const num = (s) => {
  if (/^(?:el )?maximo|^tope/.test(s)) return 100;
  if (/^(?:el )?minimo/.test(s)) return 10;
  if (/^(?:la )?mitad/.test(s)) return 50;
  const m = wordsToNumbers(s).match(/^(\d{1,3})$/);
  return m && +m[1] <= 100 ? +m[1] : null;
};
const voz = (s, dir) => { const r = vol(s, dir); return r && { ...r, a: 'voz' }; };
function vol(s, dir) {
  if (s) { const v = num(s); return v == null ? null : { a: 'volumen', v }; }
  return dir === 'nada' ? null : { a: 'volumen', d: dir === 'sube' ? 10 : -10 };
}
function reminder(n, raw) {
  const ms = parseDuration(n);
  const at = ms ? null : parseClock(n);
  if (!ms && !at) return { a: 'recordatorio_incompleto' };
  // Lo que queda al quitar la expresión de tiempo es el motivo.
  let label = raw.normalize('NFC');
  const cut = (re) => { const m = norm(label).match(re); if (m) label = label.slice(0, m.index) + ' ' + label.slice(m.index + m[0].length); };
  const word = '(?:\\d+(?:[.,]\\d+)?|media|medio|cuarto de|' + Object.keys({ ...UNITS, ...TENS }).join('|') + ')(?: y (?:' + Object.keys(UNITS).join('|') + '))?';
  if (ms) {
    const unit = '(?:horas?|h|minutos?|min|segundos?|seg)';
    cut(new RegExp(`(?:\\b(?:en|de|dentro de|por|para dentro de)\\s+)?\\b${word} ?${unit}\\b(?: y medi[ao])?(?:(?:,? y|,)? ${word} ?${unit}\\b)*`));
  } else cut(/(?:\b(?:hoy|manana)\s+)?(?:\bpara )?\ba las? [\w:]+(?: y \w+| menos \w+)?(?: \d{2}\b)?(?: (?:de la (?:tarde|noche|manana|madrugada)|[ap]\.? ?m\.?))?/);
  label = label.replace(/\s+/g, ' ').trim().replace(/^(?:(?:que|de|para|llamad[oa]|:|,|me)\s+)+/i, '').replace(/[\s,.]+$/, '').replace(/^(?:que|para|de)$/i, '');
  return { a: 'temporizador', ms, at: at ? at.getTime() : null, v: label };
}

function matchOne(raw, n) {
  for (const [re, build] of RULES) {
    const m = n.match(re);
    if (!m) continue;
    const idx = n.match(new RegExp(re.source, 'd')).indices;
    const r = build(m, (i) => (idx[i] ? raw.slice(idx[i][0], idx[i][1]).trim() : ''));
    if (r && r.a === 'transformar' && /portapapeles|copi(?:e|ado)/.test(n)) r.clip = true;
    if (r) return r;
  }
  return null;
}

const CHAIN_OK = new Set(['abrir', 'cerrar_app', 'volumen', 'voz', 'silenciar', 'brillo', 'media', 'captura', 'escritorio', 'minimizar', 'maximizar', 'temporizador', 'buscar', 'musica', 'estilo', 'forma']);

/** Órdenes corrientes en inglés, dichas como su equivalente en español; el resto lo interpreta el modelo. */
const ENGLISH = [
  [/^what time is it(?: now)?$|^what.?s the time$|^what is the time$/, 'que hora es'], [/^what(?: day| date|.?s the date| is the date)(?: is it| is)?(?: today)?$/, 'que fecha es hoy'],
  [/^(?:turn|put)(?: the)? (?:volume|sound) up$|^(?:turn up|raise|increase)(?: the)? (?:volume|sound)$|^louder$/, 'sube el volumen'], [/^(?:turn|put)(?: the)? (?:volume|sound) down$|^(?:turn down|lower|decrease)(?: the)? (?:volume|sound)$|^quieter$/, 'baja el volumen'],
  [/^(?:set|turn|put)(?: the)? volume (?:to|at) (\d+)(?: percent| ?%)?$/, 'pon el volumen al $1'], [/^take a screenshot$/, 'toma una captura de pantalla'],
  [/^(?:close|quit)(?: the)? (.+?)(?: please)?$/, 'cierra $1'], [/^open(?: the)? (.+?)(?: please)?$/, 'abre $1'], [/^(?:next|skip)(?: the| this)? (?:song|track)$/, 'siguiente cancion'], [/^previous (?:song|track)$/, 'cancion anterior'], [/^(?:pause|stop)(?: the)? music$/, 'pausa la musica'],
];
/** Devuelve una lista de acciones, o null si debe responder el modelo. */
function parse(text) {
  const { raw, n, end } = clean(text);
  if (!n) return null;
  const pilot = n.match(/^(?:(?:activa|usa|pon|en|con|use|activate) )?(?:el |the )?(?:modo piloto|piloto|pilot mode)\b[\s,:.]*(?:y |and |para |to )?/); // va primero: la tarea puede contener otras órdenes
  if (pilot) return [{ a: 'piloto', v: raw.slice(pilot[0].length).trim() }];
  for (const [re, es] of ENGLISH) if (re.test(n)) return parse(n.replace(re, es));
  // "abre Spotify y sube el volumen": solo si cada parte es por sí misma una orden.
  const cuts = [...n.matchAll(/,? (?:y(?: (?:luego|despues|tambien))?|luego|despues) /g)];
  if (cuts.length && cuts.length <= 3) {
    const parts = []; let p = 0;
    for (const c of cuts) { parts.push([p, c.index]); p = c.index + c[0].length; }
    parts.push([p, raw.length]);
    const acts = parts.map(([a, b]) => matchOne(raw.slice(a, b).trim(), n.slice(a, b).trim()));
    const ok = (x, i) => x && (CHAIN_OK.has(x.a) || (i > 0 && i === acts.length - 1 && acts[i - 1]?.a === 'abrir' && /^(escribir|redactar)$/.test(x.a)));
    if (acts.every(ok)) return acts;
  }
  const one = matchOne(raw, n);
  if (one?.a === 'buscar' && /^(?:busca|buscame|buscar|encuentra)(?: (?:el|un|los|mi|mis|unos))? (?:correos?|emails?|mails?)\b/.test(n)) return null; // es de su bandeja, no de Google
  if (one && end && /^(escribir|nota)$/.test(one.a)) one.v += end;
  if (one) return [one];
  const c = calc(n);
  return c == null ? null : [{ a: 'calculo', v: c }];
}

const yes = (t) => /^(?:si|yes|yeah|yep|sure|confirm|confirmed|go ahead|do it|please do|claro|confirmo|confirmado|adelante|hazlo|dale|procede|afirmativo|correcto|de acuerdo|ok|okay|vale|por supuesto)\b/.test(clean(t).n || norm(t).replace(/^[^a-z]+/, ''));

module.exports = { SAFE: CHAIN_OK, norm, lev, clean, nombre, parse, calc, parseDuration, parseClock, wordsToNumbers, yes };
