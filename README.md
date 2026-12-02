# Sistema de Gestión de Colectas — Operaciones

Plataforma web para cargar clientes, armar las colectas diarias, asignar choferes, consultar el historial y generar planillas en Excel o PDF.

- **Web:** archivos estáticos (HTML + JavaScript), publicados en **GitHub Pages**.
- **Base de datos:** **Supabase** (PostgreSQL), con login de usuarios y permisos validados en el servidor.
- No usa librerías externas ni CDN: Excel y PDF se generan dentro del navegador.

---

## Puesta en marcha (una sola vez, ~15 minutos)

### 1. Crear el proyecto en Supabase
1. Entrá a <https://supabase.com> → **New project** (plan Free). Elegí la región **São Paulo**, que es la más cercana a Argentina.
2. Guardá la contraseña de la base en un lugar seguro.

> El plan Free permite 2 proyectos activos. Si ya usás uno para otro sistema, este sería el segundo.

### 2. Crear la base de datos
En Supabase: **SQL Editor → New query**. Ejecutá estos archivos **en orden**, copiando y pegando el contenido completo de cada uno y presionando **Run**:

| Orden | Archivo | Qué hace |
|---|---|---|
| 1 | `sql/01_esquema.sql` | Crea las tablas, las funciones y los permisos. |
| 2 | `sql/02_datos_iniciales.sql` | Carga los **235 clientes activos** y los **591 choferes con circulación "Habilitado"** de los Excel de Entregar. |
| 3 | `sql/03_primer_administrador.sql` | Crea tu usuario administrador. **Antes de ejecutarlo, cambiá el usuario, el nombre y la contraseña.** |

Los tres archivos se pueden volver a ejecutar sin duplicar ni borrar datos.

### 3. Conectar la web con Supabase
1. En Supabase: **Project Settings → API Keys**. Copiá la **Publishable key** (empieza con `sb_publishable_…`). Si tu proyecto solo muestra las claves anteriores, usá la **anon public**.
2. En **Project Settings → Data API**, copiá la **Project URL** (`https://xxxx.supabase.co`).
3. Abrí `js/config.js` y reemplazá `SUPABASE_URL` y `SUPABASE_KEY`.

> ⚠️ Nunca pongas la **secret key** ni la **service_role** en `config.js`. La publishable es pública por diseño: la seguridad está en la base de datos.

### 4. Publicar en GitHub Pages
1. En GitHub, creá un repositorio nuevo, por ejemplo `colectas`. Para usar Pages gratis, el repositorio tiene que ser **público**: no contiene datos de clientes, porque esos viven solamente en Supabase.
2. Subí **todo el contenido de esta carpeta** (`index.html`, `css/`, `js/`, `sql/`, `README.md`) con **Add file → Upload files**.
3. **Settings → Pages → Build and deployment**: *Deploy from a branch*, rama `main`, carpeta `/ (root)` → **Save**.
4. En 1 o 2 minutos el sistema queda en `https://TU-USUARIO.github.io/colectas/`.

### 5. Primer ingreso
1. Entrá con el usuario del paso 2.3.
2. **Usuarios → Nuevo usuario**: creá los usuarios del equipo, con perfil *Operaciones* o *Administrador*.
3. **Importar clientes**: subí la planilla que usa hoy Operaciones (Cliente / chofer / dirección / localidad / horario) para completar **chofer, zona y horario** de los clientes. En la vista previa elegí **"Completar vacíos"**: así no se pisa ningún dato existente.

---

## Cómo se usa

