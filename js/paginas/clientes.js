// Gestión de clientes
import { rpc } from '../api.js';
import { app, esAdmin, cargarCatalogos, datalistChoferes, opcionesZona } from '../estado.js';
import { e, $, icon, toast, modal, confirmar, debounce, paginador, datosForm, conCarga, fFechaHora } from '../ui.js';
import { clientesExcel } from '../exportar.js';

const filtros = { buscar: '', zona: '', chofer: '', sinChofer: false, estado: 'activos', offset: 0 };
const LIMITE = 50;

const args = (extra = {}) => ({
  p_buscar: filtros.buscar || null,
  p_zona: filtros.zona || null,
  p_chofer: filtros.sinChofer ? '__sin' : filtros.chofer || null,
  p_estado: filtros.estado,
  p_limite: LIMITE,
  p_offset: filtros.offset,
  ...extra,
});

export async function render(cont, { query, vigente, acciones }) {
  datalistChoferes();
  acciones.innerHTML = `${esAdmin() ? `<a class="btn btn-sec" href="#/importar">${icon('upload')}<span class="oc-movil"> Importar Excel</span></a>` : ''}
    <button class="btn btn-prim" id="btn-nuevo">${icon('plus')} Nuevo cliente</button>`;
  $('#btn-nuevo', acciones).addEventListener('click', () => formCliente(null, recargar));
  cont.innerHTML = `
  <section class="card">
    <div class="filtros">
      <label class="campo-busq">${icon('search')}<input id="f-buscar" placeholder="Buscar por nombre, razón social o domicilio" value="${e(filtros.buscar)}"></label>
      <select id="f-zona" aria-label="Zona"><option value="">Todas las zonas</option>
        ${app.zonas.map((z) => `<option ${z === filtros.zona ? 'selected' : ''}>${e(z)}</option>`).join('')}
        <option value="__sin" ${filtros.zona === '__sin' ? 'selected' : ''}>Sin zona</option></select>
      <input id="f-chofer" data-sug="asignados" autocomplete="off" placeholder="Filtrar por chofer" value="${e(filtros.chofer)}" ${filtros.sinChofer ? 'disabled' : ''}>
      <label class="check"><input type="checkbox" id="f-sinchofer" ${filtros.sinChofer ? 'checked' : ''}> Sin chofer</label>
      <select id="f-estado" aria-label="Estado">
        <option value="activos">Activos</option><option value="inactivos">Desactivados</option><option value="todos">Todos</option></select>
      <button class="btn btn-sec" id="btn-excel">${icon('sheet')} Exportar Excel</button>
    </div>
    <div id="lista"></div>
  </section>`;
  $('#f-estado').value = filtros.estado;
  const aplicar = () => { filtros.offset = 0; cargar(); };
  $('#f-buscar').addEventListener('input', debounce((ev) => { filtros.buscar = ev.target.value.trim(); aplicar(); }));
  $('#f-chofer').addEventListener('input', debounce((ev) => { filtros.chofer = ev.target.value.trim(); aplicar(); }));
  $('#f-zona').addEventListener('change', (ev) => { filtros.zona = ev.target.value; aplicar(); });
  $('#f-estado').addEventListener('change', (ev) => { filtros.estado = ev.target.value; aplicar(); });
  $('#f-sinchofer').addEventListener('change', (ev) => {
    filtros.sinChofer = ev.target.checked; $('#f-chofer').disabled = ev.target.checked; aplicar();
  });
  $('#btn-excel').addEventListener('click', (ev) => conCarga(ev.currentTarget, async () => {
    const r = await rpc('listar_clientes', args({ p_limite: 5000, p_offset: 0 }));
    if (!r.filas.length) return toast('No hay clientes para exportar con esos filtros.', 'info');
    const desc = [filtros.buscar && `búsqueda "${filtros.buscar}"`, filtros.zona && `zona ${filtros.zona === '__sin' ? 'sin zona' : filtros.zona}`,
      filtros.sinChofer ? 'sin chofer' : filtros.chofer && `chofer "${filtros.chofer}"`, filtros.estado !== 'todos' && filtros.estado].filter(Boolean).join(', ');
    clientesExcel(r.filas, desc);
    toast(`Excel generado con ${r.filas.length} cliente(s).`);
  }));

  const lista = $('#lista');
  async function cargar() {
    lista.innerHTML = '<div class="cargando-pag"><div class="spinner"></div></div>';
    const r = await rpc('listar_clientes', args());
    if (!vigente()) return;
    if (!r.filas.length) {
      lista.innerHTML = `<div class="vacio">${icon('store')}<p>No hay clientes que coincidan con la búsqueda.</p></div>`;
      return;
    }
    lista.innerHTML = `<div class="tabla-wrap"><table class="tabla">
      <thead><tr><th>Cliente</th><th>Chofer</th><th>Domicilio</th><th>Zona</th><th>Horario</th><th>Observaciones</th><th class="acc"></th></tr></thead>
      <tbody>${r.filas.map((c) => `<tr class="${c.activo ? '' : 'inactivo'}" data-id="${c.id}">
        <td><b>${e(c.nombre)}</b>${c.razon_social ? `<br><small class="muted">${e(c.razon_social)}</small>` : ''}${c.activo ? '' : ' <span class="badge st-canc">Desactivado</span>'}</td>
        <td>${c.chofer ? e(c.chofer) : '<span class="falta">Sin asignar</span>'}</td>
        <td>${e(c.domicilio || '')}${c.referencia ? `<br><small class="muted">${e(c.referencia)}</small>` : ''}</td>
        <td>${c.zona ? `<span class="chip">${e(c.zona)}</span>` : '<span class="falta">—</span>'}</td>
        <td>${c.horario ? e(c.horario) : c.horario_corte ? `<small class="muted">Corte ${e(c.horario_corte)}</small>` : ''}</td>
        <td class="obs">${e(c.observaciones || '')}</td>
        <td class="acc">
          <button class="btn-icono" data-acc="ver" title="Ver ficha">${icon('eye')}</button>
          <button class="btn-icono" data-acc="editar" title="Editar (domicilio, chofer, horario…)">${icon('edit')}</button>
          ${esAdmin() ? `<button class="btn-icono" data-acc="activo" title="${c.activo ? 'Desactivar' : 'Reactivar'}">${icon(c.activo ? 'power' : 'refresh')}</button>
          <button class="btn-icono peligro" data-acc="eliminar" title="Eliminar">${icon('trash')}</button>` : ''}
        </td></tr>`).join('')}</tbody></table></div>`;
    lista.appendChild(paginador(r.total, LIMITE, filtros.offset, (o) => { filtros.offset = o; cargar(); }));
    const porId = Object.fromEntries(r.filas.map((c) => [c.id, c]));
    lista.querySelector('tbody').addEventListener('click', async (ev) => {
      const b = ev.target.closest('[data-acc]');
      if (!b) return;
      const c = porId[b.closest('tr').dataset.id];
      if (b.dataset.acc === 'ver') fichaCliente(c, recargar);
      if (b.dataset.acc === 'editar') formCliente(c, recargar);
      if (b.dataset.acc === 'activo') {
        const ok = await confirmar(c.activo ? 'Desactivar cliente' : 'Reactivar cliente',
          c.activo ? `<b>${e(c.nombre)}</b> dejará de aparecer al crear colectas. Las colectas anteriores no se modifican.`
            : `<b>${e(c.nombre)}</b> volverá a estar disponible para nuevas colectas.`,
          { textoSi: c.activo ? 'Desactivar' : 'Reactivar', peligro: c.activo });
        if (!ok) return;
        await rpc('cambiar_activo_cliente', { p_id: c.id, p_activo: !c.activo });
        toast(c.activo ? 'Cliente desactivado.' : 'Cliente reactivado.');
        recargar();
      }
      if (b.dataset.acc === 'eliminar') {
        const ok = await confirmar('Eliminar cliente',
          `¿Eliminar definitivamente a <b>${e(c.nombre)}</b>? Esta acción no se puede deshacer.<br><br>
           Si el cliente ya participó de colectas, el sistema no lo va a permitir: en ese caso desactivalo.`,
          { textoSi: 'Eliminar', peligro: true });
        if (!ok) return;
        try {
          await rpc('eliminar_cliente', { p_id: c.id });
          toast('Cliente eliminado.');
          recargar();
        } catch (err) { toast(err.message, 'error'); }
      }
    });
  }
  async function recargar() { await cargarCatalogos(); datalistChoferes(); await cargar(); }
  await cargar();
  if (query.get('nuevo') === '1') {
    history.replaceState(null, '', '#/clientes');
    formCliente(null, recargar);
  }
}

