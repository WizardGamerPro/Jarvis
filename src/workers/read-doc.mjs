// Extrae el texto de un documento en un hilo aparte. Solo lee; no ejecuta macros ni abre enlaces.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { parentPort, workerData } from 'node:worker_threads';

const MAX = 400000; // caracteres
const decode = (s) => s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const strip = (s) => decode(s.replace(/<[^>]+>/g, ''));

/** Lector mínimo de ZIP: devuelve nombre → función que descomprime. */
function unzip(b) {
  let e = b.length - 22; while (e >= 0 && b.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error('archivo dañado');
  const out = new Map(); let p = b.readUInt32LE(e + 16);
  for (let i = b.readUInt16LE(e + 10); i > 0 && b.readUInt32LE(p) === 0x02014b50; i--) {
    const method = b.readUInt16LE(p + 10), size = b.readUInt32LE(p + 20), n = b.readUInt16LE(p + 28), at = b.readUInt32LE(p + 42);
    out.set(b.toString('utf8', p + 46, p + 46 + n), () => {
      const s = at + 30 + b.readUInt16LE(at + 26) + b.readUInt16LE(at + 28), d = b.subarray(s, s + size);
      return (method ? zlib.inflateRawSync(d, { maxOutputLength: 80 * 1048576 }) : d).toString('utf8');
    });
    p += 46 + n + b.readUInt16LE(p + 30) + b.readUInt16LE(p + 32);
  }
  return out;
}
const numbered = (z, re) => [...z.keys()].filter((k) => re.test(k)).sort((a, b) => a.match(/\d+/)[0] - b.match(/\d+/)[0]);
function xlsx(z) {
  const shared = [...(z.get('xl/sharedStrings.xml')?.() || '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => strip(m[1]));
  const st = z.get('xl/styles.xml')?.() || '', custom = new Set([...st.matchAll(/<numFmt [^>]*numFmtId="(\d+)"[^>]*formatCode="([^"]*)"/g)].filter((m) => /[dy]/i.test(m[2].replace(/\[[^\]]*\]|&quot;.*?&quot;/g, ''))).map((m) => +m[1]));
  const dates = [...(st.match(/<cellXfs[\s\S]*?<\/cellXfs>/)?.[0] || '').matchAll(/<xf [^>]*numFmtId="(\d+)"/g)].map((m) => (+m[1] >= 14 && +m[1] <= 22) || custom.has(+m[1]));
  const names = [...(z.get('xl/workbook.xml')?.() || '').matchAll(/<sheet [^>]*name="([^"]*)"/g)].map((m) => decode(m[1])); let text = '';
  numbered(z, /^xl\/worksheets\/sheet\d+\.xml$/).forEach((k, i) => {
    text += `\nHoja ${names[i] || i + 1}:\n`;
    for (const r of z.get(k)().matchAll(/<row[^>]*(?<!\/)>([\s\S]*?)<\/row>/g)) {
      if (text.length > MAX) return;
      const cells = [...r[1].matchAll(/<c ([^>]*)(?<!\/)>([\s\S]*?)<\/c>/g)].map(([, a, c]) => {
        const v = c.match(/<v>([\s\S]*?)<\/v>/)?.[1], t = a.match(/t="(\w+)"/)?.[1];
        if (t === 's') return shared[+v] ?? ''; if (t === 'inlineStr') return strip(c); if (v == null) return '';
        if (!t && dates[+(a.match(/s="(\d+)"/)?.[1] ?? -1)]) return new Date(Math.round((v - 25569) * 86400000)).toISOString().slice(0, 10);
        return decode(v);
      }).filter(Boolean);
      if (cells.length) text += cells.join(' | ') + '\n';
    }
  });
  return text;
}
async function pdf(b) {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await getDocument({ data: new Uint8Array(b), isEvalSupported: false, disableFontFace: true, useSystemFonts: false, verbosity: 0 }).promise;
  let text = '', read = 0;
  for (let i = 1; i <= doc.numPages && text.length < MAX; i++) {
    const c = await (await doc.getPage(i)).getTextContent(); read = i;
    text += `\n[Página ${i}]\n` + c.items.map((x) => (x.str || '') + (x.hasEOL ? '\n' : '')).join('');
  }
  return { text, pages: doc.numPages, cut: read < doc.numPages, scanned: text.replace(/\[Página \d+\]|\s/g, '').length < 25 * read };
}
export async function read(file) {
  const ext = path.extname(file).slice(1).toLowerCase();
  if (fs.statSync(file).size > 100 * 1048576) throw new Error('demasiado grande');
  const b = fs.readFileSync(file); let r;
  if (ext === 'pdf') r = await pdf(b);
  else if (ext === 'docx') r = { text: strip(unzip(b).get('word/document.xml')().replace(/<w:instrText[\s\S]*?<\/w:instrText>/g, '').replace(/<\/w:p>/g, '\n').replace(/<w:(?:tab|br)[^>]*\/>|<\/w:tc>/g, ' ')) };
  else if (ext === 'odt') r = { text: strip(unzip(b).get('content.xml')().replace(/<\/text:(?:p|h)>/g, '\n')) };
  else if (ext === 'pptx') { const z = unzip(b); r = { text: numbered(z, /^ppt\/slides\/slide\d+\.xml$/).map((k, i) => `[Diapositiva ${i + 1}]\n` + strip(z.get(k)().replace(/<\/a:p>/g, '\n'))).join('\n') }; } else if (ext === 'xlsx') r = { text: xlsx(unzip(b)) };
  else if (/^(?:txt|md|csv|tsv|log|json|xml|html?|css|jsx?|mjs|tsx?|py|java|kt|c|h|cpp|cs|php|rb|go|rs|sql|r|sh|ps1|bat|ya?ml|ini|toml|srt|vtt|tex|ipynb)$/.test(ext)) { const t = b.toString('utf8'); r = { text: t.includes('�') ? b.toString('latin1') : t }; } else throw new Error('formato');
  const text = r.text.replace(/[ \t]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return { ...r, text: text.slice(0, MAX), cut: !!r.cut || text.length > MAX };
}
if (parentPort && workerData?.file) read(workerData.file).then((r) => parentPort.postMessage({ r }), (e) => parentPort.postMessage({ error: e.name === 'PasswordException' ? 'clave' : e.message }));
