# Manual de usuario de Kintumed

Guía por pantalla para el personal del piloto: para qué sirve cada vista, qué botones presionar y cómo resolver los errores comunes. El sistema trabaja solo con datos sintéticos y no se conecta a sistemas del hospital.

## Índice

- [Iniciar sesión](#iniciar-sesion)
- [Portada](#portada)
- [Bandeja de solicitudes](#bandeja-solicitudes)
- [Nueva solicitud de traslado](#nueva-solicitud)
- [Detalle de solicitud](#detalle-solicitud)
- [Gestión de cama](#gestion-cama)
- [Historial de la solicitud](#historial-solicitud)
- [Indicadores de gestión](#indicadores-gestion)
- [Exportación estadística](#exportacion-estadistica)
- [Administrar usuarios](#administracion-usuarios)
- [Administrar catálogos](#administracion-catalogos)
- [Auditoría de accesos](#administracion-auditoria)
- [Atenciones asignadas](#pwa-atenciones)
- [Hitos de la atención](#pwa-hitos)
- [Control de signos e incidentes](#pwa-signos-incidentes)
- [Entrega y receptor](#pwa-entrega)
- [Cierre de la atención](#pwa-cierre)
- [Conexión y guardado sin internet](#conexion-sin-internet)

<a id="iniciar-sesion"></a>

## Iniciar sesión

Roles: Operadora, Gestor de cama, Tripulación, Jefatura, Administrador, Auditor.

### Para qué sirve

Puerta de entrada a Kintumed. Ingrese con su cuenta institucional para continuar; sin sesión la aplicación lo devuelve a esta pantalla.

### Paso a paso

1. Abra la página de inicio de sesión.
2. Escriba su correo electrónico institucional.
3. Escriba su contraseña. Si lo necesita, presione «Mostrar contraseña» para verificarla.
4. Presione «Iniciar sesión».

### Errores comunes

- **Olvidé mi contraseña**: La aplicación no ofrece recuperación automática de clave. Pida a la persona administradora de su unidad que restablezca su clave. La pantalla lo indica: «Si no puede acceder, contacte al administrador de su unidad».
- **La pantalla muestra «Credenciales inválidas. Verifique su correo electrónico y contraseña.»**: Revise que el correo y la clave estén bien escritos y vuelva a intentarlo.
- **La pantalla indica un bloqueo temporal por intentos fallidos**: Espere los minutos indicados e inténtelo de nuevo. Si el problema persiste, contacte a la persona administradora.
- **La pantalla dice que su cuenta no posee un rol institucional asignado**: Contacte al administrador: su cuenta necesita un rol para poder ingresar.

<a id="portada"></a>

## Portada

Roles: Operadora, Gestor de cama, Tripulación, Jefatura, Administrador, Auditor.

### Para qué sirve

Pantalla inicial de Kintumed: presenta la coordinación y trazabilidad de traslados y lleva al inicio de sesión.

### Paso a paso

1. Abra la dirección de Kintumed en su navegador.
2. Lea la presentación del sistema.
3. Presione la tarjeta «Iniciar sesión» para continuar.

### Errores comunes

- **No veo la tarjeta de inicio de sesión**: Si ya ingresó con su cuenta, la tarjeta no se ofrece. Use el menú para ir a la pantalla de inicio de su rol.
- **La portada muestra un error en vez del contenido**: Verifique su conexión a la red y recargue la página.

<a id="bandeja-solicitudes"></a>

## Bandeja de solicitudes

Roles: Operadora, Gestor de cama, Jefatura, Administrador, Auditor.

### Para qué sirve

Solicitudes visibles para su rol, con datos sintéticos. Permite buscar, filtrar y abrir cada solicitud. Jefatura, administración y auditoría son de solo lectura: pueden consultar y filtrar, no ejecutar acciones.

### Paso a paso

1. Abra «Bandeja» en el menú.
2. Use «Buscar» para filtrar por texto, o los filtros «Estado» y «Clave».
3. Si necesita más filtros, abra las opciones avanzadas: tipo de móvil, propietario, «Recibida desde» y «Recibida hasta».
4. Presione «Filtrar» para aplicar. Para quitarlos, presione «Limpiar filtros».
5. Seleccione una fila para abrir su detalle.

### Errores comunes

- **La pantalla muestra «Revise los filtros»**: Corrija el filtro marcado (por ejemplo, una fecha «hasta» anterior a «desde») y presione «Filtrar» de nuevo.
- **Ve el aviso de solo lectura**: Su rol puede consultar y filtrar, no ejecutar acciones. Si necesita operar, pida el cambio de rol a administración.
- **La lista no carga**: Recargue la página. Si el error persiste, avise a coordinación.

<a id="nueva-solicitud"></a>

## Nueva solicitud de traslado

Roles: Operadora.

### Para qué sirve

Registre la solicitud con el código sintético del paciente y los datos de origen y destino. El registro queda en el historial y no se puede deshacer.

### Paso a paso

1. Abra «Nueva solicitud» en el menú.
2. Escriba el «Código sintético del paciente (ej.: PAC-0001)». Nunca escriba nombre ni RUT.
3. Seleccione la «Clave de traslado», la «Vía de ingreso» y el «Servicio de origen».
4. Si corresponde, escriba la «Sala o cama de origen».
5. Seleccione el «Recinto de destino» y el «Tipo de móvil requerido».
6. Marque los «Requerimientos y condiciones» que apliquen y agregue «Observaciones» si hace falta.
7. Presione «Registrar solicitud».

### Errores comunes

- **El formulario marca un campo en rojo**: Complete el campo indicado (por ejemplo, seleccione una clave) y vuelva a presionar «Registrar solicitud».
- **Ve el aviso «Solo la operadora puede registrar solicitudes»**: Ese rol no registra solicitudes. Pida a la operadora de turno que haga el registro.
- **Ve «No se pudo registrar la solicitud. Intente nuevamente.»**: Revise su conexión y reinténtelo. Si persiste, avise a coordinación.

<a id="detalle-solicitud"></a>

## Detalle de solicitud

Roles: Operadora.

### Para qué sirve

Ficha de una solicitud: su estado actual y las acciones disponibles según el estado (evaluar, fijar la fecha de programación, asignar móvil y tripulación, suspender o reprogramar).

### Paso a paso

1. Abra la solicitud desde la «Bandeja de solicitudes».
2. Revise el estado actual y los datos de la ficha.
3. En «Evaluar la solicitud», elija una acción («Evaluar factibilidad», «Programar traslado» o «Rechazar solicitud»), complete lo que pida (fecha y hora, motivo del rechazo, «Servicio solicitante notificado», observación) y guarde. La acción resuelve la solicitud y no se puede deshacer.
4. Si la solicitud está programada sin fecha, use «Fijar la fecha de programación»: escriba la fecha y presione «Fijar fecha».
5. Si ya tiene fecha, use «Asignar móvil y tripulación»: seleccione el «Móvil disponible», complete la «Tripulación (al menos un Tango y un Charly)» con «Agregar funcionario» si hace falta, y presione «Confirmar despacho». Al confirmar se crea la FAT y la solicitud pasa a despachada.
6. Para pausar el traslado, use «Suspender traslado»: seleccione el motivo, agregue una observación y presione «Suspender traslado». Para crear una nueva solicitud vinculada sin borrar el historial, use «Reprogramar traslado» y presione «Crear solicitud reprogramada».

### Errores comunes

- **Ve «No se pudo cargar la solicitud. Intente nuevamente.»**: Recargue la página. Si la solicitud no existe, verá «No se encontró la solicitud».
- **No aparece la acción que busca**: Cada acción solo aparece en su estado (por ejemplo, asignar móvil exige fecha fijada). Verifique el estado actual de la ficha.
- **La pantalla avisa que la fecha indicada ya pasó**: Puede continuar, pero verifique que sea la fecha correcta antes de guardar.

<a id="gestion-cama"></a>

## Gestión de cama

Roles: Gestor de cama.

### Para qué sirve

Solicitudes derivadas que esperan la confirmación de un cupo en el recinto de destino. Registre cada intento de cupo y su resultado.

### Paso a paso

1. Abra «Gestión de cama» en el menú.
2. Revise la lista de solicitudes en espera (folio, recibida, clave y recinto solicitado).
3. Abra una solicitud para ver su «Detalle de gestión de cama».
4. En «Registrar intento de cupo», seleccione el «Recinto», marque el «Resultado» («Aceptada», «Rechazada» o «Sin respuesta»), complete «Cargo del receptor» o «Servicio, sala y cama en destino» si la pantalla los pide, y presione «Registrar intento».
5. Si no hay cupo, use «Suspender por cupo» y presione «Confirmar suspensión».

### Errores comunes

- **Ve «No se pudo cargar la gestión de camas. Intente nuevamente.»**: Recargue la página y vuelva a intentarlo.
- **La lista está vacía**: Verá «No hay solicitudes en gestión de cama». Aparecerán cuando la operadora derive una solicitud que requiere cama.
- **Ve «Esta pantalla es para la gestión de camas»**: Ese rol no gestiona camas. El registro lo hace la persona gestora de cama.

<a id="historial-solicitud"></a>

## Historial de la solicitud

Roles: Operadora, Gestor de cama, Jefatura, Administrador, Auditor.

### Para qué sirve

Solo lectura. Consulte los eventos registrados y cuándo se recibieron, con su folio, clave y destino solicitado.

### Paso a paso

1. Abra el historial desde la bandeja o el detalle de la solicitud.
2. Revise el resumen: folio, estado actual, recibida, clave y destino solicitado.
3. Recorra la lista de eventos en orden: cada uno muestra qué pasó y cuándo.

### Errores comunes

- **Ve «No se encontró la solicitud»**: Verifique el enlace o vuelva a la bandeja de solicitudes.
- **Ve «No se pudo cargar el historial» con un enlace «Reintentar»**: Presione «Reintentar» o recargue la página para volver a intentarlo.
- **Ve que su cuenta no tiene acceso**: Esta pantalla está disponible para operadora, gestor de cama, jefatura, administración y auditoría. Solicite acceso a la persona administradora del proyecto.

<a id="indicadores-gestion"></a>

## Indicadores de gestión

Roles: Jefatura.

### Para qué sirve

Resumen estadístico de la operación (proceso y despacho) para el período elegido. Cada indicador muestra su estado frente a su meta.

### Paso a paso

1. Abra «Indicadores» en el menú.
2. Seleccione «Desde», «Hasta» y la «Clave de traslado».
3. Presione el botón de consulta para calcular.
4. Lea cada indicador con su estado: «Cumple meta», «Bajo meta», «Sin medición», «Informativo», «Sin línea base» o «Fuente externa».

### Errores comunes

- **El formulario marca un error en las fechas**: Corrija el rango (la fecha «hasta» no puede ser anterior a «desde») y consulte de nuevo.
- **La pantalla indica que el período es demasiado amplio**: Acorte el rango de fechas y vuelva a consultar.
- **Un indicador dice «Sin medición»**: Significa que no hay datos suficientes para ese cálculo en el período. No es un error.

<a id="exportacion-estadistica"></a>

## Exportación estadística

Roles: Jefatura, Administrador, Auditor.

### Para qué sirve

Registro agregado mensual sin identificadores, alineado con la planilla de digitación de la unidad. Solo jefatura genera archivos; los demás roles consultan el registro.

### Paso a paso

1. Abra «Exportación» en el menú.
2. Si es jefatura, complete «Desde» y «Hasta».
3. Elija el «Formato» («CSV agregado» o «XLSX agregado») y envíe el formulario para descargar.
4. Cada descarga queda registrada con su hash SHA-256 en el registro de exportaciones.

### Errores comunes

- **No ve la opción de generar el archivo**: Solo jefatura genera archivos. Administración y auditoría solo consultan el registro.
- **Ve «No fue posible cargar el registro de exportaciones»**: Recargue la página. Si persiste, avise a coordinación.

<a id="administracion-usuarios"></a>

## Administrar usuarios

Roles: Administrador.

### Para qué sirve

Cree cuentas, cambie el rol o el estado de cada cuenta y cierre las sesiones activas.

### Paso a paso

1. Abra «Usuarios» en el menú de administración.
2. Para crear: complete el formulario de «Crear cuenta» (la contraseña inicial debe tener al menos 12 caracteres) y presione «Crear cuenta». Entregue la contraseña inicial por un canal seguro.
3. Para modificar: cambie el rol o el estado de la fila y presione «Guardar cambios».
4. Para cortar accesos: presione «Cerrar sesiones» en la fila de la cuenta.

### Errores comunes

- **Ve «Ese correo ya tiene una cuenta. Use otro correo.»**: La cuenta ya existe: busque la fila y edítela en vez de crearla.
- **Ve que no puede dejar el sistema sin una persona administradora activa**: Mantenga al menos una cuenta administradora activa y no desactive su propia cuenta.
- **Ve «Se cerraron las sesiones de la cuenta»**: Es una confirmación. Tenga en cuenta que un acceso ya abierto puede seguir activo hasta que venza su token.

<a id="administracion-catalogos"></a>

## Administrar catálogos

Roles: Administrador.

### Para qué sirve

Agregue o desactive claves, recintos, móviles, bases y requerimientos.

### Paso a paso

1. Abra «Catálogos» en el menú de administración.
2. Seleccione el catálogo a editar.
3. Para agregar: complete el formulario y presione «Agregar elemento».
4. Para quitar vigencia: cambie la «Situación» del elemento y guarde.

### Errores comunes

- **Ve «Ya existe un elemento con ese código o nombre»**: El elemento ya está cargado: búsquelo en la lista en vez de agregarlo.
- **Ve «La base o el tipo de móvil elegido no existe»**: Seleccione una base y un tipo de móvil vigentes del catálogo.
- **Ve que debe revisar los datos del formulario**: Complete los campos obligatorios y guarde de nuevo.

<a id="administracion-auditoria"></a>

## Auditoría de accesos

Roles: Jefatura, Administrador.

### Para qué sirve

Revise quién accedió, cuándo y con qué resultado. Los registros no incluyen el contenido de los eventos.

### Paso a paso

1. Abra «Auditoría» en el menú.
2. Recorra los «Registros de acceso» (la pantalla indica cuántos registros muestra).
3. Cambie de página para ver registros anteriores.

### Errores comunes

- **Ve que su cuenta no tiene permiso**: Pida a la persona responsable el rol de jefatura o administrador.
- **Ve «No se pudo cargar la auditoría. Recargue la página.»**: Recargue la página y vuelva a intentarlo.

<a id="pwa-atenciones"></a>

## Atenciones asignadas

Roles: Tripulación.

### Para qué sirve

Atenciones asignadas a su equipo de traslado, con su número de FAT, origen, destino, móvil y programación. Es la pantalla de inicio de la tripulación.

### Paso a paso

1. Abra «Inicio» en la PWA para ver «Atenciones asignadas».
2. Revise cada tarjeta: «FAT N.º», «Código sintético», origen, destino, móvil y fecha programada.
3. Presione «Abrir FAT» para ver la «Ficha de atención».

### ¿Qué hacer si se va el internet?

Si se va el internet, la PWA muestra la última copia guardada con el aviso «Sin conexión: mostrando la última copia guardada.». Puede seguir consultando lo ya cargado; los registros nuevos se guardan en el dispositivo y se sincronizan al volver la red.

### Errores comunes

- **Ve «No se pudo cargar la lista de atenciones»**: Presione «Recargar lista». Si no hay conexión, espere a recuperar la red.
- **Ve «No hay atenciones asignadas»**: Las atenciones aparecerán aquí cuando se despache un traslado a su equipo.
- **Ve «Esta pantalla está disponible para la tripulación asignada»**: Ingrese con la cuenta de tripulación asignada al traslado.

<a id="pwa-hitos"></a>

## Hitos de la atención

Roles: Tripulación.

### Para qué sirve

Registre el avance del traslado en orden: Despacho, Salida, Recepción, Transporte, Llegada, Entrega, Regreso, En base y Disponible.

### Paso a paso

1. En la «Ficha de atención», abra la sección «Hitos».
2. Presione el botón del hito que corresponda al momento actual.
3. Confirme el registro: verá «Hito Llegada guardado en este dispositivo: pendiente de sincronizar.» si quedó pendiente de sincronizar, o «Hito Llegada confirmado.» si el servidor ya lo recibió (el nombre cambia según el hito: Despacho, Salida, Recepción, Transporte, Llegada, Entrega, Regreso, En base o Disponible).
4. En «Requerimientos de la solicitud», marque cada elemento con «Marcar»; para quitarlo use «Desmarcar».

### ¿Qué hacer si se va el internet?

Los hitos se guardan en la cola del dispositivo aunque no haya red y se envían solos al volver la conexión. La pantalla indica cuántos eventos siguen pendientes de sincronizar.

### Errores comunes

- **Me equivoqué al marcar la llegada**: La aplicación no permite borrar ni corregir un hito ya registrado: queda en el historial. Avise a coordinación para que registre la novedad por la vía correspondiente.
- **Ve «No se pudo registrar el hito. Recargue la ficha para intentarlo nuevamente.»**: Recargue la ficha y verifique si el hito ya quedó marcado antes de repetirlo.
- **Ve que el servidor no aceptó un hito y pide revisar los eventos en revisión**: Recargue la ficha para ver su estado actual. Si el aviso persiste, avise a coordinación.

<a id="pwa-signos-incidentes"></a>

## Control de signos e incidentes

Roles: Tripulación.

### Para qué sirve

Registre los controles de signos vitales y los incidentes ocurridos en ruta.

### Paso a paso

1. En la ficha, abra la sección «Control de signos».
2. Complete los valores del control y presione «Registrar control».
3. Para un incidente, abra «Incidente en ruta», seleccione el tipo, describa lo ocurrido y presione «Registrar incidente».

### ¿Qué hacer si se va el internet?

Los controles y los incidentes se guardan en la cola del dispositivo aunque no haya red y se envían solos al volver la conexión, con el aviso de pendiente de sincronizar.

### Errores comunes

- **El formulario marca un campo en rojo**: Complete el valor indicado y vuelva a presionar el botón de registro.
- **El registro quedó pendiente de sincronizar**: Es normal sin red: se enviará solo al volver la conexión. Verifique el contador de la cola.

<a id="pwa-entrega"></a>

## Entrega y receptor

Roles: Tripulación.

### Para qué sirve

Declare la entrega del paciente en destino con los datos de quien recibe.

### Paso a paso

1. En la ficha, abra la sección «Entrega y receptor».
2. Seleccione el «Recinto de entrega».
3. Escriba el «Nombre del receptor» y su «Cargo del receptor».
4. Marque «El receptor conforma la entrega». Si no conforma, escriba la «Observación (obligatoria si el receptor no conforma)».
5. Presione «Registrar entrega».

### ¿Qué hacer si se va el internet?

La entrega se guarda en la cola del dispositivo aunque no haya red y se envía sola al volver la conexión, con el aviso de pendiente de sincronizar.

### Errores comunes

- **Ve «La entrega y el receptor ya están registrados»**: La entrega ya quedó guardada: no la registre de nuevo. Verifique el estado en la ficha.
- **La pantalla pide una observación obligatoria**: Si el receptor no conforma, la observación es obligatoria. Escríbala y reintente.

<a id="pwa-cierre"></a>

## Cierre de la atención

Roles: Tripulación.

### Para qué sirve

Cierre la atención cuando todos los registros estén completos.

### Paso a paso

1. En la ficha, abra la sección «Cierre de la atención».
2. Revise el resumen: si dice «Faltan N registros para cerrar la atención», complete lo indicado.
3. Presione «Cerrar atención», revise la confirmación («¿Desea cerrar la atención? El cierre queda registrado y no se puede deshacer») y presione «Confirmar cierre». Para volver atrás, presione «Volver».

### ¿Qué hacer si se va el internet?

El cierre se guarda en la cola del dispositivo aunque no haya red y se envía solo al volver la conexión. No cierre sesión con eventos pendientes.

### Errores comunes

- **El botón de cierre está deshabilitado**: Faltan registros: complete los hitos, controles, entrega o datos que indique el resumen.
- **El cierre no se confirma**: Verifique su conexión y el contador de la cola. Si el error persiste, avise a coordinación.

<a id="conexion-sin-internet"></a>

## Conexión y guardado sin internet

Roles: Tripulación.

### Para qué sirve

Cómo funciona el guardado sin conexión en la PWA y qué significan los indicadores de estado. La consola (bandeja, cama, administración) necesita conexión permanente.

### Paso a paso

1. Si pierde la red, siga trabajando: los registros se guardan en el dispositivo y se envían solos al volver la conexión.
2. Lea el contador de la cola: muestra, por ejemplo, «2 eventos pendientes de sincronizar» o «Sin eventos pendientes de sincronizar.».
3. Interprete los avisos: «Sincronizando eventos pendientes.», «Sin conexión: se reintentará al recuperar la red.», «No se pudieron sincronizar los eventos. Se reintentará automáticamente.» o «La sesión venció. Vuelva a ingresar para sincronizar.».
4. Si hay eventos pendientes, presione «Reintentar ahora» para forzar el envío.
5. Si la ficha no tiene copia vigente, verá la página «Sin conexión» con el texto «Esta ficha no tiene una copia vigente. Conecte el dispositivo a una red e inténtelo nuevamente.» y el botón «Reintentar».
6. Antes de cerrar sesión con pendientes, lea el aviso: «Si este dispositivo tiene registros sin sincronizar, cerrar sesión puede impedir enviarlos. Confirme solo si no tiene registros pendientes.». Con un evento verá «Este dispositivo tiene 1 evento sin sincronizar. Se guardará aquí y se enviará cuando vuelva a ingresar con esta cuenta.».

### ¿Qué hacer si se va el internet?

Esta pantalla resume el modo sin conexión: la PWA funciona con la última copia guardada y muestra «Sin conexión: mostrando la última copia guardada.».

### Errores comunes

- **La cola no avanza aunque hay red**: Presione «Reintentar ahora». Si ve «La sesión venció. Vuelva a ingresar para sincronizar.», vuelva a ingresar.
- **Cerró sesión con eventos pendientes**: Vuelva a ingresar con la misma cuenta en el mismo dispositivo: los eventos siguen guardados y se enviarán.
- **No puede ingresar a la aplicación**: En la pantalla de inicio verá el aviso: «Si no puede acceder, contacte al administrador de su unidad». Pida ayuda a administración.