| Sección | Para qué |
|---|---|
| **Panel principal** | Indicadores del día, accesos rápidos y últimas colectas creadas. |
| **Nueva colecta** | Elegir la fecha, buscar y agregar clientes (se completan solos el domicilio, la zona, el chofer y el horario), cambiar el chofer solo para esa colecta, quitar clientes y confirmar. Al confirmar se genera el número `COL-000001`. |
| **Historial de colectas** | Buscar por fecha, número, cliente, chofer, zona, estado o creador. Exportar un reporte Excel o PDF con los filtros aplicados. |
| **Detalle de colecta** | Planilla, choferes asignados, cambio de estado (Programada / En proceso / Realizada / Cancelada) con historial de quién y cuándo, y exportación Excel/PDF. |
| **Clientes** | Alta, edición, desactivación, búsqueda y filtros por zona y chofer. Exportación a Excel. |
| **Choferes** | Padrón para autocompletar. Importación del Excel de choferes de Entregar. |
| **Importar clientes** | Carga masiva desde Excel/CSV con vista previa, detección de duplicados y corrección antes de guardar. |
| **Usuarios** *(admin)* | Crear usuarios, cambiar el perfil, desactivar y restablecer contraseñas. |
| **Actividad y respaldo** *(admin)* | Registro de todo lo que hace cada usuario y descarga del respaldo completo (Excel o JSON). |

### Perfiles
- **Administrador:** acceso completo.
- **Operaciones:** agregar y editar clientes (lápiz junto al ojo) y choferes, crear colectas, cambiar estados, consultar el historial y exportar Excel y PDF. No puede desactivar ni eliminar clientes, editar colectas ya confirmadas, importar ni administrar usuarios.

Los permisos se validan **en la base de datos**, no solo en la pantalla.

### Historial protegido
Cada colecta guarda una **copia** de los datos de cada cliente (domicilio, zona, chofer y horario) al momento de confirmarse. Si después se modifica el cliente, las colectas anteriores **no cambian**. Un cliente que ya participó de colectas no se puede eliminar, solo desactivar.

### Zona
La zona de los clientes importados desde Entregar se calculó por código postal: C → CABA, B160x–B167x → Norte, B168x–B17xx → Oeste, B18xx–B19xx → Sur, el resto → Interior. Se puede corregir en cada cliente o con la importación de la planilla de Operaciones.

---

## Respaldo y cuidado de la información
- **Actividad y respaldo → Respaldo en Excel**: descargalo una vez por semana y guardalo en una carpeta compartida de la empresa.
- Ninguna acción del sistema borra colectas. Para dejar de usar una colecta, se marca como *Cancelada*.
- Un proyecto Free de Supabase se pausa si pasa una semana sin uso. Con uso diario no pasa; si ocurre, se reactiva desde el panel de Supabase sin perder datos.

## Problemas frecuentes
| Mensaje | Solución |
|---|---|
| "El sistema todavía no está conectado a la base de datos" | Completar `js/config.js` (paso 3). |
| "La base de datos no tiene instaladas las funciones del sistema" | Ejecutar `sql/01_esquema.sql` (paso 2). |
| "Usuario o contraseña incorrectos" | Verificar los datos. Un administrador puede restablecer la contraseña desde **Usuarios**. |
| Error al crear un usuario desde el sistema | Alternativa: en Supabase, **Authentication → Users → Add user**, con el email `usuario@colectas.local`, la contraseña y la opción *Auto Confirm User*. Después, en el SQL Editor: `select public.vincular_usuario('usuario', 'Nombre Apellido', 'operaciones');` |

## Estructura del proyecto
```
index.html            Página principal
css/app.css           Estilos (responsive: computadora y tablet)
js/config.js          Conexión a Supabase (completar)
js/app.js             Inicio de sesión, menú y navegación
js/api.js             Comunicación con Supabase
js/estado.js          Usuario actual y catálogos
js/ui.js              Componentes de interfaz y formatos
js/xlsx.js            Lectura y escritura de Excel
js/pdf.js             Generador de PDF
js/exportar.js        Planillas Excel/PDF, listados y respaldo
js/paginas/*.js       Una pantalla por archivo
sql/01_esquema.sql    Tablas, funciones, permisos y auditoría
sql/02_datos_iniciales.sql   Clientes y choferes iniciales
sql/03_primer_administrador.sql
```

Para agregar una funcionalidad nueva: se crea la función en `sql/01_esquema.sql`, se le da permiso en la sección *Permisos* y se crea la pantalla en `js/paginas/`, registrándola en `js/app.js`.
