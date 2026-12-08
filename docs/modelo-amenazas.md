# Modelo de amenazas de Kintumed

## Resumen ejecutivo

El mayor riesgo del piloto público está en el acceso a cuentas y en preservar la integridad de solicitudes,
despachos y eventos sincronizados desde dispositivos móviles. Middleware, validación y controles PostgreSQL reducen
el riesgo en el código; las migraciones, MFA, SMTP, alertas y recuperación aún deben acreditarse en producción.
El alcance confirmado es de una unidad, cerca de diez terminales, datos sintéticos y ninguna conexión hospitalaria.

## Alcance y supuestos

- Contexto confirmado por el dueño el 7-dic-2026: piloto de una unidad, app pública por HTTPS en
  `kintumed.vercel.app`, unos diez terminales, solo datos sintéticos y sin integración hospitalaria.
- Se analiza la rama local `feat/defense-candidate`, incluida la consola Astro/Preact, la PWA, las API, PostgreSQL,
  Supabase Auth, respaldos y automatización de despliegue. No se afirma que esta rama esté desplegada. [Entornos](configuracion-entornos.md) · [Decisión D-124](decisiones.md)
- Se excluyen los servicios internos de Vercel/Supabase, la seguridad física del proveedor, estaciones personales,
  código de dependencias externas y cualquier tratamiento futuro de datos reales. Cambiar datos, finalidad o conexión
  requiere actualizar el modelo y respetar G0. [ADR-06](adr/0006-sin-integracion-hhha.md)
- La sucursal y el volumen reducidos bajan la probabilidad de ataques oportunistas, pero el host es público. La
  exposición de una credencial privilegiada o la corrupción de la secuencia de una atención seguiría afectando toda
  la evidencia sintética del piloto.

**Preguntas abiertas que cambian la prioridad:** no está verificado en producción el estado de las migraciones
`00071`–`00075`, el enrolamiento de TOTP, SMTP y allowlist de recuperación, ni el destino y retención de respaldos.
Tampoco hay medición continua de disponibilidad. Resolver estas verificaciones puede reducir o aumentar los riesgos
TM-001, TM-007 y TM-008. [Despliegue](despliegue.md) · [Operación](operacion/runbooks.md)

## Modelo del sistema

### Componentes principales

- **Runtime:** Astro SSR con adaptador Vercel, UI Astro/Preact, middleware de sesión/RBAC, API, cliente Supabase,
  PostgreSQL/RLS/RPC, Auth, Realtime y PWA con Service Worker e IndexedDB. [Astro](../astro.config.mjs) · [middleware](../src/middleware.ts)
- **Identidad y persistencia:** Auth emite la sesión del usuario; consultas autenticadas usan RLS y las operaciones
  administrativas usan un cliente de servidor con `service_role`. [Servidor](../src/lib/supabase/server.ts) · [Admin](../src/lib/supabase/admin.ts)
- **Cliente offline:** la PWA mantiene cola de eventos y páginas de trabajo en el dispositivo. La cola se separa por
  usuario y se purga al cerrar sesión; IndexedDB y la caché del navegador no se cifran por la aplicación. [PWA](../src/lib/pwa/) · [cola](../src/lib/sync/store-cola.ts)
- **Build y operación:** GitHub Actions valida y automatiza tareas; Vercel genera el runtime. `backup.sh` crea dumps
  opcionalmente cifrados con age; el workflow programado de respaldo está deshabilitado. Estos son controles de
  operación, no componentes del runtime web. [Workflows](../.github/workflows/) · [respaldo](../scripts/db/backup.sh)

### Flujos de datos y límites de confianza

