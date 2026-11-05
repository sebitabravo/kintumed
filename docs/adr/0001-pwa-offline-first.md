# ADR-01: PWA offline-first para la tripulación

**Estado:** Aceptada

## Contexto

La tripulación registra hitos del traslado en ruta, donde la conexión es intermitente.

## Decisión

PWA offline-first para la tripulación. La cola de eventos se guarda en IndexedDB
mediante `idb`; cada evento recibe UUID y hora del dispositivo y se conserva
hasta el acuse del servidor. La cola sobrevive a recargas y reinicios del Service Worker; una actualización real del worker (dos builds) no tiene prueba E2E todavía y queda como deuda.

## Alternativas descartadas

App nativa, React Native, web sin conexión.

## Consecuencia

Un solo código; piloto limitado a Android. La cola persiste en el dispositivo
sin depender de la conexión y no se vacía durante una actualización de la PWA.
