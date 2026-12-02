// =====================================================================
//  Lectura y escritura de Excel (.xlsx) sin librerías externas.
//  - escribirXlsx(): genera un .xlsx con formato profesional (encabezados,
//    filtros, columnas ajustadas, panel inmovilizado).
//  - leerPlanilla(): lee .xlsx o .csv y devuelve las filas como texto.
// =====================================================================

// ---------- CRC32 / ZIP ----------
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const utf8 = new TextEncoder();

function zipStore(files) {
  // files: [{name, data: Uint8Array}] -> Uint8Array (zip sin compresión)
  const chunks = [];
  const central = [];
  let offset = 0;
  const d = new Date();
  const dosTime = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const dosDate = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  for (const f of files) {
    const name = utf8.encode(f.name);
    const crc = crc32(f.data);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true);
    lh.setUint16(8, 0, true); lh.setUint16(10, dosTime, true); lh.setUint16(12, dosDate, true);
    lh.setUint32(14, crc, true); lh.setUint32(18, f.data.length, true); lh.setUint32(22, f.data.length, true);
    lh.setUint16(26, name.length, true); lh.setUint16(28, 0, true);
    chunks.push(new Uint8Array(lh.buffer), name, f.data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true);
    ch.setUint16(8, 0x0800, true); ch.setUint16(10, 0, true); ch.setUint16(12, dosTime, true);
    ch.setUint16(14, dosDate, true); ch.setUint32(16, crc, true); ch.setUint32(20, f.data.length, true);
    ch.setUint32(24, f.data.length, true); ch.setUint16(28, name.length, true);
    ch.setUint32(42, offset, true);
    central.push(new Uint8Array(ch.buffer), name);
    offset += 30 + name.length + f.data.length;
  }
  const cdSize = central.reduce((s, c) => s + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
  const all = [...chunks, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((s, c) => s + c.length, 0));
  let p = 0;
  for (const c of all) { out.set(c, p); p += c.length; }
  return out;
}

async function inflateRaw(bytes) {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Este navegador no puede leer Excel. Usá Chrome, Edge o Firefox actualizados.');
  }
  const ds = new DecompressionStream('deflate-raw');
  const stream = new Blob([bytes]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function unzip(buf) {
  const u8 = new Uint8Array(buf);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('El archivo no es un Excel (.xlsx) válido.');
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const files = {};
  const dec = new TextDecoder();
  for (let i = 0; i < count; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true);
    const csize = dv.getUint32(p + 20, true);
    const nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
    const loff = dv.getUint32(p + 42, true);
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nlen));
    files[name] = { method, csize, loff };
    p += 46 + nlen + xlen + clen;
  }
  return {
    names: Object.keys(files),
    async text(name) {
      const f = files[name];
      if (!f) return null;
      const lnlen = dv.getUint16(f.loff + 26, true), lxlen = dv.getUint16(f.loff + 28, true);
      const start = f.loff + 30 + lnlen + lxlen;
      const raw = u8.subarray(start, start + f.csize);
      const data = f.method === 0 ? raw : f.method === 8 ? await inflateRaw(raw) : null;
      if (!data) throw new Error('Formato de compresión no soportado en el Excel.');
      return dec.decode(data);
    },
  };
}

// ---------- Escritura ----------
const esc = (s) => String(s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
  // caracteres de control no permitidos en XML
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');

function colLetra(i) {
  let s = '';
  i++;
  while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); }
  return s;
}

function serialFecha(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
  if (!m) return null;
  return (Date.UTC(+m[1], +m[2] - 1, +m[3]) - Date.UTC(1899, 11, 30)) / 86400000;
}

// Estilos (índices de cellXfs)
const S = { normal: 0, header: 1, body: 2, bodyAlt: 3, titulo: 4, subtitulo: 5, fecha: 6, fechaAlt: 7, numero: 8, numeroAlt: 9 };

