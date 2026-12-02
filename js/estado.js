// Estado compartido de la aplicación (usuario actual y catálogos) y
// desplegable de choferes que se abre al tocar el campo.
import { rpc } from './api.js';
import { e, icon, modal, toast, datosForm } from './ui.js';

export const app = {
  perfil: null,
  zonas: [],
  sugerencias: [], // padrón + nombres ya usados en clientes
  asignados: [],   // [{chofer, clientes}] choferes con clientes asignados
};

export const esAdmin = () => app.perfil && app.perfil.rol === 'admin';

export async function cargarCatalogos() {
  const [zonas, sug, asig] = await Promise.all([rpc('listar_zonas'), rpc('sugerencias_choferes'), rpc('choferes_asignados')]);
  app.zonas = zonas || [];
  app.sugerencias = sug || [];
  app.asignados = asig || [];
}

// Compatibilidad: las pantallas lo llaman al abrir; el desplegable ya no usa <datalist>.
export function datalistChoferes() { return ''; }

export const opcionesZona = (sel = '', { vacio = 'Sin zona' } = {}) =>
  `<option value="">${vacio}</option>` +
  app.zonas.map((z) => `<option value="${e(z)}" ${z === sel ? 'selected' : ''}>${e(z)}</option>`).join('');

const norm = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

// ---------------------------------------------------------------------
//  Desplegable de choferes
//  <input data-sug="padron">    -> todos los choferes (permite agregar uno nuevo)
//  <input data-sug="asignados"> -> sólo choferes con clientes asignados (filtros)
// ---------------------------------------------------------------------
let panel = null, actual = null, marcado = -1, opciones = [];

function cerrar() {
  if (panel) panel.remove();
  panel = null; actual = null; marcado = -1; opciones = [];
}

function elegir(valor) {
  const inp = actual;
  cerrar();
  if (!inp) return;
  inp.value = valor;
  inp.dispatchEvent(new Event('input', { bubbles: true }));
  inp.dispatchEvent(new Event('change', { bubbles: true }));
}

function armar(inp) {
  const tipo = inp.dataset.sug;
  const q = norm(inp.value);
  let items;
  if (tipo === 'asignados') {
    items = app.asignados.filter((a) => !q || norm(a.chofer).includes(q))
      .map((a) => ({ valor: a.chofer, txt: a.chofer, det: `${a.clientes} cliente(s)` }));
  } else {
    items = app.sugerencias.filter((n) => !q || norm(n).includes(q)).map((n) => ({ valor: n, txt: n }));
  }
  const total = items.length;
  items = items.slice(0, 80);
  if (tipo === 'padron' && q && !app.sugerencias.some((n) => norm(n) === q)) {
    items.push({ nuevo: true, valor: inp.value.trim(), txt: `Agregar "${inp.value.trim()}" como chofer nuevo` });
  }
  opciones = items;
  let html = '';
  if (tipo === 'asignados' && !app.asignados.length) {
    html = `<div class="sug-vacio">Todavía ningún cliente tiene chofer asignado.<br>Asignalo con el lápiz ${icon('edit')} en cada cliente o importando la planilla de Operaciones.</div>`;
  } else if (!items.length) {
    html = `<div class="sug-vacio">No hay choferes que coincidan.</div>`;
  } else {
    html = `<div class="sug-cab">${tipo === 'asignados' ? 'Choferes con clientes asignados' : 'Choferes'} · ${total}${total > 80 ? ' (escribí para filtrar)' : ''}</div>` +
      items.map((it, i) => `<button type="button" class="sug-item ${it.nuevo ? 'sug-nuevo' : ''} ${i === marcado ? 'marcado' : ''}" data-i="${i}">
        ${it.nuevo ? icon('plus') : ''}<span>${e(it.txt)}</span>${it.det ? `<small>${e(it.det)}</small>` : ''}</button>`).join('');
  }
  panel.innerHTML = html;
}

