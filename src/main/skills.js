'use strict';
const complementos = require('./complementos'), intents = require('./intents');
// Acciones que Gemini puede elegir. Todo lo que devuelve se valida aquí antes de tocar el PC.
const S = (description, e) => ({ type: 'STRING', description, ...(e ? { enum: e } : {}) });
const N = (description) => ({ type: 'NUMBER', description });
const fn = (name, description, properties = {}, required = []) => ({ name, description, ...(Object.keys(properties).length ? { parameters: { type: 'OBJECT', properties, required } } : {}) });

const TIPOS = ['pdf', 'word', 'excel', 'powerpoint', 'texto', 'documento', 'imagen', 'video', 'audio', 'zip', 'carpeta', 'cualquiera'];
const SITIOS = ['google', 'youtube', 'wikipedia', 'maps', 'spotify', 'amazon', 'mercadolibre'];
const IDIOMAS = ['ingles', 'espanol', 'frances', 'aleman', 'italiano', 'portugues', 'japones', 'chino', 'ruso', 'catalan'];
const DECLARATIONS = [
  fn('archivo', 'Busca, abre o cuenta archivos, sin leer su contenido (si pregunta qué dice o de qué trata, usa leer_documento): un archivo o carpeta del usuario en Descargas, Documentos y Escritorio. No hace falta el nombre: basta tipo, fecha, carpeta o pedir el más reciente. "Lo último que bajé" es carpeta descargas y mas_reciente.', {
    accion: S('abrir (también para muéstrame, quiero ver, necesito) ubicar si solo pregunta dónde está o si existe, o contar si pregunta cuántos hay', ['abrir', 'ubicar', 'contar']), tipo: S('Tipo. documento abarca pdf, word, excel, powerpoint y texto', TIPOS),
    palabras: S('Solo palabras que estarían en el nombre del archivo, p. ej. "anatomia parcial". Vacío si el usuario no dio ninguna'),
    carpeta: S('Solo si la menciona o la da a entender (bajar o descargar es descargas)', ['descargas', 'documentos', 'escritorio']), disco: S('Letra del disco, solo si la menciona', ['C', 'D', 'E']),
    cuando: S('Fecha del archivo, solo si la menciona', ['hoy', 'ayer', 'anteayer', 'esta_semana', 'este_mes']), mas_reciente: { type: 'BOOLEAN', description: 'true si quiere el último o más nuevo' },
  }, ['accion', 'tipo']),
  fn('leer_documento', 'Lee el contenido de un documento del usuario (PDF, Word, Excel, PowerPoint, texto) para resumirlo, explicarlo o responder una pregunta sobre lo que dice. No lo abre en pantalla.', {
    pregunta: S('Lo que quiere saber o "resumen", completo'), mismo: { type: 'BOOLEAN', description: 'true si se refiere al documento que acabas de leer' },
    tipo: S('Tipo', ['pdf', 'word', 'excel', 'powerpoint', 'texto', 'documento']), palabras: S('Palabras que identifican el documento: "el contrato de arriendo" es "contrato arriendo"; "el word de fisiología" es "fisiologia". Vacío solo si no dice cuál'), carpeta: S('Solo si la menciona o la da a entender', ['descargas', 'documentos', 'escritorio']), disco: S('Letra del disco, solo si la menciona', ['C', 'D', 'E']),
    cuando: S('Fecha, solo si la menciona', ['hoy', 'ayer', 'anteayer', 'esta_semana', 'este_mes']), mas_reciente: { type: 'BOOLEAN', description: 'true si quiere el último o más nuevo' }, privado: { type: 'BOOLEAN', description: 'true si pide leerlo en privado, sin enviarlo a internet' },
  }, ['pregunta']),
  fn('recordar', 'Guarda para siempre un dato sobre el usuario cuando pide que lo recuerdes o lo tengas en cuenta, sin hora de aviso.', { dato: S('El dato en una frase, hablándole de usted, sin decir "el usuario" y con fechas concretas si las hay: "Su parcial de anatomía es el viernes 18 de diciembre", "Es alérgico a la penicilina"') }, ['dato']),
  fn('olvidar', 'Borra un dato que guardaste con recordar.', { dato: S('Qué olvidar') }, ['dato']), fn('que_recuerdas', 'Dice en voz alta lo que sabes del usuario.'),
  fn('rutina', 'Ejecuta una rutina que el usuario guardó (informe hablado y órdenes), solo si la pide.', { nombre: S('Nombre de la rutina') }, ['nombre']), fn('abrir_rutinas', 'Abre los ajustes de rutinas para crear, programar o editar una.'),
  fn('clima', 'Dice el clima o pronóstico en voz alta.', { ciudad: S('Ciudad, solo si la menciona; si no, vacío: el equipo sabe dónde está'), fecha: S('AAAA-MM-DD; vacío si es hoy') }),
  fn('dolar', 'Dice el precio oficial del dólar en Colombia (TRM) de hoy.'),
  fn('noticias', 'Consulta titulares recientes y responde en voz alta. Úsala para el panorama de noticias. Para el detalle de una noticia, un resultado deportivo o un dato concreto usa consultar_internet.', { consulta: S('Tema en pocas palabras, p. ej. "Selección Colombia resultado". Vacío para las noticias generales'), pregunta: S('La pregunta completa del usuario') }, ['pregunta']),
  fn('agenda', 'Consulta el calendario del usuario (solo lectura): citas, festivos de Colombia, cumpleaños, carreras de Fórmula 1 y todo lo que tenga anotado. Úsala para cualquier pregunta sobre cuándo es algo, cuánto falta, cuántos hay o si está libre.', {
    buscar: S('Qué evento busca, sin fechas y sin recortar lo que dijo (si dice carrera, clasificación o práctica, inclúyelo): "festivo", "carrera formula 1", "parcial anatomia", "carrera monaco". Si puede estar escrito de otra forma, separa las opciones con |: "dentista|odontologo". Vacío si pregunta por todo lo que tiene'),
    desde: S('AAAA-MM-DD; vacío si no menciona fecha'), hasta: S('AAAA-MM-DD, incluido; igual a desde si es un solo día'),
    cual: S('proximo: el siguiente que ocurra; ultimo: el más reciente que ya pasó; otro: el que viene después del que acabas de decir; todos: la lista o cuántos hay', ['proximo', 'ultimo', 'otro', 'todos']),
  }),
  fn('correo', 'Busca y lee los correos recibidos del usuario (solo lectura, no envía).', {
    cual: S('ultimo: el más reciente; antiguo: el más viejo; mismo: el que acabas de decir; otro: el que sigue; lista: varios o cuántos', ['ultimo', 'antiguo', 'mismo', 'otro', 'lista']),
    leer: { type: 'BOOLEAN', description: 'true si quiere saber de qué trata o qué dice UN correo; false si pregunta cuáles o cuántos tiene' },
    de: S('Nombre del remitente, o de una de sus propias cuentas de correo ("correos de la cuenta del trabajo"), solo si lo menciona'), buscar: S('Una o dos palabras del tema, solo si lo menciona: "matrícula"'),
    sin_leer: { type: 'BOOLEAN', description: 'true si pregunta por correos nuevos o sin leer' }, desde: S('AAAA-MM-DD, solo si menciona fecha'), hasta: S('AAAA-MM-DD, incluido'),
  }),
  fn('panel', 'Panel de lectura con el texto de tu última respuesta larga.', { accion: S('mostrar: poner por escrito tu última respuesta; todo: leer en voz alta el texto entero; resto: leer lo que faltó; cerrar', ['mostrar', 'todo', 'resto', 'cerrar']) }, ['accion']),
  fn('abrir', 'Abre una aplicación, un sitio web conocido o una carpeta del sistema (Descargas, Imágenes, "Documentos del disco E"…).', { nombre: S('Nombre, p. ej. Spotify') }, ['nombre']),
  fn('cerrar', 'Cierra una aplicación abierta que el usuario nombra. No sirve para quitar o cerrar algo que se ve dentro de una ventana: eso es pilotar.', { nombre: S('Nombre de la aplicación') }, ['nombre']),
  fn('consultar_internet', 'Busca en internet y responde de viva voz. Úsala para precios, vuelos, horarios, productos, lugares, fechas, quién ocupa un cargo y todo dato actual o que no sepas con certeza, si las otras herramientas no lo dan.', { consulta: S('Búsqueda concreta en pocas palabras, con ciudad o país si ayuda, y sin datos personales del usuario. Si sigue hablando de algo anterior, incluye de qué se trata: "campeón Liga BetPlay 2026-2"'), consulta2: S('Otra búsqueda distinta, solo si hay que comparar, contrastar o el tema es amplio'), pregunta: S('Su pregunta completa') }, ['consulta', 'pregunta']),
  fn('investigar', 'Investiga un tema a fondo en internet y arma en pantalla un informe con gráficas, análisis y fuentes. Tarda cerca de un minuto y gasta varias búsquedas: úsala solo si pide investigar, un informe o un análisis de un tema; para un dato suelto usa consultar_internet.', { tema: S('El tema completo, con lo que quiere comparar o saber, sin datos personales') }, ['tema']),
  fn('informe', 'Informes de investigación ya hechos.', { accion: S('abrir uno guardado; lista: verlos todos; agrandar un bloque o gráfica del que está abierto; volver al informe completo; cerrar', ['abrir', 'lista', 'agrandar', 'volver', 'cerrar']), cual: S('Tema o día del informe ("café", "anoche"), o nombre del bloque a agrandar') }, ['accion']),
  fn('clase', 'Modo clase o reunión: transcribe lo que se oye y al terminar deja apuntes en Word.', { accion: S('empezar, terminar, o preguntar algo sobre lo que se ha dicho en la clase en curso', ['empezar', 'terminar', 'preguntar']), nombre: S('Materia o tema, si lo dice'), pregunta: S('Su pregunta completa, si pregunta') }, ['accion']),
  fn('buscar_web', 'Abre una búsqueda en el navegador, solo si pide ver los resultados o abrir algo en la web.', { texto: S('Consulta'), sitio: S('Dónde', SITIOS) }, ['texto']),
  fn('volumen', 'Cambia el volumen del PC. Usa nivel o cambio.', { nivel: N('0 a 100'), cambio: N('Puntos que sube (+) o baja (-); 10 es un paso normal, 25 mucho') }),
  fn('voz_jarvis', 'Cambia el volumen de tu propia voz, no el del PC.', { nivel: N('0 a 100'), cambio: N('Pasos: 10 sube, -10 baja') }),
  fn('idioma_jarvis', 'Cambia el idioma en que hablas. Solo si pide que hables en otro idioma, no para traducir.', { idioma: S('Idioma; automatico: el que use el usuario', ['espanol', 'ingles', 'automatico']) }, ['idioma']),
  fn('brillo', 'Cambia el brillo de la pantalla.', { nivel: N('0 a 100'), cambio: N('Puntos: 15 sube, -15 baja') }),
  fn('silenciar', 'Silencia o reactiva el sonido del PC.', { activar: { type: 'BOOLEAN', description: 'true silencia' } }, ['activar']),
  fn('navegar', 'Hace algo en internet por su cuenta en una ventana aparte, en segundo plano, sin usar el mouse: buscar un lugar y su horario, abrir su página o su menú, encontrar algo y mostrarlo, comparar precios, jugar un juego del navegador. Llámala una vez por cada encargo distinto: varias trabajan a la vez, y puedes llamar otras herramientas en el mismo turno. No sirve para sitios donde haga falta la cuenta del usuario (eso es pilotar).', { tarea: S('El encargo completo de esa tarea, con todos sus detalles') }, ['tarea']),
  fn('calcular', 'Dice el resultado de una cuenta. Úsala cuando la cuenta viene junto con otros encargos.', { cuenta: S('Solo números y + - * / ( ), con punto decimal: "326000/42.64"') }, ['cuenta']),
  fn('tareas', 'Consulta o controla las tareas en segundo plano (navegar).', { accion: S('Acción; todo: cancela todas', ['estado', 'pausa', 'sigue', 'cancela', 'todo']), cual: S('De cuál habla: "restaurante", "juego"') }, ['accion']),
  fn('pilotar', 'Hace trabajos de varios pasos por su cuenta: investiga, descarga archivos, los ordena en carpetas y maneja con mouse y teclado cualquier aplicación o página ("descarga este mod y ponlo en su carpeta", "abre la calculadora y suma 12 y 30", "ve pasando estas páginas", "en pantalla tengo unas rutas, ciérralas", "dale a aceptar", "quita ese aviso"). Úsala siempre que haya que HACER algo dentro de un programa o encadenar pasos, y también cuando diga "sigue", "continúa" o "hazlo" sobre un trabajo así. Para una sola acción prefiere la herramienta que la haga.', { tarea: S('La petición completa, con todos los datos e indicaciones que ya dio en la conversación'), continuar: { type: 'BOOLEAN', description: 'true si es seguir, corregir o ampliar el último trabajo del piloto' } }, ['tarea']),
  fn('poner_musica', 'Busca y reproduce en Spotify una canción, un álbum, un artista, un género o una lista.', { que: S('Qué poner, corregido y con el artista si lo dijo o lo sabes: "Highway to Hell AC/DC", "Iron Man soundtrack Ramin Djawadi"') }, ['que']),
  fn('musica', 'Controla lo que está sonando.', { accion: S('Acción', ['pausar_o_reanudar', 'siguiente', 'anterior']) }, ['accion']),
  fn('temporizador', 'Crea un temporizador, alarma o recordatorio. Usa segundos o fecha_hora.', { segundos: N('Duración desde ahora'), fecha_hora: S('Hora local AAAA-MM-DDTHH:MM'), motivo: S('Qué recordar, si lo dijo') }),
  fn('cancelar_temporizadores', 'Cancela todos los temporizadores y alarmas.'),
  fn('nota', 'Guarda una nota.', { texto: S('Contenido') }, ['texto']), fn('leer_notas', 'Lee en voz alta las notas guardadas.'),
  fn('ver_pantalla', 'Mira la pantalla del usuario. Úsala solo si su petición trata de algo que está viendo ahora ("no entiendo este aviso", "¿dónde le doy?").', { pregunta: S('Su pregunta completa') }, ['pregunta']),
  fn('ver_camara', 'Toma una foto con la cámara web y responde sobre ella. Solo si pide que mires algo que te muestra o por la cámara ("mira esto que tengo en la mano", "¿qué ves por la cámara?").', { pregunta: S('Su pregunta completa') }, ['pregunta']),
  fn('vigilar', 'Queda pendiente de algo que se sabe por internet y avisa cuando pase ("avísame cuando salgan las entradas", "avísame si el dólar baja de 3.900"). Si da una hora fija usa temporizador.', { accion: S('Acción', ['empezar', 'listar', 'quitar']), que: S('Qué tiene que pasar, completo'), consulta: S('Búsqueda corta para comprobarlo, sin datos personales'), horas: N('Cada cuántas horas revisar, si lo dijo') }, ['accion']),
  fn('rodear', 'Deja al usuario rodear con el ratón algo de la pantalla.'), fn('captura', 'Guarda una captura de pantalla en un archivo.'),
  fn('ventanas', 'Maneja las ventanas.', { accion: S('Acción', ['mostrar_escritorio', 'minimizar', 'maximizar', 'cambiar_ventana']) }, ['accion']),
  fn('texto_seleccionado', 'Trabaja sobre el texto que el usuario tiene seleccionado.', { accion: S('Acción', ['traducir', 'corregir', 'mejorar', 'formal', 'resumir', 'explicar', 'leer']), idioma: S('Idioma destino si traduce', IDIOMAS) }, ['accion']),
  fn('redactar', 'Escribe un texto nuevo (correo, mensaje, carta…) donde está el cursor. Solo si pide escribirlo, no si pide que se lo cuentes.', { peticion: S('Qué redactar, con todos los detalles, empezando por artículo: "un correo a…"') }, ['peticion']),
  fn('crear_archivo', 'Crea un archivo nuevo de Word, Excel o texto, o una página o aplicación web completa (un archivo HTML, también juegos y tableros), lo guarda en la carpeta Jarvis y lo abre. Úsala siempre que pida crear, hacer, programar o guardar un documento, una tabla, una hoja de cálculo, una página o una aplicación, aunque pida que le entregues solo el código.', {
    tipo: S('Tipo de archivo', ['word', 'excel', 'texto', 'web']), contenido: S('Qué debe contener, con todos los detalles que dio el usuario. Si su petición es larga, escribe solo un resumen de una línea: el programa usa sus palabras completas'), nombre: S('Nombre corto para el archivo, sin extensión'),
    carpeta: S('Dónde guardarlo, solo si lo dice', ['documentos', 'escritorio', 'descargas']),
  }, ['tipo', 'contenido']),
  fn('casa', 'Enciende o apaga enchufes y luces de Google Home del usuario.', { aparato: S("Nombre del aparato como lo dijo el usuario, o 'todos'"), accion: S('Qué hacer', ['encender', 'apagar', 'alternar']) }, ['aparato', 'accion']),
  fn('estado_pc', 'Informa del estado del equipo.', { dato: S('Qué quiere saber', ['general', 'bateria']) }, ['dato']),
  fn('analizar_disco', 'Analiza los discos y muestra qué se puede borrar, qué ocupa más y qué está repetido. No borra nada. Úsala si se queja de falta de espacio.', { disco: S('Letra del disco si la menciona; vacío para todos') }),
  fn('energia', 'Apaga, reinicia, suspende, cierra sesión o bloquea. Siempre se pedirá confirmación, salvo bloquear.', { accion: S('Acción', ['apagar', 'reiniciar', 'suspender', 'cerrar_sesion', 'bloquear']) }, ['accion']),
  fn('aspecto', 'Cambia tu apariencia. Rellena solo lo que pidió: si nombra a Jarvis, Ultron o Vision, únicamente la armadura.', { armadura: S('Armadura que te pones: aspecto, carácter y voz', ['jarvis', 'ultron', 'vision']), forma: S('Forma', ['notch', 'isla', 'gota', 'orbe', 'linea']), estilo: S('Estilo', ['cristal', 'cristalOscuro', 'negro', 'ironman', 'holograma']), centro: S('Dibujo del centro de la ventana principal', ['holograma', 'reactor']) }),
];

