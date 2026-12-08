# Planilla de digitación de la unidad y Kintumed

El mapa conserva el orden de las columnas base, sin incluir las columnas extra de algunas hojas ni datos de la unidad.

## Correspondencia de campos

Los campos se nombran como en el [esquema](../src/db/schema.ts). Alta es el formulario de solicitud;
FAT es la ficha de atención que se genera al despachar y que la tripulación completa en la PWA.

| Columna de la planilla | Campo del producto y origen |
| --- | --- |
| `FECHA` | Fecha de `solicitud_traslado.recibida_en` si la unidad se refiere al día de recepción. |
| `OPERADOR DE TURNO` | `solicitud_traslado.operadora_id`: cuenta que registra el alta, no un campo de turno. |
| `HORA RECEPCION SOLICITUD` | Hora de `solicitud_traslado.recibida_en`: el servidor la fija al guardar el alta. |
| `CLAVE DE SOLICITUD` | `solicitud_traslado.clave_id`: «Clave de traslado» en el alta, según el catálogo vigente. |
| `SERVICIO CLÍNICO DE ORIGEN` | `solicitud_traslado.servicio_origen_id`: «Servicio de origen» en alta y FAT. |
| `NOMBRES` | **«no se captura»**: el alta identifica al paciente solo por código sintético. |
| `APELLIDOS` | **«no se captura»**: el alta no registra la identidad del paciente. |
| `RUT` | **«no se captura»**: el alta no admite identificadores reales del paciente. |
| `EDAD` | `paciente.edad`: dato opcional del registro sintético; el alta no admite edades de personas reales. |
| `PREVISIÓN` | No aparece en la planilla. El Informe 2 la incluye en Anexo E; alta opcional y sintética. |
| `DESTINO SOLICITADO (SERVICIO/UNIDAD)` | `solicitud_traslado.destino_solicitado_id`: recinto en alta y FAT. |
| `NRO. FAT` | `atencion_traslado.numero_fat`: se genera al despachar y se muestra en FAT. No es el folio del alta. |
| `HORA ACTIVACION MÓVIL` | `hito_atencion.ocurrido_en` del hito `despacho`, generado al asignar el móvil. |
| `HORA QUE SE EJECUTA EL TRASLADO` | `hito_atencion.ocurrido_en` del hito `salida`, si ejecución significa inicio. |
| `Nº DE MOVIL QUE EJECUTA TRASLADO` | `movil.numero`, por `atencion_traslado.movil_id`: móvil asignado en despacho. |
| `TIPO MOVIL` | `movil.tipo_movil_id`: tipo asignado en despacho y mostrado en FAT, no el tipo requerido en alta. |
| `BASE QUE EJECUTA TRASLADO` | `movil.base_id`: base asociada al móvil asignado, no un dato independiente de FAT. |
| `HORA RECEPCION PACIENTE DESTINO` | `hito_atencion.ocurrido_en` del hito `entrega`, si marca la entrega efectiva. |
| `OBSERVACIONES` | `solicitud_traslado.observaciones`: campo opcional de alta; no admite datos identificatorios. |

El alta registra el destino a nivel de recinto, no el servicio o unidad solicitados. En gestión de cama,
`solicitud_traslado.servicio_sala_cama_destino` corresponde al destino confirmado, no al solicitado.
`recibida_en` marca el alta en el servidor; no registra en forma separada la hora de una llamada previa.

## Datos deliberadamente excluidos

El producto usa el código sintético `paciente.codigo_sintetico` y no captura nombres, apellidos ni RUT. Edad y
previsión son opcionales en el alta y solo admiten valores inventados para casos sintéticos. La planilla contiene la
columna edad, pero su valor no se copia. Previsión proviene del Informe 2, no de una columna de la planilla. No se
ingresan ni cargan filas de la unidad.

## Datos y registros sin columna propia en la planilla base

