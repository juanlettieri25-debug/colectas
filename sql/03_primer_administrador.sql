-- Crea el PRIMER usuario administrador. Ejecutar UNA sola vez en el SQL Editor,
-- después de 01_esquema.sql. Cambiá los tres valores antes de ejecutar:
--   usuario (minúsculas, sin espacios), nombre y contraseña (mínimo 8 caracteres).
-- Los demás usuarios se crean desde el sistema: menú Usuarios.

select public.crear_primer_admin('juan', 'Juan Lettieri', 'CAMBIAR-ESTA-CLAVE');
