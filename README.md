<div align="center">

<img src="docs/img/armaduras.webp" alt="La ventana de Jarvis pasando por sus tres armaduras: Jarvis, Ultron y Vision" width="100%">

<img src="docs/img/icono.png" alt="" width="96">

# Jarvis

**Háblele a su computador.** Jarvis abre, busca, escribe, estudia con usted y maneja las ventanas.<br>En español, desde Windows.

[![Última versión](https://img.shields.io/github/v/release/WizardGamerPro/Jarvis?label=versi%C3%B3n&color=86e0ff&labelColor=061420)](https://github.com/WizardGamerPro/Jarvis/releases) ![Windows](https://img.shields.io/badge/para-Windows-f2b84b?labelColor=061420) ![Funciona sin internet](https://img.shields.io/badge/conversa-sin%20internet-4fc79b?labelColor=061420)

</div>

## Usted lo dice, él lo hace

| Usted dice | Jarvis hace |
|---|---|
| “Abre el PDF de anatomía que descargué ayer” | Lo busca por nombre, tipo y fecha, y lo abre |
| “Crea un Word sobre la fotosíntesis” | Lo redacta con títulos y secciones, lo guarda y lo abre |
| “Hazme un examen del PDF de anatomía” | Le hace cinco preguntas, corrige y le dice qué repasar |
| “Investiga el mercado del café” | Lee varias fuentes y abre un tablero con gráficas, análisis y enlaces |
| “Modo clase de anatomía” | Transcribe la clase y al final deja un Word con resumen y tareas |
| “¿Qué tengo mañana?” | Lee sus calendarios, sin cambiar nada |
| “¿Qué significa este error?” | Mira la pantalla en ese momento y se lo explica |
| “Busca un restaurante italiano, dime su horario y calcula 326 entre 42” | Hace cada encargo por separado, a la vez, en ventanas propias |
| “Descarga este mod con sus librerías” | Hace un plan, investiga, descarga y copia, pidiendo permiso |

<details>
<summary><b>Ver todo lo que puede hacer</b></summary>

<br>

- **El equipo:** aplicaciones, carpetas, volumen, brillo, música, capturas, temporizadores, alarmas y recordatorios.
- **Archivos:** los busca, los cuenta, los lee y los resume. Entiende PDF, Word, Excel, PowerPoint y texto.
- **Texto en cualquier programa:** dicta, traduce, corrige, mejora y resume lo que tenga seleccionado.
- **Estudio:** exámenes sobre sus documentos y bloques de estudio con descansos.
- **Su día:** calendarios, correo, clima, dólar, noticias y rutinas a la hora que usted elija.
- **Discos:** muestra qué ocupa espacio. Usted marca y todo va a la papelera.
- **Memoria:** recuerda lo que usted le pide recordar, y lo olvida cuando se lo pide.
- **Dos idiomas:** contesta en español o en inglés, según le hablen.
- **Páginas web:** usted describe la página o la aplicación, por largo que sea el pedido, y la entrega en un solo archivo ya probado.
- **Tareas en segundo plano:** hasta cuatro a la vez, sin tocar su mouse. Pregúntele “¿en qué vas?”, páuselas o cancélelas. Navegan sin sus cuentas y nunca pagan.
- **El mundo en vivo:** aviones, sismos, satélites y cohetes en un globo 3D, si instala aparte [God's Eye View](src/complementos/mundo/LEEME.md).
- **Agentes de apoyo:** con claves gratuitas de OpenRouter o Groq, otros modelos ayudan cuando Gemini falla. No reciben su pantalla ni sus archivos.
- **Google Home:** enciende y apaga luces y enchufes a través de Jarvis en el teléfono Android.
- **Sus propias funciones:** puede conectarlo a otras direcciones web o a otro proveedor de inteligencia artificial.

</details>

## Tres armaduras, tres personalidades

<table>
<tr>
<td width="33%"><img src="docs/img/mark.webp" alt="Armadura Jarvis, azul con el holograma naranja"><br><b>Jarvis</b>, el mayordomo</td>
<td width="33%"><img src="docs/img/ultron.webp" alt="Armadura Ultron, roja"><br><b>Ultron</b>, un aliado irónico que opina</td>
<td width="33%"><img src="docs/img/vision.webp" alt="Armadura Vision, morada y amarilla"><br><b>Vision</b>, sereno y reflexivo</td>
</tr>
</table>

El holograma es la marca de Jarvis: gira despacio en reposo, late con la voz y cambia de color con cada armadura, igual que el notch y los ajustes. Si prefiere el reactor, diga “pon el reactor”. Los anillos que lo rodean son instrumentos: procesador, memoria, disco, batería y segundos. Al pulsarlo, Jarvis escucha.

## Investiga y le deja el informe

<img src="docs/img/informe.webp" alt="Tablero de un informe con cifras clave, una gráfica de línea y una de barras, hecho con datos inventados">

Hace cuatro búsquedas, compara las fuentes y arma el tablero. Si una cifra no aparece en la fuente que cita, la descarta. Después puede decir “agranda las ventas”, preguntar por los datos o pedir “abre el informe de anoche”. Los datos de la imagen son inventados.

## Lo largo se lo deja escrito

<img src="docs/img/hoja.webp" alt="Panel de lectura con la frase que Jarvis está diciendo resaltada" width="420" align="right">

Si una respuesta pasa de unos 600 caracteres, Jarvis dice el comienzo y el resto queda en un panel.

- Resalta la frase que va diciendo.
- No interrumpe lo que usted está haciendo.
- “Léelo completo” o “cierra el texto”, y listo.

<br clear="right">

## Cómo funciona

```mermaid
flowchart LR
    A["Usted habla"] --> B["Lo pasa a texto<br>en su equipo"]
    B --> C{"¿Es una orden clara?"}
    C -- Sí --> D["La hace al instante"]
    C -- No --> E{"¿Activó Gemini?"}
    E -- No --> F["Responde Gemma 4<br>en su equipo"]
    E -- Sí --> G["Responde Gemini"]
    D --> H["Se lo cuenta en voz alta"]
    F --> H
    G --> H
```

| Parte | Con qué |
|---|---|
| Voz a texto | NVIDIA Parakeet v3 y Fast Conformer, con sherpa-onnx |
| Detección de voz | Silero VAD |
| Conversación sin internet | Gemma 4 E2B, con llama.cpp |
| Voz | Piper y Supertonic 3 |
| Interfaz | Electron y WebGL2 |

## Qué sale de su equipo

De fábrica, Jarvis conversa sin internet. Si usted activa Gemini:

| Qué | A dónde va |
|---|---|
| La palabra “Jarvis”, las órdenes claras y el dictado | Se quedan en su equipo |
| Lo que conversa | Google recibe el texto |
| Una frase que no se entienda bien | Google recibe ese audio; se puede apagar |
| Los documentos que le pide leer | Google recibe el texto, salvo que diga “en privado” |
| Una clase transcrita | El audio no sale ni se guarda; Google recibe el texto para los apuntes, salvo que diga “en privado” |
| Lo que encuentra en su correo y sus calendarios | Nunca va a Gemini |
| La ventana que maneja el piloto | Google recibe la imagen, nunca con una contraseña a la vista |
| Las páginas que abre una tarea en segundo plano | Google recibe su texto y, a veces, su imagen |
| Una pregunta al globo | Los servicios de mapas y datos reciben el lugar que diga o, si no dice ninguno, su ciudad; Google recibe los datos para contestarle |

El clima, las noticias y las búsquedas consultan internet cuando usted los pide. Si activa una voz de Fish Audio, ese servicio recibe el texto de lo que Jarvis dice.

## Cómo tenerlo

**[Descargar el instalador](https://github.com/WizardGamerPro/Jarvis/releases/latest/download/Instalar-Jarvis.exe)** (11 MB)

Sirve para instalarlo por primera vez y para actualizar uno que ya tenga, sin perder ajustes, claves ni notas. Descarga las voces y los modelos (1,4 GB) de las páginas de sus autores, comprueba cada archivo y, si se corta el internet, sigue donde iba. Si ya tiene Jarvis, baja solo lo que le falte.

Necesita Windows 10 u 11 y unos 3,7 GB libres mientras instala; al terminar ocupa 1,9 GB, más 3,1 GB si quiere conversar sin internet. No hace falta ser administrador.

> [!NOTE]
> El instalador no lleva una firma comercial, así que Windows puede mostrar “Windows protegió su PC”. Si lo descargó de esta página, elija “Más información” y “Ejecutar de todas formas”.

| Teclas | Qué hace |
|---|---|
| <kbd>Ctrl izq</kbd> + <kbd>Alt izq</kbd> | Pedir algo o conversar |
| <kbd>Ctrl izq</kbd> + <kbd>Mayús izq</kbd> | Dictar donde esté el cursor |
| <kbd>Esc</kbd> | Cancelar |
| <kbd>Esc</kbd> dos veces | Detener todas las tareas |

**Se actualiza cuando usted quiere.** Jarvis avisa si hay una versión nueva y espera a que le diga “actualízate”. Cada versión va firmada, y si la nueva no arranca, vuelve sola a la anterior.

## El código

| Carpeta | Qué hay |
|---|---|
| `src/main` | Órdenes, asistente, piloto, cuentas y actualizaciones |
| `src/ui` | Ventanas, holograma y animaciones |
| `src/complementos` | Funciones añadidas, como el globo |
| `src/workers` | Voz, reconocimiento y modelo de conversación |
| `docs` | Las imágenes de esta página |

Los modelos de voz y de conversación no están en el repositorio, así que el código solo no basta para ejecutarlo: use el instalador.

---

<div align="center"><sub>Proyecto personal de WizardGamerPro, hecho con ayuda de Claude. No tiene relación con Marvel, Google ni NVIDIA.</sub></div>
