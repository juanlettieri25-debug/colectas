// Historial de colectas + reportes por filtros
import { rpc } from '../api.js';
import { app, datalistChoferes } from '../estado.js';
import { e, $, icon, toast, badge, fFecha, fFechaHora, debounce, paginador, conCarga, hoyISO, sumarDias, ESTADOS } from '../ui.js';
import { colectasExcel, colectasPdf } from '../exportar.js';

const LIMITE = 30;
const f = { desde: '', hasta: '', numero: '', cliente: '', chofer: '', zona: '', estado: '', creador: '', offset: 0 };

const args = () => ({
  p_desde: f.desde || null, p_hasta: f.hasta || null, p_cliente: f.cliente || null, p_chofer: f.chofer || null,
  p_zona: f.zona || null, p_estado: f.estado || null, p_creador: f.creador || null, p_numero: f.numero || null,
});

function descripcion() {
  const p = [];
  if (f.desde || f.hasta) p.push(f.desde === f.hasta ? `fecha ${fFecha(f.desde)}` : `del ${fFecha(f.desde) || 'inicio'} al ${fFecha(f.hasta) || 'hoy'}`);
  if (f.numero) p.push(`N° ${f.numero}`);
  if (f.cliente) p.push(`cliente "${f.cliente}"`);
  if (f.chofer) p.push(`chofer "${f.chofer}"`);
  if (f.zona) p.push(`zona ${f.zona}`);
  if (f.estado) p.push(f.estado === 'pendientes' ? 'pendientes' : (ESTADOS[f.estado] || {}).txt);
  return p.join(' · ');
}

