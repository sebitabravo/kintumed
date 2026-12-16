# Especificación de exportación estadística (KIN-027)

Registro agregado mensual (CU-12, RF-19, RF-26), alineado con la planilla de digitación de la unidad y con la
decisión D-33. Este documento describe solo nombres de columnas, estructura y formato; no incluye filas de ejemplo
ni datos de pacientes (el Excel original nunca entra al repositorio).

## Paridad con la planilla de la unidad

La planilla tiene un libro por año con 12 hojas (`ENERO 2026` … `DICIEMBRE 2026`), columnas A–R, encabezado en
negrita con un color por grupo de columnas, fila 1 congelada y anchos propios por hoja. La exportación conserva
nombres de hoja, encabezados, orden, negrita, colores, fila congelada y anchos aproximados de las columnas no
identificables.

Dos typos de la planilla no se copian (el Informe puede tener typos, el Excel manda en el formato mayoritario):
`JUNIO` escribe `HORA RECEPCIÓN SOLICITUD` con tilde, y en `SEPTIEMBRE` el encabezado de la columna N es el número 17.
Se usa la forma que tienen las otras 11 hojas.

## Estructura del período

- Un libro XLSX contiene una hoja por mes calendario del rango solicitado, en orden cronológico.
- Nombre de cada hoja: `MES AAAA` en español y mayúsculas (p. ej. `NOVIEMBRE 2026`); respeta el máximo de 31
  caracteres de Excel.
- Un mes sin solicitudes en el rango conserva la hoja con solo la fila de encabezados (sin filtro ni total).
- Después de las hojas mensuales va una hoja `RESUMEN` (ver «Mejoras sobre la planilla»). No se rellenan las 12 hojas
  del año: el rango pedido define las hojas, para no entregar meses vacíos que nadie pidió.
- El rango admite hasta 24 meses y solo fechas existentes en el calendario (`2026-02-30` se rechaza con 422).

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
13. `CANTIDAD` (columna agregada; no existe en la planilla)

## Mejoras sobre la planilla

Solo en el XLSX; el CSV conserva las filas de conteo sin totales.

- **Fila `TOTAL`** al final de cada hoja mensual con datos: suma de `CANTIDAD` con fórmula `SUM`, en negrita.
- **Presentación:** bordes finos en cada celda, borde superior grueso en el total y encabezado más alto, para que el
  título completo se lea sobre el filtro.
- **Impresión:** carta horizontal, ajustada a una hoja de ancho, con el encabezado repetido y el pie «Página N de M».
- **Filtros** automáticos en el encabezado de cada hoja mensual con datos (el rango del filtro excluye el total).
- **Hoja `RESUMEN`**: una fila por mes del rango con `MES`, `TOTAL SOLICITUDES` y una columna `CLAVE n` por cada clave
  presente en los datos (orden numérico; meses sin solicitudes en cero), y una fila `TOTAL` con fórmulas `SUM`.

## Columnas excluidas (planilla A–R)

No se exportan ni aparecen en el encabezado:

- `OPERADOR DE TURNO` (B)
- `NOMBRES` (F)
- `APELLIDOS` (G)
- `RUT` (H)
- `EDAD` (I)
- `OBSERVACIONES` (R)

## Filas de datos

Cada fila es un conteo agregado, no un traslado individual.

| Columna exportada | Contenido |
| --- | --- |
| `CLAVE DE SOLICITUD` | Identificador numérico de clave (celda numérica en el XLSX) |
| `DESTINO SOLICITADO (SERVICIO /UNIDAD)` | Nombre del recinto de destino solicitado |
| `TIPO MOVIL` | Nombre del tipo del móvil que ejecutó, si hubo despacho; vacío si no |
| `BASE QUE EJECUTA TRASLADO` | Código de la base del móvil, si hubo despacho; vacío si no |
| `CANTIDAD` | Número de solicitudes del grupo (celda numérica en el XLSX) |
| Resto de columnas | Vacías en la exportación agregada |

Agrupación: mes (calendario `America/Santiago`), clave, tipo de móvil ejecutor, base ejecutora, recinto de destino
solicitado. El período se toma de `solicitud_traslado.recibida_en`, con el mismo criterio de día que la bandeja.
Nunca se consulta `paciente.codigo_sintetico` ni identificadores de persona.

## Formatos

- **XLSX** (obligatorio, D-10): OOXML generado en `src/lib/exportacion/xlsx.ts` sin dependencias (D-110). ZIP con
  deflate crudo, CRC-32 sobre los datos sin comprimir, fecha fija 1980-01-01 y orden fijo de entradas: el mismo
  agregado produce los mismos bytes. Los textos van como cadenas en línea y no se interpretan como fórmulas.
- **CSV**: mismas columnas que la hoja, con `MES` como primera columna (nombre de la hoja). UTF-8 **con BOM**
  (para que Excel lea las tildes), separador coma, fin de línea LF. Las celdas de texto que empiezan con `=`, `+`,
  `-` o `@` se prefijan con `'` (inyección de fórmulas, OWASP).

## Registro, hash y reproducibilidad

Cada descarga queda en `exportacion_estadistica` (append-only; solo la RPC `registrar_exportacion_estadistica`,
exclusiva de jefatura, inserta) con rango, formato, cantidad de filas de conteo, hora de generación y SHA-256 de los
bytes servidos (incluido el BOM en CSV). Misma agregación y mismo serializado producen el mismo hash.

## Plazo de entrega (SLA-03, KPI-P6)

La entrega debe ocurrir en ≤ 1 día hábil desde el cierre del período. Se cuenta de lunes a viernes en zona
`America/Santiago`, desde el día siguiente a `hasta` hasta el día de generación (descuenta los
feriados nacionales de fecha fija, no los de fecha variable; ver `docs/TODO-de-la-IA.md`).
La respuesta de descarga lo informa en `X-Exportacion-Dias-Habiles` y el registro de
`/consola/exportacion` muestra «Cumple» o «Fuera de plazo» por cada descarga.

## HTTP

- `GET /api/exportacion` sin parámetros: lista las últimas exportaciones (JSON). Jefatura, admin y auditor.
- `GET /api/exportacion?desde=&hasta=&formato=csv|xlsx`: descarga y registra. Solo jefatura.
- Respuestas: 401 sin sesión, 403 rol ajeno, 422 dato inválido (fecha inexistente, rango invertido o mayor a 24
  meses, formato desconocido), 500 error interno.
- Cabeceras de descarga: `X-Exportacion-Hash`, `X-Exportacion-Id`, `X-Exportacion-Dias-Habiles`.

## Implementación

- Dominio: `src/lib/exportacion/` · adaptador Supabase (paginado, ordenado por `recibida_en` e `id`):
  `src/lib/supabase/exportacion.ts`.
- Migración: `supabase/migrations/00055_exportacion_estadistica.sql`.
- Pantalla: `/consola/exportacion`.
