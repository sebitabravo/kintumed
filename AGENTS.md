# AGENTS.md — Kintumed

Instrucciones para agentes de IA que trabajan en este repositorio. Las personas leen `README.md`; tú lees esto primero. Si una instrucción del usuario en el chat contradice este archivo, gana el usuario y le avisas de la contradicción; la única excepción son las restricciones inquebrantables de abajo, que solo se levantan con una excepción explícita y escrita por el usuario.

## Qué es este proyecto

Kintumed es el desarrollo final de software del Proyecto de Título (TIHI84, INACAP Temuco): un sistema de coordinación y trazabilidad de solicitudes de traslado de pacientes. Su primera puesta en marcha es un piloto con datos sintéticos, sin uso clínico y sin conexión a los sistemas del hospital (gate G0 pendiente). Al pasar a datos reales cambia a qué datos se conecta, no la calidad del software. El hospital se menciona como contexto del problema.

Estado actual: existe el scaffold de KIN-001 (Astro, Preact, Tailwind, Vitest, ESLint, CI y banner no clínico). Todavía no hay funcionalidad de producto: el esquema, la auth y el resto salen de los demás issues.

## Restricciones inquebrantables

Violarlas rechaza el proyecto. No hay excepciones sin aprobación escrita del usuario.

- **Solo datos sintéticos.** Nunca almacenes, muestres ni pidas nombre, RUT ni datos reales de pacientes. El paciente existe solo como código sintético (`es_sintetico = true`). Ejemplos de prueba: inventa códigos como `PAC-0001`, nunca un RUT con formato real.
- **Sin conexión al hospital.** Nada se integra con HIS, ficha clínica ni sistemas institucionales (gate G0 pendiente).
- **Sin secretos en el repo.** `.env.example` lleva solo nombres de variables. Nunca leas ni imprimas un `.env` real.
- **Aviso no clínico visible** en todas las vistas (RF-21): "Prototipo académico — sin datos reales, no reemplaza sistemas del hospital, no toma decisiones clínicas". Este texto es el de `src/lib/aviso.ts` y **no se modifica**: es requisito Must del informe y protege legalmente al piloto mientras no exista base de licitud para datos reales.
- **Nada de datos reales en el repo.** Ni el Excel de la unidad ni ninguna planilla o archivo con filas reales, tampoco agregados: ni en el código, ni en `scripts/seed/`, ni en `docs/`, ni en issues o capturas. `.gitignore` bloquea las planillas y `src/repo-guardas.test.ts` falla si hay alguna versionada. Usar el Excel como **especificación** (nombres de columnas, catálogos, fórmulas) sí es válido, sin copiar filas. Cargar números agregados reales exige una excepción escrita del usuario y acuerdo del HHHA; hoy no existe.

## Cómo elegir y ejecutar trabajo

El trabajo está en los issues `KIN-000` a `KIN-047`. Los issues #6 a #50 son KIN-(N−6); KIN-045 a KIN-047 (guía ES3) son los #55 a #57. Tablero: https://github.com/users/sebitabravo/projects/4

1. Lee el issue completo con `gh issue view <n> --repo sebitabravo/kintumed`.
2. Mira el banner del inicio:
   - **✅ SIN BLOQUEOS**: puedes empezar.
   - **🚫 BLOQUEADA**: verifica que TODAS las issues listadas estén cerradas. Si alguna sigue abierta, **detente, no implementes nada y avisa**.
   - **⏸ REQUIERE DECISIÓN HUMANA**: no la ejecutes ni asumas la respuesta.
3. Trabaja **un issue a la vez**. Deja en el tablero el campo Carril y la Ola como están; el orden lo define la Ola.
4. Respeta el "Fuera de alcance" del issue. No crees issues nuevos (salvo decisión escrita del usuario, como KIN-045 a KIN-047), no inventes RF/RNF/CU/CP/HU ni fechas: si detectas un vacío, anótalo en un comentario del issue o en `docs/TODO-de-la-IA.md`.
5. Si dos fuentes se contradicen (guía, prompt, issue), no elijas en silencio: revisa `docs/decisiones.md`, sección "Aclaraciones por resolver", y pregunta.
6. Si una herramienta no se comporta como esperas, documenta el bloqueo y detente. No inventes un rodeo.

