# Modelo de amenazas de Kintumed

## Resumen ejecutivo

La integridad del despacho, la secuencia de la FAT y la atribución de cada evento sostienen la evidencia del piloto.
Los controles se aplican en Astro y en PostgreSQL. Las prioridades operativas son proteger las credenciales
privilegiadas, limitar la degradación del servicio y ensayar la recuperación de los registros.

## Alcance y supuestos

- Corte del 5-dic-2026. Se evalúa el código candidato con evidencia de integración sobre PostgreSQL local.
  La aplicación efectiva de migraciones y ajustes de plataforma se acredita por entorno.
- Piloto académico público por HTTPS, con cuentas controladas por el equipo, datos exclusivamente sintéticos y
  sin integración institucional. Un cambio de alcance clínico exige G0 y una revisión del modelo.
  [ADR-06](adr/0006-sin-integracion-hhha.md)
- Se cubren Astro, consola y PWA, Supabase, cola local, respaldos y CI. La evaluación de disponibilidad
  depende del monitor y de la recuperación verificados en el entorno del piloto.

## Modelo del sistema

Astro sirve la consola y las islas Preact. La PWA usa Service Worker e IndexedDB. Supabase proporciona Auth,
PostgreSQL y Realtime. GitHub Actions y Vercel preparan y publican los artefactos.
[Configuración de Astro](../astro.config.mjs) · [Entornos](configuracion-entornos.md)

```mermaid
flowchart LR
  C["Consola"] -->|HTTPS| A["Astro"]
  P["PWA"] -->|HTTPS| A
  P -->|Datos locales| Q["Cola y caché"]
  A -->|Sesión| H["Supabase Auth"]
  A -->|RPC y consultas| B["PostgreSQL"]
  C -->|Realtime| B
  G["GitHub Actions"] -->|Artefacto| V["Vercel"]
  B -->|Dump cifrado| R["Respaldo privado"]
```

| Límite de confianza | Datos y controles |
|---|---|
| Navegador → Astro | HTTPS, cookies de sesión, RBAC y validación de origen y datos. [Middleware](../src/middleware.ts) · [Origen](../src/lib/origen.ts) |
| Astro → Supabase | Las consultas de usuario aplican RLS y las RPC sensibles revalidan actor y rol. La credencial de servicio vive en servidor. [ADR-05](adr/0005-autorizacion-doble-rbac-rls.md) · [Cliente administrativo](../src/lib/supabase/admin.ts) |
| Dispositivo → almacenamiento local y sync | La cola separa usuarios. El servidor valida lote y acceso a la atención, y concilia por UUID. [Cola](../src/lib/sync/store-cola.ts) · [Sync](../src/pages/api/sync.ts) |
| PostgreSQL → respaldo y CI → despliegue | El dump de `public` se cifra para una clave pública age. El humo usa una cuenta sintética y el alias de producción. [Respaldo](../.github/workflows/backup.yml) · [Humo](../.github/workflows/smoke.yml) |

## Activos y objetivos

| Activo | Consecuencia | Propiedad prioritaria |
|---|---|---|
| Sesión, roles, TOTP y credencial de servicio | Acceso fuera de una función autorizada | Confidencialidad e integridad |
| Solicitudes, asignaciones de móvil, FAT y auditoría | Pérdida de secuencia, actor o evidencia del piloto | Integridad |
| Cola local y copias de la FAT | Pérdida de registros por sincronizar o acceso desde un dispositivo compartido | Disponibilidad y confidencialidad |
| Agregados y exportaciones | Exposición de celdas pequeñas o resultados engañosos | Confidencialidad e integridad |
| Respaldo, identidad privada y versión publicada | Pérdida de recuperación o publicación sin evidencia | Disponibilidad e integridad |

## Agentes y superficies

El visitante puede acceder a las rutas públicas. Una cuenta válida envía datos bajo su rol. Quien acceda a un
dispositivo compartido puede encontrar estado local; una cuenta privilegiada amplía el impacto potencial.
El modelo supone que el equipo controla las plataformas y las claves.

| Superficie | Control de entrada |
|---|---|
| Login, MFA y gestión de cuentas | Validación, límite de cuerpo, bloqueo por cuenta y auditoría. [Login](../src/pages/api/auth/login.ts) · [MFA](../src/lib/mfa/aal.ts) |
| Alta, programación, despacho, hitos y cierre | Autorización y transiciones dentro de la transacción. [Estados](../src/lib/estados.ts) · [Alta](../supabase/migrations/00072_alta_campos_logisticos.sql) |
| Historial, indicadores, exportación y Realtime | RLS, autorización por ruta y supresión de celdas pequeñas. [Historial](../src/lib/supabase/historial.ts) · [Indicadores](../src/lib/kpi/indicadores.ts) · [Exportación](../src/lib/exportacion/agregar.ts) |
| Sync, caché y reporte de problemas | Validación de lote y sesión. El reporte comparte patrón de ruta y código de soporte. [Sync](../src/pages/api/sync.ts) · [Reporte](../src/components/ui/ReportarProblema.astro) |
| Salud, cron, CI y restauración | Respuesta pública de salud acotada y permisos operativos para tareas privilegiadas. [Salud](../src/pages/api/health.ts) · [Runbooks](operacion/runbooks.md) |

