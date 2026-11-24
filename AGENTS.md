# AGENTS.md — Kintumed

Instrucciones para agentes de IA que trabajan en este repositorio. Las personas leen `README.md`; tú lees esto primero. Si una instrucción del usuario en el chat contradice este archivo, gana el usuario y le avisas de la contradicción; la única excepción son las restricciones inquebrantables de abajo, que solo se levantan con una excepción explícita y escrita por el usuario.

Kintumed es el desarrollo final de software del Proyecto de Título (TIHI84, INACAP Temuco): coordinación y
trazabilidad de solicitudes de traslado de pacientes. La primera puesta en marcha es un piloto con datos sintéticos,
sin uso clínico y sin conexión al hospital (gate G0 pendiente). Están hechos los issues KIN-000 a KIN-025, KIN-028 y KIN-039
(fundación, solicitud, cama, bandeja, despacho, FAT, PWA con cola y sync, entrega, cierre, administración y
trazabilidad); el resto sale de los demás issues.

## Restricciones inquebrantables

Violarlas rechaza el proyecto. No hay excepciones sin aprobación escrita del usuario.

- **Solo datos sintéticos.** Nunca almacenes, muestres ni pidas nombre, RUT ni datos reales de pacientes. El paciente existe solo como código sintético (`es_sintetico = true`). Inventa códigos como `PAC-0001`, nunca un RUT con formato real.
  - Excepción escrita del usuario (14-oct-2026, `docs/decisiones.md` D-14): `receptor_nombre` y `receptor_cargo` del personal receptor según el Informe 2 (P2), con dato sintético. La prohibición sigue intacta para pacientes.
- **El Excel manda.** Fuente de verdad para datos y formato: el Excel de la unidad; lo que no aparezca ahí se rige por el Informe; nada se inventa (el Informe puede tener typos).
- **Sin conexión al hospital.** Nada se integra con HIS, ficha clínica ni sistemas institucionales (gate G0 pendiente).
- **Sin secretos en el repo.** `.env.example` lleva solo nombres de variables. Nunca leas ni imprimas un `.env` real.
- **Nada de datos reales en el repo.** Ni el Excel de la unidad ni planillas o archivos con filas reales, tampoco agregados: ni en código, `scripts/seed/`, `docs/`, issues o capturas. `.gitignore` bloquea planillas y `src/repo-guardas.test.ts` falla si hay alguna versionada. Usar el Excel como **especificación** (columnas, catálogos, fórmulas) sí es válido, sin copiar filas. Cargar agregados reales exige excepción escrita del usuario y acuerdo del HHHA; hoy no existe.

## Development

```bash
pnpm install
pnpm dev          # http://localhost:4321
```

`pnpm dev` necesita Supabase local en Docker (`pnpm db:start`) y un `.env` con los valores de
`pnpm exec supabase status`; sin ellos `/` responde 500 a propósito (ver README). Verás la bienvenida.
No copies secretos ni inventes valores de `.env`.

```bash
pnpm test         # vitest run, una pasada, sin watch
pnpm check        # astro check: typecheck
pnpm lint         # eslint, incluye la regla de imports del dominio
pnpm build        # build de producción (adaptador Vercel)
pnpm db:generate  # SQL desde src/db/schema.ts
pnpm db:migrate   # aplica el DDL (exige DATABASE_URL exportada)
pnpm db:start     # Supabase local en Docker (ver docs/configuracion-supabase.md)
pnpm db:stop      # detiene el stack local
```

## Docker y base local (prechequeo obligatorio)

Antes de cualquier comando que toque la BD (`db:migrate`, `db:start`, tests con BD)
o de diagnosticar un fallo de conexión, verifica el entorno en este orden y detente
con aviso en el primer fallo — sin rodeos ni base remota:

1. `docker info` responde (Docker instalado y corriendo). Si no: informa al usuario
   que instale/inicie Docker (u OrbStack) y se detiene ahí.
