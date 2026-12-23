'use strict';
// Complementos de este equipo: carpetas en complementos/ con un index.js. No forman parte de las versiones publicadas ni las tocan las actualizaciones.
// Cada uno puede traer herramientas, acciones, reglas y frases en inglés para Jarvis (hace), y ventanas propias (arranca).
const fs = require('fs'), path = require('path'), DIR = path.join(__dirname, '..', '..', 'complementos');
module.exports = fs.existsSync(DIR) ? fs.readdirSync(DIR).filter((n) => fs.existsSync(path.join(DIR, n, 'index.js'))).map((n) => require(path.join(DIR, n))) : [];