function ubicar() {
  if (!panel || !actual) return;
  const r = actual.getBoundingClientRect();
  const alto = Math.min(320, window.innerHeight - r.bottom - 12);
  panel.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - Math.max(r.width, 260) - 8))}px`;
  panel.style.width = `${Math.max(r.width, 260)}px`;
  if (alto < 160 && r.top > 200) { panel.style.top = ''; panel.style.bottom = `${window.innerHeight - r.top + 4}px`; panel.style.maxHeight = `${Math.min(320, r.top - 12)}px`; }
  else { panel.style.bottom = ''; panel.style.top = `${r.bottom + 4}px`; panel.style.maxHeight = `${Math.max(alto, 160)}px`; }
}

function abrir(inp) {
  if (actual !== inp) cerrar();
  actual = inp;
  if (!panel) {
    panel = document.createElement('div');
    panel.className = 'sug-panel';
    panel.setAttribute('role', 'listbox');
    panel.addEventListener('mousedown', (ev) => ev.preventDefault());
    panel.addEventListener('click', (ev) => {
      const b = ev.target.closest('.sug-item');
      if (!b) return;
      const it = opciones[Number(b.dataset.i)];
      if (it.nuevo) { const inp2 = actual; cerrar(); nuevoChofer(it.valor, inp2); } else elegir(it.valor);
    });
    document.body.appendChild(panel);
  }
  armar(inp);
  ubicar();
}

export function nuevoChofer(nombre = '', inputDestino = null) {
  return modal({
    titulo: 'Agregar chofer', ancho: '520px',
    cuerpo: `<form class="form" onsubmit="return false"><div class="form-grid">
      <label class="campo col-2"><span>Nombre y apellido (o como lo llama Operaciones) *</span><input name="nombre" value="${e(nombre)}"></label>
      <label class="campo"><span>Teléfono</span><input name="telefono"></label>
      <label class="campo"><span>Vehículo (patente)</span><input name="vehiculo"></label>
      <label class="campo"><span>Prestador</span><input name="prestador"></label>
      <label class="campo"><span>Modalidad</span><input name="modalidad" placeholder="Ej.: Entregar Contratado"></label>
    </div></form>`,
    acciones: [
      { texto: 'Cancelar', clase: 'btn-sec' },
      { texto: 'Agregar chofer', clase: 'btn-prim', accion: async ({ cuerpo }) => {
        const d = datosForm(cuerpo);
        if (!d.nombre) throw new Error('Escribí el nombre del chofer.');
        const r = await rpc('guardar_chofer', { p: d });
        await cargarCatalogos();
        toast(`Chofer "${r.nombre}" agregado al padrón.`);
        if (inputDestino && document.body.contains(inputDestino)) {
          inputDestino.value = r.nombre;
          inputDestino.dispatchEvent(new Event('input', { bubbles: true }));
          inputDestino.dispatchEvent(new Event('change', { bubbles: true }));
        }
        return r;
      } },
    ],
  });
}

export function instalarSugerencias() {
  const es = (t) => t instanceof HTMLInputElement && t.dataset.sug;
  document.addEventListener('focusin', (ev) => { if (es(ev.target)) { marcado = -1; abrir(ev.target); } });
  document.addEventListener('click', (ev) => { if (es(ev.target) && actual !== ev.target) abrir(ev.target); });
  document.addEventListener('input', (ev) => { if (es(ev.target) && ev.isTrusted) { marcado = -1; abrir(ev.target); } });
  document.addEventListener('focusout', (ev) => { if (ev.target === actual) setTimeout(() => { if (document.activeElement !== actual) cerrar(); }, 120); });
  document.addEventListener('keydown', (ev) => {
    if (!panel || ev.target !== actual) return;
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      ev.preventDefault();
      if (!opciones.length) return;
      marcado = (marcado + (ev.key === 'ArrowDown' ? 1 : -1) + opciones.length) % opciones.length;
      armar(actual);
      const m = panel.querySelector('.marcado');
      if (m) m.scrollIntoView({ block: 'nearest' });
    } else if (ev.key === 'Enter' && marcado >= 0) {
      ev.preventDefault();
      const it = opciones[marcado];
      if (it.nuevo) { const inp = actual; cerrar(); nuevoChofer(it.valor, inp); } else elegir(it.valor);
    } else if (ev.key === 'Escape') { ev.stopPropagation(); cerrar(); }
  }, true);
  window.addEventListener('resize', ubicar);
  document.addEventListener('scroll', (ev) => { if (panel && !panel.contains(ev.target)) ubicar(); }, true);
  window.addEventListener('hashchange', cerrar);
}