function fichaCliente(c, alEditar) {
  const fila = (k, v) => v ? `<div class="ficha-fila"><span>${k}</span><b>${e(v)}</b></div>` : '';
  modal({
    titulo: c.nombre, ancho: '560px',
    cuerpo: `<div class="ficha">
      ${fila('Chofer', c.chofer || 'Sin asignar')}${fila('Domicilio', c.domicilio)}${fila('Referencia', c.referencia)}
      ${fila('Zona', c.zona || 'Sin zona')}${fila('Horario de retiro', c.horario)}${fila('Observaciones', c.observaciones)}
      ${fila('Razón social', c.razon_social)}${fila('CUIT', c.cuit)}${fila('Teléfono', c.telefono)}${fila('Email', c.email)}
      ${fila('Localidad', c.localidad)}${fila('Provincia', c.provincia)}${fila('Código postal', c.codigo_postal)}
      ${fila('Días de colecta', c.dias_colecta)}${fila('Horario de corte', c.horario_corte)}
      ${fila('Estado', c.activo ? 'Activo' : 'Desactivado')}${fila('Última modificación', fFechaHora(c.actualizado_en))}</div>`,
    acciones: [{ texto: 'Cerrar', clase: 'btn-sec' },
      { texto: `${icon('edit')} Editar`, clase: 'btn-prim', accion: ({ cerrar }) => { cerrar(); formCliente(c, alEditar); return false; } }],
  });
}

