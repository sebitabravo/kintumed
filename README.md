# Kintumed

Plataforma de coordinación y trazabilidad de solicitudes de traslado de pacientes para la Unidad de Gestión y Transporte de Pacientes en Red del Hospital Dr. Hernán Henríquez Aravena (HHHA), Temuco, Chile. El hospital se menciona solo como contexto académico.

Proyecto de Título (TIHI84), INACAP Temuco. Equipo: Sebastián Bravo (@sebitabravo) y Luis Huiriqueo.

> **Prototipo académico — sin datos reales.** Este sistema no reemplaza sistemas del hospital, no toma decisiones clínicas y es una demostración académica con datos sintéticos.

## Restricciones del proyecto

- Solo datos sintéticos: no se almacena, muestra ni pide nombre, RUT ni otro dato real de pacientes.
- Sin conexión al hospital (HIS, ficha clínica, red del HHHA) hasta tener autorización escrita (gate G0).
- Sin secretos en el repo: `.env.example` lista solo nombres de variables; los valores viven en la plataforma de despliegue.

## Stack

Astro en modo servidor + islas Preact, Tailwind CSS, PostgreSQL en Supabase, Supabase Realtime, Drizzle ORM + Zod, Supabase Auth (`@supabase/ssr`), PWA con `@vite-pwa/astro` + IndexedDB, Vercel, Vitest, Playwright y k6. TypeScript de extremo a extremo. Las decisiones están en [`docs/adr/`](docs/adr/).

## Entorno local

> TODO (KIN-001): el código aún no existe. Esta sección se completa con el scaffold.

Requisitos previstos: Node.js, pnpm, Docker y Supabase CLI. El scaffold se crea dentro de este repositorio, sin `git init` nuevo.

1. Instalar dependencias.
2. Levantar Supabase local (`supabase start`).
3. Aplicar migraciones y semilla sintética.
4. Iniciar el servidor de desarrollo.

## Pruebas

> TODO (KIN-001): comandos definitivos al crear el scaffold.

- Unitarias: Vitest.
- E2E: Playwright.
- Carga: k6.

## Cómo abrir un PR

1. Crear una rama desde `develop`: `feat/<nombre>` o `fix/<nombre>`.
2. Usar Conventional Commits: `feat:`, `fix:`, `docs:`, `chore:`, `test:`, `ci:`, `migrate:`.
3. Abrir el PR hacia `develop` con la plantilla; el CI (typecheck + tests unitarios + build) debe estar en verde.
4. El PR hacia `main` solo se abre cuando el docente valida la iteración.

## Ramas

```
main        → producción (protegida, sin push directo)
└── develop → integración / preview
    └── feat/<nombre> / fix/<nombre>
```

## Documentación

Ver [`docs/`](docs/): requisitos, decisiones, modelo, configuración de Supabase y de entornos, despliegue y ADRs.