2. `pnpm exec supabase status` muestra el stack corriendo. Si no: `pnpm db:start`.
3. `DATABASE_URL` sale de `pnpm exec supabase status -o json` (campo `DB_URL`);
   nunca a un `.env` versionado, nunca la URL de producción.
4. Si `db:migrate` falla por tablas existentes: ofrece crear otra base o borrar
   el volumen (destructivo → pide confirmación diciendo contra qué base apunta).

El CI exige `typecheck`, `lint`, `test`, `build` e `integration` para mergear a `develop` (D-45). Las versiones exactas están en `package.json`. No cambies de gestor (**pnpm**, no mezcles npm). Agregar una dependencia exige aprobación escrita del dueño, en el issue o como fila en `docs/decisiones.md`; antes de instalarla verifica que el paquete exista, sea legítimo y pase el cooldown de 3 días (`minimumReleaseAge` en `pnpm-workspace.yaml`).

## Stack

TypeScript de extremo a extremo. Astro en modo servidor (adaptador Vercel) con islas Preact · Tailwind ·
PostgreSQL en Supabase · Realtime y Auth · Drizzle + Zod · PWA con IndexedDB (`idb`) · Vitest, Playwright, k6.

## Trabajo

El trabajo está en los issues `KIN-000` a `KIN-047` (#6–#50 son KIN-N−6; #55–#57 son KIN-045–KIN-047). Tablero: https://github.com/users/sebitabravo/projects/4

1. Lee el issue completo con `gh issue view <n> --repo sebitabravo/kintumed`.
2. Mira el banner: **✅ SIN BLOQUEOS** = puedes empezar; **🚫 BLOQUEADA** = verifica TODAS las dependencias cerradas, si no **detente y avisa**; **⏸ REQUIERE DECISIÓN HUMANA** = no ejecutar ni asumir.
3. **Un issue a la vez.** No toques los campos Carril ni Ola; el orden lo define la Ola. Respeta el "Fuera de alcance". No crees issues nuevos ni inventes RF/RNF/CU/CP/HU ni fechas: anota el vacío en el issue o en `docs/TODO-de-la-IA.md`.
4. Si dos fuentes se contradicen, revisa `docs/decisiones.md` ("Aclaraciones por resolver") y pregunta. Si una herramienta falla, documenta el bloqueo y detente. No inventes un rodeo.

## Arquitectura: Hexagonal pragmático

```
src/lib/        dominio sin framework (estados, rbac, kpi, sync, export)
src/actions/    casos de uso (puertos de entrada, no Astro Actions)
src/pages/api/  endpoints Zod delgados
src/db/         schema.ts única fuente de verdad · src/components/  consola/PWA/ui
src/middleware.ts   cookie JWT + RBAC por ruta
```

- El dominio no importa `astro`, `@astrojs/*` ni `@supabase/*`; su test corre sin navegador ni BD. Exentos: `src/lib/supabase/` y `src/lib/auth.ts` (D-07).
- Una sola máquina de estados (`src/lib/estados.ts`); ninguna página decide transiciones. Islas Preact mínimas, solo con interacción real. Mismos esquemas Zod en cliente y servidor. Componentes por funcionalidad.
- `service_role` solo en servidor (`src/lib/supabase/admin.ts`); islas con `anon` + RLS. Autorización doble (middleware + RLS), probadas por separado.
- `evento` es append-only (UUID del dispositivo; nunca editar ni borrar). Catálogos en BD, no fijos en código. La clave 8 no se inventa (KIN-042); la 11 se carga inactiva por D-31.

## Migraciones (ruta única)

1. DDL en `src/db/schema.ts` → `generate` → SQL en `drizzle/`. 2. RLS/triggers/vistas a mano en `supabase/migrations/`. 3. Producción aplica `drizzle/` primero. 4. Nunca desde el dashboard; nunca edites una migración aplicada. 5. Operación destructiva (DROP, TRUNCATE, `--force`, reset) → pide confirmación diciendo contra qué base apunta.

## Pruebas

- Todo código lleva tests; todo fix lleva regresión que falle sin el fix, escrita antes.
- Dominio ≥ 80 % líneas; RLS contra **Postgres real** (Docker), con teardown y sin skips. Deterministas: sin `Math.random()` ni reloj real, semilla fija. Sync cubre desconexión, replay, UUID reenviado, respuesta perdida y fuera de orden.
- Si un test falla, el test tiene razón: arregla el código (no relajes asserts, skips ni timeouts). Un cambio visible se verifica viéndolo.

## Estilo

- Identificadores, ramas, commits y labels en inglés; docs, issues y UI en español. Comentarios en español solo para el porqué (workaround con referencia, TODO con contexto); nada que repita el código.
- 120 caracteres por línea; más de 4 parámetros → objeto. Diff mínimo, sin refactors de paso; el rediseño visual aprobado (D-65) es la única excepción. Nada de `eval`, `Function()` ni SQL concatenado; valida toda entrada en el servidor.

## Diseño visual

- Antes de crear o cambiar UI, componentes, estilos o pantallas de la consola o la PWA, lee `DESIGN.md` y usa la skill `kintumed-design`.
- Usa solo tokens de `DESIGN.md`. Nada de hex en línea ni colores inventados.
- Texto con contraste ≥ 4,5:1 contra su fondo. Bordes de input y foco ≥ 3:1. Objetivos táctiles ≥ 44 px.
- Un token nuevo se agrega primero a `DESIGN.md` y después se usa. La validación es manual, según la skill: no hay linter en CI.
- Animación: CSS/Tailwind primero. Movimiento JS solo con `motion` (D-65; D-112), en islas o scripts cliente, nunca en SSR. Duraciones, propiedades animadas y bucles decorativos son decisión del diseñador. Con `prefers-reduced-motion` (obligatorio) se quita el desplazamiento y se conservan color y opacidad.
- Los gradientes, sombras decorativas, superficies de cristal y texto con degradado son decisión de diseño (D-112). Sin emojis como iconos. Imágenes e ilustraciones: SVG propios; nada de logos institucionales ni fotos de pacientes o personal.

## Skills (usar siempre)

Skills de proyecto en `.agents/skills/` (espejo en `.claude/skills`; índice
auto-generado en `.atl/skill-registry.md`, no editarlo a mano):

| Skill | Cuándo usarla |
|---|---|
| `test-driven-development` | features y bugfixes: test que falle antes del fix |
| `systematic-debugging` | bugs y tests que fallan: causa raíz antes de parchar |
| `verification-before-completion` | antes de declarar listo, commitear o abrir PR |
| `vitest` | detalles del runner (`pnpm test`), mocks y cobertura |
| `astro-framework` | componentes Astro, islas, SSR y content collections |
| `docs-alignment` | cambios de arquitectura/stack: docs al día, nada inventado |
| `code-review-excellence` | revisar PRs y mentorear (feedback con severidad) |
| `writing-plans` | tareas KIN de varios pasos: plan en `odd/tasks/` antes del código |
| `supabase-postgres-best-practices` | cambios en la BD: tipos, índices, RLS, triggers, migraciones. Manda D-04 y D-17 |
| `supabase-auth-ssr` | auth, sesión, middleware SSR, claves y funciones `SECURITY DEFINER` de Supabase con `@supabase/ssr`. RLS y su rendimiento: `supabase-postgres-best-practices`. No cubre migraciones |
| `zod` | esquemas Zod 4.6 en bordes (API, formularios, env): `safeParse`, errores, migración v3→v4. Versión fija 4.6.5 |
| `pwa-offline-sync` | PWA de la tripulación: Service Worker, cola IndexedDB, `/api/sync` idempotente, logout con pendientes (KIN-016/017/018/023/044) |
| `playwright-kintumed` | pruebas E2E, axe y modo sin conexión en `tests/e2e/` (KIN-022/023/032) |
| `drizzle-kintumed` | cambios en `src/db/schema.ts` y migraciones Drizzle (D-04, D-17, D-18) |
| `kintumed-design` | crear o cambiar UI, componentes, estilos o pantallas de la consola y la PWA: tokens de DESIGN.md, 44 px táctiles, contraste AA |

Antes de implementar, depurar, verificar o planificar, revisa el índice y carga
la `SKILL.md` que corresponda; si ninguna calza, sigue sin skill. No agregues
skills sin que el issue lo pida. Las dependencias siguen la regla del párrafo final de «Docker y base local» (aprobación escrita del dueño).

Mapa issue → skill (indica qué cargar; no autoriza crear skills):

| Trabajo | Skill |
|---|---|
| KIN-016, 017, 018, 023, 044 (PWA, cola, sync) | `pwa-offline-sync` |
| KIN-022, 023, 032 (E2E, axe, sin conexión) | `playwright-kintumed` |
| Cambios en `src/db/schema.ts` o `drizzle/` | `drizzle-kintumed` |
| Auth, sesión, claves, funciones `SECURITY DEFINER` | `supabase-auth-ssr` |
| RLS, índices, rendimiento SQL | `supabase-postgres-best-practices` |
| Validación en bordes (API, formularios, env) | `zod` |
| Astro, islas, endpoints | `astro-framework` |
| UI, tokens, contraste | `kintumed-design` |

Tecnología fuera de la sección `## Stack` de este archivo y de `package.json`: no la implementes. Avisa y pide issue. Ninguna skill nueva sin issue.

## Git y PR

- `main` y `develop` protegidas, sin push directo. Rama `feat/<nombre>` o `fix/<nombre>` desde `develop` → PR a `develop`; a `main` solo valida el docente.
- Conventional Commits en inglés, ≤ 50 caracteres, un commit por cambio lógico, sin atribución de IA. Plantilla de PR + cita issue y RF/RNF/CU/CP. Un PR por issue, squash. Si el trabajo no tiene issue (rediseño, D-65), el PR cita la fila correspondiente de `docs/decisiones.md`. Sin `--no-verify` ni `--force`; cada PR requiere 1 aprobación de alguien distinto del autor, excepto el dueño, que puede mergear su propio PR como administrador (D-45). Revisa el diff antes de commitear (secretos, debug, generados).

## Nunca hagas esto

- Crear servicios externos (Supabase, Vercel, UptimeRobot) ni tocar credenciales o dashboards: trabajo humano, solo documenta pasos en `docs/`.
- Cambiar `LICENSE` o `NOTICE` sin una decisión nueva en `docs/decisiones.md` (D-16, KIN-000), ni resolver `blocked-decision`.
- Afirmar que algo funciona sin haber corrido la verificación y visto la salida. "Terminado" no significa "apto para producción" ni "clínicamente validado".

## Documentación

- `docs/adr/` (6 decisiones) · `docs/decisiones.md` (decisiones y pendientes) · `docs/modelo.md` · `docs/requisitos.md` · `docs/despliegue.md`, `docs/configuracion-supabase.md`, `docs/configuracion-entornos.md` · `docs/incorporacion.md` (onboarding) · `docs/TODO-de-la-IA.md` (pendientes y carriles).
- Consulta la doc oficial antes de copiar configuración (la guía traía un error real en Tailwind): [routing](https://docs.astro.build/en/guides/routing/) · [componentes](https://docs.astro.build/en/basics/astro-components/) · [framework components](https://docs.astro.build/en/guides/framework-components/) · [content collections](https://docs.astro.build/en/guides/content-collections/) · [styling](https://docs.astro.build/en/guides/styling/) · [Drizzle generate](https://orm.drizzle.team/docs/drizzle-kit-generate) · [Drizzle migrate](https://orm.drizzle.team/docs/drizzle-kit-migrate) · [Supabase local](https://supabase.com/docs/guides/local-development/cli-workflows).
