-- KIN-007: la vía de ingreso como dato base, con la misma política de los catálogos de KIN-008 (`00018`).
--
-- RF-01/RF-02: el alta necesita «correo», «teléfono» y «presencial» en cualquier entorno, sin depender de
-- la semilla de demostración. El `INSERT ... ON CONFLICT (id) DO UPDATE` es idempotente. D-04: el esquema
-- sale de `src/db/schema.ts` por Drizzle; esto son datos, no DDL.
--
-- `scripts/seed/catalogos-base.ts` es la fuente de verdad de las mismas filas y
-- `tests/integration/catalogos-base.test.ts` falla si este archivo se desvía de él.

BEGIN;

INSERT INTO public.via_ingreso (id, nombre) VALUES
  (9001, 'correo'),
  (9002, 'teléfono'),
  (9003, 'presencial')
ON CONFLICT (id) DO UPDATE SET
  nombre = EXCLUDED.nombre;

COMMIT;
