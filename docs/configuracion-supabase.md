# Configuración de Supabase

Elemento de configuración EC-07. El piloto usa `kintumed-prod` y la base local en Docker. KIN-034 está cerrada;
D-124 descartó staging. La configuración vigente del piloto está en [despliegue](despliegue.md). Las referencias
a `kintumed-staging` en esta guía son históricas y no autorizan crear un proyecto.

## Topología vigente

- Proyecto remoto del piloto: `kintumed-prod`.
- Entorno local desechable: Supabase CLI en Docker.
- No hay un proyecto remoto de staging.

## Región y plan

- Región: `sa-east-1` (São Paulo).
- Plan: Free durante el piloto académico.
- El plan Free no incluye respaldos. El `pg_dump` de `.github/workflows/backup.yml` (KIN-033) solo se ejecuta a mano
  mientras no haya cuota de GitHub Actions (D-114): hoy no hay respaldo nocturno automático.
- Un proyecto Free se pausa tras una semana sin actividad. Lo mitiga el cron diario `/api/cron/keep-alive` de Vercel, que
  exige `CRON_SECRET` en Production (sin ella respondía 401 y el proyecto se pausó el 5-dic-2026).

## Configuración de Auth (KIN-003)

La autenticación opera mediante Supabase Auth con `@supabase/ssr` y sesiones basadas en cookies seguras en el servidor Astro:

- **Proveedor:** Email y contraseña (cuentas sintéticas de prueba).
- **Confirmación de correo:** desactivada en la configuración local para permitir pruebas con cuentas sintéticas.
  La configuración actual de Auth en producción requiere verificación del dueño; no se inspeccionó el panel.
- **Duración de sesión:** JWT estándar de 3600 segundos (1 hora) con refresco automático transparente mediante cookies `HttpOnly`, `SameSite=Lax` y flag `Secure` en producción (`src/lib/supabase/server.ts`). El `access_token` que la isla de la bandeja pide para Realtime también dura hasta 3600 s; el residual y sus mitigaciones están en D-37 (`docs/decisiones.md`): no hay `refresh_token` en JS, el cliente no persiste la sesión y el endpoint valida origen y responde `no-store`.
  El cliente de servidor usa los métodos `getAll`/`setAll` de `@supabase/ssr` (los métodos `get`/`set`/`remove` están deprecados y pierden refrescos de sesión) y el middleware copia a cada respuesta las cabeceras anticaché que la librería entrega al escribir la sesión.
- **Roles en JWT y prevención de escalada de privilegios:** La fuente exclusiva y no editable por el cliente para el rol institucional del usuario es `app_metadata.role` (controlado estrictamente por el servidor). Por motivos de seguridad y control de acceso, `user_metadata` NUNCA se utiliza como fuente de rol; cualquier intento de inyectar o alterar el rol vía `user_metadata` es rechazado retornando `null`. El rol se valida exhaustivamente contra `USER_ROLES` (`operadora`, `gestor_cama`, `tripulacion`, `jefatura`, `admin`, `auditor`).
- **Fuente del rol y cuentas inactivas:** `app_metadata.role` no se edita a mano. El trigger `usuario_sincronizar_rol_jwt` (`supabase/migrations/00004_sincronizar_rol_jwt.sql`) lo escribe desde `usuario.rol_id` y lo elimina cuando `usuario.activo = false`. Así el middleware (JWT) y RLS (`rol_actual()`) leen el mismo rol, y una cuenta inactiva no inicia sesión (CU-01, Tabla 76 del Informe 2). Para crear una cuenta: crear el usuario en Supabase Auth y luego su fila en `usuario`.
- **Auditoría y bloqueo temporal (CU-01):** `/api/auth/login` registra cada intento en `auditoria_acceso` (`accion` `login` o `login_bloqueado`, `resultado` `exito` o `rechazo`, IP y navegador) con el cliente `service_role` de `src/lib/supabase/admin.ts`, que solo se usa en el servidor. La cuenta se identifica en `recurso` como `cuenta:<HMAC-SHA256 del correo normalizado>`, usando `AUDIT_HMAC_KEY` solo en el servidor y sin guardar el correo. Si la clave falta o está vacía, el login devuelve 503 antes de consultar la bitácora o autenticar. Tras 5 rechazos consecutivos la cuenta queda bloqueada 15 minutos (HTTP 429). Si la bitácora no responde, el login devuelve 503 y no autentica. Requiere `SUPABASE_SERVICE_ROLE_KEY` y `AUDIT_HMAC_KEY` en el servidor.
- **Cierre de sesión seguro y salvaguarda offline (KIN-044):** `/api/auth/logout` solo acepta POST y exige
  confirmación explícita. Sin ella, conserva la sesión y muestra los eventos pendientes. Es la política provisional
  de KIN-044; la decisión final del dueño sigue pendiente.
