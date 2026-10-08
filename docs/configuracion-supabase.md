# Configuración de Supabase

Elemento de configuración EC-07. Crear los proyectos es trabajo humano: el repositorio solo documenta los pasos. Son los pasos previstos por la guía de arquitectura (§4 y §6) y todavía no están verificados; KIN-034 los verifica y los deja archivados.

## Crear los proyectos kintumed-prod y kintumed-staging

1. Crear dos proyectos: `kintumed-prod` y `kintumed-staging`.
2. No crear un tercero. El plan Free admite exactamente 2 proyectos activos; los pausados no cuentan.
3. Para una base efímera (pruebas, desarrollo) usar el CLI de Supabase en Docker.

## Región y plan

- Región: `sa-east-1` (São Paulo).
- Plan: Free durante el piloto académico.
- El plan Free no incluye respaldos: el respaldo es un `pg_dump` nocturno desde GitHub Actions (KIN-033).
- Un proyecto Free se pausa tras una semana sin actividad: lo mitiga el monitor de UptimeRobot sobre `/api/health` (KIN-030).

## Configuración de Auth

# TODO (KIN-003)
La guía fija Supabase Auth con `@supabase/ssr` y el rol cargado del JWT, pero no define los ajustes del panel (proveedor, confirmación de correo, duración de sesión). Se decide y se documenta al implementar KIN-003.

## Aplicar migraciones (drizzle/ y luego supabase/migrations/)

Ruta única, en este orden:

1. El esquema DDL se edita en `src/db/schema.ts`.
2. `pnpm db:generate` produce el SQL versionado en `drizzle/`.
3. `pnpm db:migrate` aplica el DDL (con `DATABASE_URL` exportada).
4. RLS, triggers y vistas se escriben a mano en `supabase/migrations/` y se aplican después (`supabase db push`, previsto en KIN-002).

`pnpm db:migrate` debe correr con `DATABASE_URL` apuntando a la conexión directa (puerto 5432, IPv6; IPv4 solo con el
add-on de pago). Si la red es solo IPv4, usa el pooler de Supavisor en modo sesión (también puerto 5432). No uses el
modo transacción (6543) para migraciones. Ese puerto queda para la aplicación en Vercel, con prepared statements
desactivados porque el modo transacción no los admite; esa conexión la introduce KIN-002 en `src/db/index.ts`, con su
propia variable.

Nunca se crea ni se cambia esquema desde el dashboard de Supabase, y no se edita una migración ya aplicada: se agrega otra.

Pendiente: en local, `supabase start` aplica `supabase/migrations/` antes que el DDL de `drizzle/` y las políticas RLS necesitan las tablas. Se resuelve en KIN-002 (aclaración 3 de `docs/decisiones.md`).

## Variables de entorno (solo nombres; los valores van en la plataforma)

Los nombres están en `.env.example` y se explican en `docs/configuracion-entornos.md`. Los valores reales se cargan en Vercel y en el panel de Supabase, nunca en el repositorio. La clave `service_role` no sale del servidor.
