# Despliegue

Pasos previstos por la guía de arquitectura (§4 y §6). Todavía no están verificados: KIN-034 los ejecuta, los corrige si hace falta y archiva la evidencia. Crear servicios externos es trabajo humano; este documento solo describe los pasos.

## Crear el proyecto en Vercel (región gru1)

1. Importar el repositorio en Vercel con el plan Hobby (uso no comercial; válido mientras el proyecto esté en etapa de piloto). Para la implementación institucional corresponde Vercel Pro.
2. Preset: Astro. El adaptador `@astrojs/vercel` y `output: "server"` ya están en `astro.config.mjs`.
3. Región de las funciones: `gru1` (São Paulo).
4. Dominio: el `*.vercel.app` asignado.

## Variables de entorno en la plataforma

Cargar en Vercel las variables listadas en `.env.example`, una por entorno (ver `docs/configuracion-entornos.md`): Production con los valores de `kintumed-prod` y Preview con los de `kintumed-staging`. Los valores no se escriben en el repositorio.

## Ramas y entornos (main → prod, previews → staging)

| Rama | Despliegue | Base de datos |
|---|---|---|
| `main` | Vercel Production | `kintumed-prod` |
| `develop` y ramas `feat/` o `fix/` con PR | Vercel Preview | `kintumed-staging` |

El CI (`typecheck`, `lint`, `test`, `build`) debe estar en verde para mergear. A `main` solo se llega cuando el docente valida la iteración.

## Monitoreo con UptimeRobot (/api/health cada 5 min)

El endpoint de KIN-030 es `GET https://<dominio-del-piloto>/api/health` (en local: `http://localhost:4321/api/health`).
No requiere sesión y sus respuestas no se almacenan en caché (`Cache-Control: no-store`).

- **200:** `{"estado":"ok","componentes":{"base":"ok","auth":"ok"}}`. La aplicación, Postgres y Auth respondieron.
- **503:** `{"estado":"degradado","componentes":{"base":"degradado","auth":"ok"}}`, por ejemplo. La aplicación
  respondió, pero cada componente marcado `degradado` falló o agotó su tiempo de espera. Si ambos fallan,
  ambos se marcan `degradado`. El cuerpo no incluye detalles internos.

Pendiente humano de KIN-030, una vez disponible el despliegue (KIN-034):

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

Antes de desplegar, aplicar `pnpm db:migrate` al entorno correspondiente (ver `docs/configuracion-supabase.md`).
Configurar `CRON_SECRET` en Production como variable de servidor, con un valor aleatorio de al menos 32 caracteres.
Vercel envía `Authorization: Bearer <CRON_SECRET>`. Las rutas no usan cookies ni sesión; sin secreto configurado
(o si el Bearer falta o no coincide) responden 401. No guardar el valor en Git ni imprimirlo en logs o terminal.

El cierre toma el mes calendario anterior en `America/Santiago`; a las 05:00 UTC el nuevo mes ya empezó en Chile.
Usa los filtros de período de indicadores y conserva el primer resumen, sin identificadores de personas y con
supresión RNF-12. El JSON se puede guardar como artefacto agregado; el cron no entrega un CSV/XLSX por sí solo:
la exportación de jefatura sigue en `/api/exportacion`. Un reintento devuelve el mismo resumen con
`yaCerrado: true`. Si falla el registro de auditoría después de persistir el corte, responde 503; un reintento
repara la auditoría sin recalcular. La base impide que dos invocaciones dupliquen el corte o su auditoría.

En Vercel, comprobar ambas tareas en **Settings → Cron Jobs** y filtrar los **Runtime Logs** por ruta y por la
ventana UTC. Buscar 200; si aparece 401, revisar la configuración del secreto sin inspeccionar la cabecera. Para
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

