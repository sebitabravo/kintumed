# Kintumed

Sistema de coordinación y trazabilidad de solicitudes de traslado de pacientes para la Unidad de Gestión y Transporte de Pacientes en Red del Hospital Dr. Hernán Henríquez Aravena (HHHA), Temuco, Chile. El hospital se menciona como contexto del problema: no existe aún autorización institucional (gate G0) y el piloto no se conecta a sus sistemas.

Proyecto de Título (TIHI84), INACAP Temuco. Equipo: Sebastián Bravo (@sebitabravo) y Luis Huiriqueo.

> **Desarrollo final del Proyecto de Título, en construcción.** El software se construye para ser
> completo en su alcance declarado: gestionar solicitudes de traslado, guardar en base de datos y
> entregar el registro estadístico. Su primera puesta en marcha es un piloto con datos sintéticos,
> sin datos identificables; no reemplaza sistemas del hospital ni toma decisiones clínicas. El paso a
> datos reales requiere autorización escrita del hospital (gate G0) y base de licitud bajo la
> Ley N.º 21.719 (ver [`docs/despliegue.md`](docs/despliegue.md)).

## Demo

[![Demo de Kintumed: crear, despachar, sincronizar y cerrar un traslado con datos sintéticos](docs/media/kin-024-v3-poster.jpg)](docs/media/kin-024-v3-final.mp4)