export async function render(cont, { query, vigente, acciones }) {
  if ([...query.keys()].length) {
    Object.assign(f, { desde: '', hasta: '', numero: '', cliente: '', chofer: '', zona: '', estado: '', creador: '', offset: 0 });
    if (query.get('desde')) f.desde = query.get('desde');
    if (query.get('hasta')) f.hasta = query.get('hasta');
    if (query.get('estado')) f.estado = query.get('estado');
    if (query.get('pendientes')) f.estado = 'pendientes';
  }
  datalistChoferes();
  const creadores = await rpc('listar_creadores');
  if (!vigente()) return;
  acciones.innerHTML = `<a class="btn btn-prim" href="#/nueva">${icon('plus')} Nueva colecta</a>`;
  cont.innerHTML = `
  <section class="card">
    <div class="filtros filtros-hist">
      <label class="campo mini"><span>Desde</span><input type="date" id="h-desde" value="${f.desde}"></label>
      <label class="campo mini"><span>Hasta</span><input type="date" id="h-hasta" value="${f.hasta}"></label>
      <label class="campo mini"><span>N° colecta</span><input id="h-numero" placeholder="Ej.: 15" value="${e(f.numero)}"></label>
      <label class="campo"><span>Cliente</span><input id="h-cliente" placeholder="Nombre del cliente" value="${e(f.cliente)}"></label>
      <label class="campo"><span>Chofer</span><input id="h-chofer" data-sug="padron" autocomplete="off" placeholder="Nombre del chofer" value="${e(f.chofer)}"></label>
      <label class="campo mini"><span>Zona</span><select id="h-zona"><option value="">Todas</option>${app.zonas.map((z) => `<option ${z === f.zona ? 'selected' : ''}>${e(z)}</option>`).join('')}</select></label>
      <label class="campo mini"><span>Estado</span><select id="h-estado"><option value="">Todos</option>
        <option value="pendientes">Pendientes</option>
        ${Object.entries(ESTADOS).map(([k, v]) => `<option value="${k}">${v.txt}</option>`).join('')}</select></label>
      <label class="campo mini"><span>Creada por</span><select id="h-creador"><option value="">Cualquiera</option>
        ${creadores.map((c) => `<option value="${c.id}">${e(c.nombre)}</option>`).join('')}</select></label>
    </div>
    <div class="filtros-pie">
      <div class="botones-fecha">
        <button class="btn btn-sec btn-chico" data-rango="hoy">Hoy</button>
        <button class="btn btn-sec btn-chico" data-rango="7">Últimos 7 días</button>
        <button class="btn btn-sec btn-chico" data-rango="mes">Este mes</button>
        <button class="btn btn-sec btn-chico" data-rango="limpiar">${icon('x')} Limpiar filtros</button>
      </div>
      <div class="botones-fecha ${query.get('exportar') ? 'resaltar' : ''}" id="h-export">
        <span class="muted chico">Reporte con los filtros:</span>
        <button class="btn btn-sec" id="h-xlsx">${icon('sheet')} Excel</button>
        <button class="btn btn-sec" id="h-pdf">${icon('file')} PDF</button>
      </div>
    </div>
    <div id="h-lista"></div>
  </section>`;
  $('#h-estado').value = f.estado;
  $('#h-creador').value = f.creador;
  const aplicar = () => { f.offset = 0; cargar(); };
  const bind = (id, k, evt = 'change') => $(id).addEventListener(evt, (ev) => { f[k] = ev.target.value.trim(); aplicar(); });
  bind('#h-desde', 'desde'); bind('#h-hasta', 'hasta'); bind('#h-zona', 'zona'); bind('#h-estado', 'estado'); bind('#h-creador', 'creador');
  ['numero', 'cliente', 'chofer'].forEach((k) => $(`#h-${k}`).addEventListener('input', debounce((ev) => { f[k] = ev.target.value.trim(); aplicar(); })));
  cont.querySelectorAll('[data-rango]').forEach((b) => b.addEventListener('click', () => {
    const hoy = hoyISO();
    if (b.dataset.rango === 'hoy') { f.desde = hoy; f.hasta = hoy; }
    if (b.dataset.rango === '7') { f.desde = sumarDias(hoy, -6); f.hasta = hoy; }
    if (b.dataset.rango === 'mes') { f.desde = hoy.slice(0, 8) + '01'; f.hasta = hoy; }
    if (b.dataset.rango === 'limpiar') Object.assign(f, { desde: '', hasta: '', numero: '', cliente: '', chofer: '', zona: '', estado: '', creador: '' });
    $('#h-desde').value = f.desde; $('#h-hasta').value = f.hasta; $('#h-numero').value = f.numero;
    $('#h-cliente').value = f.cliente; $('#h-chofer').value = f.chofer; $('#h-zona').value = f.zona;
    $('#h-estado').value = f.estado; $('#h-creador').value = f.creador;
    aplicar();
  }));
  const exportar = (tipo) => async (ev) => conCarga(ev.currentTarget, async () => {
    if (f.desde && f.hasta && f.desde > f.hasta) return toast('La fecha "desde" es posterior a "hasta".', 'error');
    const cols = await rpc('colectas_reporte', args());
    if (!cols.length) return toast('No hay colectas con esos filtros.', 'info');
    const opc = { descripcion: descripcion(), usuario: app.perfil.nombre };
    if (tipo === 'xlsx') colectasExcel(cols, opc); else colectasPdf(cols, opc);
    toast(`Reporte generado con ${cols.length} colecta(s).`);
  }).catch((err) => toast(err.message, 'error'));
  $('#h-xlsx').addEventListener('click', exportar('xlsx'));
  $('#h-pdf').addEventListener('click', exportar('pdf'));

  const lista = $('#h-lista');
  async function cargar() {
    lista.innerHTML = '<div class="cargando-pag"><div class="spinner"></div></div>';
    const r = await rpc('listar_colectas', { ...args(), p_limite: LIMITE, p_offset: f.offset });
    if (!vigente()) return;
    if (!r.filas.length) {
      lista.innerHTML = `<div class="vacio">${icon('hist')}<p>No hay colectas${descripcion() ? ' con esos filtros' : ' registradas todavía'}.</p></div>`;
      return;
    }
    lista.innerHTML = `<div class="tabla-wrap"><table class="tabla tabla-click">
      <thead><tr><th>N°</th><th>Fecha</th><th>Estado</th><th>Clientes</th><th>Choferes</th><th>Zonas</th><th>Creada por</th><th class="acc"></th></tr></thead>
      <tbody>${r.filas.map((c) => `<tr data-id="${c.id}" class="fila-${c.estado}">
        <td><b>${e(c.codigo)}</b></td>
        <td class="nowrap">${fFecha(c.fecha)}</td>
        <td>${badge(c.estado)}</td>
        <td><b>${c.cant_clientes}</b><br><small class="muted">${e(c.clientes_muestra || '')}${c.cant_clientes > 4 ? '…' : ''}</small></td>
        <td class="obs">${e(c.choferes || '—')}</td>
        <td>${e(c.zonas || '—')}</td>
        <td><span>${e(c.creado_por_nombre || '')}</span><br><small class="muted">${fFechaHora(c.creado_en)}</small></td>
        <td class="acc nowrap">
          <button class="btn-icono" data-acc="xlsx" title="Exportar Excel">${icon('sheet')}</button>
          <button class="btn-icono" data-acc="pdf" title="Exportar PDF">${icon('file')}</button>
          <button class="btn-icono" data-acc="ver" title="Ver detalle">${icon('chevR')}</button></td>
      </tr>`).join('')}</tbody></table></div>`;
    lista.appendChild(paginador(r.total, LIMITE, f.offset, (o) => { f.offset = o; cargar(); }));
    lista.querySelector('tbody').addEventListener('click', async (ev) => {
      const tr = ev.target.closest('tr[data-id]');
      if (!tr) return;
      const b = ev.target.closest('[data-acc]');
      if (!b || b.dataset.acc === 'ver') { location.hash = `#/colectas/${tr.dataset.id}`; return; }
      await conCarga(b, async () => {
        const c = await rpc('obtener_colecta', { p_id: tr.dataset.id });
        if (b.dataset.acc === 'xlsx') colectasExcel([c]); else colectasPdf([c], { usuario: app.perfil.nombre });
      }).catch((err) => toast(err.message, 'error'));
    });
  }
  await cargar();
}
