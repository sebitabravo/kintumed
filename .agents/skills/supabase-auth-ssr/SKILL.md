---
name: supabase-auth-ssr
description: Úsala al tocar auth, sesión, middleware SSR, claves de Supabase o funciones SECURITY DEFINER en kintumed (src/lib/supabase/, src/middleware.ts, src/pages/api/auth/). RLS y rendimiento van por supabase-postgres-best-practices; migraciones, por la ruta única de AGENTS.md.
license: MIT
metadata:
  author: kintumed
  version: "1.0.0"
  source: "Derivada de supabase/agent-skills, skills/supabase v0.1.2 (MIT, ver LICENSE). Reescrita en español, no copiada."
---

# Supabase: auth, sesión y claves en kintumed

Antes de cambiar auth, claves o funciones SQL de privilegio, lee `AGENTS.md`: restricciones inquebrantables y ruta única de migraciones. Las políticas RLS, tipos, índices y rendimiento van por `supabase-postgres-best-practices` (D-18 en `docs/decisiones.md`). Esta skill manda en auth, claves y funciones `SECURITY DEFINER`.

## Clientes y claves

- Navegador: `createBrowserClient` en `src/lib/supabase/client.ts`, con la clave `anon`. Úsalo solo en código que corre en el navegador.
- Servidor: `crearClienteServidor` en `src/lib/supabase/server.ts`, que usa `createServerClient` con `getAll` y `setAll`. No uses `get`, `set` ni `remove`: están deprecados en `@supabase/ssr`.
- Service role: solo en `src/lib/supabase/admin.ts`, nunca en código de cliente (D-06). Su variable (`SUPABASE_SERVICE_ROLE_KEY`) no lleva prefijo `PUBLIC_`, porque Astro incluye en el bundle del cliente toda variable `PUBLIC_*`.
- Variables públicas: `PUBLIC_SUPABASE_URL` y `PUBLIC_SUPABASE_ANON_KEY`. Los nombres están en `.env.example`. Nunca leas un `.env` real.
- La skill oficial prefiere "publishable key" y trata `anon` como compatibilidad. Renombrar claves o cambiar su tipo es decisión del dueño; no lo hagas por tu cuenta.
- `@supabase/ssr` y `@supabase/supabase-js` van con versión exacta en `package.json`. No pongas `^`.

## Sesión en el servidor

- El middleware crea el cliente por request y valida al usuario con `getUser()` antes de devolver la respuesta. Así `@supabase/ssr` puede refrescar la sesión y escribir cookies.
- Para autorizar en el servidor usa `getUser()`: consulta al servidor de Auth en cada llamada. `getSession()` lee la cookie sin red. No cambies de método sin decisión: el cambio altera la garantía de revocación. `getClaims()` no está evaluado en esta skill.
- `@supabase/ssr` entrega cabeceras en `setAll`. Esas cabeceras deben llegar a la respuesta: el middleware las copia a `respuesta.headers`. Si agregas otra ruta que escriba sesión, replica ese paso.
- El cierre de sesión usa `signOut({ scope: "local" })`, que solo cierra la sesión actual. No uses `scope: "global"` sin decisión.

## Roles

- El rol sale de `app_metadata.role` mediante `obtenerRolDesdeUsuario` en `src/lib/auth.ts`. Nunca uses `user_metadata`: el propio usuario puede editarlo.
- Solo se acepta un rol de `USER_ROLES`. Cualquier otro valor da `null`, y el middleware no concede acceso.
- El middleware deriva el rol del usuario que devuelve `getUser()`, no de claims del JWT. Si alguien agrega lectura de claims, revisa antes el refresco del token.

## Revocación

- Revocar una sesión es borrar sus filas en `auth.sessions`. Lo hacen `admin_revocar_sesiones` y la desactivación de cuentas (migración `00031`).
- D-61 fija que un access token ya emitido sigue válido hasta que expire, y que la pantalla lo informa.
- Con `jwt_expiry` de 3600 segundos, ese plazo cumple el máximo de una hora de DESIGN.md solo si el proyecto hospedado usa el mismo TTL. `supabase/config.toml` aplica solo al entorno local: verifícalo en el panel antes de documentarlo.
- Un corte inmediato no está probado. Si alguien promete un corte menor a una hora, primero prueba que `getUser()` rechace un token con la sesión borrada.
- Antes de borrar una cuenta con sesiones activas, revoca esas sesiones. Borrar al usuario no invalida los tokens ya emitidos.

## Funciones SECURITY DEFINER

- Usa `SECURITY DEFINER` solo cuando no haya alternativa. Toma `registrar_solicitud` (`supabase/migrations/00021_registrar_solicitud.sql`) como plantilla:
  1. `SET search_path = ''` y nombres de objeto completos dentro del cuerpo.
  2. Dentro del cuerpo, `auth.uid()` no nulo y `public.rol_actual()` con el rol esperado. No confíes en un identificador que llegue como parámetro.
  3. `REVOKE ALL ... FROM PUBLIC, anon, authenticated`.
  4. `GRANT EXECUTE` solo al rol que la necesita.
- Sin esos cuatro pasos, una función `SECURITY DEFINER` en `public` es un bypass de RLS que cualquier cliente puede llamar por RPC.
- Las políticas y el rendimiento de RLS no se repiten aquí: síguelos en `supabase-postgres-best-practices`.

## Migraciones (fuera de esta skill)

- La ruta es única y está en `AGENTS.md`: DDL en `src/db/schema.ts`, `generate` a `drizzle/`, y RLS, triggers, vistas y funciones SQL a mano en `supabase/migrations/`.
- Para cambios de esquema no uses `supabase migration new`, `supabase db pull`, `apply_migration`, ni `execute_sql` o `supabase db query` con DDL. La skill oficial los recomienda y chocan con la ruta única.
- No edites una migración aplicada: agrega una nueva.

## Verificación

- `supabase db advisors` requiere CLI 2.81.3 o superior. El proyecto usa 2.120.0 en devDependencies.
- Las pruebas de RLS corren contra Postgres real, sin skips (`AGENTS.md`).
- Antes de documentar un plazo de revocación, mídelo con una prueba.

## Lo que esta skill no decide

- El tipo de clave (`anon` o publishable).
- La configuración del proyecto hospedado en Supabase.
