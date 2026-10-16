-- KIN-008: los catálogos base como datos, versionados y fuera del código de la app.
--
-- Precedente: `rol` los carga `00001_rls_por_roles.sql` con esta misma política, y
-- `scripts/seed/persistencia.ts` solo rellena lo que falte sin sobrescribir. Por eso los cinco catálogos
-- de este archivo usan `ON CONFLICT (id) DO UPDATE`: la carga es idempotente y repara bases que ya
-- tenían otras filas en esos ids.
--
-- D-04: el esquema sale de `src/db/schema.ts` por Drizzle; esto son datos, no DDL.
-- D-11: el Excel de la unidad no está en el repo y sus filas no se versionan, así que el contenido es
-- sintético. `scripts/seed/catalogos-base.ts` es la fuente de verdad de las mismas filas y
-- `tests/integration/catalogos-base.test.ts` falla si este archivo se desvía de él.
--
-- El `id` de `clave_traslado` es el número de clave que usa la unidad, por eso van 4, 6, 15 y 16.
-- Las claves 8 y 11 no se cargan: su significado depende de KIN-042 y no se inventa. La 15 queda
-- cargada pero no vigente, porque su significado no está documentado en el repo.

BEGIN;

INSERT INTO public.clave_traslado (id, descripcion, tipo, requiere_cama, vigente) VALUES
  (4, 'Evaluación de cama (Informe 2, fig. 17)', 'destino', true, true),
  (6, 'Registro de solicitud de traslado', 'destino', false, true),
  (15, 'Clave 15: significado pendiente de la unidad', 'destino', false, false),
  (16, 'Suspensión de traslado', 'resultado', false, true)
ON CONFLICT (id) DO UPDATE SET
  descripcion = EXCLUDED.descripcion,
  tipo = EXCLUDED.tipo,
  requiere_cama = EXCLUDED.requiere_cama,
  vigente = EXCLUDED.vigente;

INSERT INTO public.recinto (id, codigo, nombre, tipo, comuna) VALUES
  (9001, 'REC-KIN008-A', 'Recinto A sintético KIN-008', 'hospital', NULL),
  (9002, 'REC-KIN008-B', 'Recinto B sintético KIN-008', 'hospital', NULL)
ON CONFLICT (id) DO UPDATE SET
  codigo = EXCLUDED.codigo,
  nombre = EXCLUDED.nombre,
  tipo = EXCLUDED.tipo,
  comuna = EXCLUDED.comuna;

INSERT INTO public.tipo_movil (id, codigo, nombre, dotacion_minima) VALUES
  (9001, 'ATS', 'Móvil ATS', '2'),
  (9002, 'BAS', 'Móvil BAS', '2'),
  (9003, 'AVA', 'Móvil AVA', '2')
ON CONFLICT (id) DO UPDATE SET
  codigo = EXCLUDED.codigo,
  nombre = EXCLUDED.nombre,
  dotacion_minima = EXCLUDED.dotacion_minima;

INSERT INTO public.motivo_suspension (id, nombre) VALUES
  (9001, 'Motivo A sintético KIN-008'),
  (9002, 'Motivo B sintético KIN-008')
ON CONFLICT (id) DO UPDATE SET
  nombre = EXCLUDED.nombre;

INSERT INTO public.requerimiento (id, codigo, nombre, categoria) VALUES
  (9001, 'KIN008-A', 'Requerimiento A sintético KIN-008', 'sintetica'),
  (9002, 'KIN008-B', 'Requerimiento B sintético KIN-008', 'sintetica'),
  (9003, 'KIN008-C', 'Requerimiento C sintético KIN-008', 'sintetica')
ON CONFLICT (id) DO UPDATE SET
  codigo = EXCLUDED.codigo,
  nombre = EXCLUDED.nombre,
  categoria = EXCLUDED.categoria;

COMMIT;