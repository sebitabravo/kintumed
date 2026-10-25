# ADR-05: Autorización doble: RBAC en la aplicación y RLS en la base

**Estado:** Aceptada

## Contexto

Un error de código en la aplicación no debe exponer datos de otros roles.

## Decisión

Autorización doble: RBAC en la aplicación y RLS en la base.

Para `evento`, cada rol activo puede leer sus propias filas. Jefatura, admin y auditor
pueden leer además eventos de otros actores solo cuando están vinculados a una solicitud o atención
que sus políticas `SELECT` les permiten consultar. Esta excepción permite reconstruir historiales
completos y no concede lectura global de agregados ajenos al historial.

## Alternativas descartadas

Solo control en la aplicación.

## Consecuencia

Un error de código no expone datos fuera de las filas autorizadas por RLS. Las políticas se prueban
por separado contra Postgres; `evento` conserva lectura por actor y acceso de auditoría ligado a la
visibilidad de solicitud/atención (D-50, `00035`).