KIN-033 (CP-15, SLA-01) apunta a recuperar el respaldo de la noche anterior: **RPO objetivo de hasta 24 h**,
si el respaldo diario termina y queda disponible, y **RTO menor que 4 h** hasta que el sistema vuelva a operar.
Los conteos son una comprobación necesaria, no una prueba de que la aplicación ya está operativa.

El workflow `backup.yml` tiene ejecución manual y cron a las 04:17 UTC. Queda deshabilitado mientras falten
un destino privado y duradero para los respaldos y un proyecto desechable para el ensayo de staging (KIN-034).
Una vez resueltos, configurar el secreto `DATABASE_URL` y la variable `KIN_BACKUP_ENABLED=true`.
El artefacto temporal de Actions dura 3 días y no reemplaza el almacenamiento definitivo. No habilitar el workflow
si el acceso a los artefactos no está restringido. Respaldar solo datos sintéticos y mantener los dumps en
almacenamiento privado; `backups/` está ignorado en Git. No subir dumps al repositorio desde ninguna ruta.

El respaldo lógico incluye **solo `public`**, el esquema del producto: definiciones, filas y secuencias con sus
valores. No exporta roles globales ni ACL y el ensayo no restaura los propietarios del origen. No incluye
`auth` ni `storage` (usuarios, sesiones, buckets y archivos son responsabilidad de la plataforma), ni `vault`,
`realtime`, `supabase_migrations`, `supabase_functions`, suscripciones ni publicaciones de Realtime. Si un dump
anterior contiene esos esquemas, no usarlo para este ensayo ni compartirlo; puede contener secretos.

**Limitación:** es un respaldo de la base de la app, no una recuperación integral de Supabase. Para el ensayo
portátil, `verify-restore.sh` omite las definiciones de políticas RLS que referencian roles y funciones de Auth;
las funciones de la app que llaman a Auth no se prueban al restaurar. No usar el resultado como base operativa:
recuperar Auth y Storage por separado y reponer permisos, políticas y Realtime antes de probar la app.

### Ensayo con destino PostgreSQL local desechable

**Está prohibido restaurar sobre producción, staging compartido o la base de desarrollo.** No usar túneles ni
redirecciones a servidores externos. Usar Bash, Node, `awk` y los mismos clientes PostgreSQL 17 (`pg_dump`,
`pg_restore`, `psql`) para Supabase y Postgres local; usar un cliente al menos tan nuevo como el servidor origen.
La cuenta de origen debe poder leer todas las filas, incluso con RLS forzada. En el destino usar una cuenta
local con permisos de creación en `public` y `BYPASSRLS` (p. ej. el superusuario local de PostgreSQL), no
`supabase_admin`.

1. Exportar `DATABASE_URL` con la URL de Postgres local o la conexión directa o pooler de sesión de Supabase
   (TLS obligatorio para orígenes remotos; el único parámetro admitido es `sslmode`). Para el stack local de
   Supabase, obtenerla sin mostrarla ni guardarla en un archivo (requiere `jq`):

   ```bash
   export DATABASE_URL="$(pnpm exec supabase status -o json | jq -er '.DB_URL')"
   BACKUP_DIR="$(mktemp -d)"
   scripts/db/backup.sh "$BACKUP_DIR"
   ```

   Con `DATABASE_URL` ya configurada para otro origen, ejecutar solo las líneas `BACKUP_DIR=…` y `backup.sh`.
   El script imprime `Dump:` con la ruta del archivo fechado y el SHA-256. Guardar el `.dump` y el `.dump.sha256`
   juntos. Si un respaldo falla, no usar el archivo parcial ni un dump que no tenga su checksum.

