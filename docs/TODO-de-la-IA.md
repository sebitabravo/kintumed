# TODO de la IA

Pendientes y observaciones del montaje del repositorio. No son issues del tablero.

## Handle de Luis Huiriqueo

`.github/CODEOWNERS` usa el placeholder `@LUIS_HANDLE_PLACEHOLDER`. Reemplazarlo por el handle real de GitHub, y luego invitarlo como colaborador y asignarle sus issues. Mientras sea un placeholder, GitHub marca la línea como propietario desconocido.

## Licencia

El repo incluye `LICENSE` (Apache-2.0) y `NOTICE` (D-16). KIN-000 sigue abierto: faltan la conformidad escrita de Luis, la validación del académico guía y la comunicación a la Dirección de Transferencia Tecnológica de INACAP antes del 7-dic-2026 (`docs/decisiones.md`).

## Protección de ramas

Ramas según la sección 4 del prompt: `main` (producción) y `develop` (integración, rama por defecto). El trabajo va en `feat/<nombre>` o `fix/<nombre>` con PR hacia `develop`.

- `main`: exige PR, sin force-push ni borrado, también para administradores (sin push directo).
- `develop`: exige PR, sin force-push ni borrado.
- Solo se permite merge con squash y se borra la rama tras el merge.
- Ninguna de las dos exige aprobaciones de revisión todavía (equipo de 2, y quien abre el PR no puede aprobarlo).

`develop` exige los checks `typecheck`, `lint`, `test` y `build` del workflow `.github/workflows/ci.yml` (sin exigir rama al día con `develop`).

`main` exige los mismos 4 checks (guía §4), y conserva el resto de la regla: incluye administradores, sin force-push ni borrado. TODO: al sumar a Luis, evaluar exigir 1 aprobación. Cuando existan las pruebas E2E (KIN-022) y de RLS (KIN-013), agregar sus checks.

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
| Plantillas de issue y PR, `CODEOWNERS` | Prompt §1 | hecho (Luis pendiente) | `.github/` |
| 6 ADR y docs sin contenido inventado | Prompt §1 | hecho | `docs/` |
| Scaffold: Astro servidor, Preact, Tailwind, TS estricto, alias `@/` | Guía §3.2, §6 | hecho | KIN-001, PR #53 |
| Tailwind registrado en `vite.plugins` (error de la guía §6) | KIN-001 | hecho | `astro.config.mjs` |
| Regla de imports del dominio, probada | Guía §3.4 | hecho | `eslint.config.js`, `dominio-imports.test.ts` |
| Banner no clínico en todas las vistas (RF-21) | Prompt KIN-001 | hecho | `BannerNoClinico.astro` y su test |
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
| Licencia, RFC-001, claves 8 y 11, G0, logout offline | Prompt Epic 5 | humano | KIN-000, 041, 042, 043, 044 |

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
| Rotación del rol de jefe de proyecto en un equipo de 2 (criterio 3.1.4) | humano | confirmar con el docente |

Desvíos respecto de la guía: la regla de imports solo cubre el dominio (D-07); el CI incluye `lint` además del typecheck y los tests (D-08); el lenguaje del repo, los issues de la ES3 y la regla de datos reales están en D-09, D-10 y D-11. Todos están en `docs/decisiones.md`.

## Pendientes de KIN-002

- **Verificar si `supabase start` aplica `supabase/migrations/`.** Hay que comprobarlo antes de KIN-004 (aclaración 3 de `docs/decisiones.md`).
- **Trigger append-only de `evento`.** Corresponde a KIN-005, no a KIN-002. Hasta entonces `evento` acepta UPDATE y DELETE.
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
  fija cuánto dura. Se usan 15 minutos (`MINUTOS_BLOQUEO` en `src/lib/login.ts`); falta confirmarlo con el docente.
  El bloqueo por cuenta permite que un tercero bloquee una cuenta ajena con 5 intentos: es el costo conocido de este
  control y queda acotado a esa ventana.
- **Islas y cookie `HttpOnly`.** CU-01 exige la sesión en cookie `HttpOnly`, por lo que el cliente del navegador
  (`crearClienteBrowser`) no ve la sesión. Las islas que lean datos protegidos por RLS (por ejemplo la bandeja con
  Realtime de KIN-011) deben pedirlos a un endpoint del servidor o recibir el token por otra vía; se decide en ese issue.
