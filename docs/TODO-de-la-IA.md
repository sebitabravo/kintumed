# TODO de la IA

Pendientes y observaciones del montaje del repositorio. No son issues del tablero. Estado al 18-oct-2026: lo que
sigue abierto aparece en «Deuda técnica» (la IA la cierra) o en «Pendientes humanos» (no se cierra con código).

## KIN-016 · PWA y actualizaciones

- KIN-016 conservó `registerType: "autoUpdate"` hasta KIN-017.
- KIN-017 lo cambia a `prompt` y muestra el aviso de actualización mediante `onNeedRefresh`; la nueva versión
  requiere la acción «Actualizar».

## KIN-017 · Cola offline (revisión PR #117)

- **Eventos v1 sin dueño**: Los eventos heredados que no tienen `usuarioId` se conservan en cuarentena; todavía no existe adopción automática.
- **Resuelto en KIN-018 (N117-03)**: `POST /api/sync` y `public.sincronizar_eventos` verifican que el `usuarioId` de cada evento coincida con la sesión autenticada (`403 usuario_no_coincide`, sin efectos parciales).
- **Acumulación de cuentas sintéticas en E2E**: `asegurarUsuarioSintetico` genera usuarios en cada corrida sin eliminarlos (debido a `evento.actor_id` append-only). Tras sucesivas corridas, `public.usuario` supera los 50 registros y afecta los tests que asumen la primera página de paginación (`listarCuentas`). Se propone que los tests busquen en todas las páginas o limpien usuarios huérfanos.
- **Resuelto en KIN-018**: `src/lib/sync/protocolo.ts` comparte `esquemaRespuestaSync` entre cliente y `POST /api/sync`.
- **Persistencia de almacenamiento**: Al iniciar el indicador de cola se solicita `navigator.storage?.persist?.()` una vez. El resultado depende del navegador y no garantiza evitar el desalojo de IndexedDB bajo presión de almacenamiento.
- **Ciclo de vida IDB**: `blocked`, `blocking` y `terminated` están manejados en `almacen-idb.ts`; falta prueba con dos conexiones reales (v1 retenida por una pestaña vieja, luego liberada).
- **Prueba E2E de actualización real del Service Worker**: dos builds, `waiting` -> `activated`, con eventos pendientes. Hoy solo se prueba recarga y reinicio.
- **Reloj del dispositivo y jitter**: El backoff de reintento depende de `Date.now()`. Mitigar posible desfase de reloj local y agregar jitter aleatorio para prevenir thundering herd en reconexión masiva.
- **Caché de páginas PWA por usuario**: Considerar aislar la caché de páginas precacheadas de la PWA por identificador de usuario para dispositivos compartidos.

## KIN-018 · endpoint de sync (revisión PR #128)

- **Contrato de `datos`**: solo se aceptan `tipoHito`/`tipo_hito` para hitos y `tipo` + `itemId`/`item_id` para checklist. Cualquier otra clave se rechaza con 400/422 y la bisección deja el evento en `en_revision`. Los productores de la cola (KIN-019/020) deben usar ese contrato; no se acepta texto libre.
- **D-103**: la clasificación 403/404 como permanente se implementa en `src/lib/sync/sincronizador.ts`; la fila D-103 está confirmada por el dueño (12-nov-2026).

## KIN-021 · suspensión y reprogramación (en revisión)

- En la rama de KIN-021 se implementaron la suspensión de operadora, la hija
  reprogramada y el aviso FAT de solo lectura. Las decisiones D-91 a D-94
  fueron confirmadas por el dueño el 26-oct-2026. D-93 permite únicamente la
  secuencia `regreso`, `en_base`, `disponible` en solicitudes suspendidas con
  atención `despachada` o `en_curso`; las solicitudes no suspendidas conservan
  el orden estricto D-74.
- El tablero de KPI-P4 espera al módulo de KPI; la comprobación prospectiva no
  altera los diez rechazos históricos sintéticos de la semilla (D-94).

## Colaboradores y CODEOWNERS

Hecho. Luis Huiriqueo (`TheLouisXD`) es colaborador. `.github/CODEOWNERS` usa `* @sebitabravo` y deja a Luis fuera a
propósito: sus PR le piden review a Sebastián automáticamente.

## Licencia (pendiente humano)

