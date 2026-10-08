# Modelo de datos

Resumen del modelo para referenciarlo desde los issues. Fuente: Informe 2 y prompt de montaje (§3). El detalle de las 29 tablas no se copia aquí: `src/db/schema.ts` es la única fuente de verdad del esquema y KIN-002 decide cuántas tablas cubre (ver `docs/decisiones.md`).

## Agregados: solicitud_traslado y atencion_traslado

- `solicitud_traslado`: la necesidad. Unos 9 estados, desde Registrada hasta Cerrada, con Suspendida y Rechazada. Las transiciones las decide una sola máquina de estados (`src/lib/estados.ts`).
- `atencion_traslado`: la ejecución (la FAT). Tiene 9 hitos: despacho, salida, recepción, traslado, llegada, entrega, regreso, en_base y disponible.
- Relación 1 a 0-1 entre solicitud y atención. La FAT referencia la solicitud y no copia sus campos (RF-39).
- Una reprogramación crea una solicitud nueva, vinculada por `solicitud_origen_id`. El historial no se borra.

## Historial de eventos (evento)

- Toda acción se registra en la tabla `evento`, que es append-only: un trigger rechaza UPDATE y DELETE (KIN-005).
- El UUID lo genera el dispositivo.
- Dos marcas de tiempo: `ocurrido_en` (dispositivo) y `recibido_en` (servidor).

## Catálogos

Administrables en base de datos, sin cambiar código: claves de traslado 4, 6, 15 y 16, recintos, tipos de móvil (ATS, BAS, AVA), motivos y requerimientos. El significado de las claves 8 y 11 está pendiente (KIN-042) y no se inventa.

## Roles y políticas de acceso (RBAC + RLS)

- Dos defensas de autorización: RBAC en el middleware y RLS en PostgreSQL. Se prueban por separado.
- Roles: Operadora, Gestor de cama, Tripulación, Jefatura y Administrador, más el evaluador académico cuando corresponda.
- La matriz de acceso por tabla está en el Informe 2 (Tabla 20) y se implementa en KIN-004.

## Minimización de datos

El paciente existe solo como código sintético (`es_sintetico = true`). Nombre y RUT no existen en el esquema.

## Mapa del proceso

# TODO (gate G2)
Pendiente de incorporar el mapa del proceso validado con los participantes.
