// Administración de usuarios (sólo administrador)
import { rpc } from '../api.js';
import { app } from '../estado.js';
import { e, $, icon, toast, modal, datosForm, fFechaHora } from '../ui.js';

const ROLES = { admin: 'Administrador', operaciones: 'Operaciones' };

export async function render(cont, { vigente, acciones }) {
  const lista = await rpc('listar_usuarios');
  if (!vigente()) return;
  acciones.innerHTML = `<button class="btn btn-prim" id="btn-nuevo">${icon('plus')} Nuevo usuario</button>`;
  $('#btn-nuevo', acciones).addEventListener('click', () => formUsuario(null, () => render(cont, { vigente, acciones })));
  cont.innerHTML = `
  <div class="grid-2 roles">
    <div class="card rol"><h3>${icon('shield')} Administrador</h3><p class="muted chico">Acceso completo: clientes, choferes, importación, usuarios, crear y editar colectas, historial, reportes, actividad y respaldo.</p></div>
    <div class="card rol"><h3>${icon('users')} Operaciones</h3><p class="muted chico">Agregar y editar clientes y choferes, crear colectas, cambiar estados, consultar historial y exportar Excel y PDF.</p></div>
  </div>
  <section class="card">
    <div class="tabla-wrap"><table class="tabla">
      <thead><tr><th>Nombre</th><th>Usuario</th><th>Perfil</th><th>Estado</th><th>Último ingreso</th><th class="acc"></th></tr></thead>
      <tbody>${lista.map((u) => `<tr class="${u.activo ? '' : 'inactivo'}" data-id="${u.id}">
        <td><b>${e(u.nombre)}</b>${u.id === app.perfil.id ? ' <span class="chip">Vos</span>' : ''}</td>
        <td><code>${e(u.usuario)}</code></td>
        <td><span class="badge ${u.rol === 'admin' ? 'st-proc' : 'st-prog'}">${ROLES[u.rol]}</span></td>
        <td>${u.activo ? '<span class="badge st-ok">Activo</span>' : '<span class="badge st-canc">Desactivado</span>'}</td>
        <td>${u.ultimo_ingreso ? fFechaHora(u.ultimo_ingreso) : '<span class="muted">Nunca</span>'}</td>
        <td class="acc"><button class="btn-icono" data-acc="editar" title="Editar">${icon('edit')}</button>
          <button class="btn-icono" data-acc="pass" title="Restablecer contraseña">${icon('key')}</button></td>
      </tr>`).join('')}</tbody></table></div>
  </section>`;
  const porId = Object.fromEntries(lista.map((u) => [u.id, u]));
  cont.querySelector('tbody').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-acc]');
    if (!b) return;
    const u = porId[b.closest('tr').dataset.id];
    if (b.dataset.acc === 'editar') formUsuario(u, () => render(cont, { vigente, acciones }));
    if (b.dataset.acc === 'pass') {
      modal({
        titulo: `Restablecer contraseña · ${u.usuario}`, ancho: '420px',
        cuerpo: `<form class="form" onsubmit="return false"><label class="campo"><span>Nueva contraseña (mínimo 8 caracteres)</span>
          <input name="password" type="text" autocomplete="off"></label>
          <p class="muted chico">Comunicale la nueva contraseña a la persona. Puede cambiarla después desde "Cambiar contraseña".</p></form>`,
        acciones: [{ texto: 'Cancelar', clase: 'btn-sec' }, { texto: 'Guardar', clase: 'btn-prim', accion: async ({ cuerpo }) => {
          await rpc('cambiar_password_usuario', { p_id: u.id, p_password: datosForm(cuerpo).password });
          toast('Contraseña restablecida.');
        } }],
      });
    }
  });
}

function formUsuario(u, alGuardar) {
  modal({
    titulo: u ? `Editar usuario · ${u.usuario}` : 'Nuevo usuario', ancho: '480px',
    cuerpo: `<form class="form" onsubmit="return false">
      <label class="campo"><span>Nombre y apellido *</span><input name="nombre" value="${e(u ? u.nombre : '')}"></label>
      ${u ? '' : `<label class="campo"><span>Usuario para ingresar *</span><input name="usuario" autocapitalize="none" spellcheck="false" placeholder="ej.: jperez">
        <small class="muted">Minúsculas, números, punto o guion. Sin espacios.</small></label>
        <label class="campo"><span>Contraseña inicial * (mínimo 8 caracteres)</span><input name="password" type="text" autocomplete="off"></label>`}
      <label class="campo"><span>Perfil</span><select name="rol">
        <option value="operaciones" ${u && u.rol === 'operaciones' ? 'selected' : ''}>Operaciones</option>
        <option value="admin" ${u && u.rol === 'admin' ? 'selected' : ''}>Administrador</option></select></label>
      ${u ? `<label class="check"><input type="checkbox" name="activo" ${u.activo ? 'checked' : ''}> Usuario activo (puede ingresar)</label>` : ''}
    </form>`,
    acciones: [
      { texto: 'Cancelar', clase: 'btn-sec' },
      { texto: u ? 'Guardar' : 'Crear usuario', clase: 'btn-prim', accion: async ({ cuerpo }) => {
        const d = datosForm(cuerpo);
        if (u) {
          await rpc('actualizar_usuario', { p_id: u.id, p_nombre: d.nombre, p_rol: d.rol, p_activo: d.activo });
          toast('Usuario actualizado.');
        } else {
          const r = await rpc('crear_usuario', { p_usuario: d.usuario, p_nombre: d.nombre, p_password: d.password, p_rol: d.rol });
          toast(`Usuario "${r.usuario}" creado.`);
        }
        await alGuardar();
      } },
    ],
  });
}
