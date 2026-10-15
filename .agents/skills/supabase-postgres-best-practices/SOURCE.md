# Origen

- Repositorio: https://github.com/supabase/agent-skills (`skills/supabase-postgres-best-practices`)
- Commit: `c9be0e931b7930f7d02126d04774d904c381e7d7` (2-oct-2026), skill versión 1.1.1
- Licencia: MIT, ver `LICENSE` (Copyright (c) 2026 Supabase)
- Copiada sin cambios el 15-oct-2026. Solo contiene markdown.

En Kintumed manda `docs/decisiones.md`: Drizzle es dueño del DDL (D-04), RLS y triggers van a mano en
`supabase/migrations/`, y los largos del diccionario se aplican como CHECK sobre `text` (D-17).
Para actualizar la skill, copiar de nuevo la carpeta desde un commit fijado y cambiar este archivo.
