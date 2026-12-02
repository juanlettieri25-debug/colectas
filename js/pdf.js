// =====================================================================
//  Generador de PDF liviano (sin librerías externas).
//  Usa las fuentes estándar Helvetica / Helvetica-Bold (WinAnsi: acentos y ñ).
//  Coordenadas en puntos, origen arriba a la izquierda.
// =====================================================================

const ANCHOS = {
  F1: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584, 761, 556, 0, 222, 556, 333, 1000, 556, 556, 333, 1000, 667, 333, 1000, 0, 611, 0, 0, 222, 222, 333, 333, 350, 556, 1000, 333, 1000, 500, 333, 944, 0, 500, 667, 278, 333, 556, 556, 556, 556, 260, 556, 333, 737, 370, 556, 584, 333, 737, 333, 400, 584, 333, 333, 333, 556, 537, 278, 333, 333, 365, 556, 834, 834, 834, 611, 667, 667, 667, 667, 667, 667, 1000, 722, 667, 667, 667, 667, 278, 278, 278, 278, 722, 722, 778, 778, 778, 778, 778, 584, 778, 722, 722, 722, 722, 667, 667, 611, 556, 556, 556, 556, 556, 556, 889, 500, 556, 556, 556, 556, 278, 278, 278, 278, 556, 556, 556, 556, 556, 556, 556, 584, 611, 556, 556, 556, 556, 500, 556, 500],
  F2: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584, 761, 556, 0, 278, 556, 500, 1000, 556, 556, 333, 1000, 667, 333, 1000, 0, 611, 0, 0, 278, 278, 500, 500, 350, 556, 1000, 333, 1000, 556, 333, 944, 0, 500, 667, 278, 333, 556, 556, 556, 556, 280, 556, 333, 737, 370, 556, 584, 333, 737, 333, 400, 584, 333, 333, 333, 611, 556, 278, 333, 333, 365, 556, 834, 834, 834, 611, 722, 722, 722, 722, 722, 722, 1000, 722, 667, 667, 667, 667, 278, 278, 278, 278, 722, 722, 778, 778, 778, 778, 778, 584, 778, 722, 722, 722, 722, 667, 667, 611, 556, 556, 556, 556, 556, 556, 889, 556, 556, 556, 556, 556, 278, 278, 278, 278, 611, 611, 611, 611, 611, 611, 611, 584, 611, 611, 611, 611, 611, 556, 611, 556],
};

const CP1252 = { 0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87,
  0x02c6: 0x88, 0x2030: 0x89, 0x0160: 0x8a, 0x2039: 0x8b, 0x0152: 0x8c, 0x017d: 0x8e, 0x2018: 0x91, 0x2019: 0x92,
  0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02dc: 0x98, 0x2122: 0x99, 0x0161: 0x9a,
  0x203a: 0x9b, 0x0153: 0x9c, 0x017e: 0x9e, 0x0178: 0x9f };

function codigos(str) {
  const out = [];
  for (const ch of String(str ?? '')) {
    const c = ch.codePointAt(0);
    if (c === 9) out.push(32);
    else if (c >= 32 && c < 127) out.push(c);
    else if (c >= 160 && c <= 255) out.push(c);
    else if (CP1252[c]) out.push(CP1252[c]);
    else if (c === 0x2192) out.push(62); // flecha -> ">"
    else if (c >= 32) out.push(63); // "?"
  }
  return out;
}

function pdfString(str) {
  let s = '(';
  for (const c of codigos(str)) {
    if (c === 40 || c === 41 || c === 92) s += '\\' + String.fromCharCode(c);
    else if (c < 32 || c > 126) s += '\\' + c.toString(8).padStart(3, '0');
    else s += String.fromCharCode(c);
  }
  return s + ')';
}

const num = (n) => (Math.round(n * 100) / 100).toString();
const rgb = (c) => c.map((v) => num(v / 255)).join(' ');

export class PDF {
  constructor({ horizontal = true, titulo = 'Documento' } = {}) {
    this.ancho = horizontal ? 841.89 : 595.28;
    this.alto = horizontal ? 595.28 : 841.89;
    this.titulo = titulo;
    this.paginas = [];
    this.nuevaPagina();
  }

  nuevaPagina() {
    this.ops = [];
    this.paginas.push(this.ops);
    return this;
  }

