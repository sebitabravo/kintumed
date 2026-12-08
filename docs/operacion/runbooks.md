# Runbooks de continuidad y respaldo

Informe 2, tablas 38–44 (EC-11). Durante el piloto se usan solo datos sintéticos. El papel sigue siendo el
registro oficial: ninguna caída de Kintumed detiene un traslado.

Para la tripulación, consulte la [guía rápida imprimible de la PWA](guia-rapida-pwa.html).

## Índice

- [RB-01: pérdida de la base de datos](#rb-01-pérdida-de-la-base-de-datos)
- [RB-02: despliegue defectuoso](#rb-02-despliegue-defectuoso)
- [RB-03: corrupción o borrado lógico](#rb-03-corrupción-o-borrado-lógico)
- [RB-04: falta de cobertura en ruta](#rb-04-falta-de-cobertura-en-ruta)
- [RB-05: pérdida o robo del dispositivo](#rb-05-pérdida-o-robo-del-dispositivo)
- [RB-06: credenciales comprometidas](#rb-06-credenciales-comprometidas)
- [RB-07: fin o cambio del plan gratuito](#rb-07-fin-o-cambio-del-plan-gratuito)

## Avisos y registro

La vía de notificación operativa de la app es **Realtime + bandeja**: la bandeja se actualiza ante cambios y
consulta cada 30 s si está visible. No hay servicio de correo ni push en la app; el BPMN no debe prometerlos.
Si la app está caída o hace falta avisar a alguien en ruta, usar el teléfono; el aviso al jefe de proyecto es
humano. La alerta por correo de un monitor externo sigue pendiente; los pasos están en
[monitor externo para SLA-01](../despliegue.md#monitor-externo-para-sla-01).

En la consola o la PWA, abra **Reportar problema** y copie los datos para compartirlos con el jefe de proyecto
por el canal de soporte. El reporte incluye versión, plataforma, navegador, patrón de la ruta y hora UTC.
El código de esta página permite correlacionar la carga con los registros del servidor cuando está disponible.

Registrar en GitHub el inicio, la prioridad, los avisos, las acciones y la hora de verificación de la recuperación.
No adjuntar secretos, dumps ni datos reales. Verificar con quien reportó; para P1, registrar el tiempo real y
las acciones de la revisión posincidente. Los tiempos de la tabla 44 rigen de lunes a viernes, 08:00 a 18:00:

| Prioridad | Respuesta | Resolución o alternativa |
| --- | --- | --- |
| P1: caída o riesgo para datos o seguridad | ≤ 1 h | ≤ 4 h |
| P2: función principal degradada con alternativa | ≤ 4 h | ≤ 1 día hábil |
| P3: función secundaria afectada | ≤ 1 día hábil | ≤ 5 días hábiles |
| P4: consulta o defecto cosmético | ≤ 2 días hábiles | Siguiente iteración |

## Vigilancia y respaldo programado

- A diario, en los registros de Vercel, revisar `/api/cron/keep-alive` (`0 4 * * *`, UTC) y `GET /api/health`:
  200 con `base` y `auth` en `ok`; 503 o falta de respuesta lleva a diagnóstico. Un 401 del cron indica un problema
  de autorización, no una caída de la base. El chequeo del mes es `/api/cron/cierre-mes` (`0 5 1 * *`, UTC):
  verificar 200 y los registros del período en `cierre_periodo` y `auditoria_acceso`. Consultar la
  [guía de Vercel Cron](../despliegue.md#tareas-programadas-vercel-cron) para los detalles y reintentos.
- Semanalmente, el jefe de proyecto de turno revisa disponibilidad e incidentes; mensualmente, Sebastián Bravo
  calcula disponibilidad, MTBF y MTRS, y Luis Huiriqueo revisa capacidad de Supabase y Vercel (tabla 38).
- El [workflow de respaldo](../../.github/workflows/backup.yml) admite disparo manual y cron diario a las 04:17 UTC.
  La tarea se habilita con `KIN_BACKUP_ENABLED=true` cuando haya cuota, una base de origen sintética aprobada,
  acceso restringido a los artefactos y un ensayo de restauración acordado. El dueño configura el secreto
  `DATABASE_URL` y la variable pública `KIN_BACKUP_AGE_RECIPIENT`. Actions guarda el `.dump.age` y su SHA-256
  durante 90 días conforme a la política del repositorio. El dueño custodia la identidad privada fuera de CI.
- Una vez habilitado y validado el flujo completo, verificar cada día el éxito del respaldo y la disponibilidad de
  la copia cifrada con su checksum; cualquier fallo impide dar por cumplido el RPO de 24 h. El simulacro mensual
  CP-15 requiere staging, descartado por D-124, y sigue sin acreditar. El ensayo local de abajo no acredita CP-15.

## RB-01: pérdida de la base de datos

**Disparador:** Supabase está pausado o caído y no se puede reactivar, o se confirma la pérdida de la base.
**Objetivo:** P1, respuesta ≤ 1 h y recuperación ≤ 4 h (CP-15 exige < 4 h en el ensayo). RPO del piloto: ≤ 24 h
para recepción y cierre si existe el respaldo nocturno; en despacho, conservar la cola en el dispositivo.
**Avisar a:** jefatura de la unidad, jefe de proyecto de turno, Luis Huiriqueo (Supabase), operadora y tripulación.

1. Declarar P1 y registrar hora y aviso a jefatura: se activa la contingencia en papel. Consultar `GET /api/health`;
   si el panel de Supabase indica pausa, pedir a Luis que reactive el proyecto y repetir la consulta. Si se recupera
   sin pérdida, no restaurar: verificar inicio de sesión y seguir con la conciliación de pendientes.
2. Si existe un artefacto cifrado aprobado y verificable, recuperar el más reciente con su `.dump.age.sha256`.
   El dueño facilita acceso a la identidad privada para descifrarlo en el entorno autorizado. Si no existe una copia
   válida, dejar constancia y mantener la contingencia en papel; no asumir que el respaldo está disponible.
3. **Restauración operativa no acreditada (D-124):** no hay staging; el ensayo disponible es local y desechable.
   No usarlo para recuperar producción ni dar CP-15 por cumplido. Antes de restaurar fuera de local, los responsables
   deben aprobar un destino aislado y validar el procedimiento remoto, incluido el historial de migraciones.
   Aplicar solo las pendientes: primero Drizzle, luego Supabase (ver [guía de Supabase](../configuracion-supabase.md)).
   Recuperar Auth y Storage por separado cuando corresponda, y verificar roles, RLS y Realtime. No usar
   `verify-restore.sh` para acreditar la recuperación operativa: solo admite un destino local desechable y omite
   las políticas RLS del dump.
4. **Tarea manual no acreditada — jefe de proyecto de turno (Vercel) y Luis Huiriqueo (Supabase):** solo tras
   aprobar y validar un destino de recuperación compatible, actualizar en Vercel las variables del despliegue del
   piloto y redesplegar. Verificar 200 en `/api/health`, inicio de sesión sintético y bandeja. No apuntar producción
   a una restauración local ni a un Preview compartido.
5. Pedir a la tripulación que abra la PWA conectada en el dispositivo original, como en
   [RB-04](#rb-04-falta-de-cobertura-en-ruta). Confirmar cero pendientes y cero eventos en revisión, y que los
   registros estén en el servidor sin duplicados.
6. Conciliar con operadora y jefatura los traslados en papel. Una vez recuperado el servicio, la operadora puede
   digitalizar cada solicitud en el alta y marcar «Registro diferido (origen en papel)». El sistema conserva la hora
   real de digitalización; no reconstruya horas ni eventos anteriores. Mantener la hoja bajo custodia operativa y no
   cargar datos reales en el piloto ni guardarlos en GitHub. Si el formulario no está disponible, conservar el folio
   en la bitácora de contingencia y escalarlo al jefe de proyecto.
7. Con salud e inicio de sesión verificados, registrar el tiempo de recuperación y las conciliaciones pendientes.
   Confirmar con operadora y tripulación qué quedó resuelto; avisar a jefatura y registrar la revisión posincidente.

### Ensayo con destino PostgreSQL local desechable

[`scripts/db/backup.sh`](../../scripts/db/backup.sh) guarda `.dump.age` y `.dump.age.sha256` en un directorio privado
al recibir `--encrypt`. Para el ensayo manual con datos sintéticos sigue disponible el formato plano `.dump`.
El dump incluye solo `public` (definiciones, filas y secuencias); no incluye roles globales, ACL, Auth, Storage,
Vault, Realtime, publicaciones, suscripciones ni los historiales de migración fuera de `public`. No usar dumps
con esquemas adicionales. El verificador no restaura propietarios ni ACL y omite definiciones de políticas RLS
que dependen de Auth. Una restauración local exitosa no deja una base operativa para la app. D-124 descartó staging;
CP-15 y el procedimiento remoto siguen sin acreditarse.

Usar Bash, Node, `awk`, age para el modo cifrado y clientes PostgreSQL 17 (`pg_dump`, `pg_restore`, `psql`), o
clientes al menos tan nuevos como el servidor de origen. Hace falta una cuenta de origen que pueda leer todas las
filas con RLS forzada
y otra local con permiso de creación en `public` y `BYPASSRLS`. No usar producción, destinos compartidos ni la
base de desarrollo como destino; no usar túneles ni redirecciones. Usar solo dumps sintéticos de confianza.

1. Si se ensaya desde el stack local de Supabase, verificar Docker antes de consultar o iniciar la base. Si el stack
   no está arriba, iniciarlo; luego exportar su URL sin imprimirla (`jq` requerido) y generar el respaldo. Si
   `DATABASE_URL` ya está exportada para un origen sintético autorizado, omitir las líneas que la preparan. En un
   origen remoto usar conexión directa o pooler de sesión con TLS (solo se admite `sslmode`).
   Pedir al dueño el destinatario público age. Para generar una identidad nueva compatible con el corredor de CI,
   usar X25519 clásico (`age-keygen -pq=false` en age 1.4 o `age-keygen` en versiones que solo generan X25519).

   ```bash
   set -euo pipefail
   docker info >/dev/null || {
     echo 'Docker u OrbStack debe estar instalado y activo; se detiene el ensayo.' >&2
     exit 1
   }
   if ! pnpm exec supabase status >/dev/null; then
     pnpm db:start
   fi
   DATABASE_URL="$(pnpm exec supabase status -o json | jq -er '.DB_URL')"
   export DATABASE_URL
   BACKUP_DIR="$(mktemp -d)"
   read -r -p 'Destinatario público age: ' KIN_BACKUP_AGE_RECIPIENT
   export KIN_BACKUP_AGE_RECIPIENT
   scripts/db/backup.sh --encrypt "$BACKUP_DIR"
   ```

   Guardar juntos el archivo indicado por `Dump:` y su `.sha256`, nunca en Git. No usar archivos parciales.
2. Crear una base local nueva y vacía desde `template0`. Ajustar puerto y usuario al clúster local (54322 para
   el stack Supabase local). Si el nombre existe, elegir otro con prefijo `kintumed_restore_`, sin reutilizarlo.
   Introducir la URL local del destino sin eco:

   ```bash
   set -euo pipefail
   RESTORE_DB=kintumed_restore_check
   RESTORE_PORT=5432
   RESTORE_USER=postgres
   createdb -h 127.0.0.1 -p "$RESTORE_PORT" -U "$RESTORE_USER" -W \
     --maintenance-db=postgres -T template0 "$RESTORE_DB"
   read -r -s -p 'URL PostgreSQL de la base desechable local: ' RESTORE_DATABASE_URL
   printf '\n'
   export RESTORE_DATABASE_URL
   ```

3. En la misma sesión, indicar la ruta del respaldo y la del archivo de identidad privada. Mantener el origen sin
   escrituras para exigir igualdad. El script comprueba el SHA-256 del cifrado, autentica el contenido con age,
   restaura en una transacción y compara los conteos con el **origen accesible**. El dump descifrado temporal se
   elimina al salir.

   ```bash
   set -euo pipefail
   read -r -p 'Ruta del archivo de identidad age: ' KIN_BACKUP_AGE_IDENTITY
   export KIN_BACKUP_AGE_IDENTITY
   read -r -p 'Ruta del .dump.age: ' DUMP
   APPEND_ONLY_MAX_GROWTH=0 scripts/db/verify-restore.sh "$DUMP"
   ```

   Ensayo local del 5-dic-2026 con PostgreSQL 17.11 y age 1.4.0. El cifrado se autenticó y las 35 tablas de
   `public` coincidieron en número de filas con el origen sintético. El ensayo acredita restauración local
   del esquema `public`.

   Verificar salida 0 y «Conteos verificados». Solo `evento` y `hito_atencion` permiten crecimiento del origen
   con un límite explícito por tabla en `APPEND_ONLY_MAX_GROWTH`; un destino con más filas nunca pasa.
4. Registrar resultados y duración sin volcar datos. Solo tras confirmar nombre y destino con el operador,
   limpiar la base local recién creada; no ejecutar si la base ya existía o si el destino no es local.

   ```bash
   set -euo pipefail
   dropdb -h 127.0.0.1 -p "$RESTORE_PORT" -U "$RESTORE_USER" -W \
     --maintenance-db=postgres --interactive "$RESTORE_DB"
   unset DATABASE_URL RESTORE_DATABASE_URL KIN_BACKUP_AGE_RECIPIENT KIN_BACKUP_AGE_IDENTITY
   ```

## RB-02: despliegue defectuoso

**Disparador:** un despliegue nuevo rompe `/api/health`, el inicio de sesión o el flujo principal.
**Objetivo:** si el servicio cae, P1 (respuesta ≤ 1 h, reversión o alternativa ≤ 4 h); si está degradado con
alternativa, P2 (tabla 44). **Avisar a:** jefe de proyecto de turno, quien desplegó y jefatura si afecta al piloto.

1. Registrar la versión fallida y la última sana en Vercel. El jefe de proyecto aprueba la reversión de emergencia.
   Revisar si hay migraciones incompatibles antes de volver a ese despliegue; Vercel no revierte la base.
2. La reversión de producción es una tarea manual y sigue sin ensayo acreditado. D-124 descartó staging; antes de
   revertir, el jefe de proyecto debe confirmar acceso, versión sana y compatibilidad de migraciones. Si no es viable,
   continuar en papel.
3. Verificar el resultado de **Humo posdespliegue** en GitHub Actions. La suite `pnpm test:smoke` comprueba
   `GET /api/health`, inicia sesión como operadora sintética y abre y consulta la bandeja con esa sesión, con
   un presupuesto máximo de dos minutos. Revisar el próximo keep-alive en los registros.
4. Confirmar con quien reportó y documentar en el PR. Ensayar una reversión solo si los responsables aprueban un
   entorno aislado; este runbook no acredita ese ensayo.

El workflow `.github/workflows/smoke.yml` escucha `vercel.deployment.promoted` para el proyecto de producción y
admite un disparo manual desde `develop`. En la promoción, exige el SHA completo del payload de Vercel y prueba ese
commit contra el alias público de Kintumed; `github.sha` apunta a la rama predeterminada en este evento. El disparo
manual prueba `develop` contra producción y no acredita el candidato local. Para habilitarlo en GitHub se necesita
cuota disponible (D-114) y los secretos `SMOKE_CORREO` y `SMOKE_CLAVE` de una operadora sintética activa y dedicada
a la prueba, con el cambio inicial de contraseña ya completado y sin segundo factor inscrito. El flujo prueba el
inicio de sesión de ese rol.
[Evento de promoción de Vercel](https://github.com/vercel/repository-dispatch#supported-events)

## RB-03: corrupción o borrado lógico

**Disparador:** faltan filas o no cuadran con la historia de eventos, aunque `/api/health` dé 200.
**Objetivo:** P1, respuesta ≤ 1 h y alternativa o resolución ≤ 4 h. Para cierre estadístico, el BIA fija RTO de
1 día hábil. **Avisar a:** Luis Huiriqueo, jefe de proyecto de turno, jefatura y operadora.

1. Pasar a papel y preservar auditoría y eventos; registrar el alcance. No volcar el dump sobre el origen.
2. Comparar la copia de la noche anterior con los registros afectados. La reparación remota no está acreditada:
   D-124 descarta staging y el verificador local no prueba una reparación. No restaurar sobre producción; los
   responsables deben aprobar un destino aislado antes de validar el procedimiento. El verificador puede detectar
   diferencias legítimas con el origen dañado.
3. Identificar lo faltante a partir de los eventos. No hay script de reinserción ni procedimiento validado para
   reparar el origen: escalar a Luis y mantener contingencia hasta aprobar una reparación verificable.
4. Verificar filas reconciliadas con los eventos sin duplicarlos ni editarlos, el flujo afectado en la app y 200
   en `/api/health`. Si afectó el cierre mensual, revisar el resumen y su auditoría como en la vigilancia.

## RB-04: falta de cobertura en ruta

**Disparador:** la PWA no puede sincronizar por falta de señal o falla el almacenamiento local.
**Objetivo:** recuperar despacho en ≤ 4 h (BIA), sin perder eventos del dispositivo; al volver la conexión,
sincronizar en ≤ 60 s sin duplicados (SLA-02). **Avisar a:** operadora si no se puede confirmar el registro;
jefe de proyecto si la falla persiste o si quedan eventos en revisión.

1. En el mismo dispositivo, seguir con la FAT disponible sin conexión y controlar el indicador de la cola.
   Un evento pendiente todavía no está confirmado. Si la FAT o la cola no están disponibles, seguir en papel.
2. Con señal, abrir o volver a la PWA en ese dispositivo para disparar el reenvío por `/api/sync`. Si queda un
   pendiente, pulsar «Reintentar ahora»; si la sesión venció, usar «Volver a ingresar» con la misma cuenta.
3. Comprobar «Sin eventos pendientes de sincronizar», cero en revisión y registros recibidos sin duplicados.
   No descartar eventos en revisión para forzar el cero; escalar y conciliar primero. Si se usó papel, seguir
   el paso 6 de RB-01 y confirmar el estado a la operadora.

## RB-05: pérdida o robo del dispositivo

**Disparador:** la tripulación informa pérdida o robo de un equipo con sesión de la PWA.
**Objetivo:** revocar en ≤ 1 h (tabla 40); si hay indicios de acceso indebido, aplicar P1 y RB-06.
**Avisar a:** administrador de Kintumed, jefe de proyecto de turno y tripulación afectada; jefatura si escala a P1.

1. Con rol `admin`, abrir `/admin/usuarios`, localizar la cuenta y pulsar «Cerrar sesiones de …». La acción
   revoca las sesiones de la cuenta; un token ya emitido puede seguir activo hasta expirar (hasta 1 h).
2. Comprobar el aviso de éxito en la consola y la acción `sesiones_revocar` con resultado `ok` en `/admin/auditoria`.
   Revisar accesos posteriores; si se sospecha uso indebido, preservar evidencia y escalar a RB-06.
3. En otro equipo autorizado, abrir `/pwa`, instalarla desde el navegador e iniciar sesión. Comprobar que la FAT
   asignada abre. La cola del equipo perdido no se transfiere: conciliar con papel como en RB-04. Confirmar con
   la tripulación que retomó el registro y anotar cualquier pendiente no recuperado.

## RB-06: credenciales comprometidas

**Disparador:** exposición confirmada o sospecha de acceso indebido con una cuenta o secreto de infraestructura.
**Objetivo:** P1, respuesta ≤ 1 h y contención o alternativa ≤ 4 h.
**Avisar a:** jefatura, jefe de proyecto de turno, administrador de Kintumed y Luis Huiriqueo (Supabase).

1. Declarar P1 y preservar auditoría y registros de Supabase y Vercel sin copiar valores de secretos al incidente.
   Si el servicio queda inseguro o inaccesible, seguir en papel.
2. Para cuentas afectadas, usar «Cerrar sesiones de …» en `/admin/usuarios` como en RB-05; no asumir que un
   token ya emitido quedó inválido de inmediato.
3. **Tarea manual si faltan accesos de plataforma — Luis Huiriqueo (Supabase) y jefe de proyecto de turno
   (Vercel):** rotar los secretos afectados desde los paneles, revocar los anteriores, actualizar variables de
   servidor y redesplegar. Revisar también el secreto de Actions con el dueño del repo si se afectó ese acceso.
4. Confirmar que los accesos revocados dejan de funcionar, revisar `/admin/auditoria` y comprobar inicio de sesión
   sintético, `/api/health` en 200 y cron autenticado si cambió `CRON_SECRET`. Informar a jefatura de la contención
   y los hallazgos; ante una operación institucional futura, seguir el protocolo del hospital.

## RB-07: fin o cambio del plan gratuito

**Disparador:** el proveedor anuncia un cambio que impide seguir operando en el plan gratuito.
**Objetivo:** completar la transición antes de la fecha efectiva. Si ya hay caída, aplicar P1 (respuesta ≤ 1 h,
resolución o alternativa ≤ 4 h) y activar papel. **Avisar a:** jefe de proyecto, jefatura y Luis Huiriqueo.

1. Registrar fecha efectiva e impacto. Tramitar el cambio y acordar reversión antes de decidir entre Pro y un VPS.
2. **Tarea manual no acreditada — Luis Huiriqueo y dueño del repositorio:** antes de cambiar de proveedor, acordar
   un destino y verificar un respaldo reciente. Si se migra, aplicar el orden documentado de migraciones. Un VPS con
   PostgreSQL solo no sustituye Auth ni Realtime; no hay procedimiento validado para esa alternativa.
3. Con destino aprobado y ensayo conforme, el jefe de proyecto de turno coordina el cambio en Vercel como en
   RB-01. Antes de retirar el anterior, verificar `/api/health`, inicio de sesión, bandeja, cola PWA y próximas
   ejecuciones de keep-alive y respaldo. Confirmar con jefatura el cambio y registrar el resultado.
