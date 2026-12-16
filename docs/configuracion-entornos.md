# Configuración de entornos

Elemento de configuración EC-06. Aquí se explica cada variable de `.env.example`; los valores reales viven solo en Vercel y Supabase, nunca en el repositorio.

## Variables de entorno (plantilla `.env.example`)

Los nombres exactos están en `.env.example`, que lleva solo nombres y valores vacíos. Por tipo de valor:

| Tipo de valor | Quién puede verlo | Regla |
|---|---|---|
| URL pública del proyecto Supabase | Navegador y servidor | Puede llevar el prefijo `PUBLIC_` de Astro. |
| Clave `anon` de Supabase | Navegador y servidor | Pública; la protección real es RLS. |
| Clave `service_role` de Supabase | Solo servidor | Nunca con prefijo `PUBLIC_`; la lee `src/lib/env.ts` y solo la usa `src/lib/supabase/admin.ts`. |
| Cadena de conexión a PostgreSQL (`DATABASE_URL`) | Solo servidor y `drizzle-kit` | Hoy la usa solo `drizzle-kit`: debe apuntar a la conexión directa (puerto 5432, IPv6) o, si la red es solo IPv4, al pooler de Supavisor en modo sesión (5432). No carga `.env` solo: exporta la variable antes de `pnpm db:migrate`. |

`PUBLIC_SITE_URL` es opcional y define el origen de los enlaces de recuperación de contraseña; en Vercel Production vale
`https://kintumed.sbravo.app`. Ese origen debe estar entre las redirecciones permitidas de Supabase Auth.

Todo lo que no es público se trata como secreto: no se imprime, no se commitea y no lleva prefijo `PUBLIC_`.

## Nombres que inyecta Vercel

Los nombres de `.env.example` siguen siendo los del desarrollo local. La integración de Supabase en Vercel
injecta otros; no hace falta duplicar el secreto. El servidor acepta el nombre local y, si falta, el de la
integración. Si el nombre local está definido, ese valor gana: el arranque local no cambia.

| Uso | Nombre local | Respaldo solo de servidor |
|---|---|---|
| URL de Supabase | `PUBLIC_SUPABASE_URL` | `SUPABASE_URL` |
| Clave `anon` | `PUBLIC_SUPABASE_ANON_KEY` | `SUPABASE_ANON_KEY` |
| Clave `service_role` | `SUPABASE_SERVICE_ROLE_KEY` | El mismo nombre |
| Consultas de servidor | `DATABASE_URL` | `POSTGRES_URL` |
| Migraciones | `DATABASE_URL` | `POSTGRES_URL_NON_POOLING` |

Astro solo incluye en el bundle del navegador las variables `PUBLIC_`, en tiempo de build. Las islas no
intentan el respaldo: sin `PUBLIC_SUPABASE_URL` y `PUBLIC_SUPABASE_ANON_KEY` en el build, el cliente no ve
`SUPABASE_URL` ni `SUPABASE_ANON_KEY`.

`pnpm db:migrate` sigue leyendo `DATABASE_URL` en `drizzle.config.ts`; drizzle-kit no usa la resolución de la
app. En un host que solo tenga la integración, hay que exportar `DATABASE_URL` con el valor de
`POSTGRES_URL_NON_POOLING` antes de migrar. La conexión con pooler (`POSTGRES_URL`) no sirve para migrar.

## Entornos vigentes (D-124)

| Entorno | Código | Base de datos | Dónde viven los valores |
|---|---|---|---|
| Local | Rama de trabajo | Supabase CLI en Docker (`pnpm db:start`) | `.env` local, ignorado por git |
| Piloto | `develop` mediante deploy hook | `kintumed-prod` | Vercel Production y Supabase |
| `main` | Sin despliegue del piloto | — | Rama protegida; requiere validación docente |
| Preview | Opcional, no es staging | Sin base dedicada verificada | No usar como entorno de validación |

Por D-124, el único entorno remoto del piloto es producción. No hay proyecto de staging activo. Para
pruebas con base efímera se usa Supabase CLI en Docker. El despliegue vigente está en
[docs/despliegue.md](despliegue.md).

## Cómo agregar una variable nueva

1. Agregar su nombre, sin valor, a `.env.example` con un comentario breve.
2. Si es secreta, confirmar que no lleva prefijo `PUBLIC_` y que solo se lee en código de servidor.
3. Explicarla en la tabla de arriba si es de un tipo nuevo.
4. Cargar el valor en Vercel (por entorno) y, si aplica, en Supabase. Nunca en el repositorio.