const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts>
<fonts count="4">
<font><sz val="10"/><name val="Calibri"/><family val="2"/></font>
<font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font>
<font><b/><sz val="14"/><color rgb="FF1E293B"/><name val="Calibri"/><family val="2"/></font>
<font><i/><sz val="10"/><color rgb="FF64748B"/><name val="Calibri"/><family val="2"/></font>
</fonts>
<fills count="4">
<fill><patternFill patternType="none"/></fill>
<fill><patternFill patternType="gray125"/></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FF1F4E79"/><bgColor indexed="64"/></patternFill></fill>
<fill><patternFill patternType="solid"><fgColor rgb="FFF1F5F9"/><bgColor indexed="64"/></patternFill></fill>
</fills>
<borders count="2">
<border><left/><right/><top/><bottom/><diagonal/></border>
<border><left style="thin"><color rgb="FFCBD5E1"/></left><right style="thin"><color rgb="FFCBD5E1"/></right><top style="thin"><color rgb="FFCBD5E1"/></top><bottom style="thin"><color rgb="FFCBD5E1"/></bottom><diagonal/></border>
</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="10">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="0" fillId="3" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"/>
<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf>
<xf numFmtId="164" fontId="0" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf>
<xf numFmtId="1" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf>
<xf numFmtId="1" fontId="0" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

/**
 * hojas: [{ nombre, titulo?, subtitulo?, columnas: [{titulo, clave, tipo?: 'texto'|'fecha'|'numero', ancho?}], filas: [obj] }]
 * Devuelve un Blob .xlsx
 */
