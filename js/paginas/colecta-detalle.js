// Detalle de una colecta: planilla, estado, historial de cambios y exportación
import { rpc } from '../api.js';
import { app, esAdmin } from '../estado.js';
import { e, $, icon, toast, modal, badge, fFecha, fFechaHora, fFechaLarga, estadoTxt, conCarga, ESTADOS } from '../ui.js';
import { colectasExcel, colectasPdf } from '../exportar.js';

export async function render(cont, { params, query, vigente, acciones }) {
  const c = await rpc('obtener_colecta', { p_id: params[0] });
  if (!vigente()) return;
  acciones.innerHTML = `<a class="btn btn-sec" href="#/historial">${icon('chevL')}<span class="oc-movil"> Historial</span></a>`;

  const choferes = new Map();
  c.items.forEach((it) => {
    const k = it.chofer || 'Sin chofer asignado';
    choferes.set(k, (choferes.get(k) || []).concat(it.cliente));
  });
  const evento = (ev) => {
    let txt = '';
    if (ev.tipo === 'creada') txt = `Creó la colecta (${e(ev.detalle || '')})`;
    else if (ev.tipo === 'estado') txt = `Cambió el estado: ${badge(ev.estado_anterior)} → ${badge(ev.estado_nuevo)}${ev.detalle ? `<br><small>Nota: ${e(ev.detalle)}</small>` : ''}`;
    else txt = `Editó la colecta${ev.detalle ? `: ${e(ev.detalle)}` : ''}`;
    return `<li><div class="tl-punto tl-${ev.tipo}"></div><div><div>${txt}</div>
      <small class="muted">${e(ev.usuario_nombre || '')} · ${fFechaHora(ev.fecha)}</small></div></li>`;
  };

  cont.innerHTML = `
  ${query.get('nueva') ? `<div class="aviso aviso-ok">${icon('check')}<span>La colecta <b>${e(c.codigo)}</b> quedó guardada. Podés descargar la planilla en Excel o PDF.</span></div>` : ''}
  <section class="card detalle-cab">
    <div>
      <div class="detalle-num">${e(c.codigo)} ${badge(c.estado)}</div>
      <h1>${e(fFechaLarga(c.fecha))}</h1>
      <p class="muted">Creada por <b>${e(c.creado_por_nombre || '-')}</b> el ${fFechaHora(c.creado_en)}
        ${c.actualizado_en && c.actualizado_en !== c.creado_en ? ` · Última modificación: ${e(c.actualizado_por_nombre || '')} el ${fFechaHora(c.actualizado_en)}` : ''}</p>
      ${c.observaciones ? `<p class="obs-gen">${icon('info')} ${e(c.observaciones)}</p>` : ''}
    </div>
    <div class="detalle-acc">
      <button class="btn btn-sec" id="d-xlsx">${icon('sheet')} Exportar Excel</button>
      <button class="btn btn-sec" id="d-pdf">${icon('file')} Exportar PDF</button>
      ${esAdmin() ? `<a class="btn btn-sec" href="#/colectas/${c.id}/editar">${icon('edit')} Editar</a>` : ''}
    </div>
  </section>

  <section class="card">
    <div class="card-cab"><h3>Estado de la colecta</h3></div>
    <div class="cambio-estado">
      ${Object.entries(ESTADOS).map(([k, v]) => `<button class="btn-estado ${v.clase} ${k === c.estado ? 'actual' : ''}" data-estado="${k}" ${k === c.estado ? 'disabled' : ''}>
        ${k === c.estado ? icon('check') : ''} ${v.txt}</button>`).join('')}
    </div>
  </section>

  <section class="card">
    <div class="card-cab"><h3>Planilla <span class="contador">${c.items.length}</span></h3>
      <small class="muted">Datos guardados al confirmar la colecta</small></div>
    <div class="tabla-wrap"><table class="tabla">
      <thead><tr><th>#</th><th>Cliente</th><th>Chofer</th><th>Domicilio</th><th>Zona</th><th>Horario</th><th>Observaciones</th></tr></thead>
      <tbody>${c.items.map((it, i) => `<tr><td class="num">${i + 1}</td><td><b>${e(it.cliente)}</b></td>
        <td>${it.chofer ? e(it.chofer) : '<span class="falta">Sin asignar</span>'}</td><td>${e(it.domicilio || '')}</td>
        <td>${it.zona ? `<span class="chip">${e(it.zona)}</span>` : '—'}</td><td>${e(it.horario || '')}</td><td class="obs">${e(it.observaciones || '')}</td></tr>`).join('')}
      </tbody></table></div>
  </section>

  <div class="grid-2">
    <section class="card">
      <div class="card-cab"><h3>Choferes asignados <span class="contador">${[...choferes.keys()].filter((k) => k !== 'Sin chofer asignado').length}</span></h3></div>
      <ul class="lista-choferes">${[...choferes.entries()].map(([ch, cls]) => `<li><b>${e(ch)}</b><span class="chip">${cls.length}</span>
        <small class="muted">${e(cls.join(', '))}</small></li>`).join('')}</ul>
    </section>
    <section class="card">
      <div class="card-cab"><h3>Historial de cambios</h3></div>
      <ul class="timeline">${c.eventos.map(evento).join('')}</ul>
    </section>
  </div>`;

  $('#d-xlsx').addEventListener('click', () => { colectasExcel([c]); toast('Excel descargado.'); });
  $('#d-pdf').addEventListener('click', () => { colectasPdf([c], { usuario: app.perfil.nombre }); toast('PDF descargado.'); });
  cont.querySelectorAll('[data-estado]').forEach((b) => b.addEventListener('click', () => {
    const nuevo = b.dataset.estado;
    modal({
      titulo: `Cambiar a "${estadoTxt(nuevo)}"`, ancho: '460px',
      cuerpo: `<p>${e(c.codigo)}: ${badge(c.estado)} → ${badge(nuevo)}</p>
        <label class="campo"><span>Nota (opcional)</span><input name="nota" placeholder="Ej.: se reprogramó por lluvia"></label>`,
      acciones: [
        { texto: 'Cancelar', clase: 'btn-sec' },
        { texto: 'Cambiar estado', clase: 'btn-prim', accion: async ({ cuerpo }) => {
          await rpc('cambiar_estado_colecta', { p_id: c.id, p_estado: nuevo, p_nota: $('[name=nota]', cuerpo).value });
          toast(`Estado cambiado a "${estadoTxt(nuevo)}".`);
          render(cont, { params, query: new URLSearchParams(), vigente, acciones });
        } },
      ],
    });
  }));
}
