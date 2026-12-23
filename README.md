<div align="center">

<a href="https://wizardgamerpro.github.io/Jarvis/"><img src="docs/img/armaduras.webp" alt="La ventana de Jarvis pasando por sus cuatro armaduras: Mark, Ultron, Vision y Máquina de Guerra" width="100%"></a>

<img src="docs/img/icono.png" alt="" width="96">

# Jarvis

**Háblele a su computador.** Jarvis abre, busca, escribe, estudia con usted y maneja las ventanas.<br>En español, desde Windows.

[![Última versión](https://img.shields.io/github/v/release/WizardGamerPro/Jarvis?label=versi%C3%B3n&color=86e0ff&labelColor=061420)](https://github.com/WizardGamerPro/Jarvis/releases) ![Windows](https://img.shields.io/badge/para-Windows-f2b84b?labelColor=061420) ![Funciona sin internet](https://img.shields.io/badge/conversa-sin%20internet-4fc79b?labelColor=061420)

### [▶ Pruébelo en la página interactiva](https://wizardgamerpro.github.io/Jarvis/)

Dele órdenes, cambie de armadura y recorra un encargo del piloto, sin instalar nada.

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
- **Sus propias funciones:** puede conectarlo a otras direcciones web o a otro proveedor de inteligencia artificial.

</details>

## Cuatro armaduras

<table>
<tr>
<td width="50%"><img src="docs/img/mark.webp" alt="Armadura Mark, azul con el holograma naranja"><br><b>Mark</b></td>
<td width="50%"><img src="docs/img/ultron.webp" alt="Armadura Ultron, roja"><br><b>Ultron</b></td>
</tr>
<tr>
<td><img src="docs/img/vision.webp" alt="Armadura Vision, morada y amarilla"><br><b>Vision</b></td>
<td><img src="docs/img/guerra.webp" alt="Armadura Máquina de Guerra, gris y plateada"><br><b>Máquina de Guerra</b></td>
</tr>
</table>

El holograma es la marca de Jarvis: gira despacio en reposo, late con la voz y cambia de color con cada armadura. Los anillos que lo rodean son instrumentos: procesador, memoria, disco, batería y segundos. Al pulsarlo, Jarvis escucha.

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
| Lo que encuentra en su correo y sus calendarios | Nunca va a Google |
| La ventana que maneja el piloto | Google recibe la imagen, nunca con una contraseña a la vista |

El clima, las noticias y las búsquedas consultan internet cuando usted los pide. Si activa una voz de Fish Audio, ese servicio recibe el texto de lo que Jarvis dice.

## Cómo tenerlo

> [!NOTE]
> El instalador todavía no está publicado aquí, porque incluye voces y modelos de otras personas. Por ahora lo comparte directamente su autor.

Necesita Windows y 1,9 GB libres, más 3,1 GB si quiere conversar sin internet. No hace falta ser administrador.

| Teclas | Qué hace |
|---|---|
| <kbd>Ctrl izq</kbd> + <kbd>Alt izq</kbd> | Pedir algo o conversar |
| <kbd>Ctrl izq</kbd> + <kbd>Mayús izq</kbd> | Dictar donde esté el cursor |
| <kbd>Esc</kbd> | Cancelar |

**Se actualiza cuando usted quiere.** Jarvis avisa si hay una versión nueva y espera a que le diga “actualízate”. Cada versión va firmada, y si la nueva no arranca, vuelve sola a la anterior.

## El código

| Carpeta | Qué hay |
|---|---|
| `src/main` | Órdenes, asistente, piloto, cuentas y actualizaciones |
| `src/ui` | Ventanas, holograma y animaciones |
| `src/workers` | Voz, reconocimiento y modelo de conversación |
| `docs` | La página interactiva |

Los modelos de voz y de conversación no están en el repositorio, así que el código solo no basta para ejecutarlo.

---

<div align="center"><sub>Proyecto personal de WizardGamerPro, hecho con ayuda de Claude. No tiene relación con Marvel, Google ni NVIDIA.</sub></div>
