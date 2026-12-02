// Registro de actividad y respaldo de la información (sólo administrador)
import { rpc } from '../api.js';
import { e, $, icon, toast, paginador, fFechaHora, conCarga, descargar, hoyISO } from '../ui.js';
import { respaldoExcel } from '../exportar.js';

const LIMITE = 50;
const f = { entidad: '', offset: 0 };
const ENTIDADES = { '': 'Todo', colecta: 'Colectas', cliente: 'Clientes', chofer: 'Choferes', usuario: 'Usuarios', zona: 'Zonas', sistema: 'Sistema' };

function detalle(d) {
  if (!d) return '';
  const partes = [];
  for (const [k, v] of Object.entries(d)) {
    if (k === 'cambios' && v && typeof v === 'object') {
      for (const [campo, c] of Object.entries(v)) partes.push(`${campo}: ${c.antes ?? '—'} → ${c.despues ?? '—'}`);
    } else partes.push(`${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`);
  }
  return partes.join(' · ');
}

export async function render(cont, { vigente }) {
  cont.innerHTML = `
  <section class="card respaldo">
    <div><h3>${icon('shield')} Respaldo de la información</h3>
      <p class="muted chico">Descargá una copia completa (clientes, choferes, colectas con sus planillas, historial de estados, usuarios y actividad).
      Recomendado: una vez por semana, guardada en una carpeta compartida de la empresa.</p></div>
    <div class="botones-fecha"><button class="btn btn-prim" id="r-xlsx">${icon('sheet')} Respaldo en Excel</button>
      <button class="btn btn-sec" id="r-json">${icon('download')} Respaldo técnico (JSON)</button></div>
  </section>
  <section class="card">
    <div class="card-cab"><h3>${icon('activity')} Actividad de los usuarios</h3>
      <select id="a-ent">${Object.entries(ENTIDADES).map(([k, t]) => `<option value="${k}">${t}</option>`).join('')}</select></div>
    <div id="a-lista"></div>
  </section>`;
  $('#a-ent').value = f.entidad;
  $('#a-ent').addEventListener('change', (ev) => { f.entidad = ev.target.value; f.offset = 0; cargar(); });
  const respaldo = (tipo) => (ev) => conCarga(ev.currentTarget, async () => {
    const r = await rpc('respaldo_completo');
    if (tipo === 'xlsx') respaldoExcel(r);
    else descargar(new Blob([JSON.stringify(r, null, 1)], { type: 'application/json' }), `Respaldo_colectas_${hoyISO()}.json`);
    toast('Respaldo descargado.');
    cargar();
  }).catch((err) => toast(err.message, 'error'));
  $('#r-xlsx').addEventListener('click', respaldo('xlsx'));
  $('#r-json').addEventListener('click', respaldo('json'));
  const lista = $('#a-lista');
  async function cargar() {
    const r = await rpc('listar_auditoria', { p_limite: LIMITE, p_offset: f.offset, p_entidad: f.entidad || null });
    if (!vigente()) return;
    lista.innerHTML = r.filas.length ? `<div class="tabla-wrap"><table class="tabla">
      <thead><tr><th>Fecha</th><th>Usuario</th><th>Acción</th><th>Detalle</th></tr></thead>
      <tbody>${r.filas.map((a) => `<tr><td class="nowrap">${fFechaHora(a.fecha)}</td><td>${e(a.usuario_nombre || '')}</td>
        <td><b>${e(a.accion)}</b></td><td class="obs chico">${e(detalle(a.detalle))}</td></tr>`).join('')}</tbody></table></div>`
      : `<div class="vacio"><p>Sin actividad registrada.</p></div>`;
    lista.appendChild(paginador(r.total, LIMITE, f.offset, (o) => { f.offset = o; cargar(); }));
  }
  await cargar();
}