KIN-000 (#6) cerrada el 20-oct-2026 (registrada el 15-oct-2026, D-16). La validación del académico guía la confirmó el dueño del proyecto; no hay evidencia escrita en el repo. Quedan pendientes humanos que no se cierran con código:

1. Conformidad escrita de Luis como coautor, Ley 17.336, art. 23. Hoy consta por WhatsApp (D-16).
2. Comunicación a la Dirección de Transferencia Tecnológica de INACAP antes del 7-dic-2026 (Política de PI, §5.4).

Riesgo: el repositorio no debe publicarse ni transferirse (KIN-040) antes de cerrar estos puntos.

## Protección de ramas

Ramas según la sección 4 del prompt: `main` (producción) y `develop` (integración, rama por defecto). El trabajo va en `feat/<nombre>` o `fix/<nombre>` con PR hacia `develop`.

- `main`: exige PR, sin force-push ni borrado; la regla puede omitirse con permisos de administrador (D-45).
- `develop`: exige PR, sin force-push ni borrado.
- Solo se permite merge con squash y se borra la rama tras el merge.
- Protección aplicada el 18-oct-2026 en ambas ramas (D-45): 1 aprobación, descarte de aprobaciones obsoletas, rama actualizada y checks `typecheck`, `lint`, `test`, `build` e `integration`; aplicación a administradores y CODEOWNERS desactivadas. El dueño puede mergear su propio PR como administrador.

`develop` exige los checks `typecheck`, `lint`, `test`, `build` e `integration`; la rama debe estar al día. El job `windows` no es check requerido.

`main` exige los mismos 5 checks; la rama debe estar al día y no se exige `windows`. Las reglas para PR requieren una aprobación de otra persona, salvo el bypass administrativo del dueño (D-45).

## Tablero (GitHub Projects)

Tablero: https://github.com/users/sebitabravo/projects/4 (columnas Backlog, Ready, En curso, En revisión, Hecho; los 53 elementos cargados (5 épicas y 48 issues, con KIN-045 a KIN-047); KIN-001 ya está cerrado).

TODO manual: las automatizaciones del tablero no se pueden configurar con la API de GitHub. Activarlas en Project → Workflows: "Item added to project" → Backlog; "Pull request merged" → Hecho. El resto de la secuencia del prompt (asignado → En curso, PR abierto → En revisión) hay que moverlo a mano o con una Action propia. El límite de 2 issues en "En curso" tampoco lo aplica GitHub.

## Reparto de trabajo entre dos personas

El tablero tiene dos campos extra para repartir issues sin pisarse: **Carril** y **Ola**.

- **Carril A · Datos, seguridad y sync:** BD, RLS, eventos, despacho, sync y KPI (18 issues).
- **Carril B · Dominio, pantallas y PWA:** auth, estados, bandeja, FAT, PWA y offline (17 issues).
- **Carril Humano · Decisiones y cierre:** decisiones, evaluación, documentación final y los entregables de la ES3 (13 issues). Ninguna IA debe ejecutarlas.
- **Ola:** orden de ejecución. Una issue solo se empieza cuando todas sus dependencias ("blocked by" nativo de GitHub) están cerradas.

Para elegir trabajo: filtrar el tablero por tu carril, tomar la issue de menor Ola cuyo banner diga "SIN BLOQUEOS" o cuyas dependencias estén cerradas. Puntos de choque: `src/db/schema.ts` lo toca una persona a la vez, y `scripts/seed/` (KIN-006 y KIN-008) lo tiene una sola.

## Auditoría contra las dos guías (8-oct-2026)

### Seguimiento de la regla de imports del dominio

- **R3-001 (KIN-001):** el guard local no emite su propio diagnóstico para la forma TypeScript
  `import x = require('...')` hacia un adaptador. El ESLint predeterminado sí rechaza `require`
  (`@typescript-eslint/no-require-imports`), por lo que no es un escape efectivo actual. Es una
  brecha de cobertura/completitud de la regla específica; evaluar un test explícito si se amplía
  esa regla en una tarea futura.

Contraste del repo con `kintumed_arquitectura_mvp.md` (guía) y `Kintumed_Prompt_Montaje_GitHub.md` (prompt). Estado: **hecho** (verificado), **issue** (lo cubre un issue posterior, no falta en el montaje) o **humano** (no lo puede hacer la IA).

| Requisito | Fuente | Estado | Dónde |
|---|---|---|---|
| Repo privado, `develop` por defecto, `main` y `develop` protegidas | Prompt §1, Guía §4 | hecho | Settings; squash only |
| CI obligatorio en `develop` | Guía §4 | hecho | checks `typecheck`, `lint`, `test`, `build` e `integration` (D-45) |
| CI obligatorio en `main` | Guía §4 | hecho | mismos checks que `develop` (D-45) |
| 12 labels, 6 milestones, 5 épicas, 45 issues (KIN-000 a KIN-044) | Prompt §5 | hecho | issues #1 a #50 |
| Cada CU, CP, HU, KPI, SLA y EC con issue | Prompt Apéndice A | hecho | `docs/requisitos.md` |
| Dependencias nativas y sub-issues de épica | Prompt §6 | hecho | `blocked by` y sub-issues |
| Tablero con columnas, Carril y Ola | Prompt §4 | hecho | proyecto #4 |
| Automatizaciones del tablero | Prompt §4 | humano | Project → Workflows |
| Plantillas de issue y PR, `CODEOWNERS` | Prompt §1 | hecho | `.github/` |
| 6 ADR y docs sin contenido inventado | Prompt §1 | hecho | `docs/` |
| Scaffold: Astro servidor, Preact, Tailwind, TS estricto, alias `@/` | Guía §3.2, §6 | hecho | KIN-001, PR #53 |
| Tailwind registrado en `vite.plugins` (error de la guía §6) | KIN-001 | hecho | `astro.config.mjs` |
| Regla de imports del dominio, probada | Guía §3.4 | hecho | `eslint.config.js`, `dominio-imports.test.ts` |
| Banner no clínico en todas las vistas (RF-21) | Prompt KIN-001 | retirado (D-26) | Excepción escrita del usuario; retiro total del aviso |
| `.env.example` solo con nombres, sin secretos | Guía §3.3 | hecho | `.env.example` |
| pnpm, cooldown de 3 días, sin scripts de instalación | Guía §3.2 | hecho | `pnpm-workspace.yaml` |
| `drizzle.config.ts` y `schema.ts` vacío | Guía §3.2 | hecho | `generate` no exige `DATABASE_URL`; `migrate` sí |
| Esquema, RLS, trigger append-only, seed, catálogos | Guía §3.3, §4.1 | issue | KIN-002, 004, 005, 006, 008 |
| Auth, middleware, RBAC | Guía §3.2 | issue | KIN-003 |
| `supabase/config.toml` y Supabase CLI | Guía §3.2 | issue | KIN-002 (hay que agregar el paquete) |
| PWA, manifiesto, íconos, IndexedDB, `/api/sync` | Guía §3.2 | issue | KIN-016, 017, 018 |
| `/api/health`, UptimeRobot, `backup.yml`, `verify-restore.sh` | Guía §3.2, §6 | issue | KIN-030, KIN-033 |
| Playwright, k6, axe | Guía §4, Prompt §2 | issue | KIN-022, 031, 032 |
| Crear proyectos Supabase, Vercel y UptimeRobot | Prompt §6.4 | humano | `docs/configuracion-supabase.md`, `docs/despliegue.md` |
| Licencia, RFC-001, clave 8 (KIN-042), activación de la clave 11 (D-31), G0, logout offline | Prompt Epic 5 | humano | KIN-000, 041, 042, 043, 044 |

### Guía ES3 (8-oct-2026)

| Requisito | Estado | Dónde |
|---|---|---|
| Excel final con paridad de formato (docente: «que me dé el Excel final») | hecho en el issue; implementación pendiente | KIN-027 (#33): XLSX obligatorio |
| Documento de sustentabilidad (técnica, operativa, económica, legal, ambiental) | issue creado | KIN-045 (#55) |
| Argumento de innovación y diferenciación | issue creado | KIN-046 (#56) |
| Guion de la demo de 8 minutos y dataset de demostración | issue creado | KIN-047 (#57) |
| Ningún dato real en el repo, ni el Excel de la unidad | hecho | `.gitignore`, `src/repo-guardas.test.ts`, `AGENTS.md`, D-11 |
| Cargar números agregados reales de la unidad | humano: no autorizado | requiere excepción escrita del usuario y acuerdo del HHHA |
| Validar la base legal (art. 16 bis y 16 quinquies de la Ley 21.719) con texto literal de la BCN | humano | KIN-045; lo valida el docente o un asesor jurídico |
| Especificación de columnas del Excel de la unidad | humano | quien tenga la planilla la entrega para KIN-027, sin filas |
| Auditoría de los cambios de catálogo (EC-04) | hecho | Triggers `*_auditar_catalogo` (`00028`) y actor en `kin.actor_id` (`00032`); la administración de catálogos (CU-14) está en KIN-028 (#34) |
| Rotación del rol de jefe de proyecto en un equipo de 2 (criterio 3.1.4) | humano | confirmar con el docente |

Desvíos respecto de la guía: la regla de imports solo cubre el dominio (D-07); el CI incluye `lint` además del typecheck y los tests (D-08); el lenguaje del repo, los issues de la ES3 y la regla de datos reales están en D-09, D-10 y D-11. Todos están en `docs/decisiones.md`.

## Pendientes de KIN-002

- **Rollback transaccional de negocio.** Corresponde al despacho atómico (KIN-014), no al DDL.

## Pregunta abierta para el docente: alcance de `evento`

Resuelta (D-50). La Tabla 20 del Informe 2 dice «propios» para `evento` y «en sus atenciones» para hitos,
controles, incidentes y entrega, así que `evento` se limita por actor (`actor_id = auth.uid()`). No cambia el
requisito. Evidencia: `docs/decisiones.md` D-50; Tabla 20 del Informe 2; migración
`supabase/migrations/00027_evento_sin_insert_cliente.sql` y prueba `tests/integration/rls.test.ts`.

## Pendientes de integración de KIN-004

- **Fuente del rol entre RLS y middleware. Resuelta en KIN-003.** El trigger de
  `supabase/migrations/00004_sincronizar_rol_jwt.sql` publica `usuario.rol_id` como `app_metadata.role`
  y lo quita al desactivar la cuenta; middleware y RLS leen el mismo rol.
- **Escrituras en tablas derivadas. Resuelta (D-54).** Tienen política de escritura `solicitud_requerimiento` y
  `tripulante_atencion` (operadora, según D-32) y `paciente` (operadora, solo sintético, al registrar la solicitud).
  No tienen política de escritura `documento_atencion` ni `dispositivo`; quedan pendientes hasta que su caso de uso
  defina cómo escribirlas. Evidencia: `docs/decisiones.md` D-54; migraciones
  `supabase/migrations/00012_permisos_cu_solicitud.sql` y `00013_paciente_insert_operadora.sql`; prueba
  `tests/integration/rls.test.ts`.

## Pendientes de KIN-003

- **Duración del bloqueo temporal. Cerrada (D-38).** Cinco fallos consecutivos por cuenta bloquean durante
  15 minutos desde el quinto; la duración fue confirmada por el dueño el 16-oct-2026. El bloqueo por cuenta permite
  que un tercero bloquee una cuenta ajena durante esa ventana; es el costo conocido del control. Evidencia:
  `docs/decisiones.md` D-38, Tabla 76/CU-01 del Informe 2 y `src/lib/login.ts`.
- **Islas y cookie `HttpOnly`. Cerrada (D-37).** La cookie de sesión sigue siendo `HttpOnly`; las islas que
  necesitan JWT solicitan el access token de sesión a `GET /api/auth/token`; se conserva en memoria JS, tiene vida
  1 h y se renueva 60 s antes (D-37). La implementación entra con KIN-011; la decisión ya no queda pendiente de
  ese issue. Evidencia:
  `docs/decisiones.md` D-37.

## Suite de integración en Windows: estado

Historia: `pnpm test:integration` fallaba en Windows porque `pnpm` es un shim (`pnpm.cmd`) y `spawnSync` sin shell
devuelve `ENOENT`. `comandoSpawn` en `scripts/plataforma.ts` corrige el spawn desde KIN-006.

Estado actual:

- `db:start` en Windows: resuelto en #76 (`"db:start": "node scripts/db/start.ts"`, sin sintaxis POSIX).
- Helper de spawn: `comandoSpawn` reemplaza a `opcionesSpawn` (#80). Sin `args` junto a `shell: true` en win32.
- Job `windows` de CI: corre la suite unitaria completa en `windows-latest` (#83): 19 archivos, 248 pruebas en verde.
- La suite de integración no corre en CI porque requiere Docker y Supabase local. Su validación en Windows real es un
  pendiente humano (ver «Pendientes humanos»).
- Verificado en macOS (16-oct-2026): `pnpm test:integration` 133/133 con Docker y Supabase local.

## Semilla sintética (KIN-006)

- El seed usa `evento.origen = 'pwa'`. El repositorio no tiene catálogo de valores para `origen` (solo el CHECK de
  largo ≤ 10): si el Informe 2 define otros valores, se ajustan en `scripts/seed/semilla.ts` (`ORIGEN_EVENTO`).
- **Transiciones corregidas (D-25, PR #82).** La semilla emite cada acción con `transicionar` y reproduce
  la historia hasta el estado final. Cinco hijas registradas nacen de orígenes suspendidos; su primer evento es
  `reprogramar`, con estado anterior null porque pertenece a la hija, validado desde el estado suspendido del origen.
  Los hitos de atención siguen separados. Una reejecución con historia inmutable distinta aborta antes de escribir.
- El seed crea 9 filas en `usuario` con UUID deterministas, pero **no** crea las cuentas de Supabase Auth. Para entrar
  a la consola con esos usuarios hace falta un mecanismo de acceso demo: pendiente humano, sin contraseña en el repo.
- Los catálogos del seed usan ids `9001+`, salvo `rol`, que usa 1-6 porque los crea la migración `00001`.
  Los seis catálogos base (claves, bases, recintos, tipos de móvil, motivos y requerimientos) los carga la
  migración `00018` y `via_ingreso` la `00020` (KIN-007); el seed solo rellena filas faltantes y no las sobrescribe.
  `servicio`, `tipo_hito`, `documento_tipo`, `tipo_incidente` y `movil` siguen siendo catálogos del dataset de
  demostración; un entorno sin `pnpm db:seed` no tiene esas filas. Ninguna fila es dato de paciente (D-11).
- Cargar la semilla deja filas permanentes: los `evento` son append-only y no se pueden borrar. Para limpiar la base
  local hay que reconstruirla según `docs/configuracion-supabase.md`; `supabase db reset` directo no sirve (aplica
  migraciones antes que Drizzle). Las pruebas de integración se anclan a los ids que genera el semillero.

## Deuda técnica (al 18-oct-2026)

Ningún ítem abierto se cierra sin evidencia. Cada cierre apunta a su PR o a su comentario.

| # | Deuda | Estado |
|---|---|---|
| 1 | Máquina de estados `src/lib/estados.ts` | Cerrado: #79 (figura 17, tests por transición y guarda) |
| 2 | La semilla no emitía historia de estados | Cerrado: #82 (D-25; 1.010 eventos, reprogramación válida, reejecución que aborta) |
| 3 | DEP0190 en el helper de spawn de win32 | Cerrado: #80 (`comandoSpawn` en `scripts/plataforma.ts`) |
| 4 | La suite completa no corría en Windows | Cerrado: #83 (job `windows` en verde con 248 pruebas) |
| 6 | SHA-256 plano en la bitácora de login | Cerrado: #81 (HMAC-SHA256 con `AUDIT_HMAC_KEY`, D-22) |
| 7 | Denegaciones RLS sin prueba y lectura cruzada de `evento` | Cerrado: #85 (controles positivos en cada denegación; integración 133/133) |
| 8 | Issue #12 con cifras viejas, banner `BLOQUEADA` y md5 sin recalcular | Cerrado: cuerpo reescrito el 16-oct-2026 (md5 `f2c43becefbb3f219d0bdcfd458ecf1a`) |
| 9 | Criterios de #7 y #11 cambiados sin comentario | Cerrado: comentarios en #7 y #11 con D-04, D-20, D-21 y el README |
| 10 | src/lib/dominio-imports.test.ts falla en la primera corrida en frío (16-oct-2026) | Cerrado: warm-up de ESLint en `beforeAll` con límite de 60 s (`src/lib/dominio-imports.test.ts:36-40`, commit `52d24be`); CI aplica umbrales de cobertura con `pnpm test:coverage` (`.github/workflows/ci.yml:33-42`, commit `5c91e29`; `vitest.config.ts:26-33`). |

Resuelto en la PR de limpieza: `odd/` dejó de estar versionado (`.gitignore` ya lo ignoraba); `.gitattributes` agrega
fin de línea LF uniforme; el README dice qué Docker sirve en cada sistema; `CODEOWNERS` ya no tiene placeholder.

## Monitoreo (no es deuda abierta)

| Tema | Estado |
|---|---|
| Test intermitente de `src/repo-guardas.test.ts` (20 s frente a 5 s, según una medición anterior) | Sin reproducir: 13 corridas locales, la más lenta 461 ms. Sin causa confirmada. Reabrir si aparece en el CI con logs. |

Timeout de hook en integración (10 s): resuelto. Las migraciones corrían en cada archivo (22 invocaciones); ahora corren una vez por corrida en `tests/integration/global-setup.ts` y los archivos leen la marca con `inject`. Sin carga: 107 s → 62 s, 22 → 1 invocaciones. No se subió `hookTimeout`.

## Pendientes humanos (no se cierran con código)

0. Instrucción operativa a la unidad (D-57, excepción escrita del usuario, 20-oct-2026): en el texto libre de alta, rechazo y cama usar solo códigos sintéticos (`PAC-0001`), nunca nombres ni RUT reales de pacientes. Responsable: dueño del proyecto con la operadora. Sin esta instrucción, el residual de D-57 no está cubierto.
1. Licencia (D-16): pendiente la comunicación a Transferencia; la conformidad de Luis consta por WhatsApp según el registro local. Validación del académico guía confirmada el 20-oct-2026. Ver `docs/decisiones.md` D-16 y «Licencia» arriba.
2. Tipo de móvil: falta que la unidad confirme el código y equivalencia de AEROMÉDICO. No se inventa ni se carga hasta
   confirmarlo (Informe 2, Tabla 67; `docs/decisiones.md` D-31).
3. Claves y catálogos: 3, 5, 7/1 y 8 corresponden al backlog abierto KIN-042, no son deuda de un issue cerrado;
   además, faltan confirmar con la unidad «S. T» y la expansión de CAT. La clave 11 permanece inactiva hasta que el
   dueño la active (D-31; `docs/decisiones.md` D-31; KIN-042).
4. Cerrado (D-23): `suspendida` es terminal; reprogramar crea una nueva solicitud vinculada. Confirmada por el dueño,
   16-oct-2026. Evidencia: `docs/decisiones.md` D-23 y Figura 17 del Informe 2.
5. Cerrado (D-24): se modela el teléfono del solicitante, no el teléfono familiar; la base del traslado sigue siendo
   la del móvil. Decisión del dueño, 16-oct-2026. La formulación «base por atención» sigue pendiente de confirmación
   y no sustituye la decisión vigente. Evidencia: `docs/decisiones.md` D-24.
6. Signos vitales: pendiente definir la base legal (Ley 21.719, arts. 16 bis y 16 quinquies) con KIN-045; requiere
   validación humana. El Anexo E los excluye y el Informe 2 los incluye (`docs/despliegue.md:59-65`); CU-18 está
   trazado a KIN-019 (`docs/requisitos.md:35`).
7. Cerrado (D-38): el dueño confirmó el bloqueo de 15 minutos el 16-oct-2026. Evidencia: `docs/decisiones.md` D-38.
8. Acceso demo al seed: pendiente que el dueño elija el mecanismo de acceso a la consola con usuarios sintéticos;
   el seed no crea cuentas Supabase Auth y crear una cuenta es un paso separado
   (`docs/TODO-de-la-IA.md`, «Semilla sintética (KIN-006)»).
9. Cerrado (D-37): la cookie sigue `HttpOnly` y las islas usan el access token de sesión del endpoint interno, en
   memoria JS, vida 1 h, renovado 60 s antes (D-37); decisión del dueño, 17-oct-2026. Evidencia:
   `docs/decisiones.md` D-37.
10. Cronograma: pendiente replanificación con el dueño; es planificación, no deuda técnica. El plan se cita en la
    Figura 26 del Informe 2.
11. Protección de ramas: sigue pendiente que el dueño confirme que Settings de GitHub coincide con D-45: una
    aprobación de otra persona y los checks requeridos `typecheck`, `lint`, `test`, `build` e `integration`.
    No se verificó remotamente esta configuración; `windows` no figura como check requerido en D-45.
12. Validación real de `db:start` y flujo completo en Windows 11: pendiente de una persona con Windows 11 (Luis);
    no se ha verificado aquí. Evidencia de contexto: Informe 2, figura 24 y estado de suite arriba.
13. Reset local de la semilla (C6): operación pendiente del dueño, que debe hacer respaldo y reset después del lote 3;
    es una tarea operativa, no deuda técnica. El procedimiento requiere confirmación contra la base local correcta
    (`docs/configuracion-supabase.md:90-92`). No ejecutar
    seed/reset/DROP/TRUNCATE en esta actualización.
14. Cerrado (D-32): el gestor de cama conserva el permiso acotado para intentos, destino y resultado. Confirmado por
    el dueño, 16-oct-2026. Evidencia: `docs/decisiones.md` D-32 y `supabase/migrations/00012_permisos_cu_solicitud.sql`.
15. Cerrado (D-33): la exportación estadística de CU-12 es agregada, no por traslado. Decisión del dueño,
    16-oct-2026. Evidencia: `docs/decisiones.md` D-33; Informe 2, SP 3.2, RF-26 y CU-12.

## Brechas de pruebas contra el Informe 2 (17-oct-2026)

1. CP-16 cerrado (D-49): denegar `/admin` a tripulación redirige y registra `acceso_denegado` en
   `auditoria_acceso`. Evidencia: `docs/decisiones.md` D-49; `src/middleware.test.ts` y
   `tests/e2e/acceso-admin.spec.ts`.
2. Cerrado (D-50): ningún rol inserta `evento` directamente; `00027` elimina la política y revoca INSERT de cliente.
   Evidencia: `docs/decisiones.md` D-50; `supabase/migrations/00027_evento_sin_insert_cliente.sql`;
   `tests/integration/rls.test.ts`.
3. Cerrado (D-32): se mantienen los desvíos acotados de la Tabla 20 para actualizaciones de `solicitud_traslado`.
   Confirmado por el dueño, 16-oct-2026. Evidencia: `docs/decisiones.md` D-32 y migración `00012`.
4. Sigue abierto: confirmación del dueño sobre PK `bloqueo_login(recurso)`, UK `base(nombre)`, `recinto(nombre)` y
   `requerimiento(nombre)`, y FK `control_signos(registrado_por)` y `usuario(base_id)`. La prueba declara que están
   fuera de las Figuras 18–22 (`tests/integration/restricciones-informe.test.ts:111-135`). La copia local del
   Informe 2 no está disponible; el digest no incluye el pasaje citado sobre el principio de integridad, `CHECK` y
   `ON DELETE RESTRICT`, así que no se afirma aquí que esa comparación esté verificada. Requiere confirmación del dueño.
5. Pruebas de integración que deben entrar con su issue: KIN-007 (alta con evento inicial atómico y rollback)
   cubierto en `tests/integration/registrar-solicitud.test.ts`; KIN-009 (intentos de cama, programar solo con intento
   aceptado, destino igual al recinto aceptante, rollback), KIN-010 (rechazo con motivo persistido y rollback, cubierto en `tests/integration/programar-rechazar.test.ts`), KIN-012
   (reconstrucción cronológica con desempate por recibido_en), KIN-014 (CP-04, concurrencia de despacho).
6. KIN-010 (#16) cita CP-06, que corresponde a KIN-015 (`docs/requisitos.md:50-51`). Aplicado: el cuerpo de #16
   dice «CP: —» y ningún CP queda asignado a KIN-010. Ver también la auditoría de cumplimiento del 2026-10-21
   (`odd/auditoria-cumplimiento-2026-10-21.md`): CU-03 (móviles disponibles) queda como criterio en #20.
7. KIN-009 (#15, D-47 y D-48) cerrado en PR #102: RPC y guarda de cama (`00023`, `00024`), suspensión por cupo del gestor
   (`00025`), endpoints de intentos y de suspensión, pantallas `/consola/cama` y `/consola/cama/[id]`, E2E de CP-03 con
   Playwright (`tests/e2e/gestion-cama.spec.ts`, job `e2e` en CI) y el criterio RF-28 en #15.
   Residuales conocidos, sin deuda abierta del PR:
   - Suspensión con otros motivos (SP 3.1, operadora): implementada y confirmada en KIN-021 (D-91, 26-oct-2026).
   - Filtro de nombres en `receptorCargo` (`src/lib/solicitud/pii.ts`): un nombre cuyas dos palabras estén en el
     vocabulario de cargos no se detecta. Sigue abierto hasta que el dueño proporcione la lista de cargos.
   - `DIGITACION 2026` (12 hojas mensuales) no contiene el bloque «Solicitud Cama»: sus campos se rigen por el Informe.

## Pendientes de KIN-007 (17-oct-2026)

1. CP-01: cubierto por la suma de `tests/integration/registrar-solicitud.test.ts` (alta atómica, folio y evento) y
   `tests/e2e/bandeja.spec.ts` (la solicitud aparece y cambia en `/consola/solicitudes` en ≤ 5 s con Realtime,
   KPI-S3). El E2E no rehace el formulario de alta; ese flujo completo sigue en KIN-007.
2. `solicitud_traslado.solicitante_cargo` y `solicitante_telefono` (D-24) están modelados, pero ningún issue los
   captura en el formulario de alta.
3. El checklist de requerimientos de la Solicitud de Traslado no aparece en el formulario de alta y no hay issue que
   lo cubra.
4. `servicio` sigue siendo catálogo del dataset de demostración: faltan los nombres de la unidad (KIN-042). Un
   entorno sin `pnpm db:seed` no puede elegir servicio de origen; la isla lo advierte en pantalla.
5. Cerrado en este cambio: la migración `00022_cerrar_insert_directo_solicitud.sql` revoca INSERT directo y elimina
   la política `solicitud_traslado_insert`; `tests/integration/rls.test.ts` verifica SQLSTATE `42501` y que no se
   escriban ni la solicitud ni un evento. `public.registrar_solicitud` conserva el alta atómica.

## Pendientes de KIN-010 (18-oct-2026)

1. **Motivo del rechazo: catálogo `motivo_rechazo` (D-55, valores oficiales de la unidad).** El trigger exige el id en el GUC `kin.motivo_rechazo_id` para `rechazada`, así que el `UPDATE` directo de `00012` ya no rechaza sin motivo. El evento guarda `datos.motivo_rechazo_id`. KPI-P4 (KIN-021) filtra por ese id. Las guardas de clave de `evaluar` y de fecha de `programar` están en el trigger.
2. Programar exige `programada_para` y solo claves sin cama, en cualquier ruta; no se exige que la fecha
   sea futura ni posterior a `recibida_en`, porque el Informe no lo dice. Confirmar con el dueño si debe
   haber alguna de las dos reglas.
3. Cerrado por KIN-011 (21-oct-2026): la bandeja `/consola/solicitudes` enlaza el detalle
   `/consola/solicitudes/[id]`, que también sigue accesible desde el resultado del alta y por URL. El E2E
   `tests/e2e/bandeja.spec.ts` cubre KPI-S3 (visibilidad de INSERT y UPDATE); el alta, el folio y el evento
   están cubiertos por `tests/integration/registrar-solicitud.test.ts`, no por el E2E de la bandeja.
4. Cerrado en este cambio: RPC `evaluar_solicitud` y trigger con motivo, fecha y clave en el evento y con
   las guardas contextuales de `evaluar` y `programar` (`00026`), endpoint
   `POST /api/solicitudes/evaluacion`, dominio `src/lib/solicitud/evaluacion.ts`, formulario
   `EvaluacionSolicitud.tsx`, pantalla `/consola/solicitudes/[id]`, prueba de página
   `src/pages/_solicitud-detalle.page.test.ts`, revisión de PII del motivo también en el navegador
   (`prepararEnvioEvaluacion`) y 24 pruebas de integración en `tests/integration/programar-rechazar.test.ts`
   (motivo persistido, append-only del evento, rollback sin motivo, motivo más largo que el máximo, clave
   no programable, fecha ausente, fecha no finita, rol ajeno, estado inválido, solicitud inexistente, acción
   fuera de la máquina y las cuatro regresiones de la vía directa). Al cerrar las guardas del trigger hubo que
   corregir los datos de entrada de dos pruebas que armaban estados que la máquina no admite:
   `transiciones-figura-17.test.ts` (clave de cama y fecha para los pares `registrada → en_gestion_cama`
   y `registrada → programada`) y `gestion-cama.test.ts` (entrar a gestión de cama con la clave de cama y
   cambiarla después). Sus asserts no se tocaron.
5. Entorno local: `pnpm test:integration` requiere el stack local y la semilla al día. Con la semilla
   de demostración anterior al generador actual, `tests/integration/seed.test.ts` falla con «La semilla
   local no coincide con el generador». Reconstruir la base local es decisión del owner (punto 13 de la
   lista de pendientes humanos), no de la ejecución. Verificación del 19-oct-2026: con autorización del
   owner se reconstruyó la base local (`stop --no-backup`, migraciones y semilla) y la suite de integración
   pasó 223/223, incluida la migración `00026` aplicada desde cero.
6. PII de texto libre (D-55, D-56, D-57): floor SQL en `evaluar_solicitud` y en el trigger `solicitud_rechazar_pii_texto`, con criterio conservador para pares de palabras capitalizadas en observaciones. Residual aceptado por excepción escrita del usuario (D-57), con la instrucción operativa de la sección «Pendientes humanos», punto 0.
7. CU-04 y CU-06 (D-55): la observación se implementa (opcional, máximo 200, con filtro PII). Notificar al servicio: el Informe 2 (P1) dice que el servicio envía por correo o teléfono y no define mecanismo; no se implementa, confirmar con el owner que es un paso humano. Tipo de móvil: el alta ya lo registra (`tipo_movil_req_id`, CU-02) y el móvil concreto lo asigna KIN-014; confirmar con el owner.

## Hallazgo de la verificación de KIN-007 (17-oct-2026)

- El login con contraseña no funciona en el stack local: `[auth.email] enable_signup = false` (D-34) deja
  `GOTRUE_EXTERNAL_EMAIL_ENABLED=false` en el contenedor de auth y GoTrue responde `email_provider_disabled` al
  grant de contraseña, para cualquier cuenta, aunque exista y esté confirmada. El registro cerrado ya lo garantiza
  `[auth] enable_signup = false` (`GOTRUE_DISABLE_SIGNUP`); `[auth.email]` debe habilitar el proveedor para que las
  cuentas creadas por el administrador puedan entrar. Pendiente: decisión del owner y corrección de `config.toml`.
- Por eso la verificación visible usó la cookie de sesión real de `@supabase/ssr` (sesión obtenida con el enlace de
  la Admin API), no el formulario de login.

## Cierre de deuda técnica (18-oct-2026)

Decisiones registradas en `docs/decisiones.md`:

- D-49: Cierre de CP-16 (KIN-003)
- D-50: Eventos sin inserción desde el cliente (KIN-004, D-32).
- D-51: Auditoría de catálogos (KIN-008, EC-04).
- D-52: Clave de evaluación de cama desde el catálogo.
- D-53: Sin límite de intentos por IP en `POST /api/auth/login`.
- D-54: Escrituras de cliente sobre tablas derivadas (KIN-004).

Migraciones de este cierre:
- `supabase/migrations/00027_evento_sin_insert_cliente.sql`: elimina INSERT directo de cliente sobre `evento` (D-50).
- `supabase/migrations/00028_auditoria_cambios_catalogo.sql`: audita cambios en catálogos (D-51).

### Solo pueden cerrarlo personas o terceros

- Comunicación pendiente a Transferencia (validación del académico guía confirmada el 20-oct-2026); la conformidad de Luis
  consta por WhatsApp según D-16 (`docs/TODO-de-la-IA.md`, «Licencia»).
- Código/equivalencia de AEROMÉDICO y datos faltantes de claves/catálogos: unidad y backlog abierto KIN-042 (D-31).
- Mecanismo de acceso demo al seed: decisión del dueño; el seed no crea cuentas Supabase Auth y crear la cuenta es
  un paso separado (`docs/TODO-de-la-IA.md`, «Semilla sintética (KIN-006)»).
- Base legal para signos vitales: validación humana vinculada a KIN-045 (`docs/despliegue.md:59-65`;
  `docs/requisitos.md:35`).
- Validación real de `db:start` y del flujo en Windows 11: persona con ese entorno; el pendiente identifica a Luis
  (Informe 2, figura 24; estado de suite arriba).
- Confirmación del dueño en Settings de GitHub de que se cumple D-45: aprobación de otra persona y checks requeridos
  `typecheck`, `lint`, `test`, `build` e `integration`; `windows` no figura en D-45 como check requerido. No se
  verificó remotamente (`docs/decisiones.md:53`).
- Confirmación del dueño de D-20 (`docs/decisiones.md:28`) y de las restricciones extra fuera de las figuras
  (prueba `tests/integration/restricciones-informe.test.ts:111-135`). El Informe 2 original no está en el repo; queda
  pendiente verificar en la fuente el pasaje de integridad, `CHECK` y `ON DELETE RESTRICT`.
- Lista de cargos que debe proveer el dueño para cerrar el residual de detección PII de `receptorCargo`
  (`src/lib/solicitud/pii.ts`).
- Confirmación de la formulación «base por atención» de D-24; la decisión vigente mantiene la base del móvil
  (`docs/decisiones.md:32`).
- Replanificación del cronograma con el dueño y operación de backup/reset local por el dueño; son planificación y
  operación, no deuda técnica (Informe 2, figura 26;
  `docs/configuracion-supabase.md:90-92`).

## KIN-028 (#34) · estado al 2026-10-24

PR #106 mergeada el 21-oct-2026 (`feat/kin-028-admin` → `develop`, `Closes #34`); issue #34 cerrada.

Hecho en la PR:
- CU-13 usuarios: alta, rol, estado, revocación de sesiones con confirmación, y desactivación con corte de sesiones (`00031`, `src/lib/admin/`).
- CU-14 catálogos: agregar y desactivar claves, bases, recintos, móviles y requerimientos; sin DELETE (`00032`, `00033`, drizzle `0012`).
- P2.1: asignación de ids de catálogo serializada por lock de transacción (`00033`) con test de concurrencia.
- P2.2: checks requeridos alineados a D-45 en `AGENTS.md`, `README.md` y esta sección.
- Landing por rol (D-62), excepción `/api/admin` (D-63) y navegación por rol en la cabecera de consola y admin.
- Accesibilidad: axe-core 4.14.0 (D-64), con control persistido en `tests/e2e/axe-control.spec.ts`.
- Decisiones con evidencia: D-60 (catálogos y `vigente`), D-61 (usuarios y sesiones), D-62 a D-64.

Seguimiento humano no bloqueante:
- Confirmación visual final de `/admin`, `/admin/usuarios` y `/admin/catalogos` por el dueño, si aún no se ha realizado. No bloquea el cierre de #34.

Nota de alcance: CU-03 (comparar móvil con móviles disponibles) está registrado como criterio de #20, fuera del cierre de KIN-028.

Cuentas E2E: `acceso-admin`, `admin-kin028`, `bandeja`, `gestion-cama` y `zoom` inician sesión con el correo único devuelto por `asegurarUsuarioSintetico`; el helper agrega un sufijo UUID y nunca reconfigura una identidad existente. `animacion-svg` no usa ese helper. Las cuentas que actúan no se borran porque `evento.actor_id` referencia `usuario` y `evento` es append-only. La cuenta creada por el formulario de KIN-028 también usa correo único y se conserva.

## KIN-023 (#29) · alcance de CP-06, CP-07 y CP-08 (12-nov-2026)

- Lectura de alcance (decidida en la PR, la issue pedía aclararla): CP-08 es de KIN-023. CP-06 («entrega antes de llegada», máquina de estados) es de KIN-015 y ya tiene prueba en `src/lib/estados.test.ts`. CP-07 (Glasgow 18 y SAT 120) es de KIN-019 y ya tiene prueba en `src/lib/fat/signos.test.ts` y `tests/integration/control-signos-sync.test.ts`.
- CP-08 con hitos: el texto dice «3 hitos», pero la entrega exige `transporte`, `llegada` y `entrega` en orden. Las pruebas usan los 5 hitos de salida a entrega, más 2 controles y el receptor.
- Las pruebas de KIN-023 corren contra Postgres real con el handler `/api/sync` y el sincronizador reales; el reloj y los temporizadores son inyectados. Los E2E de KIN-017 que interceptan `/api/sync` se conservan.
- `tests/e2e/sync-kin023.spec.ts` consume una atención en curso del seed (la de número más bajo). El E2E de entrega consume la de número más alto. Cada corrida deja esas atenciones cambiadas: reconstruir la base local antes de correr integración otra vez.
- CI: las pruebas viven en los jobs `integration` y `e2e` de CI, pero no pudieron correr allí porque GitHub Actions está bloqueado por billing. La verificación es local.

## Deuda de KIN-019 (#25) y KIN-020 (#26) al cierre de los issues (12-nov-2026)

Los issues se cierran con esta deuda registrada aquí. Cada punto indica su dueño.

- **CP-05 sin ejecutar** (`tests/e2e/fat.spec.ts`, «abre una FAT asignada sin escribir»). Necesita la cuenta Auth del usuario seed de tripulación y `E2E_TRIPULACION_CLAVE`; la provisión la hace el dueño (`docs/configuracion-supabase.md`, «Cuenta E2E de tripulación»). Se mergearon #130 y #132 sin CP-05 por decisión del dueño.
- **Confirmación de decisiones** (`docs/decisiones.md`, D-104): P-1 (control e incidente solo con la atención en `despachada` o `en_curso`) y P-2 (claves camelCase sin alias snake_case) son propuestas del equipo. Esperan confirmación del dueño.
- **Base legal de signos vitales**: punto 6 de «Pendientes humanos» (KIN-045). Los formularios de control existen; activarlos en el piloto requiere esa base.
- **Incidente sin texto libre**: `incidente.descripcion` queda `NULL` por decisión del dueño (D-104, P-4). No hay captura de descripción en el sync.
- **Receptor en sync** (D-105, P-1): el nombre pasa solo el filtro de RUN, por diseño de D-14. Un nombre de persona sin marcador no se detecta (residual D-57). El cargo pasa el filtro PII completo; la lista de cargos del dueño sigue pendiente (residual KIN-009).
- **Gate de estado de entrega**: `entregada` se exige solo en la ruta de sync. El insert directo de la policy conserva su semántica (`00047`).
- **Botón Entrega del hito**: deshabilitado, no quitado. El test protegido `FatHitos.test.ts` exige 8 botones. Quitarlo requiere aprobación explícita del dueño para cambiar ese test.
- **Base local para integración**: los E2E que escriben `evento` o `hito_atencion` sobre filas sembradas rompen el chequeo de semilla del siguiente run de integración. Correr integración antes que E2E, o reconstruir la base local (`docs/configuracion-supabase.md`).

## KIN-020 (#26) · receptor en sync (12-nov-2026)

- Receptor en sync (D-105, P-1): el nombre pasa solo el filtro de RUN. Un nombre de persona sin marcador no se detecta (residual D-57, igual que `receptorCargo`).
- Entrega directa a `entrega_paciente` (cliente, sin sync): RLS decide el rol y la asignación; el estado `entregada` se exige solo en la ruta de sync.

## KIN-011 (#17) · estado al 2026-10-23

Implementado en `feat/kin-011-bandeja` (PR #107 a `develop`):

- Bandeja en `/consola/solicitudes` (D-62), con búsqueda por folio o `PAC-####`, filtros por estado, clave,
  rango de fechas y propietario según rol, paginación de 20 y estados vacío/error. `/consola` sigue siendo el
  aterrizaje por rol.
- Propietario y próxima acción en cada fila; la clave que requiere cama sale de `clave_traslado.requiere_cama`
  (D-52), no de un id fijo.
- `GET /api/bandeja` con Zod compartido y RLS; `GET /api/auth/token` entrega el access token de sesión para Realtime,
  en memoria JS, vida 1 h, renovado 60 s antes (D-37), sin exponer el refresh token. La cookie HttpOnly sigue siendo
  la credencial persistente.
- Migración `00034_bandeja_realtime.sql` publica `solicitud_traslado` y `evento` en `supabase_realtime` de forma
  idempotente. El stack local mantiene Realtime como opt-in (`KIN_INCLUDE_REALTIME=1 pnpm db:start`); el E2E de CI
  lo activa. Sin Realtime la isla refresca por respaldo cada 30 s.
- Aterrizaje: operadora → `/consola/solicitudes`; gestor de cama → `/consola/cama`; jefatura y auditor → placeholder
  con sus issues; admin → `/admin`. Navegación de consola con el enlace a la bandeja.
- Pruebas: unitarias de dominio y adaptador, API y render de página; existen pruebas de integración de la
  publicación Realtime y E2E en `tests/e2e/bandeja.spec.ts` (propietario/próxima acción/búsqueda, paginación y
  visibilidad de INSERT/UPDATE, KPI-S3; el formulario de alta completo sigue en KIN-007). El E2E usa `2099-12-31`
  y una marca `E2E KIN-011 <uuid>` para no depender del tamaño de la semilla. El E2E de T3 también verifica el
  anuncio de cambios tras un INSERT SQL sintético; su ejecución sigue sin verificar por Docker.
- **Verificación parcial local sin BD (2026-10-23):** `pnpm check` exit 0 (199 archivos, 0 diagnósticos);
  `pnpm lint` exit 0; `pnpm test` exit 0 (64 archivos, 756 tests); `pnpm build` exit 0; `git diff --check` exit 0;
  el `awk` de líneas largas exit 0 (0 líneas infractoras). No ejecutar integración, E2E, capturas de navegador,
  axe ni reduced-motion hasta que Docker esté disponible; permanecen bloqueados/sin verificar. `pnpm audit --prod`
  no se ejecutó por el alcance T6 reducido.
- **DECISIÓN — índice compuesto diferido a KIN-031 (#37):** conservar el orden global por `recibida_en` y el
  desempate `(recibida_en, id)` para paginar de forma estable, pero diferir el índice compuesto a la prueba de carga
  de KIN-031. El Informe 2 solo especifica `solicitud (estado, recibida_en)` y
  `drizzle/0002_free_wendell_vaughn.sql` ya define ese índice (`solicitud_traslado_estado_recibida_en_idx`); no se
  agrega un índice de base de datos en KIN-011.
- Región viva de cambios resuelta en KIN-011: se anuncia el conteo de solicitudes nuevas o cambiadas en una región
  independiente de la conexión. Verificado en `d45a4e0`: `pnpm test` 756/756, `pnpm test:integration` 258/258 y
  `pnpm test:e2e` 45/45. KIN-032 (#38) cubre la accesibilidad de las páginas restantes.
- La base local tenía la migración `00026` marcada como aplicada sin la firma vigente de `evaluar_solicitud`, el
  trigger de D-55 ni el catálogo `motivo_rechazo`. Se reemplazaron localmente las funciones y se insertó el catálogo
  con `ON CONFLICT` desde `00026`, sin `DROP` ni pérdida de datos; un entorno limpio aplica `00026` y `00030` desde
  cero. No se editó ninguna migración aplicada.

Pendiente:
- Confirmación visual final del dueño de `/consola/solicitudes` en escritorio y 320 px.

## Deuda de KIN-024 (#30) al cierre del issue (12-nov-2026)

El video de demo (`docs/media/`) muestra la app real con datos sintéticos. No cubre:

- **Estado final**: el video termina en «Entregada». KIN-025 ya implementa el cierre (E2E `tests/e2e/cierre.spec.ts`); regrabar el video hasta «Cerrada» es trabajo de medios fuera del repo.
- **Despacho sin pantalla**: se ejecutó por `POST /api/solicitudes/despacho`. El video lo dice en pantalla.
- **Rol ajeno, estado inválido y rollback**: en el video son gráficos, no captura en vivo. Solo el rechazo del RUN en el nombre del receptor es captura real. Rollback transaccional y evento inmutable no tienen prueba en vivo en el video.
- **Sincronización**: 0,114 s en una sola corrida local (`PAC-2886`, FAT N.º 10451). No hay repetición de la medición.
- **Fuentes del video**: el script de captura y el render no están en el repo ni versionados.

## Deuda de KIN-025 (#31) al cierre del issue (12-nov-2026)

- **Cierre rechazado queda «en revisión»**: si el servidor responde `cierre_incompleto`, el evento `cerrar_atencion` pasa a `en_revision` y no hay forma de descartarlo desde la PWA. La tripulación completa lo que falta y encola un cierre nuevo; el evento viejo sigue contando en el indicador de la cola. Depende de un mecanismo de descarte que ningún issue pide hoy.
- **Un cierre por ficha**: la ficha lee lo que falta al abrirse y cuando la cola termina de sincronizar. Si otro dispositivo registra un hito, la ficha abierta no se entera hasta recargar.
- **Control de signos con la atención entregada** (D-106, amplía D-104 P-1): lo decidió el plan de KIN-025 para que CU-23 tenga salida. Espera confirmación escrita del dueño en `docs/decisiones.md`.
- **Orden de la cola con retroceso (FIFO)**: `seleccionarLote` (`src/lib/sync/cola.ts`) filtra por vencimiento cada evento. Un hito en espera de reintento deja pasar al siguiente, que el servidor rechaza con `hito_fuera_de_orden` y queda en revisión. Ya existía, pero KIN-025 mete los hitos en la cola. Arreglarlo (cortar el lote en el primer pendiente aún no vencido) cambia el test protegido `cola.test.ts` («respeta el orden de ocurrencia»): requiere autorización del dueño.
- **Textos de hito tras sincronizar**: `FatHitos` no escucha la cola. Un hito aceptado sigue diciendo «Pendiente de sincronizar» hasta recargar, y uno rechazado a revisión sigue diciendo «Hito registrado». `CierreAtencion` sí lo corrige.
- **Cierre sin cola local**: los hitos tienen respaldo en línea si IndexedDB no abre; el cierre no (RF-38 lo define como evento de cola).
- **Espera de los E2E de hitos**: `entrega.spec.ts` y `sync-kin023.spec.ts` esperan `/api/sync` 200, que no prueba por sí solo que el hito fue aceptado; las pruebas siguientes lo comprueban en la base.
- **CI sin cuota**: #31 se verificó solo en local (GitHub Actions bloqueado por billing). El job `windows` no se reprodujo; se corrió `pnpm exec vitest run --project unit`.

## Auditoría de deuda (13-nov-2026)

Auditoría de KIN-000 a KIN-025, KIN-028, KIN-039, #124 y #125 contra los Informes 1 y 2, `docs/` y el código. Se corrigió en el PR de auditoría: filtro de propietario de la bandeja (`entregada` es de la tripulación), `atencion_traslado.estado` y `cerrada_en` ya no se escriben desde el cliente, control e incidente directos respetan la ventana de estados del sync, `incidente.descripcion` pasa el filtro PII, `registrar_intento_cama` revisa el cargo del receptor, RLS forzado en las 33 tablas (con prueba), historial con etiquetas para los eventos nuevos y orden causal, la cola ya no adelanta un hito mientras el anterior espera su reintento, y el reintento al volver la red en #124 y #125. Quedan las brechas siguientes.

**Decisión del dueño (no se inventa una resolución):**
- Clave 4 llega a `programada` sin fecha (RF-25): hay que decidir dónde se captura (`registrar_intento_cama` o un paso posterior). Cambia la Figura 17.
- Rangos de PA, FR, HGT y temperatura sin fuente en el Informe 2 (D-104 P-3); observación obligatoria cuando la entrega no es conforme (CU-20 3a) frente a la regla de «sin texto libre»; descripción del incidente (RF-37).
- Backoff de la cola: el Informe 2 define otra curva que la implementada (2 s a 60 s).
- `ON DELETE`: las 45 claves foráneas usan `NO ACTION`, que en una restricción no diferida se comporta como `RESTRICT`. Cambiarlas a `RESTRICT` literal queda a criterio del dueño.
- PK, UK y FK adicionales de `restricciones-informe.test.ts` (D-50 y siguientes) sin confirmar.
- Abrir la bandeja a `admin` y `auditor` (CU-08 solo nombra operadora y gestor de cama).
- Videos de KIN-024 (≈50 MB) versionados en git: sacarlos del repo.

**Brechas de producto sin issue (anotadas; el repo pide no crear issues sin autorización):**
- Pantalla de despacho en la consola (CU-07): hoy solo existe la API.
- Captura de requerimientos y datos del solicitante en el alta (CU-02 paso 3).
- Escritura de `dispositivo` y `evento.dispositivo_id` desde la PWA.
- Descarte de eventos `en_revision` en la cola (hoy un cierre rechazado queda contado).
- `FatHitos` no se suscribe a la cola (un hito aceptado sigue diciendo «Pendiente de sincronizar»).
- Insert directo de `entrega_paciente` sin gate de estado (D-105, 00047): la app solo escribe por sync.
- Registros IndexedDB v1 sin `usuarioId` quedan fuera de toda lectura.

**Pruebas por reforzar:**
- CP-17 (`seed.test.ts`) calcula el orden esperado con la misma función que prueba.
- IndexedDB con dos conexiones reales y actualización real del Service Worker con eventos pendientes.
- Fallback `/pwa/sin-conexion` sin red en E2E (el SW de desarrollo no lo precachea).
- `tests/integration/admin-usuarios.test.ts` asume el fixture en la página 1 (falla con cuentas acumuladas).
- `evento.origen` sin CHECK de valores (`web`, `pwa`, `sistema`): los fixtures usan otros valores.
- Retirar el reintento de CI del flake de #124 solo tras varias corridas verdes.

**Bloqueos externos (no son deuda técnica):**
- CI de GitHub Actions sin cuota (titular de la cuenta GitHub). Hasta entonces la verificación es local.
- Comunicación a la Dirección de Transferencia Tecnológica de INACAP, plazo 7-dic-2026 (dueño del proyecto) y evidencia escrita de la conformidad del coautor.
- Gate G0 (KIN-043), claves 8 y 11 (KIN-042), RFC-001 (KIN-041), Excel de la unidad y cualquier dato real.
- Cuenta E2E de tripulación para CP-05 (`E2E_TRIPULACION_CLAVE`, dueño).
- Base legal de signos vitales (KIN-045) y confirmación de D-104 P-1/P-2 y de la ampliación de D-106 (control con la atención entregada).
