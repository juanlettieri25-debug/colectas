// Panel principal (dashboard)
import { rpc } from '../api.js';
import { esAdmin } from '../estado.js';
import { e, icon, badge, fFecha, fFechaHora, fFechaLarga, fNum } from '../ui.js';

export async function render(cont, { vigente }) {
  const d = await rpc('dashboard');
  if (!vigente()) return;
  const kpi = (ic, valor, txt, sub = '', cls = '', href = '') => `
    <${href ? `a href="${href}"` : 'div'} class="kpi ${cls}">
      <div class="kpi-ic">${icon(ic)}</div>
      <div><div class="kpi-val">${fNum(valor)}</div><div class="kpi-txt">${e(txt)}</div>${sub ? `<div class="kpi-sub">${sub}</div>` : ''}</div>
    </${href ? 'a' : 'div'}>`;
  const hoyEst = d.por_estado_hoy || {};
  cont.innerHTML = `
  <div class="saludo"><div><h1>Hoy es ${e(fFechaLarga(d.hoy))}</h1>
    <p>Resumen de clientes y colectas de Operaciones.</p></div></div>

  <section class="kpis">
    ${kpi('store', d.clientes_activos, 'Clientes registrados', d.clientes_sin_chofer ? `${fNum(d.clientes_sin_chofer)} sin chofer asignado` : 'Todos con chofer', '', '#/clientes')}
    ${kpi('calendar', d.colectas_hoy, 'Colectas programadas para hoy', `${fNum(d.clientes_hoy)} cliente(s) a visitar`, 'k-azul', `#/historial?desde=${d.hoy}&hasta=${d.hoy}`)}
    ${kpi('check', d.realizadas, 'Colectas realizadas', 'Total histórico', 'k-verde', '#/historial?estado=realizada')}
    ${kpi('clock', d.pendientes, 'Colectas pendientes', `${fNum(d.en_proceso)} en proceso`, 'k-ambar', '#/historial?pendientes=1')}
    ${kpi('truck', d.choferes_hoy, 'Choferes asignados hoy', `${fNum(d.choferes_padron)} en el padrón`, 'k-violeta', '#/choferes')}
  </section>

  <section class="accesos">
    <a class="acceso acceso-prim" href="#/nueva">${icon('plus')}<span><b>Crear nueva colecta</b><small>Elegí fecha y clientes</small></span></a>
    <a class="acceso" href="#/clientes?nuevo=1">${icon('store')}<span><b>Registrar nuevo cliente</b><small>Alta en el listado</small></span></a>
    <a class="acceso" href="#/historial">${icon('hist')}<span><b>Consultar historial</b><small>Buscar colectas anteriores</small></span></a>
    <a class="acceso" href="#/historial?exportar=1">${icon('download')}<span><b>Exportar reportes</b><small>Excel o PDF por filtros</small></span></a>
  </section>

  <div class="grid-2">
    <section class="card">
      <div class="card-cab"><h3>Últimas colectas creadas</h3><a href="#/historial" class="link">Ver todas ${icon('chevR')}</a></div>
      ${d.ultimas.length ? `<div class="tabla-wrap"><table class="tabla tabla-click">
        <thead><tr><th>N°</th><th>Fecha</th><th>Clientes</th><th>Estado</th><th>Creada por</th></tr></thead>
        <tbody>${d.ultimas.map((c) => `<tr data-href="#/colectas/${c.id}">
          <td><b>${e(c.codigo)}</b></td><td>${fFecha(c.fecha)}</td><td>${c.cant_clientes}</td><td>${badge(c.estado)}</td>
          <td><span class="muted">${e(c.creado_por_nombre || '')}<br><small>${fFechaHora(c.creado_en)}</small></span></td></tr>`).join('')}
        </tbody></table></div>`
      : `<div class="vacio">${icon('truck')}<p>Todavía no hay colectas creadas.</p><a class="btn btn-prim" href="#/nueva">${icon('plus')} Crear la primera</a></div>`}
    </section>
    <section class="card">
      <div class="card-cab"><h3>Estado de las colectas de hoy</h3></div>
      <div class="estados-hoy">
        ${[['programada', 'Programadas'], ['en_proceso', 'En proceso'], ['realizada', 'Realizadas'], ['cancelada', 'Canceladas']]
          .map(([k, t]) => `<a class="estado-hoy" href="#/historial?desde=${d.hoy}&hasta=${d.hoy}&estado=${k}">${badge(k)}<b>${fNum(hoyEst[k] || 0)}</b><span>${t}</span></a>`).join('')}
      </div>
      <p class="muted chico">Totales: ${fNum(d.realizadas)} realizadas · ${fNum(d.pendientes)} pendientes · ${fNum(d.canceladas)} canceladas.</p>
    </section>
  </div>`;
  cont.querySelectorAll('tr[data-href]').forEach((tr) => tr.addEventListener('click', () => { location.hash = tr.dataset.href; }));
}
