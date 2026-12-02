// =====================================================================
//  Sistema de Gestión de Colectas — arranque, inicio de sesión y navegación
// =====================================================================
import { configurado, haySesion, iniciarSesion, cerrarSesion, rpc, rpcPublico } from './api.js';
import { app, esAdmin, cargarCatalogos, instalarSugerencias } from './estado.js';
import { CONFIG } from './config.js';
import { $, e, icon, toast, modal, datosForm, confirmar } from './ui.js';

import * as panel from './paginas/panel.js';
import * as clientes from './paginas/clientes.js';
import * as choferes from './paginas/choferes.js';
import * as nueva from './paginas/colecta-form.js';
import * as historial from './paginas/historial.js';
import * as detalle from './paginas/colecta-detalle.js';
import * as importar from './paginas/importar.js';
import * as usuarios from './paginas/usuarios.js';
import * as actividad from './paginas/actividad.js';

const MENU = [
  { ruta: 'panel', txt: 'Panel principal', ic: 'panel' },
  { ruta: 'nueva', txt: 'Nueva colecta', ic: 'plus', destacado: true },
  { ruta: 'historial', txt: 'Historial de colectas', ic: 'hist' },
  { ruta: 'clientes', txt: 'Clientes', ic: 'store' },
  { ruta: 'choferes', txt: 'Choferes', ic: 'truck' },
  { sep: 'Administración', admin: true },
  { ruta: 'importar', txt: 'Importar clientes', ic: 'upload', admin: true },
  { ruta: 'usuarios', txt: 'Usuarios', ic: 'users', admin: true },
  { ruta: 'actividad', txt: 'Actividad y respaldo', ic: 'shield', admin: true },
];

const RUTAS = {
  panel: { pag: panel, titulo: 'Panel principal' },
  nueva: { pag: nueva, titulo: 'Nueva colecta' },
  historial: { pag: historial, titulo: 'Historial de colectas' },
  colecta: { pag: detalle, titulo: 'Detalle de colecta' },
  editar: { pag: nueva, titulo: 'Editar colecta', admin: true },
  clientes: { pag: clientes, titulo: 'Clientes' },
  choferes: { pag: choferes, titulo: 'Choferes' },
  importar: { pag: importar, titulo: 'Importar clientes', admin: true },
  usuarios: { pag: usuarios, titulo: 'Usuarios', admin: true },
  actividad: { pag: actividad, titulo: 'Actividad y respaldo', admin: true },
};

const raiz = document.getElementById('app');

// ---------- Configuración inicial (primer administrador) ----------
function pantallaConfiguracion(msg = '') {
  document.title = 'Configuración inicial · Colectas';
  raiz.innerHTML = `
  <div class="login-fondo">
    <form class="login-card" id="form-setup" autocomplete="off">
      <div class="login-logo">${icon('shield')}</div>
      <h1>Configuración inicial</h1>
      <p class="login-sub">Creá el usuario administrador del sistema. Este paso se hace una sola vez.</p>
      ${msg ? `<div class="form-error">${e(msg)}</div>` : ''}
      <label class="campo"><span>Tu nombre y apellido</span><input name="nombre" required></label>
      <label class="campo"><span>Usuario para ingresar (minúsculas, sin espacios)</span>
        <input name="usuario" required autocapitalize="none" spellcheck="false" placeholder="ej.: jlettieri"></label>
      <label class="campo"><span>Contraseña (mínimo 8 caracteres)</span><input name="password" type="password" autocomplete="new-password" required></label>
      <label class="campo"><span>Repetir contraseña</span><input name="repetir" type="password" autocomplete="new-password" required></label>
      <button class="btn btn-prim btn-bloque" type="submit">Crear administrador e ingresar</button>
    </form>
  </div>`;
  const form = $('#form-setup');
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const d = datosForm(form);
    if (d.password !== d.repetir) return pantallaConfiguracion('Las contraseñas no coinciden.');
    const btn = $('button[type=submit]', form);
    btn.disabled = true; btn.textContent = 'Creando…';
    try {
      const r = await rpcPublico('configurar_primer_admin', { p_usuario: d.usuario, p_nombre: d.nombre, p_password: d.password });
      await iniciarSesion(r.usuario, d.password);
      await arrancar();
    } catch (err) { pantallaConfiguracion(err.message); }
  });
}