- **Internet/navegador → Astro:** HTTP sobre HTTPS; credenciales, cookies, formularios, parámetros y eventos. El
  middleware resuelve sesión y rol; Astro verifica origen y los handlers validan esquemas. Login y sync limitan cuerpo
  a 16 KiB y 128 KiB respectivamente; sync acepta hasta 50 eventos. Solo login tiene bloqueo por intentos explícito.
  [middleware](../src/middleware.ts) · [login](../src/pages/api/auth/login.ts) · [sync](../src/pages/api/sync.ts)
- **Astro → Supabase Auth:** HTTPS con sesión SSR; correo, clave y tokens de recuperación/MFA. El callback de
  recuperación comprueba el origen y el OTP se valida al enviar el formulario. SMTP y allowlist remotos no están
  acreditados. [recuperación](../src/pages/api/auth/recuperar-clave.ts) · [callback](../src/pages/auth/recuperacion.ts)
- **Astro → Supabase/PostgREST:** HTTPS; identidad, estados y auditoría. RLS limita filas, triggers/RPC revalidan
  actor y transiciones, y la credencial privilegiada queda en servidor. El
  estado aplicado en producción debe confirmarse. [ADR-05](adr/0005-autorizacion-doble-rbac-rls.md) · [migraciones](../supabase/migrations/)
- **Navegador → Realtime de Supabase:** WebSocket seguro autenticado para cambios permitidos por las políticas del
  servicio; el navegador no recibe `service_role`. Revisar que cada tabla publicada conserve sus políticas RLS.
  [cliente](../src/lib/supabase/client.ts) · [suscripción](../src/components/consola/bandeja/BandejaSolicitudes.tsx)
- **PWA → almacenamiento local:** APIs del navegador (Service Worker, Cache Storage e IndexedDB); páginas y eventos
  sintéticos permanecen disponibles sin red. El código purga datos en cierre/vencimiento de sesión, pero no cifra
  el almacenamiento del dispositivo. [configuración PWA](../astro.config.mjs) · [cola](../src/lib/sync/store-cola.ts)
- **Cola → `/api/sync` → PostgreSQL:** HTTPS/JSON, cookie de sesión, validación de origen, Zod, límites de tamaño,
  pertenencia del usuario y UUID idempotente; la transacción valida la secuencia antes de persistir. [endpoint](../src/pages/api/sync.ts) · [acción](../src/actions/sincronizar-eventos.ts)
- **GitHub → build → Vercel:** cambios y dependencias producen el artefacto SSR; el workflow de smoke comprueba el
  SHA del despliegue si se configura. La rama candidata aún no tiene acreditación de producción. [workflows](../.github/workflows/) · [smoke](../.github/workflows/smoke.yml)
- **PostgreSQL → copia operativa:** el operador ejecuta `pg_dump`; el script valida destino local y puede cifrar con
  age. El almacenamiento externo, la retención y la prueba de restauración productiva dependen del operador.
  [respaldo](../scripts/db/backup.sh) · [runbook](operacion/runbooks.md)

#### Diagrama

```mermaid
flowchart LR
  I["Internet"] -->|HTTPS| A["Astro y API"]
  B["Navegador PWA"] -->|HTTPS| A
  B -->|HTTPS y sesión| S["Supabase Auth"]
  A -->|TLS y sesión| S
  A -->|TLS y RLS| D["PostgreSQL"]
  B -->|WSS y RLS| D
  B -->|Local| L["Cache e IndexedDB"]
  G["GitHub Actions"] -->|Build| V["Vercel"]
  D -->|Dump cifrado opcional| R["Respaldo"]
```

## Activos y objetivos de seguridad