Video de 80 s con la app real y datos sintéticos (KIN-024, [#30](https://github.com/sebitabravo/kintumed/issues/30)).
La operadora crea y despacha un traslado; la tripulación registra hitos y controles sin conexión, y la base
sincroniza al volver la red. El despacho se ejecuta por API: todavía no tiene pantalla. Clic en la imagen para
abrir el MP4.

## Restricciones del proyecto

- Solo datos sintéticos: no se almacena, muestra ni pide nombre, RUT ni otro dato real de pacientes.
- Sin conexión al hospital (HIS, ficha clínica, red del HHHA) hasta tener autorización escrita (gate G0).
- Sin secretos en el repo: `.env.example` lista solo nombres de variables; los valores viven en la plataforma de despliegue.

## Stack

Astro en modo servidor + islas Preact, Tailwind CSS, PostgreSQL en Supabase, Supabase Realtime, Drizzle ORM + Zod, Supabase Auth (`@supabase/ssr`), PWA con `@vite-pwa/astro` + IndexedDB, Vercel, Vitest, Playwright y k6. TypeScript de extremo a extremo. Las decisiones están en [`docs/adr/`](docs/adr/).

## Entorno local

Requisitos: Node.js 22 (≥ 22.22.3), pnpm 12 (`corepack enable`) y Docker. En macOS y Windows (con WSL 2), Docker Desktop; OrbStack solo en macOS. En Linux, Docker Engine con tu usuario en el grupo `docker`.
Supabase CLI ya viene como devDependency (`pnpm exec supabase`).

```bash
pnpm install
pnpm db:start
export DATABASE_URL="<DB_URL de pnpm exec supabase status>"
pnpm db:migrate
pnpm exec supabase migration up --db-url "$DATABASE_URL"
pnpm db:seed       # obligatorio: catálogos (incluidos servicios de origen) y 200 casos sintéticos
cp .env.example .env
pnpm dev
```

La bandeja usa Supabase Realtime y el stack local lo excluye por defecto para ahorrar memoria. Para
probarla en local, levanta el stack con `KIN_INCLUDE_REALTIME=1 pnpm db:start` (PowerShell:
`$env:KIN_INCLUDE_REALTIME="1"; pnpm db:start`); el E2E de CI ya usa ese opt-in. Sin Realtime la bandeja
sigue funcionando con el respaldo de 30 s.

En Windows (PowerShell):

```powershell
pnpm install
$env:KIN_INCLUDE_REALTIME = "1"   # opcional: bandeja en vivo
pnpm db:start
$env:DATABASE_URL = "<DB_URL de pnpm exec supabase status>"
pnpm db:migrate
pnpm exec supabase migration up --db-url $env:DATABASE_URL
pnpm db:seed       # obligatorio: catálogos (incluidos servicios de origen) y 200 casos sintéticos
Copy-Item .env.example .env
pnpm dev
```

En cmd: set DATABASE_URL=<DB_URL>, usa --db-url %DATABASE_URL% y copy .env.example .env.

`pnpm db:seed` carga los catálogos (los servicios de origen no vienen en las migraciones; sin ellos el formulario de
solicitud no tiene opciones) y 200 casos de traslado sintéticos con semilla fija: la segunda corrida produce exactamente los
mismos datos. No contiene datos reales (D-11) y solo acepta la base local.

El servidor queda en http://localhost:4321. `.env` se completa con los valores locales de
`pnpm exec supabase status` (`PUBLIC_SUPABASE_URL` = `API_URL`, `PUBLIC_SUPABASE_ANON_KEY` = `ANON_KEY`,
`SUPABASE_SERVICE_ROLE_KEY` = `SERVICE_ROLE_KEY`, `DATABASE_URL` = `DB_URL`). Configura además
`AUDIT_HMAC_KEY` como secreto del servidor: el login responde HTTP 503 si falta. Son valores locales
de demo: no se versionan ni se copian a docs. Sin las variables de Supabase, `/` responde 500 a
propósito. Detalle en `docs/configuracion-supabase.md`.

## Pruebas y verificación

| Comando | Qué hace |
|---|---|
| `pnpm test` | Pruebas unitarias con Vitest (una pasada, sin modo watch) |
| `pnpm test:integration` | Pruebas de integración; requiere Docker y Supabase local en ejecución (`pnpm db:start`) |
| `pnpm test:e2e` | E2E con Playwright; requiere Docker, Supabase local, migraciones y semilla. La bandeja necesita `KIN_INCLUDE_REALTIME=1` |
| `pnpm lint` | ESLint; impide que el dominio de `src/lib/` importe `astro`, `@astrojs/*` o `@supabase/*` |
| `pnpm check` | Typecheck con `astro check` |
| `pnpm build` | Build de producción (adaptador de Vercel) |

El CI (`.github/workflows/ci.yml`) corre `typecheck`, `lint`, `test`, `build`, `integration` y `e2e` en cada PR hacia `develop` o `main`. `integration` y `e2e` necesitan Docker y Supabase local; los checks requeridos para mergear son los de D-45.

El E2E de la bandeja mide CP-01/KPI-S3: un cambio visible en la bandeja en ≤ 5 s.

### Carga de bandeja y detalle (k6)

1. Instala k6 como binario independiente y prepara el [entorno local](#entorno-local) con `pnpm db:seed`.
2. Inicia sesión como operadora sintética, carga la cookie en `K6_COOKIE` y ejecuta `pnpm test:k6`.
3. Guarda el resumen Markdown según [la guía de rendimiento](docs/rendimiento.md).

**Nunca ejecutes esta prueba contra producción.** La corrida local no acredita el KPI de staging.

## Cómo abrir un PR

1. Crear una rama desde `develop`: `feat/<nombre>` o `fix/<nombre>`.
2. Usar Conventional Commits: `feat:`, `fix:`, `docs:`, `chore:`, `test:` o `ci:`.
3. Abrir el PR hacia `develop` con la plantilla; el CI (`typecheck`, `lint`, `test`, `build` e `integration`) debe estar en verde.
4. El PR hacia `main` solo se abre cuando el docente valida la iteración.

## Ramas

```
main        → producción (protegida, sin push directo)
└── develop → integración / preview
    └── feat/<nombre> / fix/<nombre>
```

## Documentación

Para comenzar sin confundir el scaffold con funciones futuras, lee la
[guía de incorporación](docs/incorporacion.md).
Ver también [`docs/`](docs/): requisitos, decisiones, modelo, configuración de Supabase y de
entornos, despliegue y ADRs.

## Licencia

Apache License 2.0: ver [`LICENSE`](LICENSE) y [`NOTICE`](NOTICE). La decisión, sus fuentes y su
cierre están en [`docs/decisiones.md`](docs/decisiones.md) (D-16, KIN-000).