Referencias al Informe 2 según la [trazabilidad del repositorio](requisitos.md#requisitos-funcionales-rf).

- Cargo del solicitante y días de espera: el alta permite registrar ambos como datos logísticos opcionales
  (Informe 1, Tabla 28, e Informe 2, Tabla 48). El cargo es sintético y se captura sin nombre.
- Requerimientos del traslado (RF-31): el alta los registra en `solicitud_requerimiento` y la FAT los muestra.
- Acompañante: el piloto no tiene un campo para registrarlo; falta cotejar el requisito aplicable en el Informe 2.
- Signos vitales (RF-36): la tripulación registra controles en `control_signos`.
- Incidentes (RF-37): la tripulación registra el tipo y una descripción en `incidente`.
- Entrega con receptor (RF-24): `entrega_paciente` registra recinto, receptor sintético, cargo y conformidad.
- Hitos (RF-33): la FAT registra una secuencia en `hito_atencion`; las horas sueltas no reflejan esa secuencia completa.
- Registro diferido (Informe 2, Tabla 40, RB-01 y RB-04): `solicitud_traslado.registro_diferido` marca que la solicitud
  se digitalizó desde papel durante una contingencia. `recibida_en` guarda la hora de digitalización; no existe una
  columna de hora original en papel y no se debe inferirla ni copiar datos reales de la hoja.

Por eso, la planilla no sirve como espejo del producto, sino como fuente del vocabulario y del orden operativo.

## De la fila a los eventos

La planilla usa una fila por traslado y horas sueltas. El producto registra eventos con actor (`evento.actor_id`),
instante de ocurrencia (`evento.ocurrido_en`) e instante de recepción en servidor (`evento.recibido_en`).

Para interpretar las horas, toma la parte horaria de `hito_atencion.ocurrido_en` de la misma FAT en el horario
local de la unidad, no la hora de sincronización ni la hora programada. Si falta el hito, no se deriva una hora.

- **Activación:** usa `despacho` como referencia cuando activar significa confirmar la asignación del móvil.
- **Ejecución:** usa `salida` si marca el inicio operativo; si se refiere a iniciar el viaje con el paciente,
  corresponde `transporte`. La unidad debe confirmar cuál usa.
- **Recepción en destino:** usa `entrega` si marca la entrega al receptor. Si solo marca la llegada física,
  corresponde `llegada`. El hito `recepcion` es anterior al transporte y no corresponde a la recepción en destino.

## Preguntas para la unidad

- `FECHA`: ¿es la fecha de recepción, de ejecución o la fecha con que se cierra el turno?
- `OPERADOR DE TURNO`: ¿es quien recibe la solicitud o quien la digita si no son la misma persona?
- `HORA RECEPCION SOLICITUD`: ¿se anota cuando llega el aviso o cuando se registra la solicitud?
- `DESTINO SOLICITADO (SERVICIO/UNIDAD)`: ¿se anota el recinto, la unidad pedida o la unidad que confirma el cupo?
- `NRO. FAT`: ¿el número se asigna al despachar o proviene de un formulario ya numerado?
- `HORA ACTIVACION MÓVIL`: ¿marca el aviso a la tripulación o la confirmación del despacho?
- `HORA QUE SE EJECUTA EL TRASLADO`: ¿marca la salida del móvil o el inicio del viaje con el paciente?
- `TIPO MOVIL`: ¿se anota el tipo solicitado o el asignado?
- `BASE QUE EJECUTA TRASLADO`: ¿es la base del móvil asignado o la que coordinó la salida?
- `HORA RECEPCION PACIENTE DESTINO`: ¿marca la llegada al recinto o la entrega efectiva al receptor?
- `OBSERVACIONES`: ¿corresponden al alta, a la ejecución o a ambas etapas?

## Vocabulario de la planilla y catálogos

- **Clave de solicitud:** se observó la anotación `7/1`. No se carga en el catálogo: su id es numérico
  (`smallint`). No se convierte a `7` ni se le asigna un significado.

| Tipo móvil en la planilla | Código del producto |
| --- | --- |
| BÁSICO (también BASICO, BASICA y BSASICO) | `BAS` |
| AVANZADO | `AVA` |
| AVIÓN | `AEM` (modalidad avión ambulancia; sin evidencia de que sea un tipo distinto). |
| AEROTAC | `AEM` (Aeromédico). |

| Vocabulario de suspensión | Motivo del producto |
| --- | --- |
| PACIENTE SIN CUPO | `cupo` |
| SIN CUPO | `cupo` |
| SIN CAMA | `cupo` |
| SE FUE POR OTRO MEDIO | `paciente` |
| SE SUSPENDE | Indica suspensión; no identifica la causa. |

La traducción es documental: el producto no interpreta texto libre ni agrega motivos. El flujo del gestor de cama
sigue usando el motivo `cupo`; para `paciente` corresponde el flujo de suspensión de la operadora.

### Fuentes públicas para los tipos de móvil

- El [Hospital Dr. Hernán Henríquez Aravena (HHHA)](https://www.hhha.cl/) depende del Servicio de Salud
  Araucanía Sur y es el único establecimiento de alta complejidad de la red (HHHA y registro de la
  Superintendencia de Salud).
- Mercado Público: el HHHA licitó «Servicio de Traslado de Pacientes en Ambulancia Básica» (1380-3-LQ20 y
  1380-140-LE24) y en 2026 «Contratación de Servicio de Transporte Aéreo de Pacientes en Avión Ambulancia»
  (1380-216-LR26). Esta última licitación y el Decreto 83 respaldan el mapeo aeromédico.
- La Norma General Técnica N° 17 del MINSAL y el RIS SAMU 2026 distinguen el móvil básico (sin riesgo vital,
  cuidados mínimos) del avanzado (asistencia clínica crítica durante el traslado).
- El Decreto 83 del MINSAL reglamenta el transporte aéreo de personas enfermas o accidentadas. El Decreto 218
  del MINSAL reglamenta los servicios privados de traslado de enfermos.

## Lo que los informes no definen

Las claves 8 y 11, «S.T» y `7/1` no figuran en los informes. CAT sí figura como sigla, pero sin desarrollo.
Hasta que la unidad confirme estos datos (KIN-042), la 8 sigue inactiva y la 11 vigente con descripción provisoria.

- Claves 8 y 11: ¿qué descripción oficial corresponde a cada clave y cuándo se usa? ¿Y para las claves 3 y 5?
- «S.T»: ¿qué significa la sigla y cuándo se anota?
- `7/1`: ¿qué significa en `CLAVE DE SOLICITUD`? ¿Es una clave compuesta, una corrección u otra convención?
- CAT: ¿cuál es el nombre completo del recinto?

## Uso del documento

La planilla es la fuente del vocabulario y del formato de digitación de la unidad; el producto no la procesa
ni la importa automáticamente.