// ---------- Inicio de sesión ----------
function pantallaLogin(msg = '') {
  document.title = 'Ingresar · Colectas';
  raiz.innerHTML = `
  <div class="login-fondo">
    <form class="login-card" id="form-login" autocomplete="on">
      <div class="login-logo">${icon('truck')}</div>
      <h1>Gestión de Colectas</h1>
      <p class="login-sub">${e(CONFIG.EMPRESA)} · Operaciones</p>
      ${!configurado() ? `<div class="form-error">El sistema todavía no está conectado a la base de datos.
        Completá <b>js/config.js</b> con la URL y la clave pública de Supabase (ver README).</div>` : ''}
      ${msg ? `<div class="form-error">${e(msg)}</div>` : ''}
      ${CONFIG.DEMO ? `<div class="demo-login"><b>Vista de demostración</b><span>Probá con uno de estos usuarios:</span>
        <button type="button" class="btn btn-sec btn-chico" data-demo="admin|admin1234">Administrador · admin / admin1234</button>
        <button type="button" class="btn btn-sec btn-chico" data-demo="operaciones|ops12345">Operaciones · operaciones / ops12345</button></div>` : ''}
      <label class="campo"><span>Usuario</span>
        <input name="usuario" autocomplete="username" required autocapitalize="none" spellcheck="false"></label>
      <label class="campo"><span>Contraseña</span>
        <input name="password" type="password" autocomplete="current-password" required></label>
      <button class="btn btn-prim btn-bloque" type="submit" ${!configurado() ? 'disabled' : ''}>Ingresar</button>
    </form>
  </div>`;
  const form = $('#form-login');
  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const d = datosForm(form);
    const btn = $('button[type=submit]', form);
    btn.disabled = true; btn.textContent = 'Ingresando…';
    try {
      await iniciarSesion(d.usuario, d.password);
      await arrancar();
    } catch (err) {
      pantallaLogin(err.message);
      $('[name=usuario]').value = d.usuario;
      $('[name=password]').focus();
    }
  });
  form.querySelectorAll('[data-demo]').forEach((b) => b.addEventListener('click', () => {
    const [u, p] = b.dataset.demo.split('|');
    $('[name=usuario]', form).value = u; $('[name=password]', form).value = p;
    form.requestSubmit();
  }));
  $('[name=usuario]', form).focus();
}

// ---------- Estructura principal ----------
function layout() {
  const p = app.perfil;
  raiz.innerHTML = `
  <div class="shell">
    <aside class="lateral" id="lateral">
      <div class="marca">${icon('truck')}<div><b>Colectas</b><small>${e(CONFIG.EMPRESA)}</small></div></div>
      <nav>${MENU.filter((m) => !m.admin || esAdmin()).map((m) => m.sep
        ? `<div class="nav-sep">${e(m.sep)}</div>`
        : `<a href="#/${m.ruta}" data-ruta="${m.ruta}" class="${m.destacado ? 'nav-dest' : ''}">${icon(m.ic)}<span>${e(m.txt)}</span></a>`).join('')}
      </nav>
      <div class="lateral-pie">
        <div class="yo"><div class="avatar">${e((p.nombre || '?').trim().charAt(0).toUpperCase())}</div>
          <div><b>${e(p.nombre)}</b><small>${p.rol === 'admin' ? 'Administrador' : 'Operaciones'}</small></div></div>
        <button class="nav-btn" id="btn-pass">${icon('key')}<span>Cambiar contraseña</span></button>
        <button class="nav-btn" id="btn-salir">${icon('logout')}<span>Cerrar sesión</span></button>
      </div>
    </aside>
    <div class="velo" id="velo"></div>
    <div class="principal">
      ${CONFIG.DEMO ? `<div class="demo-banda">${icon('info')}<span><b>Demostración.</b> Clientes y choferes reales de Entregar (sin datos de contacto). Lo que cargues se guarda solo en este navegador.</span>
        <button class="btn btn-sec btn-chico" id="btn-reiniciar">${icon('refresh')} Reiniciar datos</button></div>` : ''}
      <header class="barra">
        <button class="btn-icono menu-movil" id="btn-menu" aria-label="Menú">${icon('menu')}</button>
        <h2 id="titulo-pag"></h2>
        <div class="barra-der" id="barra-acciones"></div>
      </header>
      <main id="contenido" tabindex="-1"></main>
    </div>
  </div>`;
  $('#btn-salir').addEventListener('click', async () => { await cerrarSesion(); location.hash = ''; pantallaLogin(); });
  $('#btn-pass').addEventListener('click', cambiarPassword);
  const reiniciar = $('#btn-reiniciar');
  if (reiniciar) reiniciar.addEventListener('click', async () => {
    if (!(await confirmar('Reiniciar datos', 'Se borran las colectas, clientes y usuarios que cargaste en la demostración y vuelven los datos iniciales.', { textoSi: 'Reiniciar', peligro: true }))) return;
    const api = await import('./api.js');
    api.reiniciarDemo(); await api.cerrarSesion(); location.hash = ''; pantallaLogin();
  });
  const lat = $('#lateral');
  $('#btn-menu').addEventListener('click', () => lat.classList.toggle('abierto'));
  $('#velo').addEventListener('click', () => lat.classList.remove('abierto'));
  lat.addEventListener('click', (ev) => { if (ev.target.closest('a')) lat.classList.remove('abierto'); });
}

