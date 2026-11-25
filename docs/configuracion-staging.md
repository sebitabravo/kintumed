# Configuración de staging (`develop`)

Guía para el dueño del repositorio (KIN-034). Staging usa un segundo proyecto Supabase **Free** y un proyecto
Vercel separado que despliega `develop`. Usa solo datos y cuentas sintéticas. Esta guía no acredita un despliegue.

## Índice

1. [Crear Supabase y Vercel](#crear-supabase-y-vercel)
2. [Aplicar Drizzle, RLS y semilla](#aplicar-drizzle-rls-y-semilla)
3. [Verificar salud y mantener el proyecto activo](#verificar-salud-y-mantener-el-proyecto-activo)
4. [Ejecutar las pruebas de staging](#ejecutar-las-pruebas-de-staging)
5. [Archivar evidencias](#archivar-evidencias)

## Crear Supabase y Vercel

1. En Supabase, selecciona **New project**: nombre `kintumed-staging`, plan **Free**, región São Paulo
   (`sa-east-1`). Usa una contraseña de base exclusiva de staging y guárdala en el gestor de secretos.
   Anota la referencia del proyecto y comprueba que no coincida con la de la base de producción.
2. En Vercel, selecciona **Add New → Project**, importa este repositorio como `kintumed-staging` y elige **Astro**.
   Configura Node.js 22.x, `pnpm install --frozen-lockfile` para instalar y `pnpm build` para compilar. Selecciona
   São Paulo (`gru1`) como región de funciones. Hobby es para uso no comercial y sujeto a elegibilidad de Vercel.
3. En el **proyecto de staging**, abre **Settings → Environments → Production → Branch Tracking** y selecciona
   `develop`. Usa el dominio de ese proyecto en **Settings → Domains** como origen canónico de staging. No uses
   el despliegue inicial de la importación si quedó asociado a otra rama. Aquí **Production** es el nombre de la
   modalidad de Vercel que activa el cron, no la producción de Kintumed. No cambies la configuración de `main`.
4. En **Settings → Environment Variables** del proyecto de staging, carga las variables de la tabla en
   **Production** de ese proyecto. No marques Preview ni Development con estos valores. Las variables sin
   prefijo `PUBLIC_` son solo de servidor; marca como sensibles las que guardes en Vercel.

| Variable | Valor y origen |
| --- | --- |
| `PUBLIC_SUPABASE_URL` | **Project URL** del proyecto de staging, en **Connect** o **Settings → Data API**. |
| `PUBLIC_SUPABASE_ANON_KEY` | Clave heredada `anon` de staging, en **Settings → API Keys → Legacy API Keys**. |
| `SUPABASE_SERVICE_ROLE_KEY` | Clave heredada `service_role` de staging, en la misma sección; solo servidor. |
| `AUDIT_HMAC_KEY` | Secreto exclusivo de staging, generado en un gestor de secretos; no viene de Supabase. |
| `CRON_SECRET` | Otro secreto aleatorio de al menos 32 caracteres, generado en el gestor; autoriza Vercel Cron. |

No cargues `DATABASE_URL` en Vercel: se usa desde la shell para migrar, respaldar y sembrar staging, no en Astro.
Sale de **Connect** en Supabase; completa la contraseña en la URI del panel, codificada para URL, y usa TLS.
Nunca copies claves de otro proyecto, imprimas variables ni las guardes en Git.

5. En Supabase, ve a **Authentication → Providers**: habilita Email/Password, desactiva el registro público
   y la confirmación de correo para cuentas sintéticas. Conserva una longitud mínima de 12 caracteres.
   En **Authentication → URL Configuration**, fija **Site URL** y la única redirección permitida al origen
   canónico HTTPS de staging. Verifica estos valores según la [guía de Auth](configuracion-supabase.md).
6. Aplica las migraciones del paso siguiente y después despliega desde **Deployments** el commit de `develop`.
   Comprueba en Vercel el SHA, la rama y el dominio asignado. Los cambios de variables requieren redesplegar.

## Aplicar Drizzle, RLS y semilla

Usa el mismo script del despliegue, `scripts/db/aplicar-esquema.sh`, con la URI directa de **este** proyecto
(`db.<referencia-staging>.supabase.co`), nunca la de `kintumed-prod`. El comando y las comprobaciones
posteriores están en [despliegue](despliegue.md#aplicar-el-esquema-a-la-base-del-despliegue). No lo encadenes
con `supabase db push`: el script ya aplicó `supabase/migrations/`. La semilla, si `KIN_SEMILLA_DEMO=si`,
sigue siendo la de KIN-006 y no restablece una base con datos operativos. Los pasos de abajo son la secuencia
manual equivalente si necesitas el `--dry-run`.

Desde el checkout de `develop` que vas a desplegar, con Node.js 22, pnpm y la CLI incluida en las dependencias:

1. **Drizzle:** aplica el SQL ya versionado en `drizzle/`; no hace falta `pnpm db:generate` para desplegar.
2. **RLS, triggers y vistas:** revisa y aplica `supabase/migrations/` después de Drizzle. Usa conexión directa
   (5432, requiere IPv6 en Free) o **Session pooler** (5432 si solo hay IPv4), nunca Transaction pooler (6543).
   Comprueba la referencia de staging en **Connect** antes de pegar la URI y revisa el plan antes de confirmar.
   Trabaja en una shell privada sin trazado; no compartas el historial de sesión ni el listado de procesos.

   ```bash
   pnpm install --frozen-lockfile
   read -r -s -p 'URI PostgreSQL de staging: ' DATABASE_URL
   printf '\n'
   export DATABASE_URL
   pnpm db:migrate && pnpm exec supabase db push --db-url "$DATABASE_URL" --dry-run
   ```

   Si Drizzle terminó bien, el plan es el esperado y el destino sigue siendo staging, ejecuta:

   ```bash
   pnpm exec supabase db push --db-url "$DATABASE_URL"
   unset DATABASE_URL
   ```

   Si algo falla, detente; no cambies el esquema desde el dashboard, no edites migraciones aplicadas y no
   hagas un reset remoto. Verifica que ambos historiales de migración incluyan las versiones esperadas.
3. **Semilla KIN-006 (`20260302`):** después de aplicar las migraciones, carga los 200 casos solo en un staging
   dedicado, recién migrado y sin datos operativos. La semilla transaccional puede actualizar filas del fixture
   si ya existen; no la uses para restablecer una base ni para sobrescribir una corrida previa.

   Para esta carga usa **Connect → Direct connection** (puerto 5432, base `postgres`): el host directo
   identifica un único proyecto. En el plan Free requiere conectividad IPv6. Verifica el host
   `db.<referencia>.supabase.co` en el panel de staging, compáralo con producción y pon **solo staging** en
   `KIN_SEED_HOSTS_PERMITIDOS` (host exacto, sin puerto; admite varios separados por comas). La conexión valida
   el certificado TLS; si falta la CA, usa `NODE_EXTRA_CA_CERTS` con el certificado oficial de Supabase, nunca
   desactives la validación. La URI admite `sslmode=require` o `sslmode=verify-full` como único parámetro.
   Si la red no tiene IPv6, no uses este host: sigue el caso de abajo.

   Desde Bash, sin trazado y con el host de ejemplo sustituido por el del panel:

   ```bash
   (
     read -r -s -p 'URI PostgreSQL directa de staging: ' DATABASE_URL || exit 1
     printf '\n'
     export DATABASE_URL
     KIN_SEED_HOSTS_PERMITIDOS=db.referenciastaging.supabase.co KIN_SEED_CONFIRMAR=si \
       pnpm db:seed --permitir-remoto
   )
   ```

   **Red sin IPv6.** En el plan Free el host directo es solo IPv6. Sin IPv6 la conexión falla con
   `connect EHOSTUNREACH`. No uses el puerto 6543: es modo transacción y las inserciones necesitan sesión.
   En **Connect → Session pooler** copia la URI del puerto 5432. El host (`*.pooler.supabase.com`) es
   regional y puede servir otros proyectos: el usuario debe ser `postgres.<referencia>` de staging, no de
   producción. La semilla solo lo acepta con las dos habilitaciones, `KIN_SEMILLA_POOLER=si` y ese host en
   `KIN_SEED_HOSTS_PERMITIDOS`. Sin una de las dos, mantiene el rechazo. `KIN_SEMILLA_DEMO=si` en
   `scripts/db/aplicar-esquema.sh` sigue exigiendo el host directo; en esta red aplica el esquema sin esa
   variable y carga la semilla con este comando (sustituye el host si el panel muestra otro):

   ```bash
   (
     read -r -s -p 'URI del pooler de sesión (5432) de staging: ' DATABASE_URL || exit 1
     printf '\n'
     export DATABASE_URL
     KIN_SEMILLA_POOLER=si \
       KIN_SEED_HOSTS_PERMITIDOS=aws-0-sa-east-1.pooler.supabase.com \
       KIN_SEED_CONFIRMAR=si \
       pnpm db:seed --permitir-remoto
   )
   ```

   El comando muestra el host antes de conectar, no la URI. Sin `--permitir-remoto`, `pnpm db:seed` ignora
   `DATABASE_URL` y sigue usando el `DB_URL` del stack local obtenido con `supabase status -o json`.
   Si falla, detente: no hagas un reset, no deshabilites RLS ni triggers manualmente y no importes un dump
   completo. La sonda de salud no valida el fixture.
4. Una vez cargado el fixture, comprueba que haya exactamente 200 solicitudes y provisiona una **operadora**
   sintética activa. Vincula el usuario de Auth al UUID del perfil `public.usuario` de la semilla. Sigue el
   [patrón de provisión del repo](configuracion-supabase.md#cuenta-e2e-de-tripulación-local), pero solo en staging,
   con el UUID y el rol `operadora` leídos de la fila allí, no los de la tripulación. Verifica el rol y prueba el
   login. No copies contraseñas, claves `service_role` ni cookies a la evidencia.

## Verificar salud y mantener el proyecto activo

Con el origen canónico de staging, sin ruta ni barra final (reemplaza el dominio de ejemplo):

```bash
STAGING_ORIGIN=https://staging.example.invalid
curl -fsS -i "$STAGING_ORIGIN/api/health"
curl -sS -i "$STAGING_ORIGIN/estado"
curl -fsS -i "$STAGING_ORIGIN/login"
```

- `/api/health`: espera HTTP 200, `estado: ok` y `base` y `auth` en `ok`. Un 503 indica degradación; anota
  qué sonda falló. Un 401 o una redirección de la plataforma no acreditan salud.
- `/estado`: la rama no implementa esa ruta. Registra la respuesta (404 esperado) como pendiente, no como
  fallo de Supabase ni como evidencia de salud. Usa `/api/health` para monitorear y `/login` (200) para comprobar
  el SSR público. Con la semilla y Auth listos, comprueba también el login sintético y la bandeja.
- Vercel solo ejecuta Cron en la modalidad **Production** de un proyecto, no en Preview. En el proyecto de
  staging revisa **Settings → Cron Jobs**: `vercel.json` programa `/api/cron/keep-alive` con `0 4 * * *`
  (a diario, hora UTC); en Hobby puede correr en cualquier minuto de esa hora. Vercel envía `CRON_SECRET` como
  Bearer. Verifica el 200 de la ruta en **Runtime Logs**, sin registrar la cabecera. Un 401 exige revisar el
  secreto; un 503, revisar Postgres y Auth. `vercel.json` también agenda el cierre mensual sobre esta base
  sintética. No confundas ninguno de estos crons con el respaldo ni con el monitor de disponibilidad.
- Para SLA-01, crea un monitor HTTP cada 5 min sobre `/api/health`, según [despliegue](despliegue.md). Si la
  protección de Vercel bloquea el monitor o los runners, acuerda acceso al dominio **solo de staging** antes de
  ejecutar. No guardes tokens de bypass en URLs ni desactives protecciones de producción.
- Supabase Free puede pausar el proyecto tras **7 días sin actividad**. Si se pausa, el cron o el monitor no
  sustituyen la reactivación: el dueño debe abrir el proyecto de staging en Supabase, pulsar **Restore project**
  (o **Resume**), esperar que esté activo y repetir salud, login y bandeja. Registra inicio y fin de la caída.
  Confirma el próximo 200 del cron antes de dar por restablecido el keep-alive.

## Ejecutar las pruebas de staging

**Nunca apuntes k6, Lighthouse ni ZAP a producción.** Comprueba el dominio y el SHA desplegado antes de correr,
usa datos sintéticos y no uses una IP, una URL de Preview arbitraria o un destino que redirija a producción.

### k6: carga de bandeja y detalle

Requiere k6 instalado, los 200 casos exactos de `20260302`, una operadora sintética y el mismo commit en el
runner y en Vercel. En `/login` de staging inicia sesión y copia el valor completo de la cabecera de solicitud
`Cookie` de una petición autenticada al mismo origen. No copies `Set-Cookie` ni exportes un HAR. En Bash:

```bash
read -r -s -p 'Cookie de staging: ' K6_COOKIE
printf '\n'
export K6_COOKIE
unset K6_BASE_URL
K6_ENV=staging K6_STAGING_ORIGIN="$STAGING_ORIGIN" pnpm test:k6
unset K6_COOKIE
```

Cierra la sesión. Conserva los 50 usuarios virtuales durante 10 minutos y todos los umbrales de
[rendimiento](rendimiento.md#qué-mide-la-corrida). Sin el fixture remoto no se puede acreditar esta prueba.

### Lighthouse: presupuestos de la página de login

Usa Chromium de Playwright (`pnpm exec playwright install chromium`, si falta). Ejecuta dos corridas sin sesión
previa contra la misma ruta pública; comprueba que el reporte mida `/login` en staging, sin redirecciones:

```bash
pnpm test:lighthouse "$STAGING_ORIGIN/login"
```

### ZAP: baseline pasivo

Usa el dominio HTTPS dedicado de staging, con `/login` público y HTTP 200 sin redirecciones:

```bash
ZAP_HOSTS_PERMITIDOS=staging.example.invalid pnpm test:zap --permitir-remoto "$STAGING_ORIGIN/login"
```

Reemplaza el host de ejemplo por el hostname exacto de `STAGING_ORIGIN`, sin protocolo, puerto ni comodines.
No incluyas producción en la lista ni uses tokens de bypass. Consulta
[las guardas del baseline remoto](seguridad.md#baseline-contra-staging). Un baseline local no acredita staging.

## Archivar evidencias

Registra fecha UTC, commit desplegado, entorno, alcance, resultado, umbrales y enlace a evidencia depurada.
Guarda los archivos en el espacio privado del equipo y solo el resumen y el enlace en Git. No archives cookies,
claves, cabeceras sensibles, HAR ni dumps de base como evidencia de pruebas. Registra los fallos y bloqueos.
Ninguno de los tres runners acredita por sí solo los [SLA propuestos](requisitos.md#acuerdos-de-nivel-de-servicio-sla).

- **k6 (CP-14 / KPI-S2) y Lighthouse (RNF-08):** guarda resumen, salidas y reportes según
  [rendimiento](rendimiento.md#archivo-de-evidencia-de-staging).
- **ZAP:** registra el resultado o el bloqueo de staging en [seguridad](seguridad.md#evidencia-de-staging).
- **SLA-01, SLA-02 y SLA-03:** archiva las mediciones y ensayos operativos por separado, con los criterios y
  destinos de [rendimiento](rendimiento.md#archivo-de-evidencia-de-staging); enlaza el control de roles y RLS
  desde [seguridad](seguridad.md#evidencia-de-staging).
