// =====================================================================
//  Utilidades de interfaz: escapado, formatos, avisos, ventanas, íconos
// =====================================================================

export const e = (v) => String(v ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export const ESTADOS = {
  programada: { txt: 'Programada', clase: 'st-prog' },
  en_proceso: { txt: 'En proceso', clase: 'st-proc' },
  realizada: { txt: 'Realizada', clase: 'st-ok' },
  cancelada: { txt: 'Cancelada', clase: 'st-canc' },
};
export const estadoTxt = (s) => (ESTADOS[s] || { txt: s }).txt;
export const badge = (s) => `<span class="badge ${(ESTADOS[s] || {}).clase || ''}">${e(estadoTxt(s))}</span>`;

const TZ = 'America/Argentina/Buenos_Aires';

export function hoyISO() {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(new Date());
  const g = (t) => p.find((x) => x.type === t).value;
  return `${g('year')}-${g('month')}-${g('day')}`;
}

export function sumarDias(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const f = new Date(Date.UTC(y, m - 1, d + n));
  return f.toISOString().slice(0, 10);
}

export function fFecha(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
}

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
export function fFechaLarga(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
  if (!m) return '';
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return `${DIAS[d.getUTCDay()]} ${m[3]}/${m[2]}/${m[1]}`;
}

export function fFechaHora(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  if (isNaN(d)) return '';
  return new Intl.DateTimeFormat('es-AR', {
    timeZone: TZ, day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(d).replace(',', '');
}

export const fNum = (n) => new Intl.NumberFormat('es-AR').format(n || 0);

export function debounce(fn, ms = 300) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

// Descarga un archivo generado. Dentro de claude.ai usa el permiso de descargas
// de la página; en cualquier otro sitio (GitHub Pages) descarga directo.
let descargasClaude;
export async function descargar(blob, nombre) {
  if (descargasClaude === undefined) {
    descargasClaude = null;
    try {
      if (window.claude && typeof window.claude.use === 'function') descargasClaude = await window.claude.use('downloads');
    } catch { descargasClaude = null; }
  }
  if (descargasClaude) {
    try { await descargasClaude.save({ filename: nombre, data: blob }); } catch (err) {
      if (!err || err.code !== 'declined') toast('No se pudo descargar el archivo en esta vista. Probá abrir el sistema en el navegador.', 'error');
    }
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = nombre; a.style.display = 'none';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

// ---------- Avisos ----------
export function toast(msg, tipo = 'ok') {
  let cont = $('#toasts');
  if (!cont) { cont = document.createElement('div'); cont.id = 'toasts'; document.body.appendChild(cont); }
  const t = document.createElement('div');
  t.className = `toast toast-${tipo}`;
  t.setAttribute('role', tipo === 'error' ? 'alert' : 'status');
  t.innerHTML = `${icon(tipo === 'error' ? 'alert' : tipo === 'info' ? 'info' : 'check')}<span>${e(msg)}</span>`;
  cont.appendChild(t);
  setTimeout(() => t.classList.add('out'), tipo === 'error' ? 6500 : 3500);
  setTimeout(() => t.remove(), tipo === 'error' ? 7000 : 4000);
}

// ---------- Ventanas (modales) ----------
export function modal({ titulo, cuerpo, ancho = '560px', acciones = [], alAbrir }) {
  return new Promise((resolve) => {
    const fondo = document.createElement('div');
    fondo.className = 'modal-fondo';
    fondo.innerHTML = `<div class="modal" role="dialog" aria-modal="true" style="max-width:${ancho}">
      <div class="modal-cab"><h3>${e(titulo)}</h3><button class="btn-icono" data-cerrar aria-label="Cerrar">${icon('x')}</button></div>
      <div class="modal-cuerpo"></div>
      <div class="modal-pie"></div></div>`;
    const cuerpoEl = $('.modal-cuerpo', fondo);
    if (typeof cuerpo === 'string') cuerpoEl.innerHTML = cuerpo; else if (cuerpo) cuerpoEl.appendChild(cuerpo);
    const pie = $('.modal-pie', fondo);
    let cerrado = false;
    const cerrar = (val) => {
      if (cerrado) return;
      cerrado = true;
      document.removeEventListener('keydown', onKey);
      fondo.remove();
      resolve(val);
    };
    const ctx = { fondo, cuerpo: cuerpoEl, cerrar };
    acciones.forEach((a) => {
      const b = document.createElement('button');
      b.className = `btn ${a.clase || ''}`;
      b.type = 'button';
      b.innerHTML = a.texto;
      b.addEventListener('click', async () => {
        if (!a.accion) return cerrar(a.valor);
        b.disabled = true;
        try {
          const r = await a.accion(ctx);
          if (r !== false) cerrar(r === undefined ? true : r);
        } catch (err) {
          mostrarError(cuerpoEl, err.message);
        } finally { b.disabled = false; }
      });
      pie.appendChild(b);
    });
    if (!acciones.length) pie.remove();
    $('[data-cerrar]', fondo).addEventListener('click', () => cerrar(null));
    fondo.addEventListener('mousedown', (ev) => { if (ev.target === fondo) cerrar(null); });
    const onKey = (ev) => { if (ev.key === 'Escape') cerrar(null); };
    document.addEventListener('keydown', onKey);
    document.body.appendChild(fondo);
    if (alAbrir) alAbrir(ctx);
    const foco = $('input:not([type=hidden]):not([disabled]),select,textarea', cuerpoEl);
    if (foco) setTimeout(() => foco.focus(), 30);
  });
}

export function mostrarError(cont, msg) {
  let el = $('.form-error', cont);
  if (!el) { el = document.createElement('div'); el.className = 'form-error'; cont.prepend(el); }
  el.textContent = msg;
  el.scrollIntoView({ block: 'nearest' });
}

export function confirmar(titulo, mensaje, { textoSi = 'Confirmar', peligro = false } = {}) {
  return modal({
    titulo, ancho: '460px', cuerpo: `<p class="confirm-txt">${mensaje}</p>`,
    acciones: [
      { texto: 'Cancelar', clase: 'btn-sec', valor: false },
      { texto: textoSi, clase: peligro ? 'btn-peligro' : 'btn-prim', valor: true },
    ],
  }).then((v) => v === true);
}

export async function conCarga(btn, fn) {
  const html = btn.innerHTML;
  btn.disabled = true;
  btn.classList.add('cargando');
  try { return await fn(); } finally { btn.disabled = false; btn.classList.remove('cargando'); btn.innerHTML = html; }
}

export function paginador(total, limite, offset, onCambio) {
  const div = document.createElement('div');
  div.className = 'paginador';
  if (total <= limite) {
    div.innerHTML = `<span>${fNum(total)} resultado${total === 1 ? '' : 's'}</span>`;
    return div;
  }
  const desde = offset + 1, hasta = Math.min(offset + limite, total);
  div.innerHTML = `<span>${fNum(desde)}–${fNum(hasta)} de ${fNum(total)}</span>
    <button class="btn btn-sec btn-chico" data-p="-1" ${offset === 0 ? 'disabled' : ''}>${icon('chevL')} Anterior</button>
    <button class="btn btn-sec btn-chico" data-p="1" ${hasta >= total ? 'disabled' : ''}>Siguiente ${icon('chevR')}</button>`;
  div.addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-p]');
    if (b) onCambio(Math.max(0, offset + Number(b.dataset.p) * limite));
  });
  return div;
}

// Lee los campos [name] de un formulario como objeto
export function datosForm(form) {
  const o = {};
  $$('[name]', form).forEach((el) => { o[el.name] = el.type === 'checkbox' ? el.checked : el.value.trim(); });
  return o;
}

// ---------- Íconos (SVG en línea, trazo) ----------
const P = {
  panel: '<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  truck: '<path d="M1 3h15v13H1z"/><path d="M16 8h4l3 3v5h-7z"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/>',
  hist: '<path d="M3 3v5h5"/><path d="M3.05 13A9 9 0 1 0 6 5.3L3 8"/><path d="M12 7v5l4 2"/>',
  users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  store: '<path d="M3 9l1.5-5h15L21 9"/><path d="M4 9v11h16V9"/><path d="M3 9h18"/><path d="M9 20v-6h6v6"/>',
  wheel: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="3"/><path d="M12 2v7M12 15v7M2 12h7M15 12h7"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M17 8l-5-5-5 5"/><path d="M12 3v12"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5"/><path d="M12 15V3"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
  x: '<path d="M18 6L6 18M6 6l12 12"/>',
  check: '<path d="M20 6L9 17l-5-5"/>',
  alert: '<circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  trash: '<path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/>',
  eye: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>',
  sheet: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M8 13h8M8 17h8M12 11v8"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  chevL: '<path d="M15 18l-6-6 6-6"/>',
  chevR: '<path d="M9 18l6-6-6-6"/>',
  menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
  key: '<circle cx="7.5" cy="15.5" r="5.5"/><path d="M21 2l-9.6 9.6M15.5 7.5l3 3L22 7l-3-3"/>',
  power: '<path d="M18.36 6.64a9 9 0 1 1-12.73 0"/><path d="M12 2v10"/>',
  activity: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
  pin: '<path d="M21 10c0 7-9 13-9 13S3 17 3 10a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>',
  refresh: '<path d="M23 4v6h-6M1 20v-6h6"/><path d="M3.5 9a9 9 0 0 1 14.9-3.4L23 10M1 14l4.6 4.4A9 9 0 0 0 20.5 15"/>',
  up: '<path d="M18 15l-6-6-6 6"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
};
export const icon = (n, cls = '') =>
  `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n] || ''}</svg>`;
