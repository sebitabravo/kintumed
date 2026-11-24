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

## Respaldo y restauración

- Respaldo: `pg_dump` nocturno desde GitHub Actions (`backup.yml`, KIN-033).
- Restauración: se ensaya en un proyecto de staging desechable y se verifica con `scripts/verify-restore.sh` (CP-15: operativo en menos de 4 h y conteos coincidentes). Un respaldo que nunca se restauró no es evidencia.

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
