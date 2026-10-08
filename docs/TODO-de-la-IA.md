# TODO de la IA

Pendientes y observaciones del montaje del repositorio. No son issues del tablero.

## Handle de Luis Huiriqueo

`.github/CODEOWNERS` usa el placeholder `@LUIS_HANDLE_PLACEHOLDER`. Reemplazarlo por el handle real de GitHub, y luego invitarlo como colaborador y asignarle sus issues. Mientras sea un placeholder, GitHub marca la línea como propietario desconocido.

## Licencia

El repo no incluye LICENSE. La decisión queda en el issue KIN-000, a definir con el docente según las normas INACAP.

## Protección de ramas

Ramas según la sección 4 del prompt: `main` (producción) y `develop` (integración, rama por defecto). El trabajo va en `feat/<nombre>` o `fix/<nombre>` con PR hacia `develop`.

- `main`: exige PR, sin force-push ni borrado, también para administradores (sin push directo).
- `develop`: exige PR, sin force-push ni borrado.
- Solo se permite merge con squash y se borra la rama tras el merge.
- Ninguna de las dos exige aprobaciones de revisión todavía (equipo de 2, y quien abre el PR no puede aprobarlo).

`develop` exige los checks `typecheck`, `lint`, `test` y `build` del workflow `.github/workflows/ci.yml` (sin exigir rama al día con `develop`).

TODO manual: `main` todavía no exige esos checks. La guía §4 pide CI verde para mergear a `main`. Agregarlos en Settings → Branches → `main` → "Require status checks to pass" (`typecheck`, `lint`, `test`, `build`), sin tocar el resto de la regla (incluye administradores, sin force-push ni borrado). TODO: al sumar a Luis, evaluar exigir 1 aprobación. Cuando existan las pruebas E2E (KIN-022) y de RLS (KIN-013), agregar sus checks.

## Tablero (GitHub Projects)

Tablero: https://github.com/users/sebitabravo/projects/4 (columnas Backlog, Ready, En curso, En revisión, Hecho; los 50 issues cargados; solo KIN-001 en Ready).

TODO manual: las automatizaciones del tablero no se pueden configurar con la API de GitHub. Activarlas en Project → Workflows: "Item added to project" → Backlog; "Pull request merged" → Hecho. El resto de la secuencia del prompt (asignado → En curso, PR abierto → En revisión) hay que moverlo a mano o con una Action propia. El límite de 2 issues en "En curso" tampoco lo aplica GitHub.

## Reparto de trabajo entre dos personas

El tablero tiene dos campos extra para repartir issues sin pisarse: **Carril** y **Ola**.

- **Carril A · Datos, seguridad y sync:** BD, RLS, eventos, despacho, sync y KPI (18 issues).
- **Carril B · Dominio, pantallas y PWA:** auth, estados, bandeja, FAT, PWA y offline (17 issues).
- **Carril Humano · Decisiones y cierre:** decisiones, evaluación y documentación final (10 issues). Ninguna IA debe ejecutarlas.
- **Ola:** orden de ejecución. Una issue solo se empieza cuando todas sus dependencias ("blocked by" nativo de GitHub) están cerradas.

Para elegir trabajo: filtrar el tablero por tu carril, tomar la issue de menor Ola cuyo banner diga "SIN BLOQUEOS" o cuyas dependencias estén cerradas. Puntos de choque: `src/db/schema.ts` lo toca una persona a la vez, y `scripts/seed/` (KIN-006 y KIN-008) lo tiene una sola.

## Auditoría contra las dos guías (8-oct-2026)

Contraste del repo con `kintumed_arquitectura_mvp.md` (guía) y `Kintumed_Prompt_Montaje_GitHub.md` (prompt). Estado: **hecho** (verificado), **issue** (lo cubre un issue posterior, no falta en el montaje) o **humano** (no lo puede hacer la IA).

| Requisito | Fuente | Estado | Dónde |
|---|---|---|---|
| Repo privado, `develop` por defecto, `main` y `develop` protegidas | Prompt §1, Guía §4 | hecho | Settings; squash only |
| CI obligatorio en `develop` | Guía §4 | hecho | checks `typecheck`, `lint`, `test`, `build` |
| CI obligatorio en `main` | Guía §4 | humano | ver "Protección de ramas" |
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

Desvíos respecto de la guía: la regla de imports solo cubre el dominio (D-07); el CI incluye `lint` además del typecheck y los tests (D-08). Ambos están en `docs/decisiones.md`.