## Stack

TypeScript de extremo a extremo. Astro en modo servidor (`output: "server"`, adaptador de Vercel) con islas Preact · Tailwind CSS · PostgreSQL en Supabase (sa-east-1) · Supabase Realtime y Auth (`@supabase/ssr`) · Drizzle ORM + Zod · PWA con `@vite-pwa/astro` + IndexedDB (`idb`) · Vitest, Playwright, k6 · gestor de paquetes **pnpm** (no mezcles npm).

Las versiones exactas son las de `package.json`. No cambies de gestor ni agregues dependencias sin que el issue lo pida; verifica que el paquete exista y sea legítimo antes de instalarlo.

## Arquitectura: Hexagonal pragmático

```
src/
├── lib/        dominio: estados.ts, rbac.ts, kpi.ts, sync.ts, export.ts (sin framework)
├── actions/    Astro Actions: puertos de entrada de la consola
├── pages/api/  endpoints delgados: validan con Zod y delegan en src/lib
├── db/         puerto de salida: schema.ts (única fuente de verdad), index.ts, enums.ts
├── components/ consola/ (Astro, sin JS) · pwa/ (islas Preact) · ui/ (primitivos Atomic)
└── middleware.ts   cookie JWT + RBAC por ruta
```

Reglas:

- **El dominio no depende de infraestructura.** El código de reglas en `src/lib/` no importa `astro`, `@astrojs/*` ni `@supabase/*`; su prueba corre sin navegador ni BD. Los adaptadores `src/lib/supabase/` y `src/lib/auth.ts` están exentos de la regla ESLint (D-07 en `docs/decisiones.md`).
- **Una sola máquina de estados** (`src/lib/estados.ts`). Actions y `/api/sync` la invocan igual. Ninguna página decide transiciones.
- **Islas mínimas.** Una isla Preact solo donde hay interacción real; listados y lecturas son Astro puro.
- **Validación compartida:** los mismos esquemas Zod en cliente y servidor.
- **Componentes por funcionalidad**, no por tipo (todo lo de la bandeja junto en `consola/bandeja/`).
- **`service_role`** solo se importa desde código de servidor (`src/lib/supabase/admin.ts`). Las islas usan `anon` + RLS.
- **Autorización doble:** RBAC en el middleware y RLS en PostgreSQL. Ambas se prueban por separado.
- **Eventos inmutables:** la tabla `evento` es append-only (trigger que rechaza UPDATE/DELETE). El UUID lo genera el dispositivo. Nunca borres ni edites eventos.
- **Catálogos en base de datos** (claves 4/6/15/16, recintos, tipos de móvil, motivos): no los escribas fijos en el código. Las claves 8 y 11 no se inventan (pendientes, KIN-042).

## Migraciones (ruta única)

1. DDL en `src/db/schema.ts` → `drizzle-kit generate` → SQL versionado en `drizzle/`.
2. RLS, triggers y vistas a mano en `supabase/migrations/`.
3. Producción aplica `drizzle/` primero y `supabase/migrations/` después.
4. **Nunca** crees ni cambies esquema desde el dashboard de Supabase. Nunca edites una migración ya aplicada: agrega otra.
5. Antes de cualquier operación destructiva (DROP, TRUNCATE, `--force`, reset), detente y pide confirmación al usuario, diciendo contra qué base apunta.

## Comandos

Los scripts definitivos están en `package.json`. Los de Supabase CLI aún no existen: se agregan en KIN-002 (verifícalos antes de usarlos).

