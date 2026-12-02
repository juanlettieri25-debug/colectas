// Importación masiva de clientes desde Excel / CSV con vista previa
import { rpc } from '../api.js';
import { app, cargarCatalogos, datalistChoferes } from '../estado.js';
import { e, $, icon, toast, confirmar, descargar, conCarga, fNum } from '../ui.js';
import { leerPlanilla, escribirXlsx } from '../xlsx.js';

export const normalizar = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/[^a-z0-9]/g, '');

// Campos del sistema y nombres de columna que se reconocen (normalizados, en orden de prioridad)
const CAMPOS = [
  { k: 'nombre', t: 'Cliente', req: true, alias: ['cliente', 'nombrecomercial', 'username', 'nombredefantasia', 'nombrefantasia', 'seller', 'nombre'] },
  { k: 'chofer', t: 'Chofer', alias: ['chofer', 'choferes', 'choferasignado', 'conductor', 'transportista'] },
  { k: 'domicilio', t: 'Domicilio', req: true, alias: ['domicilio', 'direccion', 'direcciondelretiro', 'direccionderetiro', 'calle'] },
  { k: 'zona', t: 'Zona / Localidad', alias: ['zona', 'zonalocalidad', 'zonaolocalidad', 'localidad', 'region'] },
  { k: 'horario', t: 'Horario', alias: ['horario', 'horarioderetiro', 'horarioretiro', 'franjahoraria', 'franja'] },
  { k: 'observaciones', t: 'Observaciones', alias: ['observaciones', 'observacion', 'obs', 'notas', 'comentarios'] },
  { k: 'razon_social', t: 'Razón social', alias: ['razonsocial', 'nombre'] },
  { k: 'cuit', t: 'CUIT', alias: ['cuit', 'cuil'] },
  { k: 'telefono', t: 'Teléfono', alias: ['telefono', 'tel', 'celular'] },
  { k: 'email', t: 'Email', alias: ['email', 'mail', 'correo', 'correoelectronico'] },
  { k: 'referencia', t: 'Referencia', alias: ['referencia', 'pisodepto'] },
  { k: 'localidad', t: 'Localidad', alias: ['localidad', 'partido', 'ciudad', 'barrio'] },
  { k: 'provincia', t: 'Provincia', alias: ['provincia'] },
  { k: 'codigo_postal', t: 'Código postal', alias: ['codigopostal', 'cp'] },
  { k: 'dias_colecta', t: 'Días de colecta', alias: ['diasdecolecta', 'diascolecta', 'dias'] },
  { k: 'horario_corte', t: 'Horario de corte', alias: ['horariodecorte', 'corte'] },
];
const EDITABLES = ['nombre', 'chofer', 'domicilio', 'zona', 'horario', 'observaciones'];

export function zonaPorCP(cp, provincia) {
  const c = String(cp || '').toUpperCase().trim();
  if (c.startsWith('C')) return 'CABA';
  const m = /^B(\d{2})(\d)/.exec(c);
  if (m) {
    const a = +m[1], b = +m[2];
    if (a === 16) return b >= 8 ? 'Oeste' : 'Norte';
    if (a === 17) return 'Oeste';
    if (a === 18 || a === 19) return 'Sur';
    return 'Interior';
  }
  if (!c && normalizar(provincia) === 'capitalfederal') return 'CABA';
  return c || provincia ? 'Interior' : '';
}

function zonaDesdeTexto(txt) {
  const n = normalizar(txt);
  if (!n) return { zona: '' };
  const zs = app.zonas;
  const exacta = zs.find((z) => normalizar(z) === n);
  if (exacta) return { zona: exacta };
  if (['capital', 'capitalfederal', 'ciudadautonomadebuenosaires', 'cdad'].includes(n)) return { zona: 'CABA' };
  const pref = zs.find((z) => n.startsWith(normalizar(z)));
  if (pref) return { zona: pref, nota: `Zona "${txt}" interpretada como ${pref}` };
  return { zona: '', error: `La zona "${txt}" no existe` };
}

let st = null;

