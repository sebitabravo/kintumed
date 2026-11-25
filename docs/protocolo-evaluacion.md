# KIN-035: protocolo de evaluación y consentimiento informado

**Estado:** para revisión y firma; no aprobado ni ejecutado. G0 no está aprobado. No se convoca al HHHA.
El escenario de respaldo tampoco se ejecuta sin la decisión humana y las firmas aplicables.

## Índice

1. [Objetivo y alcance](#1-objetivo-y-alcance)
2. [Población y reclutamiento](#2-población-y-reclutamiento)
3. [Consentimiento informado](#3-consentimiento-informado)
4. [Guion y tareas](#4-guion-y-tareas)
5. [Instrumentos y cálculo](#5-instrumentos-y-cálculo)
6. [Riesgos y mitigaciones](#6-riesgos-y-mitigaciones)
7. [Archivo, campos pendientes y aprobación](#7-archivo-campos-pendientes-y-aprobación)

## 1. Objetivo y alcance

Evaluar si las personas pueden completar tareas de coordinación y trazabilidad de un traslado simulado en Kintumed.
Medir finalización, errores, tiempos y usabilidad percibida (SUS, Escala de Usabilidad del Sistema). Comparar el tiempo
para reconstruir un mismo traslado sintético en Kintumed y en papel, con el mismo enunciado y criterio de éxito.

Las metas del Informe 2 se toman de [Requisitos: indicadores](requisitos.md#indicadores-kpi):

- **KPI-S5:** SUS ≥ 68 por participante y ≥ 80 % de finalización por tarea. Muestra prevista: 3 a 5 personas.
- **KPI-P2:** mediana por participante ≤ 2 min en Kintumed y reducción ≥ 50 % frente al papel.

Es un prototipo académico no clínico. Ambos escenarios usan solo pacientes, receptores, cuentas y casos sintéticos;
no se usan fichas reales ni el Excel de la unidad. Quedan fuera el HIS, la conexión al hospital, el GPS, la firma
clínica electrónica y las decisiones clínicas. Los resultados son descriptivos: no acreditan uso clínico, impacto
operativo ni tendencias. Los resultados de estudiantes no sustituyen la evaluación con funcionarios.

## 2. Población y reclutamiento

### A. Funcionarios del HHHA, solo con G0 aprobado

Pueden participar funcionarios del Hospital Hernán Henríquez Aravena (HHHA) vinculados con la coordinación, el
despacho, la tripulación o la consulta del historial. La unidad propone los perfiles y solo invita si consta la
[autorización escrita de G0 (#49)](https://github.com/sebitabravo/kintumed/issues/49). Las tareas se asignan según
el perfil; el personal no usa cuentas institucionales ni muestra documentos ni casos reales. La jefatura no recibe
planillas individuales ni información sobre quién rechazó la invitación.

### B. Respaldo con estudiantes de la carrera

Si no llega G0, se usa el plan de respaldo de [#41](https://github.com/sebitabravo/kintumed/issues/41): estudiantes de
la carrera actúan como evaluadores, aplican una revisión heurística y ejecutan escenarios sintéticos completos.
El docente confirma los criterios y el canal de convocatoria. Los estudiantes pueden rotar por las cuentas de prueba
para recorrer el flujo de principio a fin. Se excluye al equipo autor del prototipo como participante. SUS y tiempos
obtenidos aquí solo describen la experiencia de estudiantes, no el desempeño del HHHA. No participar, retirarse o
hacer observaciones críticas no afecta las calificaciones.

En ambos casos se invita de forma voluntaria. La nómina no se publica ni se guarda en el repositorio. Antes de
convocar se registra la decisión de alcance del [RFC-001 (#47)](https://github.com/sebitabravo/kintumed/issues/47),
se aprueba el protocolo con el consentimiento y se completan los campos aplicables de la sección 7. El respaldo no
reemplaza la decisión de alcance ni habilita una evaluación con el HHHA. No se evalúan funciones fuera del alcance
que aprueben los responsables.

## 3. Consentimiento informado

**Hoja para la persona participante.** Entregar antes de empezar, con los campos aplicables de la sección 7 completos.
Dar tiempo para leer y preguntar. Si la persona acepta, firma en papel junto con quien obtiene el consentimiento;
se le entrega una copia. Si no acepta, no se inicia la sesión ni se abre una planilla a su nombre o código.

> Se le invita a participar en una evaluación académica de Kintumed. Se evalúa el prototipo, no su desempeño ni sus
> conocimientos. La sesión está prevista para 55 minutos. Usted realizará tareas con casos ficticios, comparará
> el historial de un traslado en el sistema y en papel, según las tareas asignadas, y podrá responder un cuestionario
> sobre su experiencia. Si participa como estudiante, también revisará la interfaz con criterios de usabilidad.
>
> El equipo registrará mediante un código las tareas, tiempos, errores y respuestas que usted decida aportar. No
> se grabará audio, video ni su imagen, ni se ingresarán datos reales de pacientes. Puede sentir incomodidad al
> realizar una tarea o responder preguntas. Puede omitir respuestas, pedir una pausa o terminar sin explicar por qué.
> Su decisión no afecta su situación académica ni laboral.
>
> El consentimiento firmado se guarda separado de las observaciones, fuera del repositorio y con acceso restringido.
> El contacto para consultas o retiro y los plazos de conservación y anonimización constan en F08 a F10. Hasta la
> fecha indicada en F10 puede solicitar el retiro de sus observaciones. Una vez eliminada la correspondencia y
> anonimizados los resultados, el equipo ya no podrá identificar su aporte para retirarlo. El informe académico
> no incluirá nombres ni detalles que permitan identificar a las personas.
>
> He leído esta información, pude hacer preguntas y acepto participar de forma voluntaria.

**Completar solo en la copia externa.** Adjuntar las condiciones de custodia, contacto y plazos de F08 a F10.
No incorporar al consentimiento ni a la planilla identificadores de pacientes.

| Rol | Nombre | Firma | Fecha |
| --- | --- | --- | --- |
| Persona participante | | | |
| Persona que obtiene el consentimiento | | | |

**Separación y anonimización:** asignar un código sin iniciales ni identificadores laborales o académicos. La tabla
que vincula nombre y código se mantiene bajo custodia restringida, separada de la planilla y de los consentimientos.
Mientras exista esa tabla, las observaciones están seudonimizadas, no son anónimas. Atender los retiros antes del
corte de F10; después eliminar el vínculo y retirar de los resultados las citas, marcas de tiempo o combinaciones
que permitan reidentificar a una persona. Conservar o eliminar el resto conforme a F10. Los consentimientos, nóminas,
planillas y resultados obtenidos de personas no van al repositorio, issues ni PR, ni siquiera como agregados.

## 4. Guion y tareas

Tiempos de planificación para aprobación, no duraciones ya observadas. El consentimiento no está sujeto a un límite:
si hay preguntas pendientes, se amplía ese bloque, se reprograma o no se inicia la sesión. La persona que modera lee
los mismos enunciados, sin indicar los pasos de solución. El observador registra en la planilla de la sección 5.

| Minutos | Paso | Qué registra el observador |
| --- | --- | --- |
| 00–05 | Explicar la sesión y resolver dudas; obtener el consentimiento. | Solo código y confirmación de firma. |
| 05–10 | Explicar roles y reglas; comprobar el entorno y las fichas. | Versión, dispositivo, red y caso. |
| 10–16 | T1: alta, evaluación y gestión de cama del caso sintético. | Folio sintético y estado al terminar. |
| 16–21 | T2: programar y despachar. | Asignación y ficha visible para la tripulación. |
| 21–28 | T3: registrar el recorrido, reconectar, entregar y cerrar. | Hitos, cola, acuse y estado final. |
| 28–34 | T4: ejecutar los caminos rechazados aplicables. | Rechazo esperado, estado y evidencia posterior. |
| 34–44 | T5: reconstruir el traslado; hasta 5 min por soporte. | Orden, exactitud y dos tiempos. |
| 44–47 | Entregar el SUS antes de discutir hallazgos. | Ítems contestados u omitidos, sin sugerir respuestas. |
| 47–52 | Recoger observaciones; en B, consolidar la revisión heurística. | Hallazgos depurados y evidencia. |
| 52–55 | Cerrar, recordar el contacto y explicar el retiro. | Incidencias, tareas no iniciadas y cierre. |

Antes de recibir a participantes, preparar cuentas de prueba por rol, fichas sintéticas, reloj, formularios y copias
impresas. Tomar como referencia el [guion de demo](guion-demo.md) para el recorrido y las rutas, no como evidencia de
esta evaluación. Verificar con red que la ficha asignada se puede abrir en la PWA y que está disponible sin conexión.
Dejar casos preparados para retomar una etapa si falla la anterior; un tramo retomado no equivale a un recorrido
completo. Evitar que una sesión cambie el caso de la siguiente.

**Enunciados y criterios observables:**

- **T1, solicitud y cama:** «Registre la solicitud de la ficha y gestione una respuesta de cama». Éxito: folio
  visible, respuesta aceptada para el destino y estado Programada. Referencias: CU-02, CU-03, CU-05 y CP-03.
- **T2, despacho:** «Fije la fecha de la ficha y asigne el móvil y la tripulación disponibles». Éxito: solicitud
  Despachada y Ficha de Atención de Traslado (FAT) visible para la tripulación asignada. CU-06, CU-07 y CP-05.
- **T3, atención:** «Registre el recorrido, continúe el tramo indicado sin conexión y complete entrega y cierre».
  Registrar Salida y Recepción con red; Transporte y Llegada sin red. Reconectar y verificar el acuse. Completar
  la entrega y los hitos de regreso antes de solicitar el cierre. Éxito: hitos en orden, sincronización confirmada
  sin pérdidas ni duplicados, entrega con receptor sintético y cierre confirmado. CU-17, CU-20 a CU-23 y CP-08.
- **T4, excepciones:** en casos separados, intentar la acción desde un rol ajeno, en estado inválido o con un valor
  fuera de rango, según corresponda. Éxito: la acción se rechaza y no cambia el estado ni crea el registro de negocio
  solicitado; verificar reversión transaccional y auditoría o evento inmutable cuando el caso los requiera. El rechazo
  esperado es un acierto, no un error del participante. Registrar también los controles no aplicables y por qué.
  Referencias de [casos de prueba](requisitos.md#casos-de-prueba-cp): CP-04, CP-06, CP-07, CP-11 y CP-12.
- **T5, reconstrucción:** «Identifique los eventos solicitados, su orden, actor de prueba y resultado, a partir
  del folio indicado». Éxito: coincide con la ficha de cotejo en ambos soportes. Usar el mismo caso sintético y el
  mismo enunciado; alternar el soporte inicial entre participantes y no dar la solución antes del segundo intento.
  El papel se prepara a partir del caso sintético; no representa una medición de la operación real. CU-10 y CP-17.

En A se asignan tareas según el rol. Si otra persona completa un tramo, documentar el relevo y no atribuirlo al
participante observado. En B, además de la revisión heurística, se registra el recorrido completo T1–T3 sobre un
mismo caso y las excepciones aplicables; si un recorrido queda incompleto, registrarlo y reprogramar la ejecución
pendiente después de corregir el impedimento. Una demostración o un simulacro con mock no sustituye esa ejecución.

## 5. Instrumentos y cálculo

### Formulario SUS

Formulario en español basado en los diez ítems de Brooke. Aplicar después de usar el prototipo y antes de comentar
hallazgos. Registrar solo el código del participante y una respuesta por ítem: 1 = totalmente en desacuerdo,
2 = en desacuerdo, 3 = ni de acuerdo ni en desacuerdo, 4 = de acuerdo, 5 = totalmente de acuerdo.

| Ítem | Afirmación | Respuesta (1–5) |
| --- | --- | --- |
| 1 | Creo que me gustaría usar este sistema con frecuencia. | |
| 2 | Encontré el sistema innecesariamente complejo. | |
| 3 | Pensé que el sistema era fácil de usar. | |
| 4 | Creo que necesitaría ayuda de una persona con conocimientos técnicos para usar este sistema. | |
| 5 | Encontré que las distintas funciones del sistema estaban bien integradas. | |
| 6 | Pensé que había demasiadas inconsistencias en el sistema. | |
| 7 | Imagino que la mayoría de las personas aprendería a usar este sistema muy rápidamente. | |
| 8 | Encontré el sistema muy engorroso de usar. | |
| 9 | Me sentí con confianza al usar el sistema. | |
| 10 | Necesité aprender muchas cosas antes de poder usar este sistema. | |

Por persona: sumar `respuesta − 1` en los ítems impares y `5 − respuesta` en los pares. Multiplicar la suma por 2,5
para obtener un puntaje de 0 a 100 (no es un porcentaje). Comparar cada puntaje con 68. Si falta un ítem, no imputar:
marcar SUS incompleto, sin puntaje. Reportar cuántos son válidos e incompletos, por escenario.

### Planilla de tareas, errores y tiempos

Una fila por código, tarea y soporte; T5 tiene una fila para Kintumed y otra para papel. Asociar ambas con el mismo
código y caso. En la cabecera externa anotar escenario A o B, fecha, versión o commit, versión de base de datos,
navegador, dispositivo, entorno, fixture y orden de soportes. Registrar la ruta HTTP o comando exacto cuando aplique,
sin credenciales. Indicar si se usó el prototipo en vivo, un mock o una demostración de respaldo.

| Código / tarea / caso | Soporte / rol | Inicio / fin / segundos | Resultado | Errores / ayudas | Evidencia |
| --- | --- | --- | --- | --- | --- |
| | | | | | |

Anotar «éxito sin ayuda», «completada con ayuda», «fallida», «interrumpida» o «no iniciada». Incluir el criterio
esperado y lo observado. Contar cada acción incorrecta observable una vez, aunque se corrija; si se repite
como otra acción, contarla de nuevo. Anotar el tipo (navegación, dato o secuencia), la corrección y cualquier ayuda.
Registrar por separado un rechazo correcto de T4, caídas de servicio y bloqueos del prototipo. Vincular evidencia
sintética depurada si la hay. No registrar comentarios identificables ni razones personales para retirarse.

- **Tiempo:** iniciar el reloj al dar la señal tras leer el enunciado, con los insumos listos. Detenerlo al entregar
  el resultado, agotarse el bloque o interrumpirse la tarea. Anotar el tiempo observado y el resultado por separado.
- **Finalización por tarea:** éxitos sin ayuda ÷ intentos válidos iniciados × 100. Incluir tareas con ayuda, fallidas
  y vencidas, pero no tareas no iniciadas, retiradas o interrumpidas por causas externas al guion.
  Un defecto del producto que impide terminar cuenta como fallo. Informar todas las exclusiones y los denominadores;
  si no hay intentos válidos, indicar «sin medición». Para T5, informar por soporte.
- **Errores:** sumar las acciones incorrectas y separar por tipo y tarea. Si se informa una media, dividir por los
  intentos válidos iniciados, no solo por los éxitos. Reportar incidencias técnicas y segmentos asistidos aparte.
- **KPI-P2:** usar solo pares correctos, completos, sin ayuda ni interrupciones externas. Por persona, calcular la
  mediana de los segundos de los pares válidos en cada soporte. Comparar Kintumed con 120 s y calcular la reducción
  como `(mediana papel − mediana Kintumed) ÷ mediana papel × 100`. Comparar con 50 %. Si no hay pares válidos o la
  mediana de papel no es positiva, marcar «sin medición». Informar pérdidas y efecto del orden; no combinar A con B.

### Registro heurístico del escenario B

Los estudiantes inspeccionan la interfaz mientras recorren las tareas. Revisan visibilidad del estado, lenguaje y
correspondencia con el flujo, control y libertad, consistencia, prevención de errores, reconocimiento, flexibilidad,
claridad visual, recuperación ante errores y ayuda. Referencia: [heurísticas de Nielsen][nielsen].

[nielsen]: https://www.nngroup.com/articles/ten-usability-heuristics/

| Caso / tarea / pantalla | Heurística | Comportamiento observado | Impacto | Evidencia sintética |
| --- | --- | --- | --- | --- |
| | | | | |

Clasificar el impacto por efecto observado: causa fricción, obliga a rehacer pasos o bloquea la tarea. Consolidar
hallazgos duplicados conservando el criterio y la pantalla. No confundir un hallazgo heurístico con un puntaje SUS.

## 6. Riesgos y mitigaciones

- **Sin conexión:** en T3 cortar solo la red del dispositivo de prueba, con la FAT abierta y verificada. Registrar
  eventos pendientes; al reconectar comprobar acuse y ausencia de duplicados antes de dar el tramo por logrado.
  Si falla la red fuera del tramo previsto o no se recupera, preservar la cola y marcar la interrupción. Usar material
  sintético offline solo como demostración, sin puntuación; restablecer el entorno o reprogramar.
- **Datos reales por error:** usar exclusivamente fichas y cuentas de prueba. No pedir ni copiar historias clínicas,
  planillas institucionales ni credenciales reales. Si aparecen datos reales, detener la captura, excluir el material
  y avisar a la persona responsable de custodia sin reproducirlo. No publicar evidencia sin revisarla antes.
- **Abandono o malestar:** permitir pausa, omisión o retiro inmediato. Cerrar el cronómetro y registrar solo el estado
  necesario. Si se solicita retirar observaciones dentro del plazo informado, eliminarlas junto con su vínculo según
  F10. No imputar respuestas ni sustituir tiempos de tareas no completadas.
- **Sesgo o reidentificación:** separar escenarios y roles, registrar el orden de soportes y no atribuir al HHHA datos
  de estudiantes. Evitar resultados desglosados o citas que identifiquen a una persona en una muestra pequeña.

## 7. Archivo, campos pendientes y aprobación

**Expediente externo restringido (F08):** archivar el protocolo y el modelo de consentimiento aprobados, las
constancias de decisión de alcance y, solo en A, la autorización G0; guardar por separado nómina, consentimientos
firmados y tabla de correspondencia. Conservar como evidencia de G6 las fichas sintéticas de ambos soportes, guion,
checklist previa a la demo, planillas, SUS, revisión heurística de B, incidencias y resumen no identificable.
Guardar el papel bajo llave y los archivos digitales en carpetas con permisos separados. Restringir la nómina,
los consentimientos y la correspondencia a la custodia; habilitar al equipo evaluador solo para sus instrumentos.
Al validar un caso, registrar fecha, versión, ruta o comando, fixture, resultado esperado y obtenido y ubicación
de logs o capturas depurados; distinguir los controles con mock de las sesiones en vivo. Entregar a KIN-036 (#42) el
resumen y la referencia al expediente por el canal aprobado, no los registros de participantes en GitHub.

**Diez campos a completar por terceros antes de convocar** (el campo condicional F02 solo es exigible en A):

| Campo | Dato requerido | Responsable |
| --- | --- | --- |
| F01 | Decisión registrada del RFC-001 (#47) y alcance autorizado para esta evaluación. | Docente y contraparte. |
| F02 | Referencia a la autorización escrita G0 (#49), solo para A; sin ella, A no procede. | HHHA. |
| F03 | Escenario aprobado y versión del protocolo y del consentimiento que se firma. | Docente; unidad en A. |
| F04 | Perfiles, cupos y nómina de personas convocadas, fuera del repositorio. | Unidad en A; docente en B. |
| F05 | Fechas, lugar o modalidad y canal de convocatoria. | Unidad y docente en A; docente en B. |
| F06 | Personas responsables de moderar, observar y obtener el consentimiento. | Docente; con la unidad en A. |
| F07 | Designación de la persona responsable de custodiar y eliminar los registros. | Docente; con la unidad en A. |
| F08 | Ubicación del expediente, secciones separadas y accesos autorizados. | Responsable de custodia. |
| F09 | Contacto institucional para dudas, pausas o solicitudes de retiro. | Docente; con la unidad en A. |
| F10 | Plazos de conservación, corte de retiro y calendario de anonimización y eliminación. | Docente y custodia. |

En F10 consignar el plazo y desde cuándo corre para cada tipo de registro: consentimientos y nómina; tabla de
correspondencia; observaciones y evidencia; resultados anonimizados. Indicar fecha límite para solicitar retiro y
fecha de destrucción del vínculo. Informar estos plazos antes de pedir la firma. La persona responsable de custodia
registra el cierre de acceso y la eliminación según el calendario aprobado.

**Aprobación del protocolo y del consentimiento:** en la copia externa, firmar el escenario y la versión consignados
en F03. La firma docente se exige en A y B; en A se agrega la firma de la unidad del HHHA. Estas firmas no sustituyen
la autorización escrita G0 ni la decisión de alcance de #47. Cada participante firma su consentimiento y quien lo
obtiene deja constancia, como se indica en la sección 3. Ninguna de estas firmas se incorpora al repositorio.

| Aprobación | Nombre y cargo | Firma | Fecha |
| --- | --- | --- | --- |
| Docente (A y B) | | | |
| Representante de la unidad del HHHA (solo A) | | | |