| Activo | Por qué importa | Objetivo |
|---|---|---|
| `service_role`, credenciales, cookies y OTP | Permiten suplantar cuentas o administrar datos. | C/I/A |
| Roles, asignaciones y políticas RLS | Delimitan quién puede leer o cambiar cada atención. | C/I |
| Solicitudes, móvil asignado, hitos, FAT y auditoría | Constituyen el registro del flujo y su secuencia. | I/A |
| Cola IndexedDB y páginas PWA cacheadas | Una pérdida impide sincronizar; un equipo compartido puede revelar datos locales. | C/I/A |
| Exportaciones e indicadores agregados | Un filtro incorrecto puede exponer celdas pequeñas o distorsionar resultados. | C/I |
| Variables de entorno, migraciones y artefacto Vercel | Determinan privilegios y qué código recibe tráfico público. | C/I/A |
| Dumps y clave privada age | Permiten recuperar la base; la pérdida o divulgación afecta continuidad/confidencialidad. | C/A |
| Disponibilidad de login, API y PostgreSQL | Una interrupción bloquea la coordinación del piloto. | A |

## Modelo de atacante

### Capacidades

- Atacante remoto sin cuenta que envía solicitudes HTTP/JSON a rutas públicas, prueba credenciales o consume recursos.
- Usuario autenticado de un rol válido que manipula IDs, campos, secuencia, frecuencia o replay de eventos.
- Persona con acceso temporal a un dispositivo de piloto que conserva datos de navegador mientras está desbloqueado.
- Colaborador con acceso a repositorio/CI que introduce un cambio malicioso o expone una credencial disponible para
  el workflow. El alcance depende de permisos y secretos configurados fuera del repo.

### No capacidades

- El modelo no supone acceso a infraestructura interna de Supabase/Vercel ni a la clave privada age.
- No se supone presencia de nombres, RUN/RUT u otros datos reales de pacientes: el repositorio y el piloto deben
  usar exclusivamente datos sintéticos. Tampoco se supone acceso al HIS, ficha clínica o red del HHHA.
- No se modelan atacantes capaces de controlar simultáneamente el proveedor, el dominio y todas las cuentas
  administrativas; eso haría irrelevantes las defensas de aplicación aquí revisadas.

## Puntos de entrada y superficies de ataque

| Superficie | Acceso | Límite | Notas | Evidencia |
|---|---|---|---|---|
| Login, MFA y recuperación | Público / cuenta | Internet → Auth | Credenciales, OTP y cookies; recuperación responde de forma neutra. | `src/pages/api/auth/` |
| Alta, despacho, hitos y cierre | Cuenta según rol | Navegador → API → DB | JSON/formularios; validar esquema, estado y asignación. | `src/pages/api/solicitudes/` · `src/pages/api/atenciones/` |
| Sync offline | Tripulación autenticada | PWA → API → RPC | Lotes, timestamps y UUID; límite 128 KiB/50 eventos. | `src/pages/api/sync.ts` |
| Historial, KPI y exportación | Roles de consola | API → DB/archivo | Autorización por ruta/RLS; agregados suprimen grupos pequeños. | `src/pages/api/indicadores.ts` · `src/pages/api/exportacion.ts` |
| Admin y cambios de cuentas | Admin autenticado | Consola → RPC privilegiada | Revalidación del rol en servidor/DB; requiere MFA efectivo en prod. | `src/pages/api/admin/` · `src/lib/supabase/admin.ts` |
| Archivos locales PWA | Persona con acceso al equipo | Navegador → disco local | Cache Storage e IndexedDB; sin cifrado aplicativo. | `src/lib/pwa/` · `src/lib/sync/store-cola.ts` |
| Reporte de problema | Usuario de consola/PWA | UI → URI de reporte | Adjunta ruta y metadatos técnicos; debe excluir texto clínico. | `src/lib/reporte-problema.ts` |
| Salud y cron | Público o secreto de cron | Internet → API → DB | `/api/health` acotado; cron requiere autorización. | `src/pages/api/health.ts` · `src/pages/api/cron/` |
| Errores y auditoría | Resultado de API/sesión | API/SSR → logs y DB | Los errores sync omiten el cuerpo; auditoría registra actor y acción. | `src/pages/api/sync.ts` · `src/lib/supabase/auditoria.ts` |
| CI, deploy y respaldo | Colaborador/operador | GitHub/terminal → proveedor/DB | Código, secretos, URL de DB y dumps. | `.github/workflows/` · `scripts/db/` |

