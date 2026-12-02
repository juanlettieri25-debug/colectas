// =====================================================================
//  Exportaciones: planillas de colecta (Excel / PDF), clientes, respaldo
// =====================================================================
import { escribirXlsx } from './xlsx.js';
import { PDF } from './pdf.js';
import { CONFIG } from './config.js';
import { estadoTxt, fFecha, fFechaHora, fFechaLarga, descargar, hoyISO } from './ui.js';

const COLS_COLECTA = [
  { titulo: 'N° colecta', clave: 'codigo' },
  { titulo: 'Fecha', clave: 'fecha', tipo: 'fecha' },
  { titulo: 'Cliente', clave: 'cliente' },
  { titulo: 'Chofer', clave: 'chofer' },
  { titulo: 'Domicilio', clave: 'domicilio' },
  { titulo: 'Zona', clave: 'zona' },
  { titulo: 'Horario', clave: 'horario' },
  { titulo: 'Observaciones', clave: 'observaciones', ancho: 40 },
  { titulo: 'Estado', clave: 'estado' },
];

function filasDe(colectas) {
  const filas = [];
  for (const c of colectas) {
    for (const it of c.items || []) {
      filas.push({
        codigo: c.codigo, fecha: c.fecha, cliente: it.cliente, chofer: it.chofer, domicilio: it.domicilio,
        zona: it.zona, horario: it.horario, observaciones: it.observaciones, estado: estadoTxt(c.estado),
      });
    }
  }
  return filas;
}

const marcaTiempo = () => fFechaHora(new Date()).slice(-5).replace(':', '');

/** Excel de una o varias colectas */
export function colectasExcel(colectas, { descripcion = '', usuario = '' } = {}) {
  const una = colectas.length === 1 ? colectas[0] : null;
  const hojas = [{
    nombre: una ? una.codigo : 'Colectas',
    titulo: una ? `PLANILLA DE COLECTA ${una.codigo}` : 'REPORTE DE COLECTAS',
    subtitulo: una
      ? `Fecha: ${fFechaLarga(una.fecha)}  ·  Estado: ${estadoTxt(una.estado)}  ·  ${una.items.length} cliente(s)  ·  Creada por ${una.creado_por_nombre || '-'} el ${fFechaHora(una.creado_en)}${una.observaciones ? '  ·  Obs.: ' + una.observaciones : ''}`
      : `${colectas.length} colecta(s)${descripcion ? '  ·  ' + descripcion : ''}  ·  Generado el ${fFechaHora(new Date())}${usuario ? ' por ' + usuario : ''}`,
    columnas: COLS_COLECTA,
    filas: filasDe(colectas),
  }];
  if (!una) {
    hojas.push({
      nombre: 'Resumen',
      titulo: 'RESUMEN DE COLECTAS',
      columnas: [
        { titulo: 'N° colecta', clave: 'codigo' },
        { titulo: 'Fecha', clave: 'fecha', tipo: 'fecha' },
        { titulo: 'Estado', valor: (c) => estadoTxt(c.estado) },
        { titulo: 'Clientes', valor: (c) => c.items.length, tipo: 'numero' },
        { titulo: 'Choferes', valor: (c) => [...new Set(c.items.map((i) => i.chofer).filter(Boolean))].join(', ') },
        { titulo: 'Zonas', valor: (c) => [...new Set(c.items.map((i) => i.zona).filter(Boolean))].join(', ') },
        { titulo: 'Observaciones', clave: 'observaciones' },
        { titulo: 'Creada por', clave: 'creado_por_nombre' },
        { titulo: 'Creada el', valor: (c) => fFechaHora(c.creado_en) },
      ],
      filas: colectas,
    });
  }
  const nombre = una ? `Colecta_${una.codigo}_${fFecha(una.fecha).replace(/\//g, '-')}.xlsx`
    : `Reporte_colectas_${hoyISO()}_${marcaTiempo()}.xlsx`;
  descargar(escribirXlsx(hojas), nombre);
}

// ---------- PDF ----------
const AZUL = [31, 78, 121];
const GRIS = [100, 116, 139];
const OSCURO = [30, 41, 59];
const BORDE = [203, 213, 225];
const ALT = [241, 245, 249];
const MARGEN = 30;