- **Middleware y RBAC:** `src/middleware.ts` intercepta las solicitudes SSR, verifica la validez del usuario contra `supabase.auth.getUser()`, e inyecta la sesión en `Astro.locals.user`. Rutas protegidas (`/consola`, `/pwa`, `/admin`) exigen autenticación previa y restringen accesos según matriz de roles; cualquier solicitud no autorizada es redirigida a `/login`.

### Recuperación y avisos de seguridad por correo (D-136)

La app ya implementa `/recuperar-clave`: respuesta genérica, enlace de recuperación de un solo uso con `token_hash`,
cambio de contraseña, auditoría y cierre de las demás sesiones. La sesión temporal del flujo queda en una cookie
`HttpOnly`, `SameSite=Strict`, firmada por 15 minutos. Auth local usa las plantillas de
[`supabase/templates/`](../supabase/templates/): recuperación, contraseña cambiada y factor MFA agregado o quitado.

**El proyecto remoto no queda listo solo con este código.** El dueño configura manualmente en Supabase `kintumed-prod`
un SMTP propio y, en Auth, habilita `password_changed`, `mfa_factor_enrolled` y `mfa_factor_unenrolled`. Debe copiar
las plantillas al editor del proyecto y verificar el remitente y la entrega. El plan gratuito no permite cambiar las
plantillas sin SMTP propio: hasta entonces el enlace de recuperación no funciona en el remoto y la contraseña se
restablece desde administración (D-131). Las redirecciones `https://kintumed.sbravo.app/auth/recuperacion` y
`https://kintumed.vercel.app/auth/recuperacion` ya están permitidas. Los datos del proveedor se ingresan directamente en el panel y nunca se guardan
en Git, archivos `.env` versionados, issues ni conversaciones.

La prueba de puesta en marcha usa una cuenta y correo sintéticos: solicitar el enlace, abrirlo y pulsar «Verificar
enlace», comprobar que el primero funciona y que el mismo enlace no se puede reutilizar, cambiar la contraseña,
confirmar el cierre de otras sesiones y revisar los avisos de cambio de contraseña y alta/baja de MFA. El primer GET
no consume el OTP para que el prefetch del correo no invalide el enlace. Guardar fecha, commit y veredicto sin
direcciones de correo ni tokens. Hasta realizar esa prueba, recuperación y notificaciones cuentan como implementadas
en código, pero no verificadas en producción.

## Aplicar migraciones (drizzle/ y luego supabase/migrations/)

Ruta única, en este orden:

1. El esquema DDL se edita en `src/db/schema.ts`.
2. `pnpm db:generate` produce el SQL versionado en `drizzle/`.
3. `pnpm db:migrate` aplica el DDL (con `DATABASE_URL` exportada).
4. RLS, triggers y vistas se escriben a mano en `supabase/migrations/` y se aplican después (`supabase db push`, previsto en KIN-002).

`pnpm db:migrate` debe correr con `DATABASE_URL` apuntando a la conexión directa (puerto 5432, IPv6; IPv4 solo con el
add-on de pago). Si la red es solo IPv4, usa el pooler de Supavisor en modo sesión (también puerto 5432). No uses el
modo transacción (6543) para migraciones. Ese puerto queda para la aplicación en Vercel, con prepared statements
desactivados porque el modo transacción no los admite.

Nunca se crea ni se cambia esquema desde el dashboard de Supabase, y no se edita una migración ya aplicada: se agrega otra.

## Desarrollo local (Supabase CLI en Docker)

Requisitos: Docker corriendo y `pnpm install`. La CLI va como devDependency fijada en 2.120.0.

1. `pnpm db:start`: levanta el stack local. Excluye storage, realtime, studio, edge, analytics, vector y pooler para
   caber en Docker de 4 GB. La bandeja (KIN-011) usa Realtime: para probarla, ejecuta
   `KIN_INCLUDE_REALTIME=1 pnpm db:start` (en PowerShell, `$env:KIN_INCLUDE_REALTIME="1"; pnpm db:start`). Es opt-in
   para no cambiar el default; sin Realtime la bandeja se actualiza con el respaldo de 30 s. La suite
   `pnpm test:integration` incluye una suscripción Realtime real para verificar RLS por rol, así que también exige
   este flag; los jobs `integration` y `e2e` de CI ya lo usan. Imprime claves locales de demo: no las copies a docs
   ni a commits.
2. Exportar `DATABASE_URL` desde `pnpm exec supabase status -o json` (campo `DB_URL`). No va a un `.env` versionado.
   En PowerShell: `$env:DATABASE_URL = "<DB_URL>"`. En cmd: `set DATABASE_URL=<DB_URL>`.
