// Padrón de choferes
import { rpc } from '../api.js';
import { esAdmin, cargarCatalogos, nuevoChofer } from '../estado.js';
import { e, $, icon, toast, modal, confirmar, debounce, paginador, datosForm } from '../ui.js';
import { leerPlanilla } from '../xlsx.js';
import { normalizar } from './importar.js';

const filtros = { buscar: '', estado: 'activos', offset: 0 };
const LIMITE = 50;

export async function render(cont, { vigente, acciones }) {
  acciones.innerHTML = `${esAdmin() ? `<button class="btn btn-sec" id="btn-imp">${icon('upload')}<span class="oc-movil"> Importar Excel de Entregar</span></button>` : ''}
    <button class="btn btn-prim" id="btn-nuevo">${icon('plus')} Nuevo chofer</button>`;
  $('#btn-nuevo', acciones).addEventListener('click', () => nuevoChofer('').then((r) => { if (r) cargar(); }));
  if (esAdmin()) $('#btn-imp', acciones).addEventListener('click', () => importarChoferes(cargar));
  cont.innerHTML = `
  <section class="card">
    <p class="muted chico ayuda">Padrón de choferes para autocompletar el campo <b>Chofer</b> en clientes y colectas.
      Si un chofer no aparece, agregalo con <b>Nuevo chofer</b> o escribiéndolo directamente en el campo Chofer de un cliente o de una colecta.</p>
    <div class="filtros">
      <label class="campo-busq">${icon('search')}<input id="f-buscar" placeholder="Buscar por nombre, usuario, prestador o patente" value="${e(filtros.buscar)}"></label>
      <select id="f-estado"><option value="activos">Activos</option><option value="inactivos">Desactivados</option><option value="todos">Todos</option></select>
    </div>
    <div id="lista"></div>
  </section>`;
  $('#f-estado').value = filtros.estado;
  $('#f-buscar').addEventListener('input', debounce((ev) => { filtros.buscar = ev.target.value.trim(); filtros.offset = 0; cargar(); }));
  $('#f-estado').addEventListener('change', (ev) => { filtros.estado = ev.target.value; filtros.offset = 0; cargar(); });
  const lista = $('#lista');

  async function cargar() {
    lista.innerHTML = '<div class="cargando-pag"><div class="spinner"></div></div>';
    const r = await rpc('listar_choferes', { p_buscar: filtros.buscar || null, p_estado: filtros.estado, p_limite: LIMITE, p_offset: filtros.offset });
    if (!vigente()) return;
    if (!r.filas.length) { lista.innerHTML = `<div class="vacio">${icon('truck')}<p>No hay choferes que coincidan.</p></div>`; return; }
    lista.innerHTML = `<div class="tabla-wrap"><table class="tabla">
      <thead><tr><th>Nombre</th><th>Usuario</th><th>Teléfono</th><th>Modalidad</th><th>Prestador</th><th>Vehículo</th><th class="acc"></th></tr></thead>
      <tbody>${r.filas.map((c) => `<tr class="${c.activo ? '' : 'inactivo'}" data-id="${c.id}">
        <td><b>${e(c.nombre)}</b>${c.activo ? '' : ' <span class="badge st-canc">Desactivado</span>'}</td>
        <td>${e(c.usuario || '')}</td><td>${e(c.telefono || '')}</td><td>${e(c.modalidad || '')}</td>
        <td>${e(c.prestador || '')}</td><td>${c.vehiculo ? `<span class="chip">${e(c.vehiculo)}</span>` : ''}</td>
        <td class="acc"><button class="btn-icono" data-acc="editar" title="Editar">${icon('edit')}</button>
          ${esAdmin() ? `<button class="btn-icono" data-acc="activo" title="${c.activo ? 'Desactivar' : 'Reactivar'}">${icon(c.activo ? 'power' : 'refresh')}</button>` : ''}</td>
      </tr>`).join('')}</tbody></table></div>`;
    lista.appendChild(paginador(r.total, LIMITE, filtros.offset, (o) => { filtros.offset = o; cargar(); }));
    const porId = Object.fromEntries(r.filas.map((c) => [c.id, c]));
    lista.querySelector('tbody').addEventListener('click', async (ev) => {
      const b = ev.target.closest('[data-acc]');
      if (!b) return;
      const c = porId[b.closest('tr').dataset.id];
      if (b.dataset.acc === 'editar') formChofer(c, cargar);
      if (b.dataset.acc === 'activo') {
        if (!(await confirmar(c.activo ? 'Desactivar chofer' : 'Reactivar chofer',
          `${c.activo ? 'Desactivar' : 'Reactivar'} a <b>${e(c.nombre)}</b>. No modifica clientes ni colectas existentes.`,
          { textoSi: c.activo ? 'Desactivar' : 'Reactivar', peligro: c.activo }))) return;
        await rpc('cambiar_activo_chofer', { p_id: c.id, p_activo: !c.activo });
        await cargarCatalogos();
        toast('Chofer actualizado.');
        cargar();
      }
    });
  }
  await cargar();
}

