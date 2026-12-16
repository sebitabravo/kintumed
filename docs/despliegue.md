# Despliegue

**KIN-034 cerrada.** El piloto sintético opera en el proyecto Vercel `sebitabravo-projects/kintumed`, con el alias
<https://kintumed.vercel.app> y Supabase `kintumed-prod`. Se descartó staging y se eliminó su proyecto.
La [guía de staging](configuracion-staging.md) queda como referencia, no como paso obligatorio.

**Verificación más reciente (8-dic-2026, `d4e1e9b`):** el despliegue Production de Vercel está en
<https://kintumed.vercel.app> y su URL inmutable es
<https://kintumed-38jk44o9u-sebitabravo-projects.vercel.app>. El script operativo aplicó Drizzle `0025`–`0027` y
Supabase `00073`–`00076` sin recargar la semilla. Confirmó 35 tablas y las tablas requeridas; RLS quedó habilitada
y forzada en todas las tablas `public`. Tres consultas a `/api/health` respondieron
`estado: ok`, con base y Auth operativas; `/estado` mostró los dos componentes operativos.
No se recibió el destinatario público age y esta aplicación no tuvo un respaldo cifrado previo; por eso no acredita
un punto de restauración anterior ni CP-15. Preparar y comprobar el respaldo/restauración sigue pendiente en el
[runbook](operacion/runbooks.md).

La prueba manual de producción inició sesión con las diez cuentas demo proporcionadas. Nueve alcanzaron sus vistas
por rol. La cuenta admin fue derivada a enrolamiento MFA, como exige la ruta, y no se configuró un factor. El rol
tripulación no pudo abrir `/admin/usuarios`; el alta rechazó los campos obligatorios vacíos. La sesión terminó con
la cola de sincronización vacía. No se crearon ni cambiaron solicitudes, FATs o hitos de viaje. Esta prueba manual
no reemplaza `pnpm test:smoke`, que sigue pendiente. El commit de aplicación se validó localmente y Vercel Preview
pasó; los checks de GitHub no quedaron en verde por la cuota de Actions.

La configuración de base revisada en Supabase mostraba SSL entrante habilitado, pero acceso de base desde cualquier
IP. No se cambiaron las restricciones. El dueño debe evaluar una allowlist compatible con la salida del despliegue
antes de limitarla. También debe rotar los secretos que compartió en el chat y actualizar las variables de Vercel;
no se copiaron al repositorio.

**Verificación inicial en producción (25-nov-2026, v1.0.0):** `/api/health` en `ok`, inicio de sesión con la
cuenta operadora demo (HTTP 200), acceso a `/consola` y bandeja autenticada (HTTP 200). La [prueba móvil][prueba-móvil]
también verificó el render en Safari iOS, el inicio de sesión en WebKit y el control del service worker.

[prueba-móvil]: requisitos.md#prueba-móvil-en-producción

