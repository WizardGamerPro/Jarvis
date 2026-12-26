'use strict';
// Complementos: carpetas con un index.js. Los de src/complementos/ se publican; los de complementos/ son de este equipo: no van en las versiones ni los tocan las actualizaciones.
// Cada uno puede traer herramientas, acciones, reglas y frases en inglés para Jarvis (hace), y ventanas propias (arranca).
const fs = require('fs'), path = require('path'), R = path.join(__dirname, '..', '..');
module.exports = ['src/complementos', 'complementos'].map((d) => path.join(R, d)).filter((d) => fs.existsSync(d)).flatMap((d) => fs.readdirSync(d).filter((n) => fs.existsSync(path.join(d, n, 'index.js'))).map((n) => require(path.join(d, n))));