export async function render(cont, { vigente }) {
  const ex = await rpc('listar_clientes', { p_estado: 'todos', p_limite: 5000, p_offset: 0 });
  if (!vigente()) return;
  datalistChoferes();
  st = { existentes: ex.filas, hojas: null, hoja: 0, filaEnc: 0, mapa: {}, filas: [], tab: 'todos', archivo: '' };
  cont.innerHTML = `
  <section class="card">
    <div class="pasos"><span class="paso activo" id="p1">1. Subir planilla</span><span class="paso" id="p2">2. Revisar y corregir</span><span class="paso" id="p3">3. Confirmar</span></div>
    <div class="import-intro">
      <div>
        <p>Subí un Excel (.xlsx) o CSV con los clientes. El sistema reconoce automáticamente las columnas
          <b>Cliente, Chofer, Domicilio, Zona / Localidad, Horario</b> y <b>Observaciones</b> (también razón social, CUIT, teléfono, email, código postal, etc.).</p>
        <p class="muted chico">Podés subir la planilla que usa hoy Operaciones o el Excel de clientes de Entregar.
          Antes de guardar vas a ver una vista previa: los clientes que ya existen <b>no se modifican</b> salvo que lo elijas.</p>
        <button class="btn btn-sec btn-chico" id="btn-plantilla">${icon('download')} Descargar plantilla vacía</button>
      </div>
      <label class="zona-archivo grande" id="zona-archivo">${icon('upload')}<span><b>Elegí o arrastrá el archivo acá</b><small>.xlsx o .csv</small></span>
        <input type="file" accept=".xlsx,.csv" hidden id="archivo"></label>
    </div>
    <div id="imp-config"></div>
  </section>
  <div id="imp-preview"></div>`;
  $('#btn-plantilla').addEventListener('click', () => {
    descargar(escribirXlsx([{ nombre: 'Clientes', columnas: CAMPOS.slice(0, 6).map((c) => ({ titulo: c.t, clave: c.k, ancho: 24 })), filas: [] }]), 'Plantilla_clientes.xlsx');
  });
  const zona = $('#zona-archivo');
  zona.addEventListener('dragover', (ev) => { ev.preventDefault(); zona.classList.add('arrastrando'); });
  zona.addEventListener('dragleave', () => zona.classList.remove('arrastrando'));
  zona.addEventListener('drop', (ev) => { ev.preventDefault(); zona.classList.remove('arrastrando'); if (ev.dataTransfer.files[0]) cargarArchivo(ev.dataTransfer.files[0]); });
  $('#archivo').addEventListener('change', (ev) => { if (ev.target.files[0]) cargarArchivo(ev.target.files[0]); ev.target.value = ''; });
}

async function cargarArchivo(file) {
  const conf = $('#imp-config');
  conf.innerHTML = '<div class="cargando-pag"><div class="spinner"></div></div>';
  $('#imp-preview').innerHTML = '';
  try {
    st.hojas = (await leerPlanilla(file)).filter((h) => h.filas.some((r) => r.some((c) => c)));
    if (!st.hojas.length) throw new Error('El archivo está vacío.');
    st.archivo = file.name;
    st.hoja = 0;
    $('#zona-archivo span').innerHTML = `<b>${e(file.name)}</b><small>Elegir otro archivo</small>`;
    detectar();
  } catch (err) {
    conf.innerHTML = `<div class="form-error">${e(err.message)}</div>`;
  }
}

function detectar() {
  const filas = st.hojas[st.hoja].filas;
  // fila de encabezados: la que más columnas reconocidas tiene entre las primeras 15
  let mejor = -1, puntos = 0;
  const todos = new Set(CAMPOS.flatMap((c) => c.alias));
  filas.slice(0, 15).forEach((r, i) => {
    const p = (r || []).filter((c) => todos.has(normalizar(c))).length;
    if (p > puntos) { puntos = p; mejor = i; }
  });
  st.filaEnc = mejor < 0 ? 0 : mejor;
  autoMapa();
  pintarConfig();
  construir();
}

