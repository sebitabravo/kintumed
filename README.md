# Kintumed

La central coordina cada traslado y la tripulación registra el recorrido desde el teléfono, incluso sin señal.
El piloto usa exclusivamente datos sintéticos.

[Ver el recorrido de 115 segundos](#demo) · [Abrir el piloto](https://kintumed.sbravo.app/)

[Restricciones](#restricciones-del-proyecto) · [Stack](#stack) · [Entorno local](#entorno-local) ·
[Pruebas](#pruebas-y-verificación) · [Documentación](#documentación) ·
[Solución de problemas](#solución-de-problemas-frecuentes)

Sistema de coordinación y trazabilidad de solicitudes de traslado de pacientes para la Unidad de Gestión y Transporte
de Pacientes en Red del Hospital Dr. Hernán Henríquez Aravena (HHHA), Temuco, Chile. El hospital se menciona como
contexto del problema: no existe aún autorización institucional (gate G0) y el piloto no se conecta a sus sistemas.

Proyecto de Título (TIHI84), INACAP Temuco. Equipo: Sebastián Bravo (@sebitabravo) y Luis Huiriqueo.

> **Desarrollo final del Proyecto de Título, en construcción.** El sistema gestiona solicitudes de traslado, guarda
> registros en la base y entrega estadísticas. Su primera puesta en marcha es un piloto con datos sintéticos, sin
> datos identificables. No reemplaza sistemas del hospital ni toma decisiones clínicas. El paso a datos reales requiere
> autorización escrita del hospital (gate G0) y base de licitud bajo la Ley N.º 21.719 (ver [Despliegue][despliegue]).

## Demo

[![Demo completa de Kintumed con narración, subtítulos y datos sintéticos][poster]][video]

Video de 115 s (1080p, con audio narrado y subtítulos) usando la app real y datos 100 % sintéticos
(KIN-024, [#30](https://github.com/sebitabravo/kintumed/issues/30), ES3 y ES4). Recorre la guarda anti-PII en vivo,
el flujo completo P1–P3 (recepción, gestión de cama y despacho atómico en consola), la PWA de la tripulación sin
señal con sincronización idempotente (`POST /api/sync`), el historial inmutable, los 12 indicadores con supresión
RNF-12, la exportación XLSX con SHA-256, las cinco factibilidades y la evidencia medida.

- [Ver o descargar el MP4 (1080p, con audio y subtítulos)][video] · [Subtítulos externos (SRT)][subtitulos] · [Video histórico v3 (80 s)][video-v3]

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

Desde la raíz del repositorio, usa la versión de Node.js de [`.nvmrc`](.nvmrc) y la versión de pnpm
que fija `packageManager` en [`package.json`](package.json). Si usas Corepack, ejecuta `corepack enable pnpm`.

```bash
node --version
node -p "require('./package.json').packageManager"
pnpm --version
docker info
```

El número que sigue a `pnpm@` debe coincidir con la salida de `pnpm --version`. Antes de continuar, comprueba
que Docker esté en ejecución. Los comandos usan Bash. En Windows usa WSL 2 con la integración de Docker Desktop,
en macOS puedes usar Docker Desktop u OrbStack y en Linux, Docker Engine. Supabase CLI viene con el proyecto.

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

### Producción y entornos

Por decisión D-124 se descartó un entorno de staging separado. El despliegue remoto del piloto opera en
<https://kintumed.sbravo.app> (plan Hobby de Vercel y Supabase gestionado, solo datos sintéticos). Los cambios en la
rama candidata deben integrarse vía PR a `develop` y desplegarse aplicando primero `drizzle/` y luego
`supabase/migrations/` (ver [Despliegue][despliegue]).

## Pruebas y verificación

| Comando | Qué hace |
|---|---|
| `pnpm test` | Vitest, proyecto unitario, una pasada sin modo watch |
| `pnpm test:integration` | Integración con Postgres y Realtime locales; aplica migraciones y carga la semilla |
| `pnpm test:e2e` | Playwright contra Supabase local migrado y con semilla; el runner arranca su propio Astro |
| `pnpm lint` | ESLint, incluidas las restricciones de import del dominio |
| `pnpm check` | Verificación de tipos con `astro check` |
| `pnpm build` | Compila el artefacto para Vercel; no despliega |
| `pnpm test:sw-build` | Compila y verifica el Service Worker y el límite de precache (≤ 300 KB gzip) |
| `pnpm test:bundle` | Verifica el presupuesto del JavaScript cliente tras `pnpm build` (≤ 220 KB gzip) |
| `pnpm test:backup` | Prueba unitaria de cifrado `age` y verificación SHA-256 del respaldo |
| `pnpm test:smoke` | Prueba de humo Playwright (salud, login y bandeja) |

- Para integración y E2E, mantén Docker y Supabase activos con `KIN_INCLUDE_REALTIME=1`.
  Usa una base local dedicada a pruebas: se escriben fixtures. El E2E de la bandeja comprueba CP-01/KPI-S3 (≤ 5 s).
- Para E2E, completa los pasos de base del [entorno local](#entorno-local) e instala Chromium con
  `pnpm exec playwright install chromium` (`--with-deps chromium` si faltan librerías del sistema en Linux).
  No necesitas `.env` ni `pnpm dev`: Playwright configura Astro en el puerto `4331`. Para la suite completa,
  prepara la [cuenta sintética CP-05][cuenta-e2e] y exporta `E2E_TRIPULACION_CLAVE` según esa guía.
- El [CI](.github/workflows/ci.yml) corre en cada PR y push a `develop` y `main` (D-140).
  La verificación local no vuelve verdes los checks de GitHub. Los checks exigidos están en D-45.

### Carga de bandeja y detalle (k6)

1. Instala el binario k6 por separado. Prepara un [entorno local](#entorno-local) aislado con solo los 200 casos seed.
2. Entra como operadora sintética activa. Carga `K6_COOKIE` de forma privada según la [guía de rendimiento][k6].
3. Corre `pnpm test:k6`, retira la variable de la shell y conserva solo el resumen sin secretos.

**No ejecutes esta prueba contra producción sin autorización explícita.** Por D-124 no existe staging; el procedimiento
controlado de producción y el escenario de estrés de `/api/sync` (`pnpm test:k6:sync`) están en la [guía de rendimiento][k6].

## Cómo abrir un PR

1. Crea una rama desde `develop`: `feat/<nombre>` o `fix/<nombre>`.
2. Usa Conventional Commits: `feat:`, `fix:`, `docs:`, `chore:`, `test:` o `ci:`.
3. Abre el PR a `develop` con la plantilla. Checks requeridos (D-45): `typecheck`, `lint`, `test`, `build` e
   `integration`.
4. Abre el PR a `main` solo cuando el docente valide la iteración.

## Ramas

```text
main        → rama de producción (protegida, sin push directo; valida el docente)
└── develop → integración (sin staging separado por D-124)
    └── feat/<nombre> / fix/<nombre>
```

## Documentación

- [Guía de incorporación](docs/incorporacion.md), [requisitos con evidencia](docs/requisitos.md) y [estrategia de pruebas del piloto](docs/pruebas-piloto.md).
- [Guía de revisión de código](REVIEW.md), [política de seguridad](SECURITY.md) y [licencias de terceros](THIRD_PARTY_NOTICES.md).
- [Modelo de datos](docs/modelo.md) y [11 diagramas del sistema](docs/diagramas/README.md):
  [componentes](docs/diagramas/componentes.svg), [despliegue](docs/diagramas/despliegue.svg),
  [estados](docs/diagramas/estados.svg), [modelo](docs/diagramas/modelo.svg),
  [flujo de traslado](docs/diagramas/flujo-traslado.svg), BPMN
  ([P1](docs/diagramas/p1-recepcion.svg), [P2](docs/diagramas/p2-despacho-traslado.svg),
  [P3](docs/diagramas/p3-cierre-suspension.svg)) y casos de uso
  ([coordinación](docs/diagramas/casos-uso-coordinacion.svg), [PWA](docs/diagramas/casos-uso-pwa.svg),
  [supervisión](docs/diagramas/casos-uso-supervision.svg)).
- [Configuración de Supabase][supabase], [entornos](docs/configuracion-entornos.md) y [despliegue][despliegue].

## Solución de problemas frecuentes

<details>
<summary><strong><code>pnpm dev</code> responde 500 o el login devuelve 503</strong></summary>

Ejecute `pnpm diagnostico` para verificar Docker, Supabase local y `.env`. Asegúrese de definir `PUBLIC_SUPABASE_URL`, `PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` y `AUDIT_HMAC_KEY` (mínimo 16 caracteres en local; 32 en producción).

</details>

<details>
<summary><strong>La bandeja muestra respaldo de 30 s en lugar de actualización en vivo</strong></summary>

Inicie el stack local con Realtime habilitado: `KIN_INCLUDE_REALTIME=1 pnpm db:start`, y verifique con `pnpm preflight http://127.0.0.1:4321 --realtime`.

</details>

<details>
<summary><strong>Error al aplicar migraciones o tablas faltantes</strong></summary>

Respete siempre el orden único (D-04): primero `DATABASE_URL="$URL" pnpm db:migrate` (Drizzle DDL) y luego `pnpm exec supabase migration up --db-url "$URL"` (RLS, triggers y RPCs).

</details>

<details>
<summary><strong>Verificación completa antes de abrir PR o defender el piloto</strong></summary>

Ejecute `pnpm verify` (espejo local *fail-closed* de CI: typecheck, lint, cobertura, iconos PWA, build + SW, bundle, backup, `shellcheck`, `actionlint` y `gitleaks`). Use `pnpm verify --full` para incluir integración en Postgres real y la suite E2E `@critical`.

</details>

## Licencia

Apache License 2.0: ver [LICENSE](LICENSE) y [NOTICE](NOTICE). La decisión, sus fuentes y su
cierre están en [docs/decisiones.md](docs/decisiones.md) (D-16, KIN-000).

[poster]: docs/media/kin-024-v4-poster.jpg
[video]: docs/media/kin-024-v4-final.mp4
[subtitulos]: docs/media/kin-024-v4.srt
[video-v3]: docs/media/kin-024-v3-final.mp4
[supabase]: docs/configuracion-supabase.md#desarrollo-local-supabase-cli-en-docker
[auth]: docs/configuracion-supabase.md#configuración-de-auth-kin-003
[cuenta-e2e]: docs/configuracion-supabase.md#cuenta-e2e-de-tripulación-local
[despliegue]: docs/despliegue.md
[k6]: docs/rendimiento.md#preparar-el-entorno-local
