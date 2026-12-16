# Pruebas de conectividad de la PWA

Verificación del piloto sintético con Chromium, Supabase local y PostgreSQL. Cada guardado local
debe confirmarse al terminar la transacción IndexedDB. «Enviado al servidor» exige un acuse
por UUID. El cierre de sesión o su vencimiento protege la ficha y conserva los pendientes de la cuenta.

| Escenario | Acciones automatizadas | Evidencia esperada |
|---|---|---|
| Túnel y reapertura | Confirmar transporte, cortar la red, tocar cinco veces Llegada, registrar dos controles y entrega, cerrar y reabrir la pestaña, adelantar dos horas su reloj y restablecer la red. | Una llegada en IndexedDB. Después del vencimiento, la ficha se protege. Al reconectar, UUID y hora de llegada coinciden con PostgreSQL y cada registro aparece una vez. |
| Respuesta perdida | Repetir un UUID confirmado y ensayar un reloj que retrocede entre hitos. | Un solo evento para la operación original. Si un hito nuevo es anterior a uno ya registrado desde el dispositivo, se rechaza sin escribir el hito ni su evento. |
| Datos inválidos | Enviar campos vacíos, un texto superior al límite y texto Unicode válido. | Los valores inválidos se rechazan y el texto Unicode válido se conserva. |
| Permisos | Visitar una FAT y consultar su API sin sesión y desde una cuenta de tripulación sin asignación. En integración, intentar guardar un lote para otra FAT. | El visitante llega a la pantalla de acceso. La API exige sesión y una cuenta ajena no puede leer la ficha ni dejar escrituras parciales. |
| Señal aparente | Mantener el navegador en línea y dejar deliberadamente sin respuesta el origen de una FAT que no tiene copia. | El Service Worker presenta el respaldo antes de siete segundos y conserva la ruta solicitada. |

Ejecutar en una base local sintética aislada, con Node y pnpm fijados por el repositorio. Seguir la
[configuración de Supabase local](../configuracion-supabase.md) para iniciar Docker y Supabase con
Realtime, aplicar Drizzle antes de Supabase y cargar la semilla sintética con `pnpm db:seed`. Correr
primero integración y luego E2E, porque los hitos escritos por el navegador son permanentes.

```sh
pnpm exec vitest run --project integration tests/integration/fat-hitos.test.ts tests/integration/fat-rls.test.ts tests/integration/sync-kin023.test.ts tests/integration/sync-http.test.ts
pnpm exec playwright test --project=chromium tests/e2e/sync-kin023.spec.ts tests/e2e/pwa-kin017.spec.ts tests/e2e/pwa-sin-conexion.spec.ts
pnpm test:sw-build
```

Cerrar una pestaña y simular dos horas en Chromium cubre la reapertura con almacenamiento del mismo
dispositivo. El 16-dic-2026 se probó en un Android físico el registro sin red, la recarga y la sincronización
([evidencia](../requisitos.md#prueba-en-android-físico)). Para acreditar la operación en terreno, repetir en un
teléfono Android el cierre forzado de la aplicación, la vuelta de señal real y un turno completo. Medir bytes de
transferencia y tiempo de apertura con red lenta en el entorno autorizado. La política de expiración de la ficha sigue
siendo la del piloto. Su uso clínico requiere autorización institucional y almacenamiento gestionado.
