# ADR-05: Autorización doble: RBAC en la aplicación y RLS en la base

**Estado:** Aceptada

## Contexto

Un error de código en la aplicación no debe exponer datos de otros roles.

## Decisión

Autorización doble: RBAC en la aplicación y RLS en la base. La aplicación comprueba el rol para la
ruta; la base conserva las políticas de cada tabla como frontera de acceso a filas. Para `evento`,
la política `evento_select` de `00009` permite lectura a operadora, gestor de cama, jefatura, admin y
auditor; tripulación solo lee sus propios eventos. Auditor mantiene solo lectura en todas las tablas
(D-15). KIN-012 presenta la historia de la solicitud y su
atención para los cinco roles de consola, y la consulta sigue sujeta a RLS. La resolución del actor
respeta `usuario_select`; si RLS oculta su nombre, la interfaz muestra el `actor_id` persistido (D-72).

## Alternativas descartadas

Solo control en la aplicación.

## Consecuencia

Un error de código no expone datos fuera de las filas autorizadas por RLS. Las políticas se prueban
por separado contra Postgres; el filtrado de la vista no otorga ni reduce permisos de base (D-50,
`00009`).
