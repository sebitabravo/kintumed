# Configuración de entornos

Elemento de configuración EC-06. Aquí se explica cada variable de `.env.example`; los valores reales viven solo en Vercel y Supabase, nunca en el repositorio.

## Variables de entorno (plantilla `.env.example`)

Los nombres exactos están en `.env.example`, que lleva solo nombres y valores vacíos. Por tipo de valor:

| Tipo de valor | Quién puede verlo | Regla |
|---|---|---|
| URL pública del proyecto Supabase | Navegador y servidor | Puede llevar el prefijo `PUBLIC_` de Astro. |
| Clave `anon` de Supabase | Navegador y servidor | Pública; la protección real es RLS. |
| Clave `service_role` de Supabase | Solo servidor | Nunca con prefijo `PUBLIC_`; solo se importa desde `src/lib/supabase/admin.ts`. |
| Cadena de conexión a PostgreSQL (`DATABASE_URL`) | Solo servidor y `drizzle-kit` | Hoy la usa solo `drizzle-kit`: debe apuntar a la conexión directa (puerto 5432, IPv6) o, si la red es solo IPv4, al pooler de Supavisor en modo sesión (5432). No carga `.env` solo: exporta la variable antes de `pnpm db:migrate`. La conexión de la aplicación (Supavisor en modo transacción, puerto 6543, sin prepared statements) la introduce KIN-002 en `src/db/index.ts`, con su propia variable. |

Todo lo que no es público se trata como secreto: no se imprime, no se commitea y no lleva prefijo `PUBLIC_`.

## Entornos: local, staging y producción

| Entorno | Código | Base de datos | Dónde viven los valores |
|---|---|---|---|
| Local | Rama de trabajo | Supabase CLI en Docker (previsto en KIN-002) | `.env` local, ignorado por git |
| Staging | `develop` y previews de PR | Proyecto `kintumed-staging` | Variables de Vercel (Preview) |
| Producción | `main` | Proyecto `kintumed-prod` | Variables de Vercel (Production) |

Supabase Free admite exactamente 2 proyectos activos: uno de producción y uno de staging. Para una base efímera se usa el CLI en Docker, no un tercer proyecto en la nube.

## Cómo agregar una variable nueva

1. Agregar su nombre, sin valor, a `.env.example` con un comentario breve.
2. Si es secreta, confirmar que no lleva prefijo `PUBLIC_` y que solo se lee en código de servidor.
3. Explicarla en la tabla de arriba si es de un tipo nuevo.
4. Cargar el valor en Vercel (por entorno) y, si aplica, en Supabase. Nunca en el repositorio.