function autoMapa() {
  const enc = (st.hojas[st.hoja].filas[st.filaEnc] || []).map(normalizar);
  const usadas = new Set();
  st.mapa = {};
  for (const c of CAMPOS) {
    let idx = -1;
    for (const a of c.alias) {
      idx = enc.findIndex((h, i) => h === a && !usadas.has(i));
      if (idx >= 0) break;
    }
    st.mapa[c.k] = idx;
    if (idx >= 0) usadas.add(idx);
  }
}

function pintarConfig() {
  const enc = st.hojas[st.hoja].filas[st.filaEnc] || [];
  const opcCol = (sel) => `<option value="-1">— No importar —</option>` +
    enc.map((h, i) => `<option value="${i}" ${i === sel ? 'selected' : ''}>${e(h || `Columna ${i + 1}`)}</option>`).join('');
  $('#imp-config').innerHTML = `
    <div class="mapeo">
      ${st.hojas.length > 1 ? `<label class="campo mini"><span>Hoja</span><select id="m-hoja">${st.hojas.map((h, i) => `<option value="${i}" ${i === st.hoja ? 'selected' : ''}>${e(h.nombre)}</option>`).join('')}</select></label>` : ''}
      <label class="campo mini"><span>Fila de encabezados</span><input type="number" min="1" id="m-enc" value="${st.filaEnc + 1}"></label>
    </div>
    <details class="mas" ${CAMPOS.some((c) => c.req && st.mapa[c.k] < 0) ? 'open' : ''}><summary>Columnas reconocidas (podés cambiarlas)</summary>
      <div class="mapeo-grid">${CAMPOS.map((c) => `<label class="campo"><span>${e(c.t)}${c.req ? ' *' : ''}</span>
        <select data-mapa="${c.k}" class="${st.mapa[c.k] >= 0 ? 'ok' : ''}">${opcCol(st.mapa[c.k])}</select></label>`).join('')}</div>
    </details>`;
  const h = $('#m-hoja');
  if (h) h.addEventListener('change', () => { st.hoja = +h.value; detectar(); });
  $('#m-enc').addEventListener('change', (ev) => {
    st.filaEnc = Math.max(0, (+ev.target.value || 1) - 1); autoMapa(); pintarConfig(); construir();
  });
  document.querySelectorAll('[data-mapa]').forEach((s) => s.addEventListener('change', () => {
    st.mapa[s.dataset.mapa] = +s.value; s.classList.toggle('ok', +s.value >= 0); construir();
  }));
}

function construir() {
  if (st.mapa.nombre < 0) {
    $('#imp-preview').innerHTML = `<section class="card"><div class="form-error">No se encontró la columna <b>Cliente</b>. Elegila en "Columnas reconocidas" o indicá la fila de encabezados correcta.</div></section>`;
    return;
  }
  const datos = st.hojas[st.hoja].filas.slice(st.filaEnc + 1);
  st.filas = [];
  datos.forEach((r, i) => {
    if (!r || !r.some((c) => c)) return;
    const d = {};
    for (const c of CAMPOS) d[c.k] = st.mapa[c.k] >= 0 ? String(r[st.mapa[c.k]] ?? '').replace(/\s+/g, ' ').trim() : '';
    if (!Object.values(d).some(Boolean)) return;
    st.filas.push({ fila: st.filaEnc + 2 + i, d, zonaOriginal: d.zona });
  });
  st.filas.forEach(evaluar);
  st.filas.forEach((f) => { f.accion = accionPorDefecto(f); });
  st.tab = 'todos';
  $('#p2').classList.add('activo');
  pintarPreview();
}

const existentePorNorm = () => new Map(st.existentes.map((c) => [normalizar(c.nombre), c]));

