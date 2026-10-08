# ADR-04: Historial de eventos inmutable con UUID generado en el cliente

**Estado:** Aceptada

## Contexto

La trazabilidad completa y la sincronización offline exigen registros que no se reescriben y que se identifican sin consultar al servidor.

## Decisión

Historial de eventos inmutable con UUID generado en el cliente.

## Alternativas descartadas

Actualizar registros en su lugar.

## Consecuencia

Trazabilidad completa y sincronización sin conflictos; mayor volumen de filas.
