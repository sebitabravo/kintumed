-- KIN-008: los catálogos base como datos, versionados y fuera del código de la app.
--
-- Precedente: `rol` los carga `00001_rls_por_roles.sql` con esta misma política, y
-- `scripts/seed/persistencia.ts` solo rellena lo que falte sin sobrescribir. Los seis catálogos de este
-- archivo usan `ON CONFLICT (id) DO UPDATE`: la carga es idempotente y repara bases que ya tenían otras
-- filas en esos ids. D-04: el esquema sale de `src/db/schema.ts` por Drizzle; esto son datos, no DDL.
--
-- Contenido según D-31 (`docs/decisiones.md`), que fija el Informe 2 y las decisiones de la unidad.
-- `scripts/seed/catalogos-base.ts` es la fuente de verdad de las mismas filas y
-- `tests/integration/catalogos-base.test.ts` falla si este archivo se desvía de él.
--
-- El `id` de `clave_traslado` es el número de clave que usa la unidad: por eso van 4, 6, 11, 15 y 16. No se
-- cargan las claves Excel 3, 5, 7/1 ni 8: dependen de KIN-042, y `7/1` no se mapea a 7 porque la Tabla 63
-- define `id` como smallint. La clave 11 sigue inactiva hasta que el owner la active (decisión del 17-oct-2026).

BEGIN;

INSERT INTO public.clave_traslado (id, descripcion, tipo, requiere_cama, vigente) VALUES
  (4, 'Traslado a otro centro hospitalario', 'destino', true, true),
  (6, 'Traslado a domicilio', 'destino', false, true),
  (11, 'Domicilio a control hospital o procedimiento hospital', 'destino', false, false),
  (15, 'Otros trámites', 'destino', false, true),
  (16, 'Traslado suspendido', 'resultado', false, true)
ON CONFLICT (id) DO UPDATE SET
  descripcion = EXCLUDED.descripcion,
  tipo = EXCLUDED.tipo,
  requiere_cama = EXCLUDED.requiere_cama,
  vigente = EXCLUDED.vigente;

-- Las siete bases del Excel que D-31 deja inactivas. Sin nombre oficial, el nombre técnico es el código.
INSERT INTO public.base (id, codigo, nombre, vigente) VALUES
  (9001, '3', '3', false),
  (9002, '9', '9', false),
  (9003, '13', '13', false),
  (9004, '15', '15', false),
  (9005, '18', '18', false),
  (9006, '20', '20', false),
  (9007, 'ASA', 'ASA', false)
ON CONFLICT (id) DO UPDATE SET
  codigo = EXCLUDED.codigo,
  nombre = EXCLUDED.nombre,
  vigente = EXCLUDED.vigente;

INSERT INTO public.tipo_movil (id, codigo, nombre, dotacion_minima) VALUES
  (9001, 'ATS', 'Transporte simple', '2'),
  (9002, 'BAS', 'Básico', '2'),
  (9003, 'AVA', 'Avanzado', '2')
ON CONFLICT (id) DO UPDATE SET
  codigo = EXCLUDED.codigo,
  nombre = EXCLUDED.nombre,
  dotacion_minima = EXCLUDED.dotacion_minima;

INSERT INTO public.recinto (id, codigo, nombre, tipo, comuna) VALUES
  (9001, 'HHHA', 'Hospital Dr. Hernán Henríquez Aravena', 'hospital_red', NULL),
  (9002, 'HCUM', 'Hospital Clínico Universidad Mayor', 'clinica', NULL),
  (9003, 'CAT', 'Sin nombre en Informe 2 (sigla CAT; pendiente KIN-008)', 'otro', NULL),
  (9004, 'CONAC', 'Corporación Nacional del Cáncer', 'otro', NULL),
  (9005, 'DIALISIS', 'Centros de diálisis', 'dialisis', NULL),
  (9006, 'DOMICILIO', 'Domicilio', 'domicilio', NULL)
ON CONFLICT (id) DO UPDATE SET
  codigo = EXCLUDED.codigo,
  nombre = EXCLUDED.nombre,
  tipo = EXCLUDED.tipo,
  comuna = EXCLUDED.comuna;

INSERT INTO public.motivo_suspension (id, nombre) VALUES
  (9001, 'cupo'),
  (9002, 'clínico'),
  (9003, 'administrativo'),
  (9004, 'paciente'),
  (9005, 'móvil')
ON CONFLICT (id) DO UPDATE SET
  nombre = EXCLUDED.nombre;

INSERT INTO public.requerimiento (id, codigo, nombre, categoria) VALUES
  (9001, 'CAMILLA', 'Camilla', 'posicion'),
  (9002, 'SENTADO', 'Sentado', 'posicion'),
  (9003, 'INMOVILIZA', 'Inmovilización', 'dispositivo'),
  (9004, 'BIC', 'BIC', 'dispositivo'),
  (9005, 'INCUBADORA', 'Incubadora', 'dispositivo'),
  (9006, 'OXIGENO', 'Oxígeno', 'dispositivo'),
  (9007, 'CVC', 'CVC', 'dispositivo'),
  (9008, 'TET', 'TET', 'dispositivo'),
  (9009, 'VVP', 'Vía venosa', 'dispositivo'),
  (9010, 'SNY', 'SNY', 'dispositivo'),
  (9011, 'SNG', 'SNG', 'dispositivo'),
  (9012, 'SFOLEY', 'Sonda Foley', 'dispositivo'),
  (9013, 'CONTENCION', 'Contención', 'dispositivo'),
  (9014, 'AISLAMIENT', 'Aislamiento', 'condicion'),
  (9015, 'NOVIDENTE', 'No vidente', 'condicion'),
  (9016, 'HIPOACUSIC', 'Hipoacúsico', 'condicion'),
  (9017, 'OBESO', 'Obeso', 'condicion'),
  (9018, 'POSTRADO', 'Postrado', 'condicion')
ON CONFLICT (id) DO UPDATE SET
  codigo = EXCLUDED.codigo,
  nombre = EXCLUDED.nombre,
  categoria = EXCLUDED.categoria;

COMMIT;