3. `pnpm db:migrate`: aplica `drizzle/` primero, igual que en producción.
4. `pnpm exec supabase migration up --db-url "$DATABASE_URL"`: aplica `supabase/migrations/` pendientes.
   En PowerShell usa `pnpm exec supabase migration up --db-url $env:DATABASE_URL`; en cmd, usa
   `pnpm exec supabase migration up --db-url %DATABASE_URL%`.
5. `pnpm db:seed` (obligatorio para usar la consola): carga los catálogos, incluidos los servicios de origen que las
   migraciones no insertan, y 200 casos sintéticos de traslado. El generador vive en `scripts/seed/` con semilla
   fija (`SEMILLA` en `scripts/seed/semilla.ts`), sin `Math.random` ni reloj: dos corridas dan los mismos ids, folios y
   marcas de tiempo. Es idempotente (`ON CONFLICT`): `evento` y `hito_atencion` usan `DO NOTHING`, mientras que las
   demás tablas usan `DO UPDATE` y se sobrescriben, porque la semilla es la fuente de verdad del dataset de demostración
   y un cambio manual en la base local se pierde al recargarla. `evento` y `hito_atencion` son inmutables: antes de
   cualquier escritura, una lectura compara todas las columnas de los ids ya existentes con el generador (jsonb por
   contenido y fechas por instante). Solo si coinciden se conservan con `DO NOTHING`; si alguno difiere, la transacción
   aborta sin mezclar versiones y pide `supabase db reset` **solo local**.
   No se resuelve borrando eventos ni deshabilitando triggers. El catálogo `rol` no se toca: lo crea la migración
   `00001` y el seed solo lo rellena si faltara. La historia de solicitud usa `transicionar`; los hitos no son estados.
   La CLI carga ese dominio con un resolver de Node acotado a su import de enums; no cambia los alias del proyecto.
   La URL de conexión sale siempre de `pnpm exec supabase status -o json`, no del `DATABASE_URL` del entorno, y se
   rechaza si el stack no reporta una base local. El comando nunca imprime la URL. Requiere los pasos 2 y 3.
6. `pnpm db:stop`: detiene el stack y conserva el volumen de datos.

Si la base local ya tiene tablas de pruebas anteriores, `pnpm db:migrate` falla por tablas existentes. Opciones: crear
otra base con `CREATE DATABASE` y apuntar `DATABASE_URL` a ella, o borrar el volumen (`pnpm exec supabase stop --no-backup`).

Regenerar el Docker desde cero: `pnpm exec supabase stop --no-backup` borra los volúmenes; luego se repiten los
pasos 1 a 5 (el paso 5 es obligatorio: sin él no hay servicios de origen). `pnpm db:start` pasa `SUPABASE_DB_MIGRATIONS_ENABLED=false` solo a ese comando. Sin eso,
`supabase/migrations/` se aplicaría antes del DDL de drizzle y `00001` fallaría: `public.rol` aún no existe.
No se cambia `supabase/config.toml`: con `[db.migrations] enabled = false`, `supabase db push` omitiría las
migraciones de producción. `pnpm db:start` pone `SUPABASE_DB_MIGRATIONS_ENABLED=false` solo en el proceso de
`supabase start`, en cualquier shell; no hace falta exportarla a mano. En Windows, el arranque del comando se prueba en
un runner real (job `windows` de CI, con un stub de pnpm); el stack de Supabase en Windows no está verificado.
Borrar el volumen destruye datos locales: confirmar antes.

Orden de migraciones: `supabase db reset` aplica `supabase/migrations/` sobre una base vacía, antes del DDL de `drizzle/`.
Aunque el error de incompatibilidad pida `supabase db reset` local, **no ejecutarlo directamente** mientras RLS o
triggers dependan de tablas (aclaración 3 de `docs/decisiones.md`): no reconstruye por sí solo este repositorio. Si ya se ejecutó, la base queda vacía y el error en `00001` es el esperado:
continuar con los pasos 3 a 5 de la sección de desarrollo local.
La recuperación compatible es la reconstrucción de volúmenes descrita arriba y repetir los pasos 1 a 5, con DDL
antes de RLS. Toda reconstrucción destruye datos: requiere confirmación explícita contra la base local correcta;
nunca ejecutar un reset remoto. Esta corrección no añade un comando automático de recuperación.

## Cuenta E2E de tripulación (local)

CP-05 es de solo lectura: en local, el dueño provisiona Auth manualmente antes de
ejecutar el spec; en CI lo hace el paso de D-90 (al final de esta sección). El test no
llama Auth Admin ni usa `service_role`, y no crea perfiles o asignaciones. Los intentos
de login de la aplicación sí generan su auditoría.

1. Verificar `docker info` y después `pnpm exec supabase status -o json`. Usar
   únicamente el proyecto local `kintumed` (`127.0.0.1:54322` para PostgreSQL).
   Tomar `API_URL`, `DB_URL` y `SERVICE_ROLE_KEY` en memoria, sin imprimir claves
   ni crear `.env`. No reiniciar ni limpiar la base para esta provisión.
