# TODO de la IA

Pendientes y observaciones del montaje del repositorio. No son issues del tablero. Estado al 16-oct-2026: lo que
sigue abierto aparece en «Deuda técnica» (la IA la cierra) o en «Pendientes humanos» (no se cierra con código).

## Colaboradores y CODEOWNERS

Hecho. Luis Huiriqueo (`TheLouisXD`) es colaborador. `.github/CODEOWNERS` usa `* @sebitabravo` y deja a Luis fuera a
propósito: sus PR le piden review a Sebastián automáticamente.

## Licencia (pendiente humano)

KIN-000 está cerrada, pero su propia verificación deja pendientes que no se cierran con código (ver #6):

1. Validación del académico guía de Apache-2.0 (D-16).
2. Conformidad escrita de Luis como coautor, Ley 17.336, art. 23. Hoy consta por WhatsApp (D-16).
3. Comunicación a la Dirección de Transferencia Tecnológica de INACAP antes del 7-dic-2026 (Política de PI, §5.4).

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
| CI obligatorio en `develop` | Guía §4 | hecho | checks `typecheck`, `lint`, `test`, `build` |
| CI obligatorio en `main` | Guía §4 | hecho | mismos 4 checks que `develop` |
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
| Auditoría de los cambios de catálogo (la «tabla con auditoría» de EC-04) | issue | KIN-008 entregó la semilla versionada (`00018`); la auditoría de cambios va con la administración de catálogos (CU-14), KIN-028 |
| Rotación del rol de jefe de proyecto en un equipo de 2 (criterio 3.1.4) | humano | confirmar con el docente |

Desvíos respecto de la guía: la regla de imports solo cubre el dominio (D-07); el CI incluye `lint` además del typecheck y los tests (D-08); el lenguaje del repo, los issues de la ES3 y la regla de datos reales están en D-09, D-10 y D-11. Todos están en `docs/decisiones.md`.

## Pendientes de KIN-002

- **Rollback transaccional de negocio.** Corresponde al despacho atómico (KIN-014), no al DDL.

## Pregunta abierta para el docente: alcance de `evento`

La fila 5 de la Tabla 20 define para `tripulacion` “Crear y leer propios”. KIN-004 interpreta “propios” por
actor (`evento.actor_id = auth.uid()`). La fila 4 usa otra formulación: “Crear en sus atenciones”.

**Pregunta:** ¿Debe limitarse también el agregado de un evento al agregado de una atención asignada a la
tripulación?
Si la respuesta es sí, hace falta una fila nueva en la Tabla 20. Eso sería un cambio de requisito del Informe 2, no un
ajuste implícito de KIN-004. Hasta que el docente lo defina, se conserva la política actual.

## Pendientes de integración de KIN-004

- **Fuente del rol entre RLS y middleware. Resuelta en KIN-003.** El trigger de
  `supabase/migrations/00004_sincronizar_rol_jwt.sql` publica `usuario.rol_id` como `app_metadata.role`
  y lo quita al desactivar la cuenta; middleware y RLS leen el mismo rol.
- **Escrituras en tablas derivadas.** La Tabla 20 no tiene fila para `paciente`, `solicitud_requerimiento`,
  `tripulante_atencion`, `documento_atencion` ni `dispositivo`, y KIN-004 no les concede escrituras.
  CU-02 (registrar solicitud) y CU-07 (despacho) las necesitan; el issue que implemente cada caso de uso
  define si escribe con la sesión del usuario (nueva política) o desde el servidor.

## Pendientes de KIN-003

- **Duración del bloqueo temporal.** El Informe 2 (Tabla 76, CU-01) exige bloqueo tras 5 intentos fallidos, pero no
  fija cuánto dura. Se usan 15 minutos (`MINUTOS_BLOQUEO` en `src/lib/login.ts`); duración confirmada por el dueño
  el 16-oct-2026 (D-38).
  El bloqueo por cuenta permite que un tercero bloquee una cuenta ajena con 5 intentos: es el costo conocido de este
  control y queda acotado a esa ventana.
- **Islas y cookie `HttpOnly`.** CU-01 exige la sesión en cookie `HttpOnly`, por lo que el cliente del navegador
  (`crearClienteBrowser`) no ve la sesión. Las islas que lean datos protegidos por RLS (por ejemplo la bandeja con
  Realtime de KIN-011) deben pedirlos a un endpoint del servidor o recibir el token por otra vía; se decide en ese issue.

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

## Deuda técnica (al 16-oct-2026)

Ningún ítem abierto se cierra sin evidencia. Cada cierre apunta a su PR o a su comentario.

| # | Deuda | Estado |
|---|---|---|
| 1 | Máquina de estados `src/lib/estados.ts` | Cerrado: #79 (figura 17, tests por transición y guarda) |
| 2 | La semilla no emitía historia de estados | Cerrado: #82 (D-25; 1.010 eventos, reprogramación válida, reejecución que aborta) |
| 3 | DEP0190 en el helper de spawn de win32 | Cerrado: #80 (`comandoSpawn` en `scripts/plataforma.ts`) |
| 4 | La suite completa no corría en Windows | Cerrado: #83 (job `windows` en verde con 248 pruebas) |
| 5 | Test intermitente de `src/repo-guardas.test.ts` (20 s frente a 5 s, según una medición anterior) | Sin reproducir: 13 corridas locales, la más lenta 461 ms. Sin causa confirmada. El CI imprime la duración de cada prueba desde #84. Reabrir solo con evidencia del log |
| 6 | SHA-256 plano en la bitácora de login | Cerrado: #81 (HMAC-SHA256 con `AUDIT_HMAC_KEY`, D-22) |
| 7 | Denegaciones RLS sin prueba y lectura cruzada de `evento` | Cerrado: #85 (controles positivos en cada denegación; integración 133/133) |
| 8 | Issue #12 con cifras viejas, banner `BLOQUEADA` y md5 sin recalcular | Cerrado: cuerpo reescrito el 16-oct-2026 (md5 `f2c43becefbb3f219d0bdcfd458ecf1a`) |
| 9 | Criterios de #7 y #11 cambiados sin comentario | Cerrado: comentarios en #7 y #11 con D-04, D-20, D-21 y el README |
| 10 | src/lib/dominio-imports.test.ts falla en la primera corrida en frío (16-oct-2026) | Reproducido con log: Test timed out in 5000ms en dominio-imports.test.ts:43; la corrida siguiente dio verde. Sospecha: la instancia de ESLint no cabe en 5 s al cold start. No lo arregla KIN-008, que no toca src/. Reapareció el 17-oct bajo carga: 3 corridas seguidas del suite completo (5,4–5,7 s); en aislado pasa (26/26) y con `--maxWorkers=4`, 315/315. Reabrir en el carril técnico |

Resuelto en la PR de limpieza: `odd/` dejó de estar versionado (`.gitignore` ya lo ignoraba); `.gitattributes` agrega
fin de línea LF uniforme; el README dice qué Docker sirve en cada sistema; `CODEOWNERS` ya no tiene placeholder.

## Pendientes humanos (no se cierran con código)

1. Licencia: validación del académico guía, conformidad escrita de Luis y comunicación a Transferencia (ver «Licencia»).
2. Tipo de móvil: el Informe 2 define ATS/BAS/AVA (Tabla 67: transporte simple, básico y avanzado); el Excel también
   lista AEROMÉDICO, pero no hay código ni equivalencia definidos para ese tipo. No se carga hasta resolverlo.
3. Claves: se cargan 4, 6, 15 y 16 vigentes, y solo la 4 requiere cama. La 11 («Domicilio a control hospital o
   procedimiento hospital», destino sin cama) se carga inactiva hasta que el owner la active (decisión del
   dueño, 17-oct-2026). Quedan fuera 3, 5, 7/1 y 8 hasta KIN-042. El issue #14 se actualizó el
   17-oct-2026 para reflejar la carga inactiva de la clave 11. La clave 15 quedó como D-31 («Otros trámites»,
   vigente) en este PR. `7/1` es no numérico frente al `smallint` de la Tabla 63: no se mapea a 7.
   También falta confirmar con la unidad el significado de «S. T» en la Hoja de Registro y la expansión de CAT
   (KIN-042).
4. Suspendida terminal (D-23): confirmar contra las figuras 10 y 12.
5. Teléfono institucional y base por traslado (D-24): confirmar.
6. Signos vitales: base legal (Ley 21.719, art. 16 bis y 16 quinquies) con KIN-045. El Anexo E los excluye y el
   Informe 2 los incluye.
7. Bloqueo de 15 minutos (KIN-003): duración confirmada por el dueño, 16-oct-2026 (D-38).
8. Acceso demo al seed: mecanismo para entrar a la consola con usuarios sintéticos (contraseña demo en `.env` local o
   magic link). Sin contraseñas en el repo.
9. Realtime y cookie `HttpOnly`: decidir antes de KIN-011.
10. Cronograma: el plan ajustado (Informe 2, fig 26) ubica F5·I1 entre el 7 y el 14 de octubre; a hoy quedan KIN-007 a
    KIN-011 abiertas. Replanificar con el dueño.
11. Protección de ramas: aprobaciones y check `windows` (Settings de GitHub).
12. Validación real de `db:start` y del flujo completo en Windows 11. Luis tiene equipo con Windows 11 (Informe 2, fig 24).
13. Reset local para regenerar la semilla (C6): el owner hará el backup y reset después del lote 3; esta ejecución
    no los realiza. No ejecutar `pnpm db:seed`, reset, DROP ni TRUNCATE.
14. CU-05 frente a Tabla 20: la matriz presenta al gestor de cama como lector de solicitudes, mientras CU-05/SP 1.3
    requieren gestionar intentos, destino y resultado. D-32 registra el permiso acotado de `00012`; confirmar con el
    owner la divergencia entre las fuentes.
15. Exportación por fila frente a agregada: SP 3.2, RF-26 y CU-12 describen una exportación agregada (D-33); confirmar
    si hay otra necesidad distinta, sin incluir datos identificables.

## Brechas de pruebas contra el Informe 2 (17-oct-2026)

1. CP-16 no está implementado: denegar /admin a tripulación debe registrar el intento en auditoria_acceso. src/middleware.ts solo redirige. Sin asignar a ningún issue por decisión del owner; queda documentado aquí.
2. D-32 dice que ningún rol inserta eventos directamente. Tabla 20 del Informe y los tests de RLS sí lo permiten. El owner decide la regla y corrige D-32 o la tabla.
3. D-32 documenta desvíos de Tabla 20 en solicitud_traslado para operadora (campos de programación, suspensión y clave final) y gestor de cama (destino, servicio y cama). Confirmar que se mantienen.
4. Restricciones fuera de las Figuras 18 a 22 (declaradas en tests/integration/restricciones-informe.test.ts): PK bloqueo_login(recurso); UK base(nombre), recinto(nombre) y requerimiento(nombre); FK control_signos(registrado_por) y usuario(base_id). Confirmar que siguen en el modelo.
5. Pruebas de integración que deben entrar con su issue: KIN-007 (alta con evento inicial atómico y rollback)
   cubierto en `tests/integration/registrar-solicitud.test.ts`; KIN-009 (intentos de cama, programar solo con intento aceptado, destino igual al recinto aceptante, rollback), KIN-010 (rechazo con motivo persistido y rollback, cubierto en `tests/integration/programar-rechazar.test.ts`), KIN-012 (reconstrucción cronológica con desempate por recibido_en), KIN-014 (CP-04, concurrencia de despacho).
6. KIN-010 (#16) cita CP-06, que corresponde a KIN-015. Corregir el issue en GitHub requiere aprobación del owner.
7. KIN-009 (#15, D-47 y D-48) cerrado en PR #102: RPC y guarda de cama (`00023`, `00024`), suspensión por cupo del gestor
   (`00025`), endpoints de intentos y de suspensión, pantallas `/consola/cama` y `/consola/cama/[id]`, E2E de CP-03 con
   Playwright (`tests/e2e/gestion-cama.spec.ts`, job `e2e` en CI) y el criterio RF-28 en #15.
   Residuales conocidos, sin deuda abierta del PR:
   - Suspensión con otros motivos (SP 3.1, operadora) queda en KIN-021. El Informe se contradice entre SP 1.3 (gestor) y
     SP 3.1 (operadora); D-48 toma la lectura de D-32.
   - Filtro de nombres en `receptorCargo` (`src/lib/solicitud/pii.ts`): un nombre cuyas dos palabras estén en el
     vocabulario de cargos no se detecta. Cerrarlo del todo requiere una lista de cargos del dueño.
   - `DIGITACION 2026` (12 hojas mensuales) no contiene el bloque «Solicitud Cama»: sus campos se rigen por el Informe.

## Pendientes de KIN-007 (17-oct-2026)

1. CP-01 queda parcial: falta la verificación «visible en bandeja ≤ 5 s». La bandeja llega con KIN-011 y el E2E con
   Playwright cuando existan los E2E (D-08).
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
3. No hay bandeja: la pantalla `/consola/solicitudes/[id]` se llega desde el resultado del alta y por URL.
   La lista que la enlazará es KIN-011 (CU-08), junto con la verificación «visible en bandeja ≤ 5 s» de
   CP-01.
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
6. PII de la observación de rechazo (D-55): la RPC `evaluar_solicitud` aplica un floor SQL (`detectar_pii_motivo`:
   RUN y marcador de persona seguido de nombre); el endpoint y la isla aplican el detector completo de
   `pii.ts`. Residual: un nombre sin marcador enviado directo a la RPC pasa. Las RPC `registrar_solicitud` y
   `registrar_intento_cama` no tienen floor SQL: deuda abierta, extender el mismo floor requiere decisión del owner.
7. CU-04 y CU-06 (D-55): la observación se implementa (opcional, máximo 200, con filtro PII). Notificar al servicio: el Informe 2 (P1) dice que el servicio envía por correo o teléfono y no define mecanismo; no se implementa, confirmar con el owner que es un paso humano. Tipo de móvil: el alta ya lo registra (`tipo_movil_req_id`, CU-02) y el móvil concreto lo asigna KIN-014; confirmar con el owner.

## Hallazgo de la verificación de KIN-007 (17-oct-2026)

- El login con contraseña no funciona en el stack local: `[auth.email] enable_signup = false` (D-34) deja
  `GOTRUE_EXTERNAL_EMAIL_ENABLED=false` en el contenedor de auth y GoTrue responde `email_provider_disabled` al
  grant de contraseña, para cualquier cuenta, aunque exista y esté confirmada. El registro cerrado ya lo garantiza
  `[auth] enable_signup = false` (`GOTRUE_DISABLE_SIGNUP`); `[auth.email]` debe habilitar el proveedor para que las
  cuentas creadas por el administrador puedan entrar. Pendiente: decisión del owner y corrección de `config.toml`.
- Por eso la verificación visible usó la cookie de sesión real de `@supabase/ssr` (sesión obtenida con el enlace de
  la Admin API), no el formulario de login.