## Amenazas y controles de negocio

| ID | Escenario y efecto | Prevención y evidencia | Riesgo residual y seguimiento | Probabilidad / impacto / prioridad |
|---|---|---|---|---|
| TM-001 | Una cuenta comprometida accede fuera del rol asignado. | RLS, bloqueo por cuenta, auditoría y MFA administrativo. [RLS](../tests/integration/rls.test.ts) · [Login](../tests/integration/bloqueo-login.test.ts) | Validar TOTP y revocación en el entorno del piloto. Revisar bloqueos de cuenta y accesos privilegiados. | Media por exposición de login / Alto / Alta |
| TM-002 | Un alta repetida o dos despachos simultáneos duplican trabajo o asignan dos atenciones al mismo móvil. | UUID idempotente y exclusividad atómica del móvil. [Alta](../tests/integration/registrar-solicitud.test.ts) · [Concurrencia](../tests/integration/despacho-concurrencia.test.ts) | Comprobar asignaciones y conflictos al cambiar el despliegue o el protocolo. | Media por reintentos legítimos / Alto / Alta |
| TM-003 | Se intenta modificar la atención de otro equipo, registrar hitos fuera de orden o cerrar sin completar la FAT. | RLS por asignación, secuencia de hitos, cierre validado e historial inmutable. [RLS de FAT](../tests/integration/fat-rls.test.ts) · [Hitos](../tests/integration/fat-hitos.test.ts) · [Cierre](../tests/integration/cierre-atencion.test.ts) | Revisar divergencias y rechazos cuando se atiende un reporte de sincronización. | Media por trabajo offline / Alto / Alta |
| TM-004 | Pérdida de red, fallo de cola o sesión vencida en un equipo compartido. | Reintentos, caché asociada a sesión y aviso de pendientes. [Sync E2E](../tests/e2e/sync-kin023.spec.ts) · [Vencimiento](../tests/e2e/pwa-kin016.spec.ts) | IndexedDB guarda en claro. Contrastar pendientes en el equipo original y aplicar contingencia en papel. | Media por cobertura variable / Medio / Media |
| TM-005 | Captura de texto identificatorio o publicación de agregados con poca muestra. | Código sintético, filtro en alta y PostgreSQL, supresión RNF-12. [Texto libre](../tests/integration/pii-evasiones.test.ts) · [Exportación](../tests/integration/exportacion-estadistica.test.ts) | Revalidar supresión si cambian filtros, datos o indicadores. | Baja por alcance sintético / Alto si cambia el dato / Media |
| TM-006 | Carga excesiva degrada acceso, consultas o sincronización. | Login ≤ 16 KiB, sync ≤ 128 KiB y 50 eventos por lote, presupuesto de filas en indicadores. [Login](../src/pages/api/auth/login.ts) · [Sync](../src/pages/api/sync.ts) · [Topes](../src/lib/sync/constantes.ts) · [Indicadores](../src/lib/supabase/kpi.ts) | Sigue pendiente el límite de tasa global. Medir errores y saturación en un entorno sintético autorizado. | Media por capacidad acotada / Alto / Alta |
| TM-007 | Una copia inutilizable, pérdida de clave o regresión impide verificar o recuperar el servicio. | age, checksum, restauración local de 35 tablas y humo de salud, login y bandeja. [Restauración](../scripts/db/verify-restore.sh) · [Humo](../tests/smoke/piloto.spec.ts) | Confirmar cuota, retención, custodia, recuperación desde el artefacto autorizado y reversión. | Media por dependencias operativas / Alto / Alta |

## Calibración y revisión

Crítica implica control de las credenciales de servicio o pérdida generalizada de integridad histórica.
Alta cubre autorización, despacho o disponibilidad de la operación principal. Media admite una contingencia
o limita el impacto al ejercicio sintético. Baja conserva la operación y la evidencia.

| Ruta | Qué se revisa |
|---|---|
| [Middleware](../src/middleware.ts) y [SQL de Supabase](../supabase/migrations/) | Coherencia entre autorización SSR, RLS y permisos de RPC. |
| [Sync](../src/lib/sync/) y [estados](../src/lib/estados.ts) | Idempotencia, asignación, secuencia y recuperación. |
| [Scripts de BD](../scripts/db/) y [workflows](../.github/workflows/) | Origen del respaldo, custodia de la identidad y alcance de la restauración. |

TM-002, TM-003, TM-005 y TM-006 vinculan los riesgos del flujo con límites y validaciones observables para
V11.1.5. Revisar el modelo si cambian la conectividad, la finalidad, los datos o el alcance de las cuentas.
[OWASP ASVS 4.0.3, lógica de negocio](https://github.com/OWASP/ASVS/blob/v4.0.3/4.0/en/0x19-V11-BusLogic.md#v111-business-logic-security)