function encabezado(doc, titulo, derecha1, derecha2) {
  doc.rect(0, 0, doc.ancho, 62, { relleno: AZUL });
  doc.texto(MARGEN, 16, titulo, { tam: 18, negrita: true, color: [255, 255, 255] });
  doc.texto(MARGEN, 40, `${CONFIG.EMPRESA} · Operaciones`, { tam: 9.5, color: [203, 223, 241] });
  if (derecha1) doc.texto(doc.ancho - MARGEN, 14, derecha1, { tam: 16, negrita: true, color: [255, 255, 255], alinear: 'der' });
  if (derecha2) doc.texto(doc.ancho - MARGEN, 38, derecha2, { tam: 10, color: [255, 255, 255], alinear: 'der' });
  return 78;
}

function tabla(doc, y, cols, filas, { tam = 8.5, minAlto = 22, alNuevaPagina } = {}) {
  const x0 = MARGEN;
  const pad = 4;
  const altoLinea = tam * 1.22;
  const dibujarEnc = (yy) => {
    let x = x0;
    const alto = 20;
    doc.rect(x0, yy, cols.reduce((s, c) => s + c.ancho, 0), alto, { relleno: AZUL });
    for (const c of cols) {
      doc.texto(c.alinear === 'centro' ? x + c.ancho / 2 : x + pad, yy + 6, c.titulo, {
        tam: tam, negrita: true, color: [255, 255, 255], alinear: c.alinear === 'centro' ? 'centro' : 'izq' });
      x += c.ancho;
    }
    return yy + alto;
  };
  y = dibujarEnc(y);
  const limite = doc.alto - 40;
  filas.forEach((f, i) => {
    const lineas = cols.map((c) => doc.partir(f[c.clave] ?? '', c.ancho - pad * 2, tam, c.negrita));
    const alto = Math.max(minAlto, Math.max(...lineas.map((l) => l.length)) * altoLinea + pad * 2);
    if (y + alto > limite) {
      doc.nuevaPagina();
      y = alNuevaPagina ? alNuevaPagina() : MARGEN;
      y = dibujarEnc(y);
    }
    const anchoTotal = cols.reduce((s, c) => s + c.ancho, 0);
    if (i % 2 === 1) doc.rect(x0, y, anchoTotal, alto, { relleno: ALT });
    let x = x0;
    cols.forEach((c, ci) => {
      lineas[ci].forEach((l, li) => {
        doc.texto(c.alinear === 'centro' ? x + c.ancho / 2 : x + pad, y + pad + li * altoLinea, l, {
          tam, negrita: !!c.negrita, color: OSCURO, alinear: c.alinear === 'centro' ? 'centro' : 'izq' });
      });
      doc.linea(x, y, x, y + alto, { color: BORDE });
      x += c.ancho;
    });
    doc.linea(x, y, x, y + alto, { color: BORDE });
    doc.linea(x0, y + alto, x, y + alto, { color: BORDE });
    y += alto;
  });
  return y;
}