function evaluar(f) {
  const porNorm = existentePorNorm();
  f.errores = []; f.avisos = [];
  // zona
  if (f.zonaOriginal !== undefined) {
    const z = zonaDesdeTexto(f.d.zona);
    if (z.error) { f.errores.push(z.error); }
    else { f.d.zona = z.zona; if (z.nota) f.avisos.push(z.nota); }
    if (!f.d.zona && !z.error && f.d.codigo_postal) {
      const zc = zonaPorCP(f.d.codigo_postal, f.d.provincia);
      if (zc) { f.d.zona = zc; f.avisos.push(`Zona ${zc} calculada por código postal`); }
    }
    delete f.zonaOriginal;
  } else if (f.d.zona && !app.zonas.includes(f.d.zona)) f.errores.push(`La zona "${f.d.zona}" no existe`);
  if (f.d.email && f.d.email.split(/[,;\s]+/).filter(Boolean).some((m) => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(m))) {
    f.avisos.push('Revisá el email: no parece válido (se guarda igual)');
  }
  const n = normalizar(f.d.nombre);
  f.existente = n ? porNorm.get(n) || null : null;
  const anterior = st.filas.find((o) => o !== f && o.fila < f.fila && normalizar(o.d.nombre) === n);
  f.dupArchivo = !!(n && anterior);
  f.similar = null;
  if (!f.existente && n.length >= 5) {
    f.similar = st.existentes.find((c) => { const m = normalizar(c.nombre); return m.length >= 5 && (m.includes(n) || n.includes(m)); }) || null;
  }
  if (!n) f.errores.push('Falta el nombre del cliente');
  if (!f.existente && !f.d.domicilio) f.errores.push('Falta el domicilio');
  // diferencias con el cliente existente
  f.difs = [];
  if (f.existente) {
    for (const c of CAMPOS) {
      if (c.k === 'nombre' || st.mapa[c.k] < 0 || !f.d[c.k]) continue;
      const actual = f.existente[c.k] || '';
      if (normalizar(actual) !== normalizar(f.d[c.k])) f.difs.push({ k: c.k, t: c.t, actual, nuevo: f.d[c.k], vacio: !actual });
    }
  }
  f.estado = f.errores.length ? 'error' : f.dupArchivo ? 'duplicado' : f.existente ? 'existe' : f.similar ? 'similar' : 'nuevo';
}

function accionPorDefecto(f) {
  if (f.estado === 'error' || f.estado === 'duplicado') return 'omitir';
  if (f.estado === 'existe') return f.difs.some((x) => x.vacio) ? 'completar' : 'omitir';
  if (f.estado === 'similar') return 'omitir';
  return 'crear';
}

const ETQ = {
  nuevo: ['Nuevo', 'st-ok'], existe: ['Ya existe', 'st-prog'], similar: ['Posible duplicado', 'st-proc'],
  duplicado: ['Repetido en el archivo', 'st-proc'], error: ['Con error', 'st-err'],
};

function opcionesAccion(f) {
  const o = [];
  if (f.estado === 'existe') {
    o.push(['omitir', 'No modificar'], ['completar', 'Completar sólo datos vacíos'], ['actualizar', 'Sobrescribir con el archivo']);
  } else if (f.estado === 'similar') {
    o.push(['omitir', 'Omitir'], ['crear', 'Crear como cliente nuevo'],
      ['completar-sim', `Es "${f.similar.nombre}": completar vacíos`], ['actualizar-sim', `Es "${f.similar.nombre}": sobrescribir`]);
  } else if (f.estado === 'nuevo') {
    o.push(['crear', 'Crear cliente'], ['omitir', 'Omitir']);
  } else {
    o.push(['omitir', 'Omitir']);
    if (f.estado === 'duplicado' && !f.errores.length) o.push(['crear', 'Crear igual (renombrar antes)']);
  }
  return o.map(([v, t]) => `<option value="${v}" ${v === f.accion ? 'selected' : ''}>${e(t)}</option>`).join('');
}

function cuentas() {
  const c = { todos: st.filas.length, nuevo: 0, existe: 0, similar: 0, duplicado: 0, error: 0 };
  st.filas.forEach((f) => { c[f.estado]++; });
  return c;
}