  get numPagina() { return this.paginas.length; }

  medir(texto, tam = 10, negrita = false) {
    const w = ANCHOS[negrita ? 'F2' : 'F1'];
    let s = 0;
    for (const c of codigos(texto)) s += w[c] || 556;
    return (s * tam) / 1000;
  }

  // Corta el texto en líneas que entran en "max" puntos
  partir(texto, max, tam = 10, negrita = false) {
    const lineas = [];
    for (const parrafo of String(texto ?? '').split(/\r?\n/)) {
      let actual = '';
      for (const palabra of parrafo.split(/\s+/).filter(Boolean)) {
        const prueba = actual ? actual + ' ' + palabra : palabra;
        if (this.medir(prueba, tam, negrita) <= max) { actual = prueba; continue; }
        if (actual) lineas.push(actual);
        actual = palabra;
        while (this.medir(actual, tam, negrita) > max && actual.length > 1) {
          let i = actual.length - 1;
          while (i > 1 && this.medir(actual.slice(0, i), tam, negrita) > max) i--;
          lineas.push(actual.slice(0, i));
          actual = actual.slice(i);
        }
      }
      lineas.push(actual);
    }
    return lineas.length ? lineas : [''];
  }

  texto(x, y, str, { tam = 10, negrita = false, color = [30, 41, 59], alinear = 'izq' } = {}) {
    let px = x;
    if (alinear !== 'izq') {
      const w = this.medir(str, tam, negrita);
      px = alinear === 'der' ? x - w : x - w / 2;
    }
    const py = this.alto - y - tam * 0.78;
    this.ops.push(`BT /${negrita ? 'F2' : 'F1'} ${num(tam)} Tf ${rgb(color)} rg ${num(px)} ${num(py)} Td ${pdfString(str)} Tj ET`);
    return this;
  }

  rect(x, y, w, h, { relleno = null, borde = null, grosor = 0.6 } = {}) {
    const ry = this.alto - y - h;
    const partes = [];
    if (relleno) partes.push(`${rgb(relleno)} rg`);
    if (borde) partes.push(`${rgb(borde)} RG ${num(grosor)} w`);
    partes.push(`${num(x)} ${num(ry)} ${num(w)} ${num(h)} re`);
    partes.push(relleno && borde ? 'B' : relleno ? 'f' : 'S');
    this.ops.push('q ' + partes.join(' ') + ' Q');
    return this;
  }

  linea(x1, y1, x2, y2, { color = [203, 213, 225], grosor = 0.6, punteada = false } = {}) {
    this.ops.push(`q ${rgb(color)} RG ${num(grosor)} w ${punteada ? '[2 2] 0 d ' : ''}${num(x1)} ${num(this.alto - y1)} m ${num(x2)} ${num(this.alto - y2)} l S Q`);
    return this;
  }

  blob() {
    const objs = [];
    const add = (s) => { objs.push(s); return objs.length; };
    const catalogo = add(null);
    const paginasId = add(null);
    const f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    const f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    const kids = [];
    for (const ops of this.paginas) {
      const contenido = ops.join('\n');
      const cid = add(`<< /Length ${contenido.length} >>\nstream\n${contenido}\nendstream`);
      kids.push(add(`<< /Type /Page /Parent ${paginasId} 0 R /MediaBox [0 0 ${num(this.ancho)} ${num(this.alto)}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${cid} 0 R >>`));
    }
    objs[catalogo - 1] = `<< /Type /Catalog /Pages ${paginasId} 0 R >>`;
    objs[paginasId - 1] = `<< /Type /Pages /Kids [${kids.map((k) => k + ' 0 R').join(' ')}] /Count ${kids.length} >>`;
    const info = add(`<< /Title ${pdfString(this.titulo)} /Producer (Sistema de Colectas) /CreationDate (D:${new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)}) >>`);
    let out = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n';
    const offs = [];
    objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
    const xref = out.length;
    out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
    for (const o of offs) out += String(o).padStart(10, '0') + ' 00000 n \n';
    out += `trailer\n<< /Size ${objs.length + 1} /Root ${catalogo} 0 R /Info ${info} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    const bytes = new Uint8Array(out.length);
    for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xff;
    return new Blob([bytes], { type: 'application/pdf' });
  }
}