function seccionColecta(doc, c, usuario) {
  const cab = () => encabezado(doc, 'PLANILLA DE COLECTA', c.codigo, `Fecha: ${fFechaLarga(c.fecha)}`);
  let y = cab();
  // Datos generales
  const datos = [
    ['N° de colecta', c.codigo], ['Fecha', fFecha(c.fecha)], ['Estado', estadoTxt(c.estado)],
    ['Clientes', String(c.items.length)], ['Creada por', `${c.creado_por_nombre || '-'} · ${fFechaHora(c.creado_en)}`],
  ];
  let x = MARGEN;
  const anchos = [110, 90, 100, 70, 0];
  anchos[4] = doc.ancho - MARGEN * 2 - anchos.slice(0, 4).reduce((a, b) => a + b, 0);
  datos.forEach(([k, v], i) => {
    doc.rect(x, y, anchos[i] - 6, 34, { relleno: [248, 250, 252], borde: BORDE });
    doc.texto(x + 7, y + 5, k.toUpperCase(), { tam: 7, negrita: true, color: GRIS });
    doc.texto(x + 7, y + 17, v, { tam: 10.5, negrita: true, color: OSCURO });
    x += anchos[i];
  });
  y += 46;
  const util = doc.ancho - MARGEN * 2;
  const cols = [
    { titulo: '#', clave: 'n', ancho: 22, alinear: 'centro' },
    { titulo: 'Cliente', clave: 'cliente', ancho: 118, negrita: true },
    { titulo: 'Chofer', clave: 'chofer', ancho: 100 },
    { titulo: 'Domicilio', clave: 'domicilio', ancho: 175 },
    { titulo: 'Zona', clave: 'zona', ancho: 55 },
    { titulo: 'Horario', clave: 'horario', ancho: 62 },
  ];
  cols.push({ titulo: 'Observaciones', clave: 'observaciones', ancho: util - cols.reduce((s, k) => s + k.ancho, 0) });
  const filas = c.items.map((it, i) => ({ ...it, n: String(i + 1) }));
  y = tabla(doc, y, cols, filas, { alNuevaPagina: () => encabezado(doc, 'PLANILLA DE COLECTA', c.codigo, `Fecha: ${fFechaLarga(c.fecha)} (continuación)`) });

  // Choferes asignados
  const porChofer = new Map();
  for (const it of c.items) {
    const k = it.chofer || 'Sin chofer asignado';
    if (!porChofer.has(k)) porChofer.set(k, []);
    porChofer.get(k).push(it.cliente);
  }
  const lineasCh = [...porChofer.entries()].map(([ch, cls]) => ({ ch, txt: `${cls.length} · ${cls.join(', ')}` }));
  const altoCh = 26 + lineasCh.reduce((s, l) => s + doc.partir(l.txt, util - 190, 8.5).length * 11 + 3, 0);
  const altoObs = 92;
  if (y + 14 + altoCh + altoObs + 10 > doc.alto - 40) { doc.nuevaPagina(); y = cab(); } else y += 14;
  doc.texto(MARGEN, y, 'CHOFERES ASIGNADOS', { tam: 9, negrita: true, color: AZUL });
  y += 15;
  for (const l of lineasCh) {
    doc.texto(MARGEN, y, l.ch, { tam: 8.5, negrita: true, color: OSCURO });
    const ls = doc.partir(l.txt, util - 190, 8.5);
    ls.forEach((t, i) => doc.texto(MARGEN + 180, y + i * 11, t, { tam: 8.5, color: OSCURO }));
    y += ls.length * 11 + 3;
  }
  y += 10;
  // Observaciones
  doc.texto(MARGEN, y, 'OBSERVACIONES', { tam: 9, negrita: true, color: AZUL });
  y += 14;
  doc.rect(MARGEN, y, util, altoObs - 24, { borde: BORDE });
  if (c.observaciones) {
    doc.partir(c.observaciones, util - 14, 9).slice(0, 2).forEach((t, i) => doc.texto(MARGEN + 7, y + 6 + i * 11, t, { tam: 9 }));
  }
  for (let ly = y + (c.observaciones ? 34 : 20); ly < y + altoObs - 28; ly += 16) {
    doc.linea(MARGEN + 7, ly, MARGEN + util - 7, ly, { color: [226, 232, 240], punteada: true });
  }
}

function pies(doc, usuario) {
  const total = doc.paginas.length;
  doc.paginas.forEach((ops, i) => {
    doc.ops = ops;
    doc.linea(MARGEN, doc.alto - 28, doc.ancho - MARGEN, doc.alto - 28, { color: BORDE });
    doc.texto(MARGEN, doc.alto - 22, `Generado el ${fFechaHora(new Date())}${usuario ? ' por ' + usuario : ''} · Sistema de Gestión de Colectas`, { tam: 7.5, color: GRIS });
    doc.texto(doc.ancho - MARGEN, doc.alto - 22, `Página ${i + 1} de ${total}`, { tam: 7.5, color: GRIS, alinear: 'der' });
  });
}