const str = (v, n = 300) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '');
const pct = (v) => (Number.isFinite(v) ? Math.round(Math.min(100, Math.max(0, v))) : null);
const oneOf = (v, l) => (l.includes(v) ? v : null);
function level(a, args) {
  const v = pct(args.nivel);
  if (v != null) return { a, v };
  return Number.isFinite(args.cambio) && args.cambio ? { a, d: Math.round(Math.min(100, Math.max(-100, args.cambio))) } : null;
}
const DAY = 86400000;
function fileAct(x, now) {
  const today = new Date(now).setHours(0, 0, 0, 0), span = { hoy: [today, Infinity], ayer: [today - DAY, today], anteayer: [today - 2 * DAY, today - DAY], esta_semana: [today - 7 * DAY, Infinity], este_mes: [today - 31 * DAY, Infinity] }[x.cuando] || [0, Infinity];
  const tipo = oneOf(x.tipo, TIPOS);
  return { a: x.accion === 'contar' ? 'contar' : 'archivo', v: str(x.palabras, 120), tipo, buscar: x.accion === 'ubicar', q: { type: tipo === 'cualquiera' ? null : tipo, folder: oneOf(x.carpeta, ['descargas', 'documentos', 'escritorio']), newest: x.mas_reciente === true, drive: oneOf(x.disco, ['C', 'D', 'E']) || null, from: span[0], to: span[1] } };
}
const day = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m && !Number.isNaN(Date.parse(s)) ? new Date(+m[1], m[2] - 1, +m[3]).getTime() : null; };
const MAP = {
  leer_documento: (x, now) => str(x.pregunta) && { ...fileAct({ ...x, tipo: x.tipo || 'documento' }, now), a: 'leer', buscar: false, pregunta: str(x.pregunta, 600), mismo: x.mismo === true, privado: x.privado === true },
  recordar: (x) => str(x.dato) && { a: 'recordar', v: str(x.dato, 240) }, olvidar: (x) => str(x.dato) && { a: 'olvidar', v: str(x.dato, 240) }, que_recuerdas: () => ({ a: 'recuerdos' }),
  rutina: (x) => str(x.nombre) && { a: 'rutina', v: str(x.nombre, 60) }, abrir_rutinas: () => ({ a: 'ajustes', v: 'rutinas' }),
  clima: (x) => ({ a: 'clima', v: '', ciudad: str(x.ciudad, 60), dia: day(x.fecha) ? x.fecha : '' }), dolar: () => ({ a: 'dolar' }),
  noticias: (x) => ({ a: 'noticias', v: str(x.consulta, 100), pregunta: str(x.pregunta, 300) }),
  panel: (x) => ['mostrar', 'todo', 'resto', 'cerrar'].includes(x.accion) && { a: 'panel', v: x.accion },
  agenda: (x) => {
    const a = day(x.desde), b = day(x.hasta) || a, ops = str(x.buscar, 120).split('|').map((o) => o.trim()).filter(Boolean), propias = ops.filter((o) => !/^(?:f[oó]rmula (?:1|uno)|f1)$/i.test(o)), buscar = (propias.length ? propias : ops).join('|'), cual = ['proximo', 'ultimo', 'otro', 'todos'].includes(x.cual) ? x.cual : '';
    return (a || buscar || cual) && { a: 'agenda', buscar, cual: cual || (a ? 'todos' : 'proximo'), ...(a ? { desde: a, hasta: Math.min(Math.max(a, b), a + 400 * DAY) } : {}) };
  },
  correo: (x) => { const a = day(x.desde); return { a: 'correo', de: str(x.de, 60), buscar: str(x.buscar, 60), nuevos: x.sin_leer === true, leer: x.leer === true, cual: ['ultimo', 'antiguo', 'mismo', 'otro'].includes(x.cual) ? x.cual : '', ...(a ? { desde: a, hasta: Math.max(a, day(x.hasta) || a) } : {}) }; },
  archivo: fileAct,
  abrir: (x) => str(x.nombre) && { a: 'abrir', v: str(x.nombre, 80) }, cerrar: (x) => str(x.nombre) && { a: 'cerrar_app', v: str(x.nombre, 80) },
  consultar_internet: (x) => str(x.consulta) && { a: 'consultar', v: str(x.consulta, 200), v2: str(x.consulta2, 200), pregunta: str(x.pregunta) },
  investigar: (x) => str(x.tema) && { a: 'investigar', v: str(x.tema, 400) },
  informe: (x) => ['abrir', 'lista', 'agrandar', 'volver', 'cerrar'].includes(x.accion) && { a: 'informe', que: x.accion, v: str(x.cual, 120) },
  clase: (x) => ['empezar', 'terminar', 'preguntar'].includes(x.accion) && { a: 'clase', que: x.accion, v: str(x.accion === 'preguntar' ? x.pregunta : x.nombre, 300) },
  navegar: (x) => str(x.tarea) && { a: 'navegar', v: str(x.tarea, 1200) },
  calcular: (x) => { const r = intents.parse(str(x.cuenta, 200))?.[0]; return r?.a === 'calculo' && r; },
  tareas: (x) => ['estado', 'pausa', 'sigue', 'cancela', 'todo'].includes(x.accion) && { a: 'tareas', que: x.accion, cual: str(x.cual, 80) },
  pilotar: (x) => str(x.tarea) && { a: 'piloto', v: str(x.tarea, 1500), sigue: x.continuar === true },
  poner_musica: (x) => str(x.que) && { a: 'musica', v: str(x.que, 120) },
  buscar_web: (x) => str(x.texto) && { a: 'buscar', v: str(x.texto, 200), sitio: oneOf(x.sitio, SITIOS) || 'google' },
  volumen: (x) => level('volumen', x), voz_jarvis: (x) => level('voz', x), idioma_jarvis: (x) => ['espanol', 'ingles', 'automatico'].includes(x.idioma) && { a: 'habla', v: { ingles: 'en', automatico: 'auto' }[x.idioma] || 'es' }, brillo: (x) => { const r = level('brillo', x); return r && { v: null, ...r }; },
  silenciar: (x) => ({ a: 'silenciar', v: x.activar !== false }),
  musica: (x) => { const v = { pausar_o_reanudar: 'PLAY', siguiente: 'NEXT', anterior: 'PREV' }[x.accion]; return v && { a: 'media', v }; },
  temporizador: (x, now) => {
    const v = str(x.motivo, 160);
    if (x.segundos > 0 && x.segundos <= 30 * 86400) return { a: 'temporizador', ms: Math.round(x.segundos * 1000), at: null, v };
    const at = /^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(x.fecha_hora || '') ? new Date(x.fecha_hora.slice(0, 16)).getTime() : NaN;
    return at > now ? { a: 'temporizador', ms: null, at, v } : { a: 'recordatorio_incompleto', v };
  },
  cancelar_temporizadores: () => ({ a: 'cancelar_temporizadores' }), nota: (x) => str(x.texto) && { a: 'nota', v: str(x.texto, 1000) }, leer_notas: () => ({ a: 'leer_notas' }),
  ver_camara: (x) => ({ a: 'camara', v: str(x.pregunta) || '¿Qué ves?' }), vigilar: (x) => (x.accion === 'empezar' && !str(x.que) ? null : { a: 'vigilar', accion: x.accion, que: str(x.que, 300), consulta: str(x.consulta, 200), horas: +x.horas || 0 }),
  ver_pantalla: (x) => ({ a: 'pantalla', v: str(x.pregunta) || '¿Qué hay en mi pantalla?' }), rodear: () => ({ a: 'circulo' }), captura: () => ({ a: 'captura' }),
  ventanas: (x) => { const a = { mostrar_escritorio: 'escritorio', minimizar: 'minimizar', maximizar: 'maximizar', cambiar_ventana: 'cambiar_ventana' }[x.accion]; return a && { a }; },
  texto_seleccionado: (x) => { const v = oneOf(x.accion, ['traducir', 'corregir', 'mejorar', 'formal', 'resumir', 'explicar', 'leer']); return v && { a: 'transformar', v, idioma: oneOf(x.idioma, IDIOMAS) || 'ingles' }; },
  redactar: (x) => str(x.peticion) && { a: 'redactar', v: str(x.peticion, 1000) },
  crear_archivo: (x) => str(x.contenido) && { a: 'crear', tipo: oneOf(x.tipo, ['word', 'excel', 'texto', 'web']) || 'word', v: str(x.contenido, 1500), nombre: str(x.nombre, 80), carpeta: oneOf(x.carpeta, ['documentos', 'escritorio', 'descargas']) },
  casa: (x) => str(x.aparato) && ['encender', 'apagar', 'alternar'].includes(x.accion) && { a: 'casa', v: str(x.aparato, 80), accion: x.accion },
  estado_pc: (x) => ({ a: x.dato === 'bateria' ? 'bateria' : 'sistema' }),
  analizar_disco: (x) => ({ a: 'disco', v: /^[c-z]\b/i.test(str(x.disco)) ? str(x.disco)[0] : '' }),
  energia: (x) => { const v = { apagar: 'apaga', reiniciar: 'reinicia', suspender: 'suspende', cerrar_sesion: 'cerrar_sesion' }[x.accion]; return v ? { a: 'energia', v } : x.accion === 'bloquear' ? { a: 'bloquear' } : null; },
  aspecto: (x) => { const ar = oneOf(x.armadura, ['jarvis', 'ultron', 'vision']); if (ar) return { a: 'central', v: ar === 'jarvis' ? 'mark' : ar }; const e = oneOf(x.estilo, ['cristal', 'cristalOscuro', 'negro', 'ironman', 'holograma']), f = oneOf(x.forma, ['notch', 'isla', 'gota', 'orbe', 'linea']); const n = oneOf(x.centro, ['holograma', 'reactor']); return [e && { a: 'estilo', v: e }, f && { a: 'forma', v: f }, n && { a: 'nucleo', v: n }].filter(Boolean); },
};
for (const c of complementos) { DECLARATIONS.push(...(c.herramientas?.({ fn, S, N }) || [])); Object.assign(MAP, c.actos?.({ str, oneOf })); }
/** Convierte las llamadas del modelo en acciones válidas; lo desconocido o mal formado se descarta. */
function toActs(calls, now = Date.now()) {
  const propia = (c) => /^propia_[a-z0-9]{1,12}$/.test(c.name) && { a: 'propia', id: c.name.slice(7), v: str(c.args?.texto, 500) }; // las que añadió el usuario
  return calls.slice(0, 5).flatMap((c) => propia(c) || (Object.hasOwn(MAP, c.name) ? MAP[c.name](c.args || {}, now) : null) || []).map((a) => ({ ...a, ia: true }));
}
/** Va al final de un pedido largo: sin esto el modelo intenta copiarlo entero en la herramienta, o escribir ahí mismo el resultado. */
const LARGO = '\n\n(Nota del programa: si esto pide crear un documento, una tabla, una página o una aplicación, no lo escribas aquí: llama a crear_archivo con el tipo que corresponda y un resumen de una línea en «contenido». El programa ya tiene la petición completa.)';
module.exports = { DECLARATIONS, toActs, LARGO };