2. Comprobar por SELECT el usuario seed `0208b793-90a0-47d1-a566-73f49fc19028`:
   nombre «Usuario sintético KIN-006 tripulacion», activo y rol `tripulacion`.
   No crear ni modificar `public.usuario` o `tripulante_atencion`.
3. Definir una contraseña sintética en `E2E_TRIPULACION_CLAVE` mediante entrada
   oculta de la terminal (`read -r -s E2E_TRIPULACION_CLAVE`) y después
   `export E2E_TRIPULACION_CLAVE`, solo en esa sesión. No incluir su valor en
   comandos guardados, documentación, capturas o commits.
4. Solo el dueño: comprobar primero si Auth ya contiene ese UUID. Si falta,
   enviar manualmente `POST <API_URL>/auth/v1/admin/users`, autenticado con la
   clave local del paso 1 en `apikey` y `Authorization: Bearer <clave local>`,
   con los campos `id` (el UUID seed), `email` (por
   ejemplo `tripulacion-kin006.e2e@kintumed.local`), `password` (el valor de
   `E2E_TRIPULACION_CLAVE`) y `email_confirm: true`. Copiar a `app_metadata.role`
   el código de rol leído de la fila seed, sin elegir otro rol: la fuente sigue
   siendo `public.usuario`. Esta copia inicial es necesaria porque el usuario
   seed existe antes de Auth; el trigger de sincronización se ejecuta al cambiar
   el perfil público, no al crear Auth. No cambiar el perfil para forzarlo.
   No ejecutar este paso desde el test. En CI lo ejecuta solo el paso de D-90. La
   [API oficial de Auth](https://github.com/supabase/auth/blob/master/internal/api/admin.go)
   admite el UUID explícito y esos campos. Si ya existe, conservar la cuenta y
   usar su contraseña sintética vigente; no duplicarla ni borrarla.
5. Verificar por SELECT que el UUID y correo Auth corresponden al usuario seed
   y que `raw_app_meta_data.role` coincide con el rol seed. En la misma sesión:
   `pnpm test:e2e tests/e2e/fat.spec.ts`. Pasar la ruta sin `--`: el runner local
   con ese separador lista toda la suite, no solo ese archivo. El spec obtiene el correo de Auth y
   elige la primera atención asignada por `numero_fat`, con desempate por UUID.
   Si falta la variable, la cuenta o una asignación, falla con un mensaje claro,
   sin skips ni provisión automática en el test. Al terminar, retirar la variable de la
   sesión con `unset E2E_TRIPULACION_CLAVE`.

En CI (D-90), el job `e2e` ejecuta el paso 4 antes de `pnpm test:e2e`: lee de `public.usuario`
el rol de la fila seed y exige `tripulacion`, crea la cuenta con una clave aleatoria por
corrida (enmascarada con `::add-mask::`) y la exporta a `E2E_TRIPULACION_CLAVE` solo para
ese job. Usa la clave `service_role` del stack local efímero, nunca un secret del repositorio.

## Aplicación en producción (trabajo humano)

La aplicación de migraciones es trabajo del dueño y sigue
[el procedimiento vigente](despliegue.md#aplicar-el-esquema-a-la-base-del-despliegue). No crear staging ni usar
este documento para apuntar a otra base.

`supabase/config.toml` rige el stack local. La configuración de Auth de producción reside en Supabase y no se
verificó en esta revisión.

Paridad de Auth local (KIN-009): `supabase/config.toml` declara `[auth.email] enable_signup = true`, que activa el proveedor
de correo para el inicio de sesión con contraseña, como en producción. El registro público sigue cerrado con
`[auth] enable_signup = false`. Con el proveedor apagado, `signInWithPassword` responde `email_provider_disabled`.

E2E (`pnpm test:e2e`, Playwright): requiere Docker, `pnpm db:start` (con `KIN_INCLUDE_REALTIME=1` para la
bandeja), migraciones y semilla como en el paso 5. El servidor lo levanta `scripts/e2e/servidor-dev.mjs` en el
puerto 4331 y toma las claves de `supabase status` en memoria; no escribe `.env`. El job `e2e` de CI corre el mismo
flujo con Realtime activo.

Prueba del esquema: `pnpm test` incluye `src/db/esquema.test.ts`. Levanta `postgres:17` en un contenedor
`kintumed-esquema-test`, aplica `drizzle/` y comprueba los rechazos. Requiere Docker corriendo; sin Docker, la suite falla.

## Variables de entorno (solo nombres; los valores van en la plataforma)

Los nombres están en `.env.example` y se explican en `docs/configuracion-entornos.md`. Los valores reales se cargan en Vercel y en el panel de Supabase, nunca en el repositorio. La clave `service_role` no sale del servidor.