function pintarPreview() {
  const c = cuentas();
  const visibles = st.filas.filter((f) => st.tab === 'todos' || f.estado === st.tab);
  const acc = { crear: 0, completar: 0, actualizar: 0, omitir: 0 };
  st.filas.forEach((f) => { acc[f.accion.replace('-sim', '')]++; });
  const zonaSel = (v) => `<option value="">—</option>` + app.zonas.map((z) => `<option ${z === v ? 'selected' : ''}>${e(z)}</option>`).join('');
  $('#imp-preview').innerHTML = `
  <section class="card">
    <div class="card-cab"><h3>Vista previa · ${e(st.archivo)}</h3>
      <div class="acc-masivas"><span class="muted chico">Para todos los que ya existen:</span>
        <button class="btn btn-sec btn-chico" data-masivo="completar">Completar vacíos</button>
        <button class="btn btn-sec btn-chico" data-masivo="actualizar">Sobrescribir</button>
        <button class="btn btn-sec btn-chico" data-masivo="omitir">No modificar</button></div></div>
    <div class="tabs">${[['todos', 'Todas'], ['nuevo', 'Nuevos'], ['existe', 'Ya existen'], ['similar', 'Posibles duplicados'], ['duplicado', 'Repetidos'], ['error', 'Con errores']]
      .map(([k, t]) => `<button class="tab ${st.tab === k ? 'activo' : ''} ${k === 'error' && c.error ? 'tab-error' : ''}" data-tab="${k}">${t} <span>${c[k]}</span></button>`).join('')}</div>
    ${visibles.length ? `<div class="tabla-wrap alto"><table class="tabla tabla-edit tabla-import">
      <thead><tr><th>Fila</th><th>Estado</th><th>Cliente</th><th>Chofer</th><th>Domicilio</th><th>Zona</th><th>Horario</th><th>Observaciones</th><th>Acción</th></tr></thead>
      <tbody>${visibles.map((f) => `<tr data-fila="${f.fila}" class="imp-${f.estado} ${f.accion === 'omitir' ? 'omitida' : ''}">
        <td class="num">${f.fila}</td>
        <td><span class="badge ${ETQ[f.estado][1]}">${ETQ[f.estado][0]}</span>
          ${f.errores.map((x) => `<div class="txt-error chico">${e(x)}</div>`).join('')}
          ${f.avisos.map((x) => `<div class="muted chico">${e(x)}</div>`).join('')}
          ${f.estado === 'existe' && f.difs.length ? `<div class="chico difs">${f.difs.map((x) => x.vacio ? `<div class="dif-nuevo">+ <b>${e(x.t)}:</b> ${e(x.nuevo)}</div>`
            : `<div>≠ <b>${e(x.t)}:</b> hoy "${e(x.actual)}", archivo "${e(x.nuevo)}"</div>`).join('')}</div>` : ''}
          ${f.estado === 'existe' && !f.difs.length ? '<div class="muted chico">Sin cambios</div>' : ''}
          ${f.estado === 'similar' ? `<div class="chico">Parecido a <b>${e(f.similar.nombre)}</b></div>` : ''}</td>
        ${['nombre', 'chofer', 'domicilio'].map((k) => `<td><input data-k="${k}" value="${e(f.d[k])}" ${k === 'chofer' ? 'data-sug="padron" autocomplete="off"' : ''}></td>`).join('')}
        <td><select data-k="zona">${zonaSel(f.d.zona)}</select></td>
        <td><input data-k="horario" value="${e(f.d.horario)}" class="corto"></td>
        <td><input data-k="observaciones" value="${e(f.d.observaciones)}"></td>
        <td><select data-accion>${opcionesAccion(f)}</select></td>
      </tr>`).join('')}</tbody></table></div>` : '<div class="vacio"><p>No hay filas en esta categoría.</p></div>'}
    <div class="barra-confirmar estatica">
      <div class="muted">Se van a <b>crear ${fNum(acc.crear)}</b> · <b>completar ${fNum(acc.completar)}</b> · <b>sobrescribir ${fNum(acc.actualizar)}</b> · omitir ${fNum(acc.omitir)}</div>
      <button class="btn btn-prim" id="btn-importar" ${acc.crear + acc.completar + acc.actualizar ? '' : 'disabled'}>${icon('check')} Confirmar importación</button>
    </div>
  </section>`;
  const cont = $('#imp-preview');
  cont.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { st.tab = b.dataset.tab; pintarPreview(); }));
  cont.querySelectorAll('[data-masivo]').forEach((b) => b.addEventListener('click', () => {
    st.filas.filter((f) => f.estado === 'existe').forEach((f) => { f.accion = b.dataset.masivo; });
    pintarPreview();
  }));
  const tbody = cont.querySelector('tbody');
  if (tbody) {
    tbody.addEventListener('change', (ev) => {
      const tr = ev.target.closest('tr');
      const f = st.filas.find((x) => x.fila === Number(tr.dataset.fila));
      if (ev.target.matches('[data-accion]')) { f.accion = ev.target.value; pintarPreview(); return; }
      const k = ev.target.dataset.k;
      if (!k) return;
      f.d[k] = ev.target.value.trim();
      const antes = new Map(st.filas.map((x) => [x, x.estado]));
      if (k === 'nombre') st.filas.forEach(evaluar); else evaluar(f);
      // si la fila cambió de estado (p. ej. se corrigió un error), se propone la acción por defecto
      st.filas.forEach((x) => { if (antes.get(x) !== x.estado || !validaAccion(x)) x.accion = accionPorDefecto(x); });
      pintarPreview();
    });
  }
  $('#btn-importar').addEventListener('click', (ev) => confirmarImportacion(ev.currentTarget));
}