function cambiarPassword() {
  modal({
    titulo: 'Cambiar mi contraseña', ancho: '420px',
    cuerpo: `<form class="form" onsubmit="return false">
      <label class="campo"><span>Contraseña actual</span><input type="password" name="actual" autocomplete="current-password"></label>
      <label class="campo"><span>Nueva contraseña (mínimo 8 caracteres)</span><input type="password" name="nueva" autocomplete="new-password"></label>
      <label class="campo"><span>Repetir nueva contraseña</span><input type="password" name="repetir" autocomplete="new-password"></label></form>`,
    acciones: [
      { texto: 'Cancelar', clase: 'btn-sec' },
      { texto: 'Guardar', clase: 'btn-prim', accion: async ({ cuerpo }) => {
        const d = datosForm(cuerpo);
        if (d.nueva !== d.repetir) throw new Error('Las contraseñas nuevas no coinciden.');
        await rpc('cambiar_mi_password', { p_actual: d.actual, p_nueva: d.nueva });
        toast('Contraseña actualizada.');
      } },
    ],
  });
}

// ---------- Navegación ----------
let renderId = 0;
async function navegar() {
  const [ruta0, qs = ''] = location.hash.replace(/^#\/?/, '').split('?');
  const query = new URLSearchParams(qs);
  const partes = (ruta0 || 'panel').split('/');
  let clave = partes[0];
  let params = partes.slice(1).map(decodeURIComponent);
  if (clave === 'colectas' && params[0]) { clave = params[1] === 'editar' ? 'editar' : 'colecta'; params = [params[0]]; }
  const ruta = RUTAS[clave];
  if (!ruta) { location.hash = '#/panel'; return; }
  if (ruta.admin && !esAdmin()) { toast('Esa sección es sólo para administradores.', 'error'); location.hash = '#/panel'; return; }
  const id = ++renderId;
  document.querySelectorAll('.lateral nav a').forEach((a) =>
    a.classList.toggle('activo', a.dataset.ruta === clave || (clave === 'colecta' && a.dataset.ruta === 'historial')));
  $('#titulo-pag').textContent = ruta.titulo;
  document.title = `${ruta.titulo} · Colectas`;
  $('#barra-acciones').innerHTML = '';
  const cont = $('#contenido');
  cont.innerHTML = '<div class="cargando-pag"><div class="spinner"></div></div>';
  cont.scrollTop = 0;
  window.scrollTo(0, 0);
  try {
    await ruta.pag.render(cont, { params, query, ruta: clave, vigente: () => id === renderId, acciones: $('#barra-acciones') });
  } catch (err) {
    if (manejarSesion(err)) return;
    if (id === renderId) cont.innerHTML = `<div class="vacio error">${icon('alert')}<p>${e(err.message)}</p>
      <button class="btn btn-sec" onclick="location.reload()">${icon('refresh')} Reintentar</button></div>`;
  }
}

function manejarSesion(err) {
  if (err && err.sesionExpirada) { pantallaLogin(err.message); return true; }
  return false;
}

window.addEventListener('unhandledrejection', (ev) => {
  if (manejarSesion(ev.reason)) { ev.preventDefault(); return; }
  if (ev.reason && ev.reason.message) { toast(ev.reason.message, 'error'); ev.preventDefault(); }
});

async function arrancar() {
  if (configurado() && !haySesion() && !CONFIG.DEMO) {
    try { if (!(await rpcPublico('hay_administrador'))) return pantallaConfiguracion(); } catch { /* sigue al login */ }
  }
  if (!configurado() || !haySesion()) return pantallaLogin();
  raiz.innerHTML = '<div class="cargando-pag full"><div class="spinner"></div></div>';
  try {
    app.perfil = await rpc('mi_perfil');
    await cargarCatalogos();
  } catch (err) {
    if (err.sesionExpirada) return pantallaLogin(err.message);
    await cerrarSesion();
    return pantallaLogin(err.message);
  }
  layout();
  await navegar();
}

window.addEventListener('hashchange', () => { if (app.perfil && haySesion()) navegar(); });
instalarSugerencias();
arrancar();
