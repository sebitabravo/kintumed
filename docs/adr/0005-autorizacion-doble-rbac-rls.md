# ADR-05: Autorización doble: RBAC en la aplicación y RLS en la base

**Estado:** Aceptada

## Contexto

Un error de código en la aplicación no debe exponer datos de otros roles.

## Decisión

Autorización doble: RBAC en la aplicación y RLS en la base.

## Alternativas descartadas

Solo control en la aplicación.

## Consecuencia

Un error de código no expone datos; políticas que se prueban por separado.