## Principales rutas de abuso

1. **Tomar una cuenta:** probar credenciales contra login; si se obtiene acceso, usar la sesión en las rutas del rol
   y buscar funciones administrativas sin MFA efectivo.
2. **Cruzar asignaciones:** iniciar sesión como tripulación; cambiar el ID de atención en `/api/atenciones` o sync;
   explotar una divergencia entre middleware, RLS y RPC para leer o registrar hitos ajenos.
3. **Corromper la secuencia offline:** modificar lote/timestamp/UUID en IndexedDB; reproducir eventos o enviarlos fuera
   de orden; aprovechar una validación incompleta para duplicar o alterar la trazabilidad.
4. **Exponer datos del dispositivo:** acceder a un equipo compartido desbloqueado; abrir la PWA sin red; inspeccionar
   Cache Storage o IndexedDB antes de que cierre sesión o venza la sesión local.
5. **Agotar el servicio:** enviar JSON grande o profundamente anidado, o repetir login/sync/KPI; consumir CPU o
   conexiones de la función SSR y degradar el acceso de los demás usuarios.
6. **Inyectar identificadores en el piloto:** introducir nombres/RUN en campos libres; evadir un filtro o dejar el
   valor en errores, historial, cola local o exportación.
7. **Comprometer el artefacto:** abusar permisos de colaborador o dependencia; alterar workflow/build; publicar una
   versión que capture sesiones o use variables privilegiadas.
8. **Perder o reemplazar el respaldo:** borrar/alterar el dump o perder su clave; descubrirlo al necesitar restaurar
   y no poder recuperar la base dentro del RTO acordado.

## Tabla de amenazas

Prioridad calculada con probabilidad × impacto y ajustada por controles y alcance sintético confirmado. Las razones
concretas están en las columnas de probabilidad e impacto; los IDs se conservan para futuras revisiones.