function formChofer(c, alGuardar) {
  const v = (k) => e((c && c[k]) || '');
  modal({
    titulo: c ? 'Editar chofer' : 'Nuevo chofer', ancho: '620px',
    cuerpo: `<form class="form" onsubmit="return false"><div class="form-grid">
      <label class="campo col-2"><span>Nombre y apellido *</span><input name="nombre" value="${v('nombre')}"></label>
      <label class="campo"><span>Usuario</span><input name="usuario" value="${v('usuario')}"></label>
      <label class="campo"><span>Teléfono</span><input name="telefono" value="${v('telefono')}"></label>
      <label class="campo"><span>CUIL</span><input name="cuil" value="${v('cuil')}"></label>
      <label class="campo"><span>Modalidad</span><input name="modalidad" value="${v('modalidad')}"></label>
      <label class="campo"><span>Prestador</span><input name="prestador" value="${v('prestador')}"></label>
      <label class="campo"><span>Vehículo (patente)</span><input name="vehiculo" value="${v('vehiculo')}"></label>
    </div></form>`,
    acciones: [
      { texto: 'Cancelar', clase: 'btn-sec' },
      { texto: 'Guardar', clase: 'btn-prim', accion: async ({ cuerpo }) => {
        const d = datosForm(cuerpo);
        if (c) d.id = c.id;
        await rpc('guardar_chofer', { p: d });
        await cargarCatalogos();
        toast('Chofer guardado.');
        await alGuardar();
      } },
    ],
  });
}

const MAPA_CHOFER = {
  id_externo: ['id'], usuario: ['username', 'usuario'], nombre: ['nombre', 'nombreyapellido', 'chofer'],
  cuil: ['cuil', 'cuit'], telefono: ['telefono', 'celular'], modalidad: ['modalidadcontratacion', 'modalidad'],
  prestador: ['prestador'], vehiculo: ['vehiculo', 'patente'], circulacion: ['circulacion'],
};

function importarChoferes(alTerminar) {
  let filas = [];
  modal({
    titulo: 'Importar choferes desde Excel', ancho: '620px',
    cuerpo: `<p>Subí el Excel de choferes exportado de Entregar (columnas ID, Username, Nombre, CUIL, Teléfono, Modalidad, Prestador, Vehículo, Circulación).
      Los choferes que ya existen (mismo ID) se actualizan; no se borra nadie.</p>
      <label class="zona-archivo">${icon('upload')}<span>Elegir archivo .xlsx o .csv</span><input type="file" accept=".xlsx,.csv" hidden></label>
      <label class="check"><input type="checkbox" id="solo-hab" checked> Importar sólo choferes con circulación <b>Habilitado</b></label>
      <div id="imp-res" class="muted"></div>`,
    alAbrir: ({ cuerpo }) => {
      const res = $('#imp-res', cuerpo);
      const contar = () => {
        const solo = $('#solo-hab', cuerpo).checked;
        const n = filas.filter((f) => !solo || !f.circulacion || normalizar(f.circulacion) === 'habilitado').length;
        res.innerHTML = filas.length ? `Se encontraron <b>${filas.length}</b> choferes en el archivo; se van a importar <b>${n}</b>.` : '';
      };
      $('#solo-hab', cuerpo).addEventListener('change', contar);
      $('input[type=file]', cuerpo).addEventListener('change', async (ev) => {
        const f = ev.target.files[0];
        if (!f) return;
        res.textContent = 'Leyendo archivo…';
        try {
          const hoja = (await leerPlanilla(f))[0];
          let iEnc = hoja.filas.findIndex((r) => r.some((c) => normalizar(c) === 'nombre'));
          if (iEnc < 0) throw new Error('No se encontró la columna "Nombre" en el archivo.');
          const enc = hoja.filas[iEnc].map(normalizar);
          const idx = {};
          for (const [k, alias] of Object.entries(MAPA_CHOFER)) idx[k] = enc.findIndex((h) => alias.includes(h));
          filas = hoja.filas.slice(iEnc + 1).map((r) => {
            const o = {};
            for (const k of Object.keys(MAPA_CHOFER)) o[k] = idx[k] >= 0 ? (r[idx[k]] || '').trim() : '';
            if (o.prestador === '-') o.prestador = '';
            return o;
          }).filter((o) => o.nombre);
          $('.zona-archivo span', cuerpo).textContent = f.name;
          contar();
        } catch (err) { filas = []; res.innerHTML = `<span class="txt-error">${e(err.message)}</span>`; }
      });
    },
    acciones: [
      { texto: 'Cancelar', clase: 'btn-sec' },
      { texto: 'Importar', clase: 'btn-prim', accion: async ({ cuerpo }) => {
        const solo = $('#solo-hab', cuerpo).checked;
        const sel = filas.filter((f) => !solo || !f.circulacion || normalizar(f.circulacion) === 'habilitado');
        if (!sel.length) throw new Error('Elegí un archivo con choferes para importar.');
        const r = await rpc('importar_choferes', { p_filas: sel.map(({ circulacion, ...x }) => x) });
        await cargarCatalogos();
        toast(`Importación lista: ${r.creados} nuevos, ${r.actualizados} actualizados.`);
        await alTerminar();
      } },
    ],
  });
}