/** PDF de una o varias colectas (cada colecta empieza en una página nueva) */
export function colectasPdf(colectas, { descripcion = '', usuario = '' } = {}) {
  const una = colectas.length === 1 ? colectas[0] : null;
  const doc = new PDF({ horizontal: true, titulo: una ? `Planilla de colecta ${una.codigo}` : 'Reporte de colectas' });
  if (!una) {
    let y = encabezado(doc, 'REPORTE DE COLECTAS', `${colectas.length} colecta(s)`, descripcion || `Al ${fFecha(hoyISO())}`);
    const util = doc.ancho - MARGEN * 2;
    const cols = [
      { titulo: 'N° colecta', clave: 'codigo', ancho: 80, negrita: true },
      { titulo: 'Fecha', clave: 'f', ancho: 70, alinear: 'centro' },
      { titulo: 'Estado', clave: 'e', ancho: 75 },
      { titulo: 'Clientes', clave: 'n', ancho: 55, alinear: 'centro' },
      { titulo: 'Zonas', clave: 'z', ancho: 120 },
      { titulo: 'Creada por', clave: 'creado_por_nombre', ancho: 110 },
    ];
    cols.splice(5, 0, { titulo: 'Choferes', clave: 'ch', ancho: util - cols.reduce((s, k) => s + k.ancho, 0) });
    tabla(doc, y, cols, colectas.map((c) => ({
      ...c, f: fFecha(c.fecha), e: estadoTxt(c.estado), n: String(c.items.length),
      ch: [...new Set(c.items.map((i) => i.chofer).filter(Boolean))].join(', '),
      z: [...new Set(c.items.map((i) => i.zona).filter(Boolean))].join(', '),
    })), { minAlto: 18, alNuevaPagina: () => encabezado(doc, 'REPORTE DE COLECTAS', '', '(continuación)') });
  }
  colectas.forEach((c, i) => {
    if (!una || i > 0) doc.nuevaPagina();
    seccionColecta(doc, c, usuario);
  });
  pies(doc, usuario);
  const nombre = una ? `Colecta_${una.codigo}_${fFecha(una.fecha).replace(/\//g, '-')}.pdf`
    : `Reporte_colectas_${hoyISO()}_${marcaTiempo()}.pdf`;
  descargar(doc.blob(), nombre);
}

// ---------- Clientes ----------
export function clientesExcel(clientes, descripcion = '') {
  descargar(escribirXlsx([{
    nombre: 'Clientes',
    titulo: 'LISTADO DE CLIENTES',
    subtitulo: `${clientes.length} cliente(s)${descripcion ? '  ·  ' + descripcion : ''}  ·  Generado el ${fFechaHora(new Date())}`,
    columnas: [
      { titulo: 'Cliente', clave: 'nombre' },
      { titulo: 'Chofer', clave: 'chofer' },
      { titulo: 'Domicilio', clave: 'domicilio' },
      { titulo: 'Zona', clave: 'zona' },
      { titulo: 'Horario', clave: 'horario' },
      { titulo: 'Observaciones', clave: 'observaciones', ancho: 40 },
      { titulo: 'Razón social', clave: 'razon_social' },
      { titulo: 'CUIT', clave: 'cuit' },
      { titulo: 'Teléfono', clave: 'telefono' },
      { titulo: 'Email', clave: 'email' },
      { titulo: 'Referencia', clave: 'referencia' },
      { titulo: 'Localidad', clave: 'localidad' },
      { titulo: 'Provincia', clave: 'provincia' },
      { titulo: 'Código postal', clave: 'codigo_postal' },
      { titulo: 'Días de colecta', clave: 'dias_colecta' },
      { titulo: 'Horario de corte', clave: 'horario_corte' },
      { titulo: 'Estado', valor: (c) => (c.activo ? 'Activo' : 'Inactivo') },
    ],
    filas: clientes,
  }]), `Clientes_${hoyISO()}.xlsx`);
}

// ---------- Respaldo completo ----------
export function respaldoExcel(r) {
  const hoja = (nombre, filas) => {
    const claves = filas.length ? Object.keys(filas[0]) : ['sin datos'];
    return {
      nombre, titulo: `RESPALDO · ${nombre.toUpperCase()}`, subtitulo: `Generado el ${fFechaHora(r.generado)}`,
      columnas: claves.map((k) => ({ titulo: k, valor: (f) => (f[k] !== null && typeof f[k] === 'object' ? JSON.stringify(f[k]) : f[k]) })),
      filas,
    };
  };
  descargar(escribirXlsx([
    hoja('Clientes', r.clientes), hoja('Choferes', r.choferes), hoja('Colectas', r.colectas),
    hoja('Items de colectas', r.colecta_items), hoja('Historial de estados', r.colecta_eventos),
    hoja('Usuarios', r.usuarios), hoja('Zonas', r.zonas), hoja('Actividad', r.auditoria),
  ]), `Respaldo_colectas_${hoyISO()}_${marcaTiempo()}.xlsx`);
}