```bash
pnpm test                   # vitest run: pruebas unitarias del dominio (una pasada, sin modo watch)
pnpm check                  # astro check: typecheck
pnpm lint                   # eslint, incluye la regla de imports del dominio
pnpm build                  # build de producción (adaptador Vercel)
pnpm db:generate            # drizzle-kit generate: SQL desde src/db/schema.ts
pnpm db:migrate             # drizzle-kit migrate: aplica el DDL (exige DATABASE_URL exportada)
supabase start              # previsto en KIN-002: Postgres local en Docker
supabase db push --local    # previsto en KIN-002: RLS/triggers/vistas a la BD local
```

El CI exige `typecheck`, `lint`, `test` y `build` para mergear a `develop`.

## Pruebas

- Todo código de producción lleva tests; todo bug fix lleva un test de regresión que falle sin el fix, escrito antes del arreglo.
- Dominio: cobertura de líneas ≥ 80 % (KPI-S6). Pruebas de RLS contra **Postgres real** (Docker), sin skips silenciosos y con teardown garantizado.
- Tests deterministas: sin `Math.random()` ni reloj real. Semilla fija en `scripts/seed/`.
- Sync: cubre desconexión, replay idéntico, UUID reenviado con carga distinta, respuesta perdida y eventos fuera de orden.
- Si un test falla, el test tiene razón hasta que se pruebe lo contrario: arregla el código. No relajes asserts, no uses `skip`, no infles timeouts. Si crees que el test está mal, detente y explica cuál es y por qué.
- Un cambio visible (UI) se verifica viéndolo, no deduciéndolo del CSS.

## Estilo

- Identificadores, ramas, commits y labels en inglés; contenido para humanos (docs, issues, UI) en español.
- Comentarios en español, solo para explicar el porqué, un workaround con referencia o un TODO con contexto. Sin comentarios que repitan el código.
- Máximo 120 caracteres por línea; más de 4 parámetros → un objeto. Diff mínimo: sin refactors de paso.
- Nada de `eval`, `Function()` ni SQL concatenado; consultas con parámetros. Valida toda entrada en el servidor.

## Git y PR

- `main` y `develop` están protegidas: **no hay push directo**. Trabaja en `feat/<nombre>` o `fix/<nombre>` creada desde `develop` y abre el PR hacia `develop`. A `main` solo se llega cuando el docente valida la iteración.
- Conventional Commits en inglés, minúsculas, asunto ≤ 50 caracteres, sin punto final: `feat:`, `fix:`, `docs:`, `chore:`, `test:`, `ci:`, `migrate:`. Un commit por cambio lógico. Sin atribución de IA en commits ni PR.
- Usa la plantilla de `.github/PULL_REQUEST_TEMPLATE.md` y cita el issue y sus RF/RNF/CU/CP. Un PR por issue, con merge squash.
- Nunca uses `--no-verify` ni `git push --force`. No hagas merge de tus propios PR: lo decide el usuario.
- Antes de commitear revisa el diff: sin secretos, sin debug, sin archivos generados por accidente.

## Nunca hagas esto

- Crear servicios externos (Supabase, Vercel, UptimeRobot) ni tocar sus credenciales o dashboards: es trabajo humano; solo documenta los pasos en `docs/`.
- Agregar una LICENSE (decisión de KIN-000) ni resolver decisiones marcadas `blocked-decision`.
- Quitar o esconder el aviso no clínico.
- Afirmar que algo funciona sin haber corrido la verificación y visto la salida. "Terminado" no significa "apto para producción" ni "clínicamente validado".

## Mapa de documentación

- `docs/adr/` — 6 decisiones de arquitectura (PWA offline-first, Astro, Supabase/Vercel, eventos inmutables, RBAC+RLS, sin integración HHHA).
- `docs/decisiones.md` — decisiones y puntos abiertos · `docs/modelo.md` · `docs/requisitos.md`.
- `docs/despliegue.md`, `docs/configuracion-supabase.md`, `docs/configuracion-entornos.md` — operación.
- `docs/TODO-de-la-IA.md` — pendientes, reparto en carriles y brechas detectadas.
