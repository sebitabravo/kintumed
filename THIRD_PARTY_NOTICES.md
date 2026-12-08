# Avisos de licencias de terceros — Kintumed

Kintumed se distribuye bajo la licencia **Apache-2.0** (ver `LICENSE` y `NOTICE`).
Esta tabla inventaría todas las dependencias directas de ejecución declaradas en `package.json`
para revisión técnica, legal y de TI hospitalaria (gate G0).

| Paquete | Versión | Licencia | Autor / Origen |
| --- | --- | --- | --- |
| `@astrojs/preact` | `6.0.5` | MIT | withastro |
| `@astrojs/vercel` | `11.0.11` | MIT | withastro |
| `@fontsource-variable/source-sans-3` | `5.3.1` | OFL-1.1 | Google Inc. |
| `@supabase/ssr` | `0.12.7` | MIT | Supabase, Inc. |
| `@supabase/supabase-js` | `2.117.3` | MIT | Supabase |
| `@tailwindcss/vite` | `4.3.3` | MIT | https://tailwindcss.com |
| `@vite-pwa/astro` | `1.2.0` | MIT | antfu <anthonyfu117@hotmail.com> |
| `astro` | `7.4.7` | MIT | withastro |
| `drizzle-orm` | `0.45.3` | Apache-2.0 | Drizzle Team |
| `idb` | `8.0.4` | ISC | Jake Archibald |
| `motion` | `14.3.0` | MIT | Matt Perry |
| `preact` | `10.29.8` | MIT | https://preactjs.com |
| `tailwindcss` | `4.3.3` | MIT | https://tailwindcss.com |
| `zod` | `4.6.6` | MIT | Colin McDonnell <zod@colinhacks.com> |

## Tipografía embebida

- **Source Sans 3 Variable** (`@fontsource-variable/source-sans-3`): distribuida bajo
  **SIL Open Font License 1.1** (Google Inc. / Adobe). El texto completo de la licencia
  se reproduce en `DESIGN.md` (sección *Atribución*).

## Regeneración

```bash
pnpm licencias:generar
```
