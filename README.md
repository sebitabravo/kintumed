# Kintumed

Sistema de coordinación y trazabilidad de solicitudes de traslado de pacientes para la Unidad de Gestión y Transporte
de Pacientes en Red del Hospital Dr. Hernán Henríquez Aravena (HHHA), Temuco, Chile. El hospital se menciona como
contexto del problema: no existe aún autorización institucional (gate G0) y el piloto no se conecta a sus sistemas.

Proyecto de Título (TIHI84), INACAP Temuco. Equipo: Sebastián Bravo (@sebitabravo) y Luis Huiriqueo.

> **Desarrollo final del Proyecto de Título, en construcción.** El sistema gestiona solicitudes de traslado, guarda
> registros en la base y entrega estadísticas. Su primera puesta en marcha es un piloto con datos sintéticos, sin
> datos identificables. No reemplaza sistemas del hospital ni toma decisiones clínicas. El paso a datos reales requiere
> autorización escrita del hospital (gate G0) y base de licitud bajo la Ley N.º 21.719 (ver [Despliegue][despliegue]).

## Demo

[![Demo de Kintumed con datos sintéticos][poster]][video]

Video de 80 s con la app real y datos sintéticos (KIN-024, [#30](https://github.com/sebitabravo/kintumed/issues/30)).
La operadora crea y despacha un traslado; la tripulación registra hitos y controles sin conexión, y la base
sincroniza al volver la red. Esa grabación usó la API de despacho; hoy también se puede despachar desde la consola.
Clic en la imagen para abrir el MP4.

## Restricciones del proyecto

- Solo datos sintéticos: no se almacena, muestra ni pide nombre, RUT ni otro dato real de pacientes.
- Sin conexión al hospital (HIS, ficha clínica, red del HHHA) hasta tener autorización escrita (gate G0).
- Sin secretos en el repo: solo nombres en `.env.example`; valores locales en `.env` ignorado o en la sesión de shell,
  y valores de despliegue en la plataforma.

## Stack

Astro SSR con islas Preact, Tailwind CSS, PostgreSQL en Supabase, Supabase Realtime, Drizzle ORM y Zod,
Supabase Auth (`@supabase/ssr`), PWA con `@vite-pwa/astro` e IndexedDB, Vercel, Vitest, Playwright y k6.
TypeScript de extremo a extremo. Las decisiones están en [docs/adr/](docs/adr/).

## Entorno local

Desde la raíz de un clon del repo, usa Node.js 22 (≥ 22.22.3 y < 23), pnpm 12.5.1 y Docker en ejecución.
Si usas Corepack, habilita el shim de pnpm con `corepack enable pnpm`. Asegúrate de que
`node --version`, `pnpm --version` y `docker info` respondan. Los comandos usan Bash (en Windows, WSL 2 con la
integración de Docker Desktop). En macOS puedes usar Docker Desktop u OrbStack; en Linux, Docker Engine.
Supabase CLI viene con el proyecto; no hace falta instalarlo globalmente.

### 1. Instalar y arrancar la base local

```bash
pnpm install --frozen-lockfile
KIN_INCLUDE_REALTIME=1 pnpm db:start
pnpm exec supabase status -o json
```

La salida contiene claves locales de demo: no las guardes en logs ni las compartas. Se recomienda activar Realtime
para poder ejecutar integración y E2E. Si solo quieres usar la consola, `pnpm db:start` sin el flag ahorra memoria
al omitir Realtime; en ese caso la bandeja se actualiza cada 30 s por HTTP.
En PowerShell, el equivalente del flag es `$env:KIN_INCLUDE_REALTIME = '1'; pnpm db:start`.

### 2. Migrar y cargar datos sintéticos

Copia el campo `DB_URL` de `supabase status -o json`. Reemplaza el marcador en la shell y confirma que apunta
al Postgres **local** de Supabase. No ejecutes estos comandos con una URL remota.

```bash
export DATABASE_URL='<DB_URL local>'
pnpm db:migrate
pnpm exec supabase migration up --db-url "$DATABASE_URL"
pnpm db:seed
```

El orden es Drizzle → migraciones SQL de Supabase → semilla. `pnpm db:seed` carga los catálogos, incluidos los
servicios de origen, y 200 casos sintéticos reproducibles. Sin flags solo usa la base local y no crea cuentas de Auth.
No uses `supabase db reset` para inicializar el repo: intentaría aplicar las migraciones SQL antes de Drizzle.
Consulta la [guía de Supabase][supabase] si tienes una base local de una versión anterior.

### 3. Configurar Astro y abrir la app

En un clon limpio, ejecuta `cp .env.example .env`. Completa `.env` **antes** de arrancar Astro:

| Variable | Valor local |
|---|---|
| `PUBLIC_SUPABASE_URL` | `API_URL` de `supabase status -o json` |
| `PUBLIC_SUPABASE_ANON_KEY` | `ANON_KEY` del mismo comando |
| `SUPABASE_SERVICE_ROLE_KEY` | `SERVICE_ROLE_KEY` del mismo comando; solo servidor |
| `AUDIT_HMAC_KEY` | Secreto aleatorio local solo del servidor; puedes generarlo con `openssl rand -hex 32` |

`CRON_SECRET` no se necesita para iniciar la app; solo para invocar las rutas de cron (ver [Despliegue][despliegue]).

```bash
pnpm dev
```

Abre `http://localhost:4321/login`. `GET /api/health` debe responder `200` con base y Auth en estado `ok`.
Sin la configuración pública de Supabase, `/` responde `500`; si falta `AUDIT_HMAC_KEY`, el login responde `503`.
Para entrar a la consola, el responsable del entorno debe crear una cuenta **sintética** en Auth y vincular su UUID
al perfil activo en `public.usuario` con el rol adecuado. Usa [la guía de Auth][auth]; no hay usuario ni clave de
entrada por defecto. Detén Astro con `Ctrl+C` y luego usa `pnpm db:stop` para parar Supabase conservando los datos.

### Staging y producción

No hay staging disponible. Crear los entornos y verificar el despliegue queda **pendiente de KIN-034**.
Los [pasos previstos][despliegue] no son evidencia de un despliegue ni son necesarios para el arranque local.

## Pruebas y verificación

| Comando | Qué hace |
|---|---|
| `pnpm test` | Vitest, proyecto unitario, una pasada sin modo watch |
| `pnpm test:integration` | Integración con Postgres y Realtime locales; aplica migraciones y carga la semilla |
| `pnpm test:e2e` | Playwright contra Supabase local migrado y con semilla; el runner arranca su propio Astro |
| `pnpm lint` | ESLint, incluidas las restricciones de import del dominio |
| `pnpm check` | Verificación de tipos con `astro check` |
| `pnpm build` | Compila el artefacto para Vercel; no despliega |

- Para integración y E2E, mantén Docker y Supabase activos con `KIN_INCLUDE_REALTIME=1`.
  Usa una base local dedicada a pruebas: se escriben fixtures. El E2E de la bandeja comprueba CP-01/KPI-S3 (≤ 5 s).
- Para E2E, completa los pasos de base del [entorno local](#entorno-local) e instala Chromium con
  `pnpm exec playwright install chromium` (`--with-deps chromium` si faltan librerías del sistema en Linux).
  No necesitas `.env` ni `pnpm dev`: Playwright configura Astro en el puerto `4331`. Para la suite completa,
  prepara la [cuenta sintética CP-05][cuenta-e2e] y exporta `E2E_TRIPULACION_CLAVE` según esa guía.
- El [CI](.github/workflows/ci.yml) está en modo manual por falta de cuota (D-114); no corre en cada PR ni push.
  La verificación local no vuelve verdes los checks de GitHub. Los checks exigidos están en D-45.

### Carga de bandeja y detalle (k6)

1. Instala el binario k6 por separado. Prepara un [entorno local](#entorno-local) aislado con solo los 200 casos seed.
2. Entra como operadora sintética activa. Carga `K6_COOKIE` de forma privada según la [guía de rendimiento][k6].
3. Corre `pnpm test:k6`, retira la variable de la shell y conserva solo el resumen sin secretos.

**No ejecutes esta prueba contra producción.** El resultado local no acredita el KPI en staging: pendiente de KIN-034.

## Cómo abrir un PR

1. Crea una rama desde `develop`: `feat/<nombre>` o `fix/<nombre>`.
2. Usa Conventional Commits: `feat:`, `fix:`, `docs:`, `chore:`, `test:` o `ci:`.
3. Abre el PR a `develop` con la plantilla. Checks requeridos (D-45): `typecheck`, `lint`, `test`, `build` e
   `integration`. Sigue D-114 mientras CI no tenga cuota.
4. Abre el PR a `main` solo cuando el docente valide la iteración.

## Ramas

```text
main        → rama prevista para producción (protegida, sin push directo)
└── develop → integración; su entorno de staging está pendiente de KIN-034
    └── feat/<nombre> / fix/<nombre>
```

## Documentación

- [Guía de incorporación](docs/incorporacion.md) y [requisitos con evidencia](docs/requisitos.md).
- [Modelo de datos](docs/modelo.md) y [diagramas del sistema](docs/diagramas/README.md):
  [componentes](docs/diagramas/componentes.svg), [estados](docs/diagramas/estados.svg),
  [modelo](docs/diagramas/modelo.svg) y [flujo de traslado](docs/diagramas/flujo-traslado.svg).
- [Configuración de Supabase][supabase], [entornos](docs/configuracion-entornos.md) y [despliegue][despliegue].

## Licencia

Apache License 2.0: ver [LICENSE](LICENSE) y [NOTICE](NOTICE). La decisión, sus fuentes y su
cierre están en [docs/decisiones.md](docs/decisiones.md) (D-16, KIN-000).

[poster]: docs/media/kin-024-v3-poster.jpg
[video]: docs/media/kin-024-v3-final.mp4
[supabase]: docs/configuracion-supabase.md#desarrollo-local-supabase-cli-en-docker
[auth]: docs/configuracion-supabase.md#configuración-de-auth-kin-003
[cuenta-e2e]: docs/configuracion-supabase.md#cuenta-e2e-de-tripulación-local
[despliegue]: docs/despliegue.md
[k6]: docs/rendimiento.md#preparar-el-entorno-local
