// =====================================================================
//  Conexión con Supabase (autenticación + funciones de la base de datos)
//  Todas las operaciones pasan por funciones RPC que validan permisos
//  en el servidor. Sólo los datos de sesión se guardan en el navegador.
// =====================================================================
import { CONFIG } from './config.js';

const CLAVE_SESION = 'colectas.sesion';
let sesion = leerSesion();
let refrescando = null;

function leerSesion() {
  try { return JSON.parse(localStorage.getItem(CLAVE_SESION)) || null; } catch { return null; }
}
function guardarSesion(s) {
  sesion = s;
  try {
    if (s) localStorage.setItem(CLAVE_SESION, JSON.stringify(s));
    else localStorage.removeItem(CLAVE_SESION);
  } catch { /* navegador sin almacenamiento: la sesión dura mientras la pestaña esté abierta */ }
}

export const configurado = () =>
  !!CONFIG.SUPABASE_URL && !CONFIG.SUPABASE_URL.includes('TU-PROYECTO') &&
  !!CONFIG.SUPABASE_KEY && !CONFIG.SUPABASE_KEY.includes('TU_CLAVE');

export const haySesion = () => !!(sesion && sesion.access_token);

const base = () => CONFIG.SUPABASE_URL.replace(/\/+$/, '');

async function pedir(url, opciones) {
  try {
    return await fetch(url, opciones);
  } catch {
    throw new Error('No se pudo conectar con el servidor. Revisá tu conexión a internet e intentá de nuevo.');
  }
}

function traducirErrorAuth(cuerpo) {
  const msg = (cuerpo && (cuerpo.error_description || cuerpo.msg || cuerpo.message || cuerpo.error)) || '';
  const code = (cuerpo && (cuerpo.error_code || cuerpo.code)) || '';
  if (/invalid login credentials|invalid_credentials|invalid_grant/i.test(msg + ' ' + code)) return 'Usuario o contraseña incorrectos.';
  if (/banned/i.test(msg + ' ' + code)) return 'Tu usuario está desactivado. Consultá con un administrador.';
  if (/rate limit|too many/i.test(msg)) return 'Demasiados intentos. Esperá unos minutos y volvé a probar.';
  return msg || 'No se pudo iniciar sesión.';
}

function aSesion(d) {
  return {
    access_token: d.access_token,
    refresh_token: d.refresh_token,
    expires_at: d.expires_at || Math.floor(Date.now() / 1000) + (d.expires_in || 3600),
  };
}

export async function iniciarSesion(usuario, password) {
  const u = String(usuario || '').trim().toLowerCase();
  const email = u.includes('@') ? u : `${u}@${CONFIG.DOMINIO_USUARIOS}`;
  const r = await pedir(`${base()}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: CONFIG.SUPABASE_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(traducirErrorAuth(d));
  guardarSesion(aSesion(d));
}

async function refrescarSesion() {
  if (!sesion || !sesion.refresh_token) throw new SesionExpirada();
  if (!refrescando) {
    refrescando = (async () => {
      const r = await pedir(`${base()}/auth/v1/token?grant_type=refresh_token`, {
        method: 'POST',
        headers: { apikey: CONFIG.SUPABASE_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: sesion.refresh_token }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { guardarSesion(null); throw new SesionExpirada(); }
      guardarSesion(aSesion(d));
    })().finally(() => { refrescando = null; });
  }
  return refrescando;
}

export async function cerrarSesion() {
  const s = sesion;
  guardarSesion(null);
  if (s && s.access_token) {
    try {
      await fetch(`${base()}/auth/v1/logout`, {
        method: 'POST', headers: { apikey: CONFIG.SUPABASE_KEY, Authorization: `Bearer ${s.access_token}` },
      });
    } catch { /* sin conexión: la sesión local ya se borró */ }
  }
}

export class SesionExpirada extends Error {
  constructor() { super('Tu sesión venció. Volvé a iniciar sesión.'); this.sesionExpirada = true; }
}

/** Llama a una función pública (sin sesión): sólo la configuración inicial. */
export async function rpcPublico(fn, args = {}) {
  const r = await pedir(`${base()}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: CONFIG.SUPABASE_KEY, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(args),
  });
  const t = await r.text();
  let d = null;
  try { d = t ? JSON.parse(t) : null; } catch { d = null; }
  if (!r.ok) throw new Error((d && (d.message || d.msg)) || `Error del servidor (${r.status}).`);
  return d;
}

/** Llama a una función de la base de datos. */
export async function rpc(fn, args = {}, reintento = true) {
  if (!haySesion()) throw new SesionExpirada();
  if (sesion.expires_at && sesion.expires_at - 60 < Date.now() / 1000) await refrescarSesion();
  const r = await pedir(`${base()}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: {
      apikey: CONFIG.SUPABASE_KEY,
      Authorization: `Bearer ${sesion.access_token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(args),
  });
  const texto = await r.text();
  let d = null;
  try { d = texto ? JSON.parse(texto) : null; } catch { d = null; }
  if (r.ok) return d;
  const msg = (d && (d.message || d.msg || d.error)) || '';
  if ((r.status === 401 || /jwt expired|PGRST30/i.test(msg + (d && d.code))) && reintento) {
    await refrescarSesion();
    return rpc(fn, args, false);
  }
  if (r.status === 401) { guardarSesion(null); throw new SesionExpirada(); }
  if (d && d.code === '28000') { guardarSesion(null); const e = new SesionExpirada(); e.message = msg; throw e; }
  if (r.status === 404 && /function|PGRST202/i.test(msg + (d && d.code))) {
    throw new Error('La base de datos no tiene instaladas las funciones del sistema. Ejecutá el archivo sql/01_esquema.sql en Supabase.');
  }
  throw new Error(msg || `Error del servidor (${r.status}).`);
}