2. Crear una base nueva y vacía desde `template0` en un Postgres local. Ajustar el puerto y usuario al clúster
   local (p. ej. puerto `54322` para el de Supabase local). Si el nombre ya existe, elegir otro con prefijo
   `kintumed_restore_`; no reutilizar ni borrar la base preexistente. Ingresar la URL local del destino sin eco:

   ```bash
   RESTORE_DB=kintumed_restore_check
   RESTORE_PORT=5432
   RESTORE_USER=postgres
   createdb -h 127.0.0.1 -p "$RESTORE_PORT" -U "$RESTORE_USER" -W --maintenance-db=postgres -T template0 "$RESTORE_DB"
   read -r -s -p 'URL PostgreSQL de la base desechable local: ' RESTORE_DATABASE_URL
   printf '\n'
   export RESTORE_DATABASE_URL
   ```

3. Copiar en `DUMP` la ruta mostrada tras `Dump:` y ejecutar la verificación, solo con un dump de confianza:

   ```bash
   read -r -p 'Ruta del .dump: ' DUMP
   APPEND_ONLY_MAX_GROWTH=0 scripts/db/verify-restore.sh "$DUMP"
   ```

   Se valida el SHA-256 y que el índice incluya todas las tablas esperadas con sus datos, incluso las vacías.
   Se exige que `pg_restore` termine con código 0 en una sola transacción antes de comparar los conteos de
   todas las tablas de la app contra el origen. Suspender escrituras durante el dump y el ensayo para exigir
   igualdad exacta. Solo `evento` y
   `hito_atencion` permiten que el origen tenga más filas: fijar `APPEND_ONLY_MAX_GROWTH` a un máximo explícito
   por tabla si se esperan nuevas inserciones. Un destino con más filas nunca pasa. La comparación de conteos no
   valida la igualdad del contenido; el ensayo de staging debe además verificar que la aplicación arranque.

4. Registrar las salidas de dump, restore y conteos y el tiempo transcurrido. Confirmar el nombre de la base que
   se creó en el paso 2, y recién entonces eliminar **solo** esa base local desechable:

   ```bash
   dropdb -h 127.0.0.1 -p "$RESTORE_PORT" -U "$RESTORE_USER" -W --maintenance-db=postgres --interactive "$RESTORE_DB"
   unset DATABASE_URL RESTORE_DATABASE_URL
   ```

El verificador acepta solo destinos en `127.0.0.1` o `::1`, con nombre desechable distinto del origen y sin esquema
cargado. No quitar estas protecciones para usar un destino remoto: el ensayo en staging queda pendiente con KIN-034.

## Protección de ramas y CI obligatoria (D-40, D-41 y D-45)

Estado aplicado el 18-oct-2026 en `develop` y `main`:

1. Se exige PR antes del merge y **1 aprobación** de una persona distinta del autor; el dueño puede mergear su propio PR como administrador.
2. Se descartan las aprobaciones obsoletas al subir commits nuevos.
3. Se requieren los checks `typecheck`, `lint`, `test`, `build` e `integration`.
4. Se exige que la rama esté actualizada antes del merge.
5. La aplicación de las reglas a administradores está desactivada; CODEOWNERS no es requisito.

La configuración de GitHub la aplica el dueño del repositorio. El check `integration` aparece en la lista de GitHub solo después de que el job corra al menos una vez en un PR.

## Checklist previa a demo (gate G6)

# TODO (KIN-034)
La checklist se define y se archiva al cerrar KIN-034. Debe incluir como mínimo: sin secretos en el repositorio, `service_role` fuera del cliente y datos solo sintéticos.

## Ruta a la implementación institucional

El piloto opera con datos sintéticos. La operación real requiere una decisión institucional y legal
y cambios de software aprobados. Condiciones de entrada, en este orden:

1. **Autorización escrita del HHHA** (gate G0, KIN-043) y designación de la contraparte técnica.
2. **Base de licitud y medidas de seguridad** para datos de salud bajo la Ley N.º 21.719, cuya
   vigencia está fijada para el 1 de diciembre de 2026. Existe un proyecto de ley en trámite
   (Boletín 18.623-07) que propone postergarla al 1 de diciembre de 2027; no es ley y su estado
   debe revisarse antes de decidir fechas. Incluye evaluación de impacto y política de retención.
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