function validaAccion(f) {
  return [...opcionesAccion(f).matchAll(/value="([^"]+)"/g)].some((m) => m[1] === f.accion);
}

async function confirmarImportacion(btn) {
  const malas = st.filas.filter((f) => f.accion !== 'omitir' && f.errores.length);
  if (malas.length) { toast(`Hay ${malas.length} fila(s) con errores. Corregilas u omitilas.`, 'error'); st.tab = 'error'; pintarPreview(); return; }
  const sel = st.filas.filter((f) => f.accion !== 'omitir');
  const n = (a) => sel.filter((f) => f.accion.replace('-sim', '') === a).length;
  const ok = await confirmar('Confirmar importación',
    `Se van a crear <b>${n('crear')}</b> cliente(s) nuevos y completar datos de <b>${n('completar')}</b>.
     ${n('actualizar') ? `<br><br><span class="falta">Se van a SOBRESCRIBIR datos de ${n('actualizar')} cliente(s) existentes con lo que trae el archivo.</span>` : ''}
     <br><br>Las colectas ya confirmadas no se modifican.`,
    { textoSi: 'Importar', peligro: n('actualizar') > 0 });
  if (!ok) return;
  const camposMapeados = CAMPOS.filter((c) => st.mapa[c.k] >= 0 || c.k === 'zona').map((c) => c.k);
  const payload = sel.map((f) => {
    const datos = {};
    camposMapeados.forEach((k) => { if (f.d[k]) datos[k] = f.d[k]; });
    const base = f.accion.replace('-sim', '');
    const id = f.accion.endsWith('-sim') ? f.similar.id : f.existente && f.existente.id;
    if (base !== 'crear') delete datos.nombre;
    return { fila: f.fila, accion: base, ...(base !== 'crear' ? { id } : {}), datos };
  });
  await conCarga(btn, async () => {
    const r = await rpc('importar_clientes', { p_filas: payload });
    await cargarCatalogos();
    $('#p3').classList.add('activo');
    $('#imp-config').innerHTML = '';
    $('#imp-preview').innerHTML = `<section class="card"><div class="vacio ok">${icon('check')}
      <h3>Importación terminada</h3><p><b>${fNum(r.creados)}</b> cliente(s) creados · <b>${fNum(r.actualizados)}</b> actualizados.</p>
      <div class="botones-fecha"><a class="btn btn-prim" href="#/clientes">Ver clientes</a>
      <button class="btn btn-sec" onclick="location.reload()">Importar otro archivo</button></div></div></section>`;
    toast('Importación realizada.');
  }).catch((err) => toast(err.message, 'error'));
}
