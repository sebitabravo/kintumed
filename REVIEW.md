# Guía de revisión de código — Kintumed

Criterios obligatorios para cualquier PR dirigido a `develop` o `main`.

## Bloqueantes (P0 — impiden el merge)

1. **Solo datos sintéticos (sin PII real).** Ningún nombre real, RUN/RUT válido ni dato clínico de pacientes en código,
   semillas, pruebas, migraciones o documentación. El paciente se identifica solo por código `PAC-*` (`es_sintetico = true`).
   Excepción acotada: `receptor_nombre` y `receptor_cargo` sintéticos en entrega (D-14).
2. **Autorización doble + MFA AAL2.** Toda ruta protegida restringe por rol en `src/middleware.ts` **y** en políticas
   RLS de PostgreSQL (`rol_actual()` / `usuario_asignado_a_atencion()`). Cuentas con factor verificado o rol `admin`
   requieren `aal2` en ambos niveles.
3. **Bitácora `evento` append-only.** Ningún código ni migración modifica o elimina filas de `public.evento`.
4. **Ruta única de migraciones (D-04).** DDL exclusivamente en `src/db/schema.ts` → `pnpm db:generate` → `drizzle/`;
   RLS, triggers y funciones RPC en `supabase/migrations/`. Nunca editar migraciones ya aplicadas.
5. **Sin fugas de secretos ni archivos de prueba en producción.** Nunca commitear `.env`, planillas (`.xlsx`/`.xls`/`.ods`)
   ni `*.test.ts` sin prefijo `_` dentro de `src/pages/`.
6. **Sin dependencias nuevas sin aprobación escrita** en issue o `docs/decisiones.md` y cumpliendo el cooldown de 3 días
   (`pnpm-workspace.yaml`).

## Calidad y diseño (P1)

- **Dominio desacoplado:** `src/lib/` (salvo `src/lib/supabase/` y `src/lib/auth.ts`) no importa `astro`, `@astrojs/*`
  ni `@supabase/*`.
- **UI según `DESIGN.md`:** solo tokens del sistema (cero hex en línea), contraste AA (≥ 4,5:1 texto, ≥ 3:1 bordes),
  objetivos táctiles ≥ 44×44 px, trato formal («usted») y soporte de `prefers-reduced-motion`.
- **Validación en bordes:** toda entrada HTTP se valida con Zod en el servidor y usa lecturas acotadas (`leerJsonAcotado`
  / `leerFormularioAcotado`).
- **Pruebas y evidencia:** todo fix lleva test de regresión que falla antes del fix; antes de declarar listo debe correr
  `pnpm verify` (y `pnpm test:integration` si hubo cambios en SQL/RLS/auth).