export function formCliente(c, alGuardar) {
  const v = (k) => e((c && c[k]) || '');
  const zonaSel = c ? c.zona : '';
  return modal({
    titulo: c ? `Editar cliente · ${c.nombre}` : 'Nuevo cliente', ancho: '720px',
    cuerpo: `<form class="form" onsubmit="return false">
      <div class="form-grid">
        <label class="campo col-2"><span>Cliente (nombre comercial) *</span><input name="nombre" value="${v('nombre')}" maxlength="150" required></label>
        <label class="campo"><span>Chofer</span><input name="chofer" data-sug="padron" autocomplete="off" value="${v('chofer')}" placeholder="Ej.: pereira/bargados"></label>
        <label class="campo"><span>Zona / Localidad</span><select name="zona">${opcionesZona(zonaSel)}</select></label>
        <label class="campo col-2"><span>Domicilio *</span><input name="domicilio" value="${v('domicilio')}" required></label>
        <label class="campo"><span>Horario de retiro</span><input name="horario" value="${v('horario')}" placeholder="Ej.: 11/13 · 12:30 · 10.30/13.30"></label>
        <label class="campo"><span>Localidad</span><input name="localidad" value="${v('localidad')}"></label>
        <label class="campo col-2"><span>Observaciones para Operaciones</span><textarea name="observaciones" rows="2">${v('observaciones')}</textarea></label>
      </div>
      <details class="mas" ${c && (c.razon_social || c.cuit) ? '' : ''}><summary>Datos adicionales</summary>
      <div class="form-grid">
        <label class="campo col-2"><span>Razón social</span><input name="razon_social" value="${v('razon_social')}"></label>
        <label class="campo"><span>CUIT</span><input name="cuit" value="${v('cuit')}"></label>
        <label class="campo"><span>Teléfono</span><input name="telefono" value="${v('telefono')}"></label>
        <label class="campo"><span>Email</span><input name="email" type="email" value="${v('email')}"></label>
        <label class="campo"><span>Referencia (piso, depto, etc.)</span><input name="referencia" value="${v('referencia')}"></label>
        <label class="campo"><span>Provincia</span><input name="provincia" value="${v('provincia')}"></label>
        <label class="campo"><span>Código postal</span><input name="codigo_postal" value="${v('codigo_postal')}"></label>
        <label class="campo"><span>Días de colecta</span><input name="dias_colecta" value="${v('dias_colecta')}"></label>
        <label class="campo"><span>Horario de corte</span><input name="horario_corte" value="${v('horario_corte')}"></label>
      </div></details></form>`,
    acciones: [
      { texto: 'Cancelar', clase: 'btn-sec' },
      { texto: c ? 'Guardar cambios' : 'Crear cliente', clase: 'btn-prim', accion: async ({ cuerpo }) => {
        const d = datosForm(cuerpo);
        if (!d.nombre) throw new Error('El nombre del cliente es obligatorio.');
        if (!d.domicilio) throw new Error('El domicilio es obligatorio.');
        if (c) d.id = c.id;
        const r = await rpc('guardar_cliente', { p: d });
        toast(c ? 'Cliente actualizado.' : `Cliente "${r.nombre}" creado.`);
        if (alGuardar) await alGuardar(r);
        return r;
      } },
    ],
  });
}
