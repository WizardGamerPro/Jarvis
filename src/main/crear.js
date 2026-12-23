'use strict';
// Crea archivos de Word, Excel o texto con lo que redacta el modelo. Sin dependencias: un .docx o .xlsx es un ZIP con XML.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const EXT = { word: 'docx', excel: 'xlsx', texto: 'txt', web: 'html' };
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');

const CRC = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (b) => { let c = 0xffffffff; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
/** ZIP mínimo (deflate) a partir de { nombre: texto }. */
function zip(files) {
  const local = [], central = []; let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const raw = Buffer.from(text, 'utf8'), data = zlib.deflateRawSync(raw), n = Buffer.from(name), crc = crc32(raw);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(8, 8); h.writeUInt32LE(0x210000, 10);
    h.writeUInt32LE(crc, 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(8, 10); c.writeUInt32LE(0x210000, 12);
    c.writeUInt32LE(crc, 16); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(at, 42);
    local.push(h, n, data); central.push(c, n); at += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(central), e = Buffer.alloc(22), count = Object.keys(files).length;
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(count, 8); e.writeUInt16LE(count, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(at, 16);
  return Buffer.concat([...local, cd, e]);
}

const limpia = (t) => t.replace(/\*\*(.+?)\*\*/g, '$1').replace(/^\s*```\w*\s*$/gm, '');
/** "# Título", "## Sección", "- punto" y párrafos → .docx */
function docx(texto) {
  const run = (t, b) => `<w:r>${b ? '<w:rPr><w:b/></w:rPr>' : ''}<w:t xml:space="preserve">${esc(t)}</w:t></w:r>`;
  const body = limpia(texto).split(/\r?\n/).map((l) => l.trimEnd()).filter((l, i, a) => l || (a[i - 1] && a[i + 1])).map((l) => {
    const h = l.match(/^(#{1,3})\s+(.*)$/), li = l.match(/^\s*(?:[-*•]|\d+[.)])\s+(.*)$/);
    if (h) return `<w:p><w:pPr><w:pStyle w:val="Heading${h[1].length}"/></w:pPr>${run(h[2])}</w:p>`;
    if (li) return `<w:p><w:pPr><w:pStyle w:val="ListParagraph"/><w:ind w:left="360" w:hanging="240"/></w:pPr>${run((/^\s*\d/.test(l) ? l.trim().match(/^\d+[.)]/)[0] : '•') + ' ' + li[1])}</w:p>`;
    return `<w:p>${run(l)}</w:p>`;
  }).join('');
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const estilo = (id, nombre, tam, extra = '') => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${nombre}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="80"/>${extra}</w:pPr><w:rPr><w:b/><w:color w:val="1F3864"/><w:sz w:val="${tam}"/></w:rPr></w:style>`;
  return zip({
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>',
    '_rels/.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    'word/_rels/document.xml.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
    'word/styles.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:lang w:val="es-CO"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${estilo('Heading1', 'heading 1', 36, '<w:outlineLvl w:val="0"/>')}${estilo('Heading2', 'heading 2', 28, '<w:outlineLvl w:val="1"/>')}${estilo('Heading3', 'heading 3', 24, '<w:outlineLvl w:val="2"/>')}<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="60"/></w:pPr></w:style></w:styles>`,
    'word/document.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${W}><w:body>${body || '<w:p/>'}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1418" w:right="1418" w:bottom="1418" w:left="1418" w:header="709" w:footer="709" w:gutter="0"/></w:sectPr></w:body></w:document>`,
  });
}

/** Filas del modelo ("a | b | c", tabuladores o tabla Markdown) → celdas. */
function filas(texto) {
  return limpia(texto).split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !/^\|?\s*:?-{2,}/.test(l))
    .map((l) => (/\t/.test(l) ? l.split('\t') : l.replace(/^\||\|$/g, '').split('|')).map((c) => c.trim())).slice(0, 2000);
}
const col = (i) => { let s = ''; for (i++; i; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s; return s; };
/** Primera fila en negrita; números como números y "=…" como fórmulas. */
function xlsx(texto) {
  const f = filas(texto), ancho = [];
  const rows = f.map((r, y) => `<row r="${y + 1}">${r.map((v, x) => {
    ancho[x] = Math.max(ancho[x] || 8, Math.min(60, v.length + 2));
    const ref = col(x) + (y + 1), s = y === 0 ? ' s="1"' : '', num = v.replace(/^\$\s?/, '').replace(/\.(?=\d{3}(?:\D|$))/g, '').replace(',', '.');
    if (y > 0 && /^=[^"]{1,200}$/.test(v)) return `<c r="${ref}"><f>${esc(v.slice(1))}</f></c>`;
    if (y > 0 && /^-?\d+(?:\.\d+)?$/.test(num) && !/^0\d/.test(num)) return `<c r="${ref}"${s}><v>${num}</v></c>`;
    return `<c r="${ref}" t="inlineStr"${s}><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
  }).join('')}</row>`).join('');
  const cols = ancho.length ? `<cols>${ancho.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>` : '';
  const M = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"', R = 'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
  return zip({
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>',
    '_rels/.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    'xl/_rels/workbook.xml.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>',
    'xl/workbook.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook ${M} ${R}><sheets><sheet name="Hoja1" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/styles.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet ${M}><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf/><xf fontId="1" applyFont="1"/></cellXfs></styleSheet>`,
    'xl/worksheets/sheet1.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet ${M}>${f.length > 1 ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' : ''}${cols}<sheetData>${rows}</sheetData></worksheet>`,
  });
}

/** Nombre seguro para Windows: sin rutas, sin caracteres prohibidos ni nombres reservados. */
function nombre(s) {
  const n = String(s || '').replace(/\.(docx?|xlsx?|txt|html?)$/i, '').replace(/[<>:"/\\|?*\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').replace(/^[\s.]+|[\s.]+$/g, '').slice(0, 80);
  return !n || /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(n) ? 'Documento de Jarvis' : n;
}
/** Escribe en dir/Jarvis sin pisar nada: "Informe (2).docx" si ya existe. Devuelve la ruta. */
function guarda(dir, tipo, nom, texto) {
  const carpeta = path.join(dir, 'Jarvis'), ext = EXT[tipo] || 'txt', base = nombre(nom);
  fs.mkdirSync(carpeta, { recursive: true });
  const datos = ext === 'docx' ? docx(texto) : ext === 'xlsx' ? xlsx(texto) : ext === 'html' ? Buffer.from(texto, 'utf8') : Buffer.from('﻿' + limpia(texto).replace(/\r?\n/g, '\r\n'), 'utf8');
  for (let i = 1; ; i++) {
    const file = path.join(carpeta, `${base}${i > 1 ? ` (${i})` : ''}.${ext}`);
    try { fs.writeFileSync(file, datos, { flag: 'wx' }); return file; } catch (e) { if (e.code !== 'EEXIST' || i > 99) throw e; }
  }
}
/** Lo que se le pide al modelo según el tipo. */
const PEDIDO = {
  word: 'Escribe el contenido completo del documento. Usa "# " para el título, "## " para las secciones y "- " para las listas; sin otros símbolos de formato. Entrega solo el documento.',
  excel: 'Escribe la tabla completa: una fila por línea y las celdas separadas por " | ". La primera fila son los encabezados. Para totales puedes usar fórmulas de Excel en inglés, como =SUM(B2:B9). Entrega solo la tabla, sin explicaciones.',
  texto: 'Escribe el contenido completo del archivo de texto, sin símbolos de formato. Entrega solo el contenido.',
};
module.exports = { zip, docx, xlsx, filas, nombre, guarda, crc32, EXT, PEDIDO };
