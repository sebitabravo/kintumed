---
name: drizzle-kintumed
description: Úsala al cambiar src/db/schema.ts, generar o aplicar migraciones de Drizzle, o revisar CHECK e índices en kintumed. La ruta de migraciones es única (AGENTS.md, D-04); RLS y rendimiento van por supabase-postgres-best-practices.
metadata:
  author: kintumed
  version: "1.0.0"
  source: "Repo: src/db/schema.ts, drizzle.config.ts, drizzle/, package.json; decisiones D-04, D-17 y D-18; Context7 /drizzle-team/drizzle-orm."
---

# Drizzle en kintumed

**Estado (copia local y origin/develop, 2026-10-24; cifras verificadas en ambas):** 31 tablas en `src/db/schema.ts`; migraciones `drizzle/0000` a `0012` más `meta/`; `drizzle-orm` 0.45.3 y `drizzle-kit` 0.31.11 fijados en `package.json`.

## Ruta de migraciones (D-04, AGENTS.md)
1. DDL en `src/db/schema.ts`.
2. `pnpm db:generate` (`drizzle-kit generate`) escribe el SQL en `drizzle/`. No abre conexión.
3. `pnpm db:migrate` (`drizzle-kit migrate`) aplica `drizzle/`. Necesita `DATABASE_URL` en el entorno, nunca en el repo.
4. RLS, triggers, vistas y funciones SQL van a mano en `supabase/migrations/`. En producción se aplica `drizzle/` primero.
- No uses `drizzle-kit push`, ni con `--force`: cambia la base sin archivo de migración. Es operación destructiva; pide confirmación diciendo contra qué base apunta (AGENTS.md).
- No edites una migración aplicada: agrega una nueva.
- En CI el orden es Drizzle y luego Supabase (D-41).

## Convenciones del esquema (lo que ya hay)
- Catálogos: `smallint("id").primaryKey()`, el patrón mayoritario. Entidades: `uuid("id").primaryKey().defaultRandom()` cuando la base genera el id; si no, el id llega desde la aplicación o desde una función SQL.
- Textos: `text(...)` con CHECK de largo. D-17: el `varchar(n)` del diccionario pasa a `text` con ``check("<tabla>_<columna>_largo", sql`char_length(columna) <= n`)``. Excepción documentada: `auditoria_acceso.recurso`.
- Restricciones en la tercera posición de `pgTable`, como arreglo: ``pgTable("x", {...}, () => [check("x_y", sql`...`)])``. Es la forma que usa el repo con Drizzle 0.45.3. Context7 también muestra la forma de objeto en changelogs antiguos: no mezcles las dos formas en un mismo archivo.
- Timestamps: `timestamp(..., { withTimezone: true })`. Marcas en UTC con zona (Informe 2 Tabla 35, ISO 8601).
- Dominios cerrados: `check(..., inValues(columna, VALORES))`. Los catálogos administrables viven en tablas, no en código (AGENTS.md).
- Llaves foráneas: `.references(() => tabla.id)`. El repo no declara `onDelete`. El Informe 2 (Tabla 40) pide `ON DELETE RESTRICT`; el comportamiento por defecto es NO ACTION. Si el dueño confirma RESTRICT, decláralo en un cambio aparte.

## Antes de cerrar un cambio de esquema
- Lee el SQL que genera `pnpm db:generate` antes de aplicarlo.
- Cada FK debe tener un índice que la encabece (D-18).
- Corre `pnpm check` y `pnpm test`; si toca RLS o datos, también `pnpm test:integration` (AGENTS.md).
- Semillas y fixtures solo sintéticas.

## Lo que esta skill no cubre
- RLS, políticas y rendimiento de consultas: `supabase-postgres-best-practices` (D-18).
- Autenticación, sesión, claves y funciones `SECURITY DEFINER`: `supabase-auth-ssr`.

Las referencias «Informe 2» apuntan al documento del proyecto, que vive fuera del repo.
