# Especificación de exportación estadística (KIN-027)

Registro agregado mensual, alineado con la planilla de digitación de la unidad y con la decisión D-33. No incluye filas de ejemplo ni datos de pacientes.

## Estructura del período

- Un libro XLSX contiene una hoja por mes calendario del rango solicitado, en orden cronológico.
- Nombre de cada hoja: `MES AAAA` en español y mayúsculas (p. ej. `NOVIEMBRE 2026`).
- Un mes sin solicitudes en el rango conserva la hoja con solo la fila de encabezados.

## Columnas del encabezado (orden fijo)

1. `FECHA`
2. `HORA RECEPCION SOLICITUD`
3. `CLAVE DE SOLICITUD`
4. `SERVICIO CLÍNICO DE ORIGEN`
5. `DESTINO SOLICITADO (SERVICIO /UNIDAD)`
6. `NRO. FAT`
7. `HORA ACTIVACION  MÓVIL` (dos espacios entre ACTIVACION y MÓVIL, como en la planilla)
8. `HORA QUE SE EJECUTA EL TRASLADO`
9. `Nº DE MOVIL QUE EJECUTA TRASLADO`
10. `TIPO MOVIL`
11. `BASE QUE EJECUTA TRASLADO`
12. `HORA RECEPCION PACIENTE DESTINO`
13. `CANTIDAD`

## Columnas excluidas (planilla A–R)

No se exportan ni aparecen en el encabezado:

- `OPERADOR DE TURNO`
- `NOMBRES`
- `APELLIDOS`
- `RUT`
- `EDAD`
- `OBSERVACIONES`

## Filas de datos

Cada fila es un conteo agregado, no un traslado individual.

| Columna exportada | Contenido |
| --- | --- |
| `CLAVE DE SOLICITUD` | Identificador numérico de clave |
| `DESTINO SOLICITADO (SERVICIO /UNIDAD)` | Nombre del recinto de destino solicitado |
| `TIPO MOVIL` | Nombre del tipo del móvil que ejecutó, si hubo despacho; vacío si no |
| `BASE QUE EJECUTA TRASLADO` | Código de la base del móvil, si hubo despacho; vacío si no |
| `CANTIDAD` | Número de solicitudes del grupo |
| Resto de columnas | Vacías en la exportación agregada |

Agrupación: mes (calendario Chile), clave, tipo de móvil ejecutor, base ejecutora, recinto de destino solicitado.

## CSV

- Mismas columnas que la hoja, con `MES` como primera columna (nombre de la hoja).
- UTF-8 sin BOM, separador coma, fin de línea LF.

## Registro

Cada descarga queda en `exportacion_estadistica` con hash SHA-256 del archivo, rango, formato, cantidad de filas de conteo y hora de generación.