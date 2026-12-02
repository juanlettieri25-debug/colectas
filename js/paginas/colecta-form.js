// Nueva colecta / Editar colecta (administrador)
import { rpc } from '../api.js';
import { app, datalistChoferes } from '../estado.js';
import { e, $, icon, toast, confirmar, hoyISO, sumarDias, fFecha, fFechaLarga, conCarga } from '../ui.js';
import { normalizar } from './importar.js';
import { formCliente } from './clientes.js';

export async function render(cont, { params, ruta, vigente, acciones }) {
  const edicion = ruta === 'editar';
  datalistChoferes();
  const [cli, colecta] = await Promise.all([
    rpc('listar_clientes', { p_estado: 'activos', p_limite: 5000, p_offset: 0 }),
    edicion ? rpc('obtener_colecta', { p_id: params[0] }) : null,
  ]);
  if (!vigente()) return;
  const clientes = cli.filas;
  const porId = new Map(clientes.map((c) => [c.id, c]));

  // Estado del formulario
  const st = {
    fecha: edicion ? colecta.fecha : hoyISO(),
    observaciones: edicion ? colecta.observaciones || '' : '',
    items: edicion
      ? colecta.items.map((i) => ({ item_id: i.id, cliente_id: i.cliente_id, cliente: i.cliente, domicilio: i.domicilio,
        zona: i.zona, chofer: i.chofer || '', chofer_original: i.chofer || '', horario: i.horario || '', observaciones: i.observaciones || '' }))
      : [],
    filtro: { buscar: '', zona: '', chofer: '' },
    guardado: false,
  };
  const enColecta = () => new Set(st.items.map((i) => i.cliente_id).filter(Boolean));

  if (edicion) {
    acciones.innerHTML = `<a class="btn btn-sec" href="#/colectas/${colecta.id}">${icon('chevL')} Volver al detalle</a>`;
  }

  cont.innerHTML = `
  ${edicion ? `<div class="aviso">${icon('info')}<span>Editando <b>${e(colecta.codigo)}</b>. Los clientes que ya estaban conservan el domicilio y la zona que tenían al confirmarse; los que agregues toman los datos actuales del cliente.</span></div>` : ''}
  <div class="colecta-grid">
    <section class="card selector">
      <div class="card-cab"><h3>${icon('store')} Agregar clientes</h3>
        <button class="btn btn-sec btn-chico" id="s-nuevo" title="Registrar un cliente que no está en la lista">${icon('plus')} Nuevo</button></div>
      <label class="campo-busq">${icon('search')}<input id="s-buscar" placeholder="Buscar cliente o domicilio"></label>
      <div class="fila-filtros">
        <select id="s-zona"><option value="">Todas las zonas</option>${app.zonas.map((z) => `<option>${e(z)}</option>`).join('')}<option value="__sin">Sin zona</option></select>
        <input id="s-chofer" data-sug="asignados" autocomplete="off" placeholder="Chofer">
      </div>
      <div class="sel-info"><span id="s-cuenta"></span><button class="btn btn-sec btn-chico" id="s-todos">${icon('plus')} Agregar todos</button></div>
      <div class="sel-lista" id="s-lista"></div>
    </section>

      <section class="card c-datos">
        <div class="form-grid datos-colecta">
          <label class="campo"><span>${icon('calendar')} Fecha de la colecta *</span>
            <input type="date" id="c-fecha" value="${st.fecha}" required>
            <small class="muted" id="c-fecha-txt">${e(fFechaLarga(st.fecha))}</small></label>
          <div class="campo"><span>&nbsp;</span><div class="botones-fecha">
            <button class="btn btn-sec btn-chico" data-dia="0">Hoy</button>
            <button class="btn btn-sec btn-chico" data-dia="1">Mañana</button></div></div>
          <label class="campo col-2"><span>Observaciones generales</span>
            <textarea id="c-obs" rows="2" placeholder="Información para el equipo (opcional)">${e(st.observaciones)}</textarea></label>
        </div>
      </section>

      <section class="card c-planilla">
        <div class="card-cab"><h3>Planilla de la colecta <span class="contador" id="p-cuenta">0</span></h3>
          <button class="btn btn-sec btn-chico" id="p-vaciar">${icon('trash')} Quitar todos</button></div>
        <div id="planilla"></div>
      </section>
  </div>
  <div class="barra-confirmar">
    <div id="resumen" class="muted"></div>
    <div class="barra-der">
      <a class="btn btn-sec" href="${edicion ? `#/colectas/${colecta.id}` : '#/panel'}">Cancelar</a>
      <button class="btn btn-prim" id="btn-confirmar">${icon('check')} ${edicion ? 'Guardar cambios' : 'Confirmar y guardar colecta'}</button>
    </div>
  </div>`;

  // ---------- Selector de clientes ----------
  const lista = $('#s-lista');
  function filtrados() {
    const b = normalizar(st.filtro.buscar), ch = normalizar(st.filtro.chofer);
    return clientes.filter((c) =>
      (!b || normalizar(c.nombre).includes(b) || normalizar(c.domicilio).includes(b) || normalizar(c.razon_social).includes(b)) &&
      (!st.filtro.zona || (st.filtro.zona === '__sin' ? !c.zona : c.zona === st.filtro.zona)) &&
      (!ch || normalizar(c.chofer).includes(ch)));
  }
  function pintarSelector() {
    const ya = enColecta();
    const fs = filtrados();
    const disponibles = fs.filter((c) => !ya.has(c.id));
    $('#s-cuenta').textContent = `${fs.length} cliente(s) · ${disponibles.length} sin agregar`;
    $('#s-todos').disabled = !disponibles.length || disponibles.length > 300;
    $('#s-todos').title = disponibles.length > 300 ? 'Filtrá un poco más para agregar todos juntos' : '';
    $('#s-todos').innerHTML = `${icon('plus')} Agregar todos${disponibles.length ? ` (${disponibles.length})` : ''}`;
    const max = 150;
    lista.innerHTML = fs.length ? fs.slice(0, max).map((c) => `
      <button class="sel-item ${ya.has(c.id) ? 'agregado' : ''}" data-id="${c.id}" ${ya.has(c.id) ? 'disabled' : ''}>
        <span class="sel-nombre">${e(c.nombre)} ${c.zona ? `<span class="chip">${e(c.zona)}</span>` : ''}</span>
        <small>${e(c.domicilio || '')}</small>
        <small class="muted">${c.chofer ? `${icon('truck')} ${e(c.chofer)}` : '<span class="falta">Sin chofer</span>'}${c.horario ? ` · ${icon('clock')} ${e(c.horario)}` : ''}</small>
        <span class="sel-acc">${ya.has(c.id) ? icon('check') : icon('plus')}</span>
      </button>`).join('') + (fs.length > max ? `<p class="muted chico centro">Mostrando ${max} de ${fs.length}. Usá el buscador para encontrar el resto.</p>` : '')
      : `<p class="muted centro">${clientes.length ? 'No hay clientes con ese filtro.' : 'No hay clientes activos cargados.'}</p>`;
  }
  const agregar = (c) => {
    st.items.push({ cliente_id: c.id, cliente: c.nombre, domicilio: c.domicilio, zona: c.zona, chofer: c.chofer || '',
      chofer_original: c.chofer || '', horario: c.horario || '', observaciones: c.observaciones || '', nuevo: true });
  };
  lista.addEventListener('click', (ev) => {
    const b = ev.target.closest('.sel-item');
    if (!b || b.disabled) return;
    agregar(porId.get(Number(b.dataset.id)));
    pintar();
  });
  $('#s-todos').addEventListener('click', async () => {
    const ya = enColecta();
    const nuevos = filtrados().filter((c) => !ya.has(c.id));
    if (nuevos.length > 15 && !(await confirmar('Agregar varios clientes',
      `¿Agregar los <b>${nuevos.length}</b> clientes que se muestran en la lista a la colecta?`, { textoSi: 'Agregar' }))) return;
    nuevos.forEach(agregar);
    pintar();
  });
  $('#s-nuevo').addEventListener('click', () => formCliente(null, async (c) => {
    clientes.push(c); porId.set(c.id, c); agregar(c); pintar();
  }));
  $('#s-buscar').addEventListener('input', (ev) => { st.filtro.buscar = ev.target.value; pintarSelector(); });
  $('#s-zona').addEventListener('change', (ev) => { st.filtro.zona = ev.target.value; pintarSelector(); });
  $('#s-chofer').addEventListener('input', (ev) => { st.filtro.chofer = ev.target.value; pintarSelector(); });

  // ---------- Planilla ----------
  const planilla = $('#planilla');
  function pintarPlanilla() {
    $('#p-cuenta').textContent = st.items.length;
    $('#p-vaciar').style.display = st.items.length ? '' : 'none';
    if (!st.items.length) {
      planilla.innerHTML = `<div class="vacio">${icon('store')}<p>Elegí los clientes a visitar desde la lista <span class="solo-ancho">de la izquierda</span><span class="solo-angosto">de arriba</span>.<br>
        El domicilio, la zona, el chofer y el horario se completan solos.</p></div>`;
      return;
    }
    planilla.innerHTML = `<div class="tabla-wrap"><table class="tabla tabla-edit">
      <thead><tr><th>#</th><th>Cliente</th><th>Chofer</th><th>Domicilio</th><th>Zona</th><th>Horario</th><th>Observaciones</th><th class="acc"></th></tr></thead>
      <tbody>${st.items.map((it, i) => `<tr data-i="${i}">
        <td class="num">${i + 1}</td>
        <td><b>${e(it.cliente)}</b>${it.nuevo && edicion ? ' <span class="badge st-prog">Nuevo</span>' : ''}</td>
        <td><input data-campo="chofer" data-sug="padron" autocomplete="off" value="${e(it.chofer)}" class="${it.chofer !== it.chofer_original ? 'modificado' : ''}" placeholder="Sin chofer"
          title="${it.chofer !== it.chofer_original ? 'Cambiado sólo para esta colecta. Asignado al cliente: ' + e(it.chofer_original || 'ninguno') : ''}"></td>
        <td class="dom">${e(it.domicilio || '')}</td>
        <td>${it.zona ? `<span class="chip">${e(it.zona)}</span>` : '—'}</td>
        <td><input data-campo="horario" value="${e(it.horario)}" class="corto"></td>
        <td><input data-campo="observaciones" value="${e(it.observaciones)}"></td>
        <td class="acc nowrap"><div class="acc-fila">
          <div class="mover"><button class="btn-mini" data-mov="-1" title="Subir" ${i === 0 ? 'disabled' : ''}>${icon('up')}</button>
          <button class="btn-mini" data-mov="1" title="Bajar" ${i === st.items.length - 1 ? 'disabled' : ''}>${icon('down')}</button></div>
          <button class="btn-icono peligro" data-quitar title="Quitar de la colecta">${icon('x')}</button></div></td>
      </tr>`).join('')}</tbody></table></div>`;
  }
  planilla.addEventListener('input', (ev) => {
    const inp = ev.target.closest('[data-campo]');
    if (!inp) return;
    const it = st.items[Number(inp.closest('tr').dataset.i)];
    it[inp.dataset.campo] = inp.value;
    if (inp.dataset.campo === 'chofer') {
      inp.classList.toggle('modificado', inp.value !== it.chofer_original);
      pintarResumen();
    }
  });
  planilla.addEventListener('click', (ev) => {
    const tr = ev.target.closest('tr[data-i]');
    if (!tr) return;
    const i = Number(tr.dataset.i);
    const mov = ev.target.closest('[data-mov]');
    if (mov) {
      const j = i + Number(mov.dataset.mov);
      [st.items[i], st.items[j]] = [st.items[j], st.items[i]];
      pintar();
    }
    if (ev.target.closest('[data-quitar]')) { st.items.splice(i, 1); pintar(); }
  });
  $('#p-vaciar').addEventListener('click', async () => {
    if (await confirmar('Quitar todos', '¿Quitar todos los clientes de la planilla?', { textoSi: 'Quitar todos', peligro: true })) {
      st.items = []; pintar();
    }
  });

  function pintarResumen() {
    const ch = new Set(st.items.map((i) => i.chofer.trim().toLowerCase()).filter(Boolean));
    const sin = st.items.filter((i) => !i.chofer.trim()).length;
    $('#resumen').innerHTML = st.items.length
      ? `<b>${st.items.length}</b> cliente(s) · <b>${ch.size}</b> chofer(es)${sin ? ` · <span class="falta">${sin} sin chofer</span>` : ''} · ${e(fFecha(st.fecha))}`
      : 'Agregá clientes para armar la colecta.';
    $('#btn-confirmar').disabled = !st.items.length;
  }
  function pintar() { pintarSelector(); pintarPlanilla(); pintarResumen(); }

  // ---------- Fecha y observaciones ----------
  const inpFecha = $('#c-fecha');
  const setFecha = (v) => { st.fecha = v; inpFecha.value = v; $('#c-fecha-txt').textContent = fFechaLarga(v); pintarResumen(); };
  inpFecha.addEventListener('change', () => setFecha(inpFecha.value));
  cont.querySelectorAll('[data-dia]').forEach((b) => b.addEventListener('click', () => setFecha(sumarDias(hoyISO(), Number(b.dataset.dia)))));
  $('#c-obs').addEventListener('input', (ev) => { st.observaciones = ev.target.value; });

  // ---------- Confirmar ----------
  $('#btn-confirmar').addEventListener('click', async (ev) => {
    const btn = ev.currentTarget;
    if (!st.fecha) { toast('Elegí la fecha de la colecta.', 'error'); inpFecha.focus(); return; }
    if (!st.items.length) { toast('Agregá al menos un cliente.', 'error'); return; }
    const sin = st.items.filter((i) => !i.chofer.trim()).length;
    const pasada = st.fecha < hoyISO();
    const ok = await confirmar(edicion ? 'Guardar cambios' : 'Confirmar colecta',
      `<b>${e(fFechaLarga(st.fecha))}</b> · ${st.items.length} cliente(s).
       ${sin ? `<br><span class="falta">Atención: ${sin} cliente(s) sin chofer asignado.</span>` : ''}
       ${pasada ? '<br><span class="falta">Atención: la fecha elegida ya pasó.</span>' : ''}
       <br><br>${edicion ? 'Los cambios quedan registrados en el historial de la colecta.' : 'Al confirmar se guarda una copia de los datos de cada cliente y se genera el número de colecta.'}`,
      { textoSi: edicion ? 'Guardar' : 'Confirmar y guardar' });
    if (!ok) return;
    const items = st.items.map((i) => ({
      ...(i.item_id ? { item_id: i.item_id } : {}), cliente_id: i.cliente_id,
      chofer: i.chofer.trim(), horario: i.horario.trim(), observaciones: i.observaciones.trim(),
    }));
    await conCarga(btn, async () => {
      if (edicion) {
        await rpc('editar_colecta', { p_id: colecta.id, p_fecha: st.fecha, p_observaciones: st.observaciones, p_items: items });
        st.guardado = true;
        toast('Colecta actualizada.');
        location.hash = `#/colectas/${colecta.id}`;
      } else {
        const r = await rpc('crear_colecta', { p_fecha: st.fecha, p_observaciones: st.observaciones, p_items: items });
        st.guardado = true;
        toast(`Colecta ${r.codigo} creada correctamente.`);
        location.hash = `#/colectas/${r.id}?nueva=1`;
      }
    }).catch((err) => toast(err.message, 'error'));
  });

  // Aviso si se cierra la pestaña con una colecta sin guardar
  const antesDeSalir = (ev) => {
    if (!st.guardado && st.items.length && !edicion) { ev.preventDefault(); ev.returnValue = ''; }
  };
  window.addEventListener('beforeunload', antesDeSalir);
  window.addEventListener('hashchange', () => window.removeEventListener('beforeunload', antesDeSalir), { once: true });

  pintar();
}