| ID | Fuente | Requisitos | Acción | Impacto | Activos | Controles existentes (evidencia) | Brecha | Mitigación recomendada | Detección | Probabilidad | Impacto | Prioridad |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| TM-001 | Remoto | Cuenta válida o contraseña débil. | Tomar cuenta y escalar por rol. | Acceso y cambios no autorizados. | Sesión, roles, solicitudes. | Login bloquea intentos; MFA y auditoría en código (`login.ts`, `middleware.ts`). | TOTP/SMTP no verificados en producción. | Confirmar migraciones, MFA admin, callbacks y recuperación antes de operar. | Alertar por bloqueos, MFA fallido y cambios de rol. | Media: host público y credenciales atacables. | Alta: admin permite alterar operación. | high |
| TM-002 | Usuario autenticado | Rol válido y fallo en una capa de autorización. | Cambiar ID/acción para cruzar rol/asignación. | Lectura o mutación ajena. | Asignaciones, FAT, auditoría. | Middleware + RLS + RPC y pruebas adversariales (`middleware.ts`, `supabase/migrations/`). | Producción no acredita `00071`–`00075`; una capa divergente reabre el riesgo. | Verificar migraciones por procedimiento y probar matriz de roles en cada release. | Revisar rechazos y auditoría por usuario/recurso. | Baja: controles redundantes, ataque requiere fallo. | Alta: afecta trazabilidad de otras atenciones. | medium |
| TM-003 | Cuenta tripulación | Evento manipulado o replay offline. | Reordenar, duplicar o atribuir hitos ajenos en sync. | Historial de atención inconsistente. | UUID, eventos, móvil/FAT. | Zod, límite 50/128 KiB, idempotencia y RPC transaccional (`sync.ts`, `sincronizar-eventos.ts`); estrés k6 local: 5.577 replays, cero fallos y lote recuperado al 100 % hasta 150 VUs ([reporte](rendimiento.md#corrida-local--2026-12-08t023226716z)). | La corrida cubre el replay de un UUID, no escrituras con UUID únicos; producción y telemetría continua no están verificadas. | Medir escrituras únicas y agregar alertas de conflicto/replay en un entorno local aislado. | Medir 4xx/5xx, UUID repetido y eventos fuera de orden. | Media: offline genera reintentos legítimos. | Alta: orden e identidad son evidencia principal. | high |
| TM-004 | Persona con acceso al equipo | Equipo desbloqueado y sesión/cache persistente. | Leer Cache Storage o IndexedDB offline. | Exposición de atenciones sintéticas. | FAT y cola local. | Separación por usuario y purga en cierre/vencimiento (`store-cola.ts`, `astro.config.mjs`). | Almacenamiento no cifrado; no control remoto del dispositivo. | Usar equipos gestionados, bloqueo automático y política de cierre; no cargar datos reales. | Revisar pérdida de equipo y pruebas de purga por logout. | Media: exposición física posible en uso compartido. | Media: conjunto sintético y acotado. | medium |
| TM-005 | Usuario autenticado | Campo libre no detecta un identificador o contenido activo. | Guardar un nombre/RUN o markup y propagarlo a historial/render. | Divulgar identificadores o ejecutar script con el rol de la víctima. | Texto libre, sesión, historial. | Filtros anti-PII y salida Astro escapada (`pii.ts`, `solicitudes/[id].astro`). | No todo texto puede filtrarse; CSP conserva `unsafe-inline` y no contiene un XSS si falla el escape. | Mantener salida escapada, prohibir HTML dinámico y probar payloads en cada vista; estudiar nonce/hash. | E2E de payloads y CSP report-only al agregar reporte. | Baja: requiere bypass de validación y escape. | Alta: script podría operar con la sesión abierta. | medium |
| TM-006 | Remoto o usuario | Frecuencia alta o carga anidada. | Repetir login/sync/KPI hasta consumir funciones/conexiones. | Indisponibilidad temporal del piloto. | API y base. | Topes de cuerpo/lote, bloqueo de login y consultas acotadas (`login.ts`, `sync.ts`). | No hay límite de tasa global acreditado; KPI/infra no tienen medición continua. | Configurar límites en borde y medir bajo carga en destino local desechable. | Alertar por 429/5xx, latencia y uso de función/DB. | Media: API pública; escala de 10 terminales reduce tráfico legítimo. | Media: interrumpe piloto sintético, sin uso clínico. | medium |
| TM-007 | Colaborador/dependencia | Cambio aceptado por CI o secreto expuesto. | Alterar build/deploy para capturar sesión o usar credenciales. | Compromiso de app y datos del piloto. | Artefacto, secretos, cuentas. | Pruebas/lint/build y smoke ligado al SHA (`.github/workflows/smoke.yml`). | No se verificó configuración remota de branch protection, permisos mínimos ni secretos. | Exigir revisión distinta, permisos mínimos, acciones fijadas por SHA y rotación ante sospecha. | Auditar actor/SHA desplegado y cambios de workflow/secrets. | Baja: requiere acceso de repo/acción o dependencia. | Alta: el servidor maneja sesiones y rol admin. | medium |
| TM-008 | Operador/atacante con acceso al destino | Dump o clave de backup accesible. | Borrar, sustituir, leer el dump o perder clave age. | Datos no recuperables o expuestos. | Backup, DB, continuidad. | Cifrado age opcional, checksum y restore local restringido (`backup.sh`, `verify-restore.sh`). | Workflow deshabilitado; ubicación, retención y restore remoto sin evidencia. | Acordar custodios, retención y restore periódico antes de depender del respaldo. | Verificar checksum y registrar resultado/tiempo de restore. | Media: riesgo operativo de archivo manual. | Media: datos sintéticos reconstruibles, pero pérdida de historial. | medium |

## Calibración de criticidad

- **Crítica:** probabilidad alta o media de control total sobre una función sensible con impacto amplio e inmediato.
  En este repo: exposición de `service_role`; despliegue de código arbitrario capaz de capturar todas las sesiones.
- **Alta:** acceso entre roles/unidades o alteración de la secuencia que invalida la trazabilidad principal. Ejemplos:
  IDOR de una atención; falsificación de hitos o despacho confirmado.
- **Media:** impacto acotado al piloto o con contingencia razonable, pero afecta privacidad, integridad o continuidad.
  Ejemplos: lectura local de caché sintética; DoS temporal; respaldo no disponible al restaurar.
- **Baja:** información pública de sensibilidad reducida o molestia sin acceso a cuentas ni mutación persistente.
  Ejemplos: versión/ruta normalizada del reporte de problema; respuesta de salud acotada sin secretos.

La presencia futura de datos reales, varias unidades, uso clínico o integración hospitalaria elevaría al menos un
nivel la prioridad de los riesgos de confidencialidad, autorización, dispositivos y continuidad; el alcance actual
los excluye.

## Rutas para revisión manual de seguridad

| Ruta | Motivo | Amenazas |
|---|---|---|
| `src/middleware.ts` | Cookies, sesión, MFA y decisión de acceso por ruta/rol. | TM-001, TM-002 |
| `src/lib/supabase/admin.ts` | Aislamiento de `service_role` y uso privilegiado. | TM-001, TM-002, TM-007 |
| `src/pages/api/auth/` | Login, MFA, recuperación y límite de intentos. | TM-001 |
| `src/pages/api/sync.ts` | Parser, tamaño, sesión y entrada no confiable offline. | TM-003, TM-006 |
| `src/lib/sync/` | Idempotencia, pertenencia y orden de eventos. | TM-003 |
| `src/actions/sincronizar-eventos.ts` | Límite aplicación/DB para registrar eventos. | TM-002, TM-003 |
| `supabase/migrations/` | RLS, triggers, grants y funciones SECURITY DEFINER. | TM-001, TM-002, TM-003 |
| `src/lib/pwa/` | Caché, logout, vencimiento y datos locales. | TM-004 |
| `src/lib/solicitud/pii.ts` | Reglas anti-identificadores de texto libre. | TM-005 |
| `src/pages/api/indicadores.ts` | Consultas, permisos y riesgo de carga/agregados. | TM-005, TM-006 |
| `src/pages/consola/solicitudes/[id].astro` | Render de texto libre de solicitud bajo sesión de rol. | TM-005 |
| `astro.config.mjs` | CSP, cabeceras, Service Worker y caché PWA. | TM-004, TM-005 |
| `.github/workflows/` | Permisos, checkout y artefacto de despliegue. | TM-007 |
| `scripts/db/` | Validación de destinos, cifrado y recuperación. | TM-008 |

## Control de calidad

- [x] Superficies públicas, autenticadas, offline, administrativas, cron, CI y respaldo enumeradas.
- [x] Cada límite de confianza aparece en flujos y al menos una ruta de abuso/amenaza.
- [x] Runtime, build/CI y operación se describen por separado.
- [x] Supuestos confirmados por el dueño el 7-dic-2026; verificaciones de producción siguen explícitas.
- [x] Se distinguen controles existentes, brechas, mitigaciones y detección.
- [x] Revisión condicionada a cualquier cambio de datos, conectividad, unidades o finalidad.

El análisis de lógica de negocio contribuye a la evidencia de OWASP ASVS 4.0.3 V11.1.5; no implica certificación ni
validación de producción. [ASVS 4.0.3, V11.1][asvs-v403]

[asvs-v403]: https://github.com/OWASP/ASVS/blob/v4.0.3/4.0/en/0x19-V11-BusLogic.md#v111-business-logic-security