Para usar la aplicación sin desplegar, consulta el [entorno local del README](../README.md#entorno-local).

## Crear el proyecto en Vercel (región gru1)

1. Importar el repositorio en Vercel con el plan Hobby (uso no comercial durante el piloto).
   Para la implementación institucional corresponde Vercel Pro.
2. Preset: Astro. El adaptador `@astrojs/vercel` y `output: "server"` ya están en `astro.config.mjs`.
3. Región de las funciones: `gru1` (São Paulo), fijada en `vercel.json` para quedar junto a la base (`sa-east-1`).
4. Dominio público del piloto: `kintumed.sbravo.app`. El alias `kintumed.vercel.app` sigue activo como respaldo.
   En Cloudflare el registro es CNAME **solo DNS**: las reglas de la zona desafían `DELETE` (desmarcar un checklist) y el
   proxy ocultaría a la auditoría la IP de quien accede.

## Variables de entorno en la plataforma

Las variables de Production están configuradas para `kintumed-prod`. Consulta los nombres y el alcance de cada
variable en [configuración de entornos](configuracion-entornos.md). No guardes valores en el repositorio.

## Ramas y entornos

| Rama | Despliegue | Base de datos |
|---|---|---|
| `develop` | Producción del piloto por deploy hook | `kintumed-prod` |
| `main` | No es la fuente del despliegue actual | — |
| `feat/` o `fix/` con PR | Preview opcional, no requerido para desplegar | Solo sintética y aislada |

Con D-114 el CI solo tiene disparo manual y no arranca sin cuota. Mientras tanto, la verificación se hace en local
según [D-114](decisiones.md); eso no vuelve verdes los checks de GitHub. A `main` solo se llega tras la
validación docente.

## Deploy hook de `develop`

El **deploy hook** de `develop` dispara el despliegue de producción que sirve el alias `kintumed.vercel.app`.
Está en **Settings → Git → Deploy Hooks**, ligado a la rama elegida al crearlo. Su URL es un secreto, no es el alias
público: no copiarla al repositorio, a un issue ni al chat. Revocar el hook no aplica el esquema ni cambia variables.

- **Revocar:** en esa lista, borra el hook de `develop`. La URL deja de crear despliegues. Los despliegues ya
  publicados no se eliminan.
- **Pasarlo a la rama de producción (`main`):** borra el hook de `develop` y crea otro con la rama `main`, o
  conecta el repositorio para que Production siga `main` sin hook. En **Settings → Environments →
  Production → Branch Tracking** deja `main`. Un hook no se reasigna: la URL de `develop` no despliega `main`.

## Aplicar el esquema a la base del despliegue

El esquema y la semilla sintética inicial ya se aplicaron en `kintumed-prod`. El 8-dic se aplicaron las migraciones
Drizzle `0025`–`0027` y Supabase `00073`–`00076` sin recargar la semilla. Usa este procedimiento al inicializar una
base o aplicar migraciones pendientes; no es necesario repetir la semilla después de cada despliegue. No aplicar
el esquema desde el dashboard ni usar `vercel env pull` para obtener la conexión. Copiar la cadena desde
Supabase → **Settings → Database → Direct connection**.

Forma, con marcadores, nunca con la contraseña real:

```text
postgresql://postgres:<PASSWORD>@db.<referencia>.supabase.co:5432/postgres?sslmode=require
```

Codificar la contraseña para URL. El único parámetro admitido es `sslmode=require` o `sslmode=verify-full`.
El plan Free exige IPv6 para el host directo. No usar el pooler de transacción (puerto 6543) ni una URI local.
Si la red no tiene IPv6, el esquema puede ir por el pooler de sesión y la semilla va aparte:
[Red sin IPv6](#red-sin-ipv6).

Desde el checkout del commit que se va a desplegar, un solo comando. Las barras continúan la misma línea.
El script imprime solo el host y no aplica nada si falta `KIN_ESQUEMA_CONFIRMAR=si`.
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
`postgres.<referencia>` del proyecto autorizado, no de otro proyecto.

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
curl -fsS -i https://kintumed.vercel.app/api/health
curl -fsS -i https://kintumed.vercel.app/login
```

- `/api/health`: HTTP 200 y `{"estado":"ok","componentes":{"base":"ok","auth":"ok"}}`. Un `base:
  degradado` indica que la sonda no pudo leer `tipo_movil`.
- `/login`: HTTP 200.
- Inicio de sesión: la cuenta sintética `operadora@kintumed.demo` está habilitada en producción. Si se recrea la
  base, el dueño vincula la cuenta de Auth al UUID del perfil en `public.usuario`; la semilla no crea cuentas de Auth.
  No guardar contraseñas ni usar un RUT o un nombre real de paciente.

## Monitoreo en producción

La [página pública de estado](https://kintumed.vercel.app/estado) muestra el estado y el historial de las sondas
propias de base y Auth. Las muestras se registran con visitas a la página y con el cron diario de keep-alive.
El porcentaje de muestras sanas no mide tiempo de disponibilidad ni acredita el SLA-01.

La sonda de KIN-030, `GET https://kintumed.vercel.app/api/health`, no requiere sesión y sus respuestas no se
almacenan en caché (`Cache-Control: no-store`).

- **200:** `{"estado":"ok","componentes":{"base":"ok","auth":"ok"}}`. La aplicación, Postgres y Auth respondieron.
- **503:** `{"estado":"degradado","componentes":{"base":"degradado","auth":"ok"}}`, por ejemplo. La aplicación
  respondió, pero cada componente marcado `degradado` falló o agotó su tiempo de espera. Si ambos fallan,
  ambos se marcan `degradado`. El cuerpo no incluye detalles internos.

### Monitor externo para SLA-01

La sonda propia no mide disponibilidad continua. Cuando el dueño habilite el servicio externo, configure un monitor
HTTPS con estos valores y conserve la evidencia fuera del repositorio:

1. URL: `https://kintumed.vercel.app/api/health`; método GET; intervalo de 5 minutos.
2. Considere sano solo HTTP 200 con `estado`, `base` y `auth` en `ok`; una respuesta 503, otro código o timeout debe
   generar un incidente y una alerta.
3. Asocie como contactos de alerta al dueño y a Luis desde el panel del proveedor. No copie direcciones, tokens ni
   capturas sin revisar al repositorio.
4. Envíe una notificación de prueba y registre fecha, resultado, intervalo y cuenta del monitor. Cada mes exporte la
   disponibilidad y consolide los incidentes para el reporte de disponibilidad, MTBF y MTRS.
5. Revise el uso de capacidad en Vercel y Supabase una vez al mes; archive evidencia de que permanece bajo 70 %.

La configuración externa, las alertas y la serie mensual no están verificadas. No presentar la sonda puntual ni el
historial de `/estado` como evidencia del SLA.

## Tareas programadas (Vercel Cron)

`vercel.json` define dos peticiones `GET` para el despliegue de Production, con horarios en UTC:

| Ruta | Expresión | Cuándo |
|---|---|---|
| `/api/cron/keep-alive` | `0 4 * * *` | A diario en la hora de las 04:00 UTC |
| `/api/cron/cierre-mes` | `0 5 1 * *` | Día 1 de cada mes en la hora de las 05:00 UTC |

En Hobby la ejecución puede ocurrir en cualquier minuto de la hora indicada. El keep-alive usa las mismas sondas
que `/api/health` (200 sano, 503 degradado). No aporta el muestreo cada 5 minutos para medir SLA-01.

Si hay migraciones pendientes, aplicar el esquema con el [comando único](#aplicar-el-esquema-a-la-base-del-despliegue)
(`drizzle/` primero, después `supabase/migrations/`). La variable de servidor `CRON_SECRET` va en Production;
al configurarla o rotarla, usar un valor aleatorio de al menos 32 caracteres.
Vercel envía `Authorization: Bearer <CRON_SECRET>`. Las rutas no usan cookies ni sesión; sin secreto configurado
(o si el Bearer falta o no coincide) responden 401. No guardar el valor en Git ni imprimirlo en logs o terminal.

El cierre toma el mes calendario anterior en `America/Santiago`; a las 05:00 UTC el nuevo mes ya empezó en Chile.
Usa los filtros de período de indicadores y conserva el primer resumen, sin identificadores de personas y con
supresión RNF-12. El JSON se puede guardar como artefacto agregado; el cron no entrega un CSV/XLSX por sí solo:
la exportación de jefatura sigue en `/api/exportacion`. Un reintento devuelve el mismo resumen con
`yaCerrado: true`. Si falla el registro de auditoría después de persistir el corte, responde 503; un reintento
repara la auditoría sin recalcular. La base impide que dos invocaciones dupliquen el corte o su auditoría.

Para verificar las tareas programadas, revisar **Settings → Cron Jobs** en Vercel y filtrar los **Runtime Logs**
por ruta y ventana UTC. Buscar 200; si aparece 401, revisar el secreto sin inspeccionar la cabecera. Para el cierre
también debe existir una fila del período en `cierre_periodo` y una en `auditoria_acceso`, con acción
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

El [workflow de respaldo](../.github/workflows/backup.yml) ejecuta `scripts/db/backup.sh --encrypt` y guarda el
`.dump.age` y su checksum SHA-256 como artefacto con **90 días** de retención. Respalda el esquema `public`.
Auth, Storage y el historial de migración se gestionan por separado.
Antes de habilitarlo, confirma que el acceso al repositorio y a sus artefactos esté restringido, que la política
permita 90 días y que se pueda restaurar en un destino aislado. Nunca uses datos reales.

**D-114: no hay respaldo nocturno automático.** El CI pasó a modo manual por falta de minutos de GitHub Actions.
El workflow de respaldo declara el cron `17 4 * * *` (04:17 UTC) y un disparo manual. Para ejecutar el job
se requiere cuota, `KIN_BACKUP_ENABLED=true` y `KIN_BACKUP_AGE_RECIPIENT` con el destinatario público age.
La identidad privada queda fuera de GitHub Actions. El RPO de 24 h queda pendiente de ejecuciones programadas
y una restauración verificada desde el destino autorizado.

- **Hoy, sin Actions:** con Bash, Node, `age` y `pg_dump` 17 (o compatible con el servidor), carga `DATABASE_URL` del
  origen sintético autorizado en una shell privada. Para un origen remoto, usa conexión directa o pooler de sesión
  con TLS. Crea un directorio privado, cifra el dump con el destinatario público autorizado y guarda juntos ambos
  archivos en almacenamiento privado.

  ```bash
  read -r -s -p 'URL PostgreSQL del origen sintético: ' DATABASE_URL
  printf '\n'
  export DATABASE_URL
  BACKUP_DIR="$(mktemp -d)"
  read -r -p 'Destinatario público age: ' KIN_BACKUP_AGE_RECIPIENT
  export KIN_BACKUP_AGE_RECIPIENT
  bash scripts/db/backup.sh --encrypt "$BACKUP_DIR"
  unset DATABASE_URL KIN_BACKUP_AGE_RECIPIENT
  ```

- **Cuando haya minutos:** en **Settings → Secrets and variables → Actions**, configura el secreto `DATABASE_URL`
  del origen sintético y, solo tras cumplir los requisitos, la variable `KIN_BACKUP_ENABLED` en `true`.
  En **Actions → Respaldo PostgreSQL → Run workflow**, selecciona la rama aprobada. GitHub exige que el workflow
  exista en la rama predeterminada para ofrecer el disparo manual. Si la variable no vale `true`, solo corre
  `pending` para explicar lo que falta. Descarga el artefacto desde el run y, junto al `.dump.age.sha256`, verifica
  el hash con `sha256sum -c archivo.dump.age.sha256` o `shasum -a 256 -c archivo.dump.age.sha256` en macOS.

Se ensayó el respaldo y la restauración en un destino PostgreSQL local desechable, según los
[runbooks de continuidad y respaldo](operacion/runbooks.md). Ese ensayo no acredita recuperación operativa (CP-15).
Para el disparo, el destino y la retención del workflow, aplica esta sección en lugar de la programación anterior.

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

La checklist es parte del [protocolo de evaluación](protocolo-evaluacion.md), no un paso de KIN-034. Antes de la demo,
verificar que `service_role` quede en el servidor, que los datos sean sintéticos y que el repositorio no tenga secretos.
Registrar fecha, commit y veredicto en el [acta G6](operacion/acta-g6-2026-12-06.md); las verificaciones de
producción y con participantes requieren sus aprobaciones respectivas.

## Ruta a la implementación institucional

El piloto opera con datos sintéticos. La operación real requiere una decisión institucional y legal
y cambios de software aprobados. Condiciones de entrada, en este orden:

1. **Autorización escrita del HHHA** (gate G0, KIN-043) y designación de la contraparte técnica.
2. **Base de licitud y medidas de seguridad** para datos de salud bajo la Ley N.º 21.719.
   La [Ley N.º 21.855 en BCN](https://www.bcn.cl/leychile/navegar?idNorma=1230520), publicada en el
   [Diario Oficial](https://www.diariooficial.interior.gob.cl/publicaciones/2026/11/23/44606/01/2907953.pdf) el
   23 de noviembre de 2026, postergó la vigencia de la Ley N.º 21.719 al **15 de octubre de 2027**.
   Antes del tratamiento real, documentar responsable y encargados, base de licitud, información a titulares,
   derechos, seguridad, conservación, destinatarios y flujos de datos; preparar un inventario interno de tratamientos
   como evidencia de gobernanza. Confirmar los mecanismos para transferencias internacionales en los artículos 27 a
   29 y el contrato con cada encargado (art. 15 bis). Evaluar la EIPD conforme al artículo 15 ter: se realiza antes
   del tratamiento si es probable un alto riesgo y es obligatoria en los supuestos que la propia norma enumera; no se
   presume obligatoria para todo tratamiento.
   Las hipótesis de investigación de los artículos 16 bis y 16 quinquies tienen condiciones propias y no reemplazan
   la autorización escrita del HHHA.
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
