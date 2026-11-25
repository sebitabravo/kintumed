# Despliegue

**Pendiente de KIN-034:** no hay staging dedicado ni evidencia archivada del piloto. El proyecto Vercel
`sebitabravo-projects/kintumed` ya responde; la base nueva sigue vacía hasta
[aplicar el esquema](#aplicar-el-esquema-a-la-base-del-despliegue). La preparación de servicios externos
corresponde al dueño del repositorio.

- Para usar la aplicación sin desplegar: [entorno local del README](../README.md#entorno-local).
- Para preparar staging: [guía de staging](configuracion-staging.md). Usa el mismo script de esquema.

## Crear el proyecto en Vercel (región gru1)

1. Importar el repositorio en Vercel con el plan Hobby (uso no comercial durante el piloto).
   Para la implementación institucional corresponde Vercel Pro.
2. Preset: Astro. El adaptador `@astrojs/vercel` y `output: "server"` ya están en `astro.config.mjs`.
3. Región de las funciones: `gru1` (São Paulo).
4. Dominio: el `*.vercel.app` asignado.

## Variables de entorno en la plataforma

Cargar las variables según el proyecto y el entorno (ver [configuración de entornos](configuracion-entornos.md)
y [variables de staging](configuracion-staging.md#crear-supabase-y-vercel)). No guardar valores en el repositorio.

## Ramas y entornos

| Rama | Despliegue | Base de datos |
|---|---|---|
| `main` | Production del proyecto de producción | `kintumed-prod` |
| `develop` | Production del proyecto Vercel dedicado a staging | `kintumed-staging` |
| `feat/` o `fix/` con PR | Preview, si se habilita; no es el staging canónico | Solo sintética, nunca producción |

Con D-114 el CI solo tiene disparo manual y no arranca sin cuota. Mientras tanto, la verificación se hace en local
según [D-114](decisiones.md); eso no vuelve verdes los checks de GitHub. A `main` solo se llega tras la
validación docente.

## Deploy hook de `develop`

Hoy el despliegue de `develop` en el proyecto Vercel `sebitabravo-projects/kintumed` se dispara con un
**deploy hook**. Está en **Settings → Git → Deploy Hooks**, atado a la rama elegida al crearlo. La URL es un
secreto: no copiarla al repositorio, a un issue ni al chat. Revocar el hook no aplica el esquema ni cambia
las variables.

- **Revocar:** en esa lista, borra el hook de `develop`. La URL deja de crear despliegues. Los despliegues ya
  publicados no se eliminan.
- **Pasarlo a la rama de producción (`main`):** borra el hook de `develop` y crea otro con la rama `main`, o
  conecta el repositorio para que Production siga `main` sin hook. En **Settings → Environments →
  Production → Branch Tracking** deja `main`. Un hook no se reasigna: la URL de `develop` no despliega `main`.

## Aplicar el esquema a la base del despliegue

La base nueva está vacía: `/api/health` marca `base: degradado` porque `tipo_movil` aún no existe. No aplicar
el esquema desde el dashboard ni con `vercel env pull`. La integración marca sus valores como sensibles;
`vercel env pull` los bajaría a un archivo local o no los incluiría, y `DATABASE_URL` no es una variable de
Vercel. Copiar la cadena desde Supabase → **Settings → Database → Direct connection**.

Forma, con marcadores, nunca con la contraseña real:

```text
postgresql://postgres:<PASSWORD>@db.<referencia>.supabase.co:5432/postgres?sslmode=require
```

Codificar la contraseña para URL. El único parámetro admitido es `sslmode=require` o `sslmode=verify-full`.
El plan Free exige IPv6 para el host directo. No usar el pooler de transacción (puerto 6543) ni una URI local.
Si la red no tiene IPv6, el esquema puede ir por el pooler de sesión y la semilla va aparte:
[Red sin IPv6](#red-sin-ipv6).

Desde el checkout del commit desplegado (hoy, `develop`), un solo comando. Las barras continúan la misma
línea. El script imprime solo el host y no aplica nada si falta `KIN_ESQUEMA_CONFIRMAR=si`.
`KIN_SEMILLA_DEMO=si` carga catálogos y la semilla sintética; omitirlo si solo se quiere el esquema.

```bash
read -r -s -p 'URI PostgreSQL directa: ' DATABASE_URL; printf '\n'; \
  export DATABASE_URL KIN_ESQUEMA_CONFIRMAR=si KIN_SEMILLA_DEMO=si; \
  bash scripts/db/aplicar-esquema.sh || true; \
  unset DATABASE_URL KIN_ESQUEMA_CONFIRMAR KIN_SEMILLA_DEMO
```

No guardar la URI. No activar el trazado de la shell (`set -x`). El `|| true` no oculta el error: solo
permite retirar la URI aunque el script falle. Si falla, detenerse: no hay reset remoto.
Repetir el comando no borra la base; omite migraciones ya registradas.

### Red sin IPv6

En el plan Free, `db.<referencia>.supabase.co` es solo IPv6. Sin IPv6 la conexión falla con
`connect EHOSTUNREACH`. El esquema puede aplicarse con la URI del pooler de sesión (puerto 5432) si omites
`KIN_SEMILLA_DEMO`: ese script sigue exigiendo el host directo para cargar la semilla. No uses el puerto
6543 (modo transacción). Después, carga la semilla aparte. Sustituye el host si **Connect → Session pooler**
muestra otro. Hacen falta las dos habilitaciones: `KIN_SEMILLA_POOLER=si` y ese host en
`KIN_SEED_HOSTS_PERMITIDOS`. El host del pooler es regional: confirma que el usuario de la URI sea
`postgres.<referencia>` de este proyecto, no de producción.

```bash
(
  read -r -s -p 'URI del pooler de sesión (5432): ' DATABASE_URL || exit 1
  printf '\n'
  export DATABASE_URL
  KIN_SEMILLA_POOLER=si \
    KIN_SEED_HOSTS_PERMITIDOS=aws-0-sa-east-1.pooler.supabase.com \
    KIN_SEED_CONFIRMAR=si \
    pnpm db:seed --permitir-remoto
)
```

Al terminar, el script cuenta las tablas de `public`, comprueba `tipo_movil`, `clave_traslado` y
`solicitud_traslado`, y exige RLS habilitada y forzada en todas. Después, contra el dominio del piloto:

```bash
curl -fsS -i "https://<dominio-del-piloto>/api/health"
curl -fsS -i "https://<dominio-del-piloto>/login"
```

- `/api/health`: HTTP 200 y `{"estado":"ok","componentes":{"base":"ok","auth":"ok"}}`. Un `base:
  degradado` indica que la sonda no pudo leer `tipo_movil`.
- `/login`: HTTP 200.
- Login sintético: la semilla crea perfiles en `public.usuario`, no cuentas de Auth. El dueño vincula una
  cuenta sintética al UUID de la fila, como en
  [staging](configuracion-staging.md#aplicar-drizzle-rls-y-semilla). Sin contraseñas en Git ni en este
  documento. No usar un RUT ni un nombre real de paciente.

## Monitoreo con UptimeRobot (/api/health cada 5 min)

El endpoint de KIN-030 es `GET https://<dominio-del-piloto>/api/health` (en local: `http://localhost:4321/api/health`).
No requiere sesión y sus respuestas no se almacenan en caché (`Cache-Control: no-store`).

- **200:** `{"estado":"ok","componentes":{"base":"ok","auth":"ok"}}`. La aplicación, Postgres y Auth respondieron.
- **503:** `{"estado":"degradado","componentes":{"base":"degradado","auth":"ok"}}`, por ejemplo. La aplicación
  respondió, pero cada componente marcado `degradado` falló o agotó su tiempo de espera. Si ambos fallan,
  ambos se marcan `degradado`. El cuerpo no incluye detalles internos.

La configuración del monitor de KIN-030 requiere el despliegue: pendiente de KIN-034.

1. Crear un monitor HTTP en UptimeRobot que consulte esta URL cada 5 minutos y trate un 503 o la falta de
   respuesta como caída. Las consultas también sirven de keep-alive para el piloto en Supabase Free.
2. Configurar una alerta por correo y verificar que el equipo la reciba.
3. Registrar la disponibilidad mensual del piloto; objetivo: ≥ 99,0 % (KPI-S1, SLA-01).

## Tareas programadas (Vercel Cron)

`vercel.json` define dos peticiones `GET` para el despliegue de Production, con horarios en UTC:

| Ruta | Expresión | Cuándo |
|---|---|---|
| `/api/cron/keep-alive` | `0 4 * * *` | A diario en la hora de las 04:00 UTC |
| `/api/cron/cierre-mes` | `0 5 1 * *` | Día 1 de cada mes en la hora de las 05:00 UTC |

En Hobby la ejecución puede ocurrir en cualquier minuto de la hora indicada. El keep-alive usa las mismas sondas
que `/api/health` (200 sano, 503 degradado). No sustituye el monitor de 5 minutos para medir SLA-01.

Antes de desplegar, aplicar el esquema con el [comando único](#aplicar-el-esquema-a-la-base-del-despliegue)
(`drizzle/` primero, después `supabase/migrations/`). En staging, el mismo script y las
[comprobaciones de esa guía](configuracion-staging.md#aplicar-drizzle-rls-y-semilla).
Configurar `CRON_SECRET` en Production como variable de servidor, con un valor aleatorio de al menos 32 caracteres.
Vercel envía `Authorization: Bearer <CRON_SECRET>`. Las rutas no usan cookies ni sesión; sin secreto configurado
(o si el Bearer falta o no coincide) responden 401. No guardar el valor en Git ni imprimirlo en logs o terminal.

El cierre toma el mes calendario anterior en `America/Santiago`; a las 05:00 UTC el nuevo mes ya empezó en Chile.
Usa los filtros de período de indicadores y conserva el primer resumen, sin identificadores de personas y con
supresión RNF-12. El JSON se puede guardar como artefacto agregado; el cron no entrega un CSV/XLSX por sí solo:
la exportación de jefatura sigue en `/api/exportacion`. Un reintento devuelve el mismo resumen con
`yaCerrado: true`. Si falla el registro de auditoría después de persistir el corte, responde 503; un reintento
repara la auditoría sin recalcular. La base impide que dos invocaciones dupliquen el corte o su auditoría.

Verificación de cron pendiente de KIN-034. En Vercel, comprobar ambas tareas en **Settings → Cron Jobs** y filtrar
los **Runtime Logs** por ruta y ventana UTC. Buscar 200; si aparece 401, revisar el secreto sin inspeccionar la
cabecera. Para
el cierre también debe existir una fila del período en `cierre_periodo` y una en `auditoria_acceso`, con acción
`cierre_mes` y recurso `/api/cron/cierre-mes/AAAA-MM`. Revisar solo el período, el estado y la hora del registro.
Si hay un 503 del cierre, reintentar mientras ese mes siga siendo el período anterior: no acepta fechas por URL.

En local no hay cron. Con Supabase local y `pnpm dev` usando el mismo `CRON_SECRET` de prueba, invocar a mano:

```bash
curl -sS -i -H "Authorization: Bearer $CRON_SECRET" http://localhost:4321/api/cron/keep-alive
curl -sS -i -H "Authorization: Bearer $CRON_SECRET" http://localhost:4321/api/cron/cierre-mes
```

No usar `curl -v` ni activar el trazado de shell; ambos mostrarían la cabecera con el secreto. Repetir el segundo
`curl` y comprobar que solo cambie `yaCerrado` de `false` a `true` si la primera llamada creó un corte nuevo.

## Respaldo y restauración

El [workflow de respaldo](../.github/workflows/backup.yml) ejecuta `scripts/db/backup.sh` y guarda el `.dump` y su
`.dump.sha256` juntos como artefacto de GitHub Actions con **90 días** de retención. Solo se respalda el esquema
`public`; el dump no incluye Auth, Storage ni los historiales de migración. El artefacto no agrega cifrado propio.
Antes de habilitarlo, confirma que el acceso al repositorio y a sus artefactos esté restringido, que la política
permita 90 días y que se pueda restaurar en un destino aislado. Nunca uses datos reales.

**D-114: no hay respaldo nocturno automático.** El CI pasó a modo manual por falta de minutos de GitHub Actions.
El workflow de respaldo también queda solo con `workflow_dispatch`: no tiene cron y un disparo manual tampoco
arranca si no hay cuota. Una vez resuelta la cuota se podrá evaluar restituir `17 4 * * *` (04:17 UTC) en la rama
predeterminada y comprobar ejecuciones reales. Hasta entonces no se acredita un RPO de 24 h.

- **Hoy, sin Actions:** con Bash, Node y `pg_dump` 17 (o compatible con el servidor), carga `DATABASE_URL` del
  origen sintético autorizado en una shell privada. Para un origen remoto, usa conexión directa o pooler de sesión
  con TLS. Crea un directorio privado, ejecuta el script y guarda juntos los dos archivos en almacenamiento privado.

  ```bash
  read -r -s -p 'URL PostgreSQL del origen sintético: ' DATABASE_URL
  printf '\n'
  export DATABASE_URL
  BACKUP_DIR="$(mktemp -d)"
  bash scripts/db/backup.sh "$BACKUP_DIR"
  unset DATABASE_URL
  ```

- **Cuando haya minutos:** en **Settings → Secrets and variables → Actions**, configura el secreto `DATABASE_URL`
  del origen sintético y, solo tras cumplir los requisitos, la variable `KIN_BACKUP_ENABLED` en `true`.
  En **Actions → Respaldo PostgreSQL → Run workflow**, selecciona la rama aprobada. GitHub exige que el workflow
  exista en la rama predeterminada para ofrecer el disparo manual. Si la variable no vale `true`, solo corre
  `pending` para explicar lo que falta. Descarga el artefacto desde el run y, junto al `.dump.sha256`, verifica
  el hash con `sha256sum -c archivo.dump.sha256` o `shasum -a 256 -c archivo.dump.sha256` en macOS.

Los [runbooks de continuidad y respaldo](operacion/runbooks.md) describen los incidentes y el ensayo local. Para
el disparo, el destino y la retención del workflow, aplica esta sección en lugar de la programación anterior.

## Protección de ramas y CI obligatoria (D-40, D-41 y D-45)

Estado aplicado el 18-oct-2026 en `develop` y `main`:

1. Se exige PR antes del merge y **1 aprobación** de una persona distinta del autor; el dueño puede mergear
   su propio PR como administrador.
2. Se descartan las aprobaciones obsoletas al subir commits nuevos.
3. Se requieren los checks `typecheck`, `lint`, `test`, `build` e `integration`.
4. Se exige que la rama esté actualizada antes del merge.
5. La aplicación de las reglas a administradores está desactivada; CODEOWNERS no es requisito.

La configuración de GitHub la aplica el dueño. El check `integration` aparece en la lista de GitHub solo
cuando el job haya corrido al menos una vez en un PR.

## Checklist previa a demo (gate G6)

Archivo y ejecución de la checklist: pendiente de KIN-034. Debe incluir como mínimo: sin secretos en el repositorio,
`service_role` fuera del cliente y datos solo sintéticos.

## Ruta a la implementación institucional

El piloto opera con datos sintéticos. La operación real requiere una decisión institucional y legal
y cambios de software aprobados. Condiciones de entrada, en este orden:

1. **Autorización escrita del HHHA** (gate G0, KIN-043) y designación de la contraparte técnica.
2. **Base de licitud y medidas de seguridad** para datos de salud bajo la Ley N.º 21.719.
   La [Ley N.º 21.855](https://datos.bcn.cl/recurso/cl/ley/21855), publicada en el Diario Oficial el
   23 de noviembre de 2026, postergó la vigencia de la Ley N.º 21.719 al **15 de octubre de 2027**.
   Se requieren una evaluación de impacto y una política de retención.
   La excepción para fines históricos, estadísticos o científicos (art. 16 bis, inciso 2, letra c,
   y art. 16 quinquies) debe evaluarse con el texto literal de la BCN en KIN-045; no sustituye la
   autorización escrita del HHHA.
3. **Migración de esquema aprobada** para incorporar los datos identificables que el piloto no
   almacena por diseño (el paciente existe solo como código sintético).
4. **Planes de pago**: Vercel Pro y Supabase Pro (~$50.006/mes, Informe 2 Tabla 6). Los proyectos
   de pago de Supabase no se pausan por inactividad (documentación de Supabase); los respaldos
   automáticos de Pro vienen de la Tabla 6 del Informe 2 y se verifican en KIN-033.
5. **SLA firmados**: SLA-01, SLA-02 y SLA-03 pasan de propuesta del equipo a acuerdo con la
   jefatura de la unidad.

No se requiere reescribir la plataforma. Si la operación institucional se autoriza, sí serán
necesarios cambios aprobados de esquema y configuración para incorporar datos identificables; el
adaptador de Astro también puede cambiarse si el hospital exige alojar el sistema en sus servidores.
La portabilidad se apoya en PostgreSQL estándar y en que Drizzle genera SQL convencional.

## Orden de despliegue de las migraciones `00052` a `00054`

`00052` endurece los validadores del sync: el incidente exige descripción y la entrega «no conforme» exige observación.
Un evento que la PWA anterior dejó en la cola del dispositivo con el formato viejo se rechaza y queda en revisión.
Antes de desplegar, pida a la tripulación que sincronice los pendientes (la cola vacía) o descarte los eventos en
revisión desde el indicador de cola. Las migraciones de Drizzle (`drizzle/`) se aplican antes que las de `supabase/`.