export function escribirXlsx(hojas) {
  const files = [];
  const sheetsXml = [];
  const defNames = [];
  hojas.forEach((h, idx) => {
    const cols = h.columnas;
    const rowsXml = [];
    let r = 0;
    const merges = [];
    const ultimaCol = colLetra(cols.length - 1);
    if (h.titulo) {
      r++;
      rowsXml.push(`<row r="${r}" ht="22" customHeight="1"><c r="A${r}" t="inlineStr" s="${S.titulo}"><is><t>${esc(h.titulo)}</t></is></c></row>`);
      merges.push(`A${r}:${ultimaCol}${r}`);
    }
    if (h.subtitulo) {
      r++;
      rowsXml.push(`<row r="${r}"><c r="A${r}" t="inlineStr" s="${S.subtitulo}"><is><t xml:space="preserve">${esc(h.subtitulo)}</t></is></c></row>`);
      merges.push(`A${r}:${ultimaCol}${r}`);
    }
    if (h.titulo || h.subtitulo) { r++; rowsXml.push(`<row r="${r}"/>`); }
    r++;
    const filaEnc = r;
    rowsXml.push(`<row r="${r}" ht="20" customHeight="1">` + cols.map((c, i) =>
      `<c r="${colLetra(i)}${r}" t="inlineStr" s="${S.header}"><is><t>${esc(c.titulo)}</t></is></c>`).join('') + '</row>');
    const anchos = cols.map((c) => Math.max(10, c.titulo.length + 4));
    h.filas.forEach((fila, fi) => {
      r++;
      const alt = fi % 2 === 1;
      const celdas = cols.map((c, i) => {
        const ref = `${colLetra(i)}${r}`;
        const v = typeof c.valor === 'function' ? c.valor(fila) : fila[c.clave];
        if (v === null || v === undefined || v === '') return `<c r="${ref}" s="${alt ? S.bodyAlt : S.body}"/>`;
        if (c.tipo === 'fecha') {
          const n = serialFecha(v);
          anchos[i] = Math.max(anchos[i], 12);
          if (n !== null) return `<c r="${ref}" s="${alt ? S.fechaAlt : S.fecha}"><v>${n}</v></c>`;
        }
        if (c.tipo === 'numero' && !isNaN(Number(v))) {
          anchos[i] = Math.max(anchos[i], String(v).length + 3);
          return `<c r="${ref}" s="${alt ? S.numeroAlt : S.numero}"><v>${Number(v)}</v></c>`;
        }
        const txt = String(v);
        const largo = Math.max(...txt.split('\n').map((l) => l.length));
        anchos[i] = Math.max(anchos[i], Math.min(largo + 3, 55));
        return `<c r="${ref}" t="inlineStr" s="${alt ? S.bodyAlt : S.body}"><is><t xml:space="preserve">${esc(txt)}</t></is></c>`;
      });
      rowsXml.push(`<row r="${r}">${celdas.join('')}</row>`);
    });
    cols.forEach((c, i) => { if (c.ancho) anchos[i] = c.ancho; });
    const ultimaFila = Math.max(r, filaEnc + 1);
    const filtro = `A${filaEnc}:${ultimaCol}${ultimaFila}`;
    defNames.push(`<definedName name="_xlnm._FilterDatabase" localSheetId="${idx}" hidden="1">'${esc(h.nombre.replace(/'/g, "''"))}'!$A$${filaEnc}:$${ultimaCol}$${ultimaFila}</definedName>`);
    defNames.push(`<definedName name="_xlnm.Print_Titles" localSheetId="${idx}">'${esc(h.nombre.replace(/'/g, "''"))}'!$${filaEnc}:$${filaEnc}</definedName>`);
    const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheetPr filterMode="false"><pageSetUpPr fitToPage="1"/></sheetPr>
<dimension ref="A1:${ultimaCol}${ultimaFila}"/>
<sheetViews><sheetView workbookViewId="0"${idx === 0 ? ' tabSelected="1"' : ''}><pane ySplit="${filaEnc}" topLeftCell="A${filaEnc + 1}" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A${filaEnc + 1}" sqref="A${filaEnc + 1}"/></sheetView></sheetViews>
<sheetFormatPr defaultRowHeight="15"/>
<cols>${anchos.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>
<sheetData>${rowsXml.join('')}</sheetData>
<autoFilter ref="${filtro}"/>
${merges.length ? `<mergeCells count="${merges.length}">${merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>` : ''}
<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>
<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>
</worksheet>`;
    files.push({ name: `xl/worksheets/sheet${idx + 1}.xml`, data: utf8.encode(xml) });
    sheetsXml.push(`<sheet name="${esc(h.nombre.slice(0, 31))}" sheetId="${idx + 1}" r:id="rId${idx + 1}"/>`);
  });
  const n = hojas.length;
  files.unshift(
    { name: '[Content_Types].xml', data: utf8.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
${hojas.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}
<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>
</Types>`) },
    { name: '_rels/.rels', data: utf8.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>
</Relationships>`) },
    { name: 'docProps/core.xml', data: utf8.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
<dc:title>${esc(hojas[0].titulo || hojas[0].nombre)}</dc:title><dc:creator>Sistema de Colectas</dc:creator>
<dcterms:created xsi:type="dcterms:W3CDTF">${new Date().toISOString().slice(0, 19)}Z</dcterms:created>
</cp:coreProperties>`) },
    { name: 'xl/workbook.xml', data: utf8.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<bookViews><workbookView/></bookViews>
<sheets>${sheetsXml.join('')}</sheets>
<definedNames>${defNames.join('')}</definedNames>
</workbook>`) },
    { name: 'xl/_rels/workbook.xml.rels', data: utf8.encode(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${hojas.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}
<Relationship Id="rId${n + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`) },
    { name: 'xl/styles.xml', data: utf8.encode(STYLES_XML) },
  );
  return new Blob([zipStore(files)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

// ---------- Lectura ----------
const DATE_IDS = new Set([14, 15, 16, 17, 22, 27, 30, 36, 50, 57]);
const TIME_IDS = new Set([18, 19, 20, 21, 45, 46, 47]);

function colIndex(ref) {
  const m = /^([A-Z]+)/.exec(ref);
  let n = 0;
  for (const ch of m[1]) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

const pad = (n) => String(n).padStart(2, '0');

function formatearNumero(v, tipo) {
  if (tipo === 'hora' || (tipo === 'fecha' && v < 1)) {
    const mins = Math.round((v - Math.floor(v)) * 1440);
    return `${pad(Math.floor(mins / 60) % 24)}:${pad(mins % 60)}`;
  }
  if (tipo === 'fecha') {
    const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86400000);
    return `${pad(d.getUTCDate())}/${pad(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
  }
  if (Number.isInteger(v)) return String(v);
  return String(Math.round(v * 1e6) / 1e6);
}

function textoDe(el) {
  // concatena todos los <t> (incluye texto enriquecido), ignorando fonética <rPh>
  let s = '';
  for (const t of el.getElementsByTagName('t')) {
    if (t.parentNode && t.parentNode.nodeName === 'rPh') continue;
    s += t.textContent;
  }
  return s;
}

async function leerXlsx(buf) {
  const z = await unzip(buf);
  const parser = new DOMParser();
  const xml = async (n) => { const t = await z.text(n); return t ? parser.parseFromString(t, 'application/xml') : null; };
  const wb = await xml('xl/workbook.xml');
  if (!wb) throw new Error('El archivo no es un Excel (.xlsx) válido.');
  const rels = await xml('xl/_rels/workbook.xml.rels');
  const relMap = {};
  for (const r of rels.getElementsByTagName('Relationship')) relMap[r.getAttribute('Id')] = r.getAttribute('Target');
  const sst = [];
  const ss = await xml('xl/sharedStrings.xml');
  if (ss) for (const si of ss.getElementsByTagName('si')) sst.push(textoDe(si));
  // estilos -> tipo de formato (fecha / hora)
  const tipos = [];
  const st = await xml('xl/styles.xml');
  if (st) {
    const custom = {};
    for (const nf of st.getElementsByTagName('numFmt')) custom[nf.getAttribute('numFmtId')] = nf.getAttribute('formatCode') || '';
    const cellXfs = st.getElementsByTagName('cellXfs')[0];
    if (cellXfs) {
      for (const xf of cellXfs.getElementsByTagName('xf')) {
        const id = +xf.getAttribute('numFmtId');
        let tipo = null;
        if (DATE_IDS.has(id)) tipo = 'fecha';
        else if (TIME_IDS.has(id)) tipo = 'hora';
        else if (custom[id] !== undefined) {
          const f = custom[id].replace(/"[^"]*"|\[[^\]]*\]|\\./g, '').toLowerCase();
          if (/[dy]/.test(f)) tipo = 'fecha';
          else if (/h/.test(f) || /s/.test(f)) tipo = 'hora';
        }
        tipos.push(tipo);
      }
    }
  }
  const hojas = [];
  for (const sh of wb.getElementsByTagName('sheet')) {
    const rid = sh.getAttribute('r:id') || sh.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
    let target = relMap[rid] || '';
    target = target.startsWith('/') ? target.slice(1) : 'xl/' + target.replace(/^\.\//, '');
    const doc = await xml(target);
    if (!doc) continue;
    const filas = [];
    for (const row of doc.getElementsByTagName('row')) {
      const ri = +row.getAttribute('r') - 1;
      const vals = [];
      let ci = 0;
      for (const c of row.getElementsByTagName('c')) {
        const ref = c.getAttribute('r');
        if (ref) ci = colIndex(ref);
        const t = c.getAttribute('t');
        const vEl = c.getElementsByTagName('v')[0];
        let v = vEl ? vEl.textContent : '';
        if (t === 's') v = sst[+v] ?? '';
        else if (t === 'inlineStr') v = textoDe(c.getElementsByTagName('is')[0] || c);
        else if (t === 'b') v = v === '1' ? 'Sí' : 'No';
        else if (t === 'e') v = '';
        else if (t !== 'str' && v !== '') {
          const num = Number(v);
          if (!isNaN(num)) v = formatearNumero(num, tipos[+(c.getAttribute('s') || 0)]);
        }
        vals[ci] = String(v ?? '').trim();
        ci++;
      }
      for (let i = 0; i < vals.length; i++) if (vals[i] === undefined) vals[i] = '';
      filas[ri] = vals;
    }
    for (let i = 0; i < filas.length; i++) if (!filas[i]) filas[i] = [];
    hojas.push({ nombre: sh.getAttribute('name'), filas });
  }
  return hojas;
}

function leerCsv(texto) {
  const primera = texto.split(/\r?\n/)[0] || '';
  const sep = (primera.match(/;/g) || []).length > (primera.match(/,/g) || []).length ? ';' : ',';
  const filas = [];
  let fila = [], campo = '', comillas = false;
  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i];
    if (comillas) {
      if (ch === '"' && texto[i + 1] === '"') { campo += '"'; i++; }
      else if (ch === '"') comillas = false;
      else campo += ch;
    } else if (ch === '"') comillas = true;
    else if (ch === sep) { fila.push(campo.trim()); campo = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && texto[i + 1] === '\n') i++;
      fila.push(campo.trim()); filas.push(fila); fila = []; campo = '';
    } else campo += ch;
  }
  if (campo || fila.length) { fila.push(campo.trim()); filas.push(fila); }
  return [{ nombre: 'CSV', filas }];
}

/** Lee un archivo (File) .xlsx o .csv -> [{nombre, filas: string[][]}] */
export async function leerPlanilla(file) {
  const nombre = (file.name || '').toLowerCase();
  if (nombre.endsWith('.xls')) {
    throw new Error('El formato .xls (Excel 97-2003) no es compatible. Abrilo en Excel y guardalo como .xlsx.');
  }
  if (nombre.endsWith('.csv') || nombre.endsWith('.txt')) {
    let txt = await file.text();
    if (txt.charCodeAt(0) === 0xfeff) txt = txt.slice(1);
    return leerCsv(txt);
  }
  return leerXlsx(await file.arrayBuffer());
}
