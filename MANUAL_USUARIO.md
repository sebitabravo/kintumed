# Manual de usuario de Kintumed

Guía por pantalla para el personal del piloto: para qué sirve cada vista, qué botones presionar, qué debe esperar ver y cómo resolver los problemas frecuentes. El sistema trabaja solo con datos sintéticos y no se conecta a sistemas del hospital.

Los textos entre comillas latinas son los que aparecen tal cual en la pantalla, para que pueda buscarlos. Lo que va entre llaves cambia según el caso (un número, un nombre). Las instrucciones usan el trato de usted: presione, escriba, seleccione.

## Índice

- [Antes de empezar](#antes-de-empezar)
- [Iniciar sesión](#iniciar-sesion)
- [Portada](#portada)
- [Cerrar sesión](#cerrar-sesion)
- [Cambiar contraseña](#cambiar-contrasena)
- [Verificación en dos pasos](#verificacion-dos-pasos)
- [Cierre por inactividad](#cierre-por-inactividad)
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
- [Imprimir registro](#imprimir-registro)
- [Conexión y guardado sin internet](#conexion-sin-internet)
- [Solución de problemas](#solucion-problemas)
- [Límites del piloto y datos](#limites-piloto)
- [Accesibilidad y uso con teclado](#accesibilidad)
- [Glosario](#glosario)

<a id="antes-de-empezar"></a>

## Antes de empezar

Roles: Operadora, Gestor de cama, Tripulación, Jefatura, Administrador, Auditor.

### Para qué sirve

Kintumed coordina y registra solicitudes y atenciones de traslado. El menú superior muestra solo las pantallas que su rol puede usar.

### Paso a paso

1. Ingrese con su cuenta institucional. La sección «Iniciar sesión» explica cada campo.
2. Revise el menú superior. Las opciones cambian según su rol.
3. Presione «Ayuda» para abrir este manual desde cualquier pantalla con sesión iniciada.
4. Si aparece el panel «Primeros pasos», siga sus pasos en orden. Cada paso abre la sección del manual que lo explica.
5. Si el menú no está disponible, abra la dirección /manual para leer esta guía.

### Resultado esperado

Ingresa a la pantalla inicial de su rol y sabe dónde encontrar la ayuda.

### Errores comunes

- **No veo el panel «Primeros pasos»**: El panel aparece solo en la pantalla inicial de su rol. Si lo ocultó en este navegador, presione «Ver primeros pasos» para mostrarlo de nuevo.
- **No veo «Ayuda» en el menú**: El menú se muestra con sesión iniciada. Sin sesión, use la tarjeta «Ayuda / Manual» de la portada.

<a id="iniciar-sesion"></a>

## Iniciar sesión

Roles: Operadora, Gestor de cama, Tripulación, Jefatura, Administrador, Auditor.

### Para qué sirve

Puerta de entrada a Kintumed. Sin sesión iniciada, la aplicación lo devuelve a esta pantalla (dirección /login).

### Paso a paso

1. Abra la página de inicio de sesión: presione «Iniciar sesión» en la portada.
2. Escriba su «Correo electrónico institucional».
3. Escriba su «Contraseña». Para verla, presione el botón con el ícono de ojo, a la derecha del campo.
4. Presione «Iniciar sesión».
5. Si su cuenta tiene verificación en dos pasos, escriba el código de seis dígitos en «Código de verificación» y presione «Verificar código».

### Resultado esperado

Se abre la pantalla inicial de su rol: la consola (operadora, gestor de cama, jefatura o auditor), la administración (administrador) o la PWA de la tripulación (tripulación).

### Errores comunes

- **Olvidé mi contraseña**: Presione «¿Olvidó su contraseña?» en la pantalla de inicio de sesión (dirección /recuperar-clave), escriba su correo electrónico institucional y presione «Solicitar enlace de recuperación». Al abrir el enlace recibido en su correo, presione «Verificar enlace» y defina una nueva clave de acceso. Si no tiene acceso a su casilla o no puede acceder, contacte a la persona administradora de su unidad para que le genere una contraseña temporal.
- **Aparece «Credenciales inválidas. Verifique su correo electrónico y contraseña.»**: Revise que el correo y la contraseña estén bien escritos y vuelva a intentarlo.
- **Aparece «Demasiados intentos fallidos. Su cuenta quedó bloqueada temporalmente; intente en {minutos} minutos.»**: Espere los minutos indicados y vuelva a intentarlo. Si el bloqueo se repite, contacte a la persona administradora.
- **Aparece «Su cuenta no posee un rol institucional asignado. Contacte al administrador.»**: La cuenta no puede ingresar sin rol. Pida a la persona administradora que le asigne uno.
- **Aparece «Su sesión ha expirado. Inicie sesión nuevamente.»**: La sesión venció. Ingrese de nuevo con su cuenta.
- **Aparece «Solicitud rechazada por seguridad. Recargue la página e inténtelo nuevamente.»**: Recargue la página y vuelva a presionar «Iniciar sesión». Si se repite, avise a administración.
- **Aparece «No se pudo registrar el acceso. Intente nuevamente en unos minutos.»**: El servicio de acceso no responde. Espere unos minutos y vuelva a intentarlo.
- **Aparece «Ingrese un correo electrónico y una contraseña válidos.»**: Complete ambos campos con un correo y una contraseña válidos.

<a id="portada"></a>

## Portada

Roles: Operadora, Gestor de cama, Tripulación, Jefatura, Administrador, Auditor.

### Para qué sirve

Pantalla pública de Kintumed, en la dirección principal del sistema. Presenta la coordinación y trazabilidad de traslados y ofrece dos tarjetas de acceso.

### Paso a paso

1. Abra la dirección de Kintumed que le entregó su unidad.
2. Lea la presentación del sistema.
3. Presione «Iniciar sesión» para entrar, o «Ayuda / Manual» para leer esta guía.

### Resultado esperado

Se abre la página de inicio de sesión o este manual, según la tarjeta elegida.

### Errores comunes

- **No veo la tarjeta «Iniciar sesión»**: La tarjeta solo aparece sin sesión iniciada. Si ya ingresó, use el menú para ir a la pantalla de su rol.

<a id="cerrar-sesion"></a>

## Cerrar sesión

Roles: Operadora, Gestor de cama, Tripulación, Jefatura, Administrador, Auditor.

### Para qué sirve

Termina su sesión en este dispositivo. Si el dispositivo tiene registros sin sincronizar, lea el aviso antes de confirmar.

### Paso a paso

1. Presione «Cerrar sesión» en el menú.
2. Lea el aviso: «Si este dispositivo tiene registros sin sincronizar, cerrar sesión puede impedir enviarlos. Confirme solo si no tiene registros pendientes.»
3. Para salir, presione «Cerrar sesión» en la pantalla de confirmación. Para seguir, presione «Cancelar».

### Resultado esperado

La sesión termina y la aplicación muestra la pantalla de inicio de sesión.

### Errores comunes

- **Cerré sesión con registros pendientes**: Vuelva a ingresar con la misma cuenta en el mismo dispositivo. El registro sigue guardado: «Este dispositivo tiene 1 evento sin sincronizar.» y se enviará al volver a ingresar.

<a id="cambiar-contrasena"></a>

## Cambiar contraseña

Roles: Operadora, Gestor de cama, Tripulación, Jefatura, Administrador, Auditor.

### Para qué sirve

Cambie la contraseña de su cuenta desde «Mi cuenta». Si la contraseña es temporal, la aplicación lo lleva a esta pantalla y no permite abrir otras hasta que la cambie.

### Paso a paso

1. Presione «Mi cuenta» en el menú y luego «Cambiar contraseña».
2. Escriba su «Contraseña actual».
3. Escriba la «Contraseña nueva (mínimo {minimo} caracteres)» y repítala en «Repita la contraseña nueva».
4. Presione «Guardar nueva contraseña».

### Resultado esperado

Tras guardar, la aplicación lo lleva a «Iniciar sesión». Ingrese con la contraseña nueva.

### Errores comunes

- **Aparece «La contraseña actual no coincide. Verifique e inténtelo nuevamente.»**: Escriba la contraseña que usa hoy. Si no la recuerda, contacte a la persona administradora de su unidad.
- **Aparece «La contraseña nueva debe tener al menos 12 caracteres.»**: Elija una contraseña nueva de al menos 12 caracteres.
- **Aparece «La confirmación no coincide con la contraseña nueva.»**: Escriba la misma contraseña nueva en «Contraseña nueva» y en «Repita la contraseña nueva».
- **Aparece «La contraseña nueva debe ser distinta de la actual.»**: Elija otra contraseña, distinta de la actual.
- **Aparece «La contraseña nueva coincide con una anterior. Elija otra.»**: Elija una contraseña que no haya usado antes.

<a id="verificacion-dos-pasos"></a>

## Verificación en dos pasos

Roles: Operadora, Gestor de cama, Tripulación, Jefatura, Administrador, Auditor.

### Para qué sirve

Al iniciar sesión, Kintumed pide un código de seis dígitos de su aplicación autenticadora. Para activarla, abra «Mi cuenta», genere el código QR, escanéelo y confirme con el código que muestra la aplicación. Las cuentas de administración deben tenerla activa para entrar a la administración.

### Paso a paso

1. Presione «Mi cuenta» en el menú y luego «Verificación en dos pasos».
2. En «Agregar una aplicación autenticadora», presione «Generar código QR».
3. Escanee el código QR con su aplicación. Si no puede escanearlo, use el secreto que muestra la pantalla.
4. Escriba en «Código de la aplicación» el código de seis dígitos y presione «Confirmar y activar».
5. Para quitar una verificación, presione «Quitar verificación» en la lista «Verificaciones activas».

### Resultado esperado

Aparece «Verificación en dos pasos activada. Desde ahora se pedirá el código al iniciar sesión.»

### Errores comunes

- **Aparece «El código no es válido o ya venció. Ingrese el código que muestra su aplicación autenticadora.»**: Escriba el código que muestra la aplicación en este momento. Un código vencido ya no sirve.
- **Aparece «Demasiados intentos fallidos; intente en {minutos} minutos.»**: Espere los minutos indicados y vuelva a intentarlo.
- **Aparece «Es la única verificación de esta cuenta de administración. Agregue otra antes de quitarla.»**: Agregue otra verificación con «Generar código QR» y, después, quite esta.
- **Aparece «Verifique su identidad con el código antes de quitar una verificación.»**: Cierre sesión, vuelva a ingresar y escriba el código de su aplicación cuando se lo pida.
- **Aparece «No se pudo generar el código QR. Recargue la página e inténtelo nuevamente.»**: Recargue la página y presione «Generar código QR» otra vez.
- **Perdí el acceso a mi aplicación autenticadora**: Contacte al administrador de su unidad, como indica la pantalla: «Si perdió el acceso a su aplicación, contacte al administrador de su unidad.» Esa pantalla solo permite ingresar un código o cerrar sesión.

<a id="cierre-por-inactividad"></a>

## Cierre por inactividad

Roles: Operadora, Gestor de cama, Jefatura, Administrador, Auditor.

### Para qué sirve

Si la consola no recibe actividad durante 30 minutos, aparece el aviso «Sesión por cerrarse». Tiene 60 segundos: elija «Seguir conectado» para mantener la sesión, o «Cerrar sesión ahora». Si no responde, la sesión se cierra y deberá ingresar nuevamente. El uso de otra pestaña de Kintumed también cuenta como actividad. La tecla Esc equivale a «Seguir conectado». Las pantallas de la PWA no muestran este aviso.

### Paso a paso

1. Si aparece «Sesión por cerrarse», lea el tiempo que indica el aviso.
2. Para seguir trabajando, presione «Seguir conectado».
3. Para salir ahora, presione «Cerrar sesión ahora».

### Resultado esperado

Con «Seguir conectado», el aviso se cierra y la espera de 30 minutos empieza de nuevo. Sin respuesta, la sesión termina.

### Errores comunes

- **Aparece «Sesión por cerrarse» mientras trabaja**: Presione «Seguir conectado». Si la sesión ya se cerró, vuelva a ingresar con su cuenta.
- **Cerré la sesión sin querer con «Cerrar sesión ahora»**: Vuelva a ingresar con su cuenta.

<a id="bandeja-solicitudes"></a>

## Bandeja de solicitudes

Roles: Operadora, Gestor de cama, Jefatura, Administrador, Auditor.

### Para qué sirve

Lista de solicitudes visibles para su rol, con datos sintéticos. Permite buscar y filtrar. Solo la operadora puede abrir el detalle de una solicitud para actuar sobre ella.

### Paso a paso

1. Abra «Bandeja» en el menú.
2. Escriba en «Buscar» un texto, o elija «Estado» o «Clave».
3. Para más filtros, presione «Más filtros»: «Tipo de móvil requerido», «Propietario», «Recibida desde» y «Recibida hasta».
4. Presione «Filtrar». Para quitar los filtros, presione «Limpiar filtros».
5. Si su rol es operadora, seleccione una fila para abrir su detalle.
6. Si una fila muestra «Suspender: incidente impide continuar», la tripulación informó un incidente que impide continuar el traslado. Solo la operadora ve esa acción.
7. Si aparece un aviso arriba de la bandeja con traslados en ruta con un incidente que impide continuar, cada folio lleva a su detalle.
8. Para ver esas filas en la tabla, elija «Todos» en «Propietario».

### Resultado esperado

La lista muestra solo las solicitudes que cumplen los filtros. Sin coincidencias aparece «No hay solicitudes con estos filtros.».

### Errores comunes

- **Veo «Su rol es de solo lectura: puede consultar y filtrar, no ejecutar acciones.»**: Su rol puede consultar y filtrar, no ejecutar acciones. Si necesita operar, pida a la persona administradora que revise su rol.
- **No hay filas para los filtros elegidos**: Aparece «No hay solicitudes con estos filtros. Revise los filtros o límpielos para ver todas las solicitudes de su rol.». Quite algún filtro y presione «Filtrar».

<a id="nueva-solicitud"></a>

## Nueva solicitud de traslado

Roles: Operadora.

### Para qué sirve

Registra una solicitud con el código sintético del paciente y los datos de origen y destino. El registro queda en el historial y no se puede deshacer.

### Paso a paso

1. Abra «Nueva solicitud» en el menú.
2. Escriba el «Código sintético del paciente (ej.: PAC-0001)». Nunca escriba nombre ni RUT.
3. Seleccione la «Clave de traslado», la «Vía de ingreso» y el «Servicio de origen».
4. Si corresponde, escriba la «Sala o cama de origen (opcional)».
5. Seleccione el «Recinto de destino» y el «Tipo de móvil requerido».
6. Marque los «Requerimientos y condiciones (opcional)» que apliquen. Si hace falta, escriba «Observaciones (opcional)».
7. Presione «Registrar solicitud».

### Resultado esperado

Aparece la confirmación del registro con el enlace «Evaluar la solicitud». La solicitud queda en la bandeja.

### Errores comunes

- **El formulario muestra un aviso con los campos que faltan**: Complete el campo indicado (por ejemplo, la «Clave de traslado») y vuelva a presionar «Registrar solicitud».
- **Aparece «El texto parece contener datos personales y no se guardará.»**: El sistema detectó un posible dato personal y no guardó la solicitud. Reemplácelo por un código sintético, por ejemplo PAC-0001. Presione «Cerrar aviso» y vuelva a registrar.
- **Aparece «Solo la operadora puede registrar solicitudes.»**: Ese rol no registra solicitudes. Pida a la operadora de turno que haga el registro.
- **Aparece «No se pudo registrar la solicitud. Intente nuevamente.»**: Revise su conexión y presione «Registrar solicitud» otra vez. Si el error persiste, avise a coordinación.

<a id="detalle-solicitud"></a>

## Detalle de solicitud

Roles: Operadora.

### Para qué sirve

Ficha de una solicitud: su estado actual y las acciones que el estado permite. Cada acción aparece solo cuando corresponde a su estado.

### Paso a paso

1. Abra la solicitud desde la «Bandeja» o desde el enlace «Evaluar la solicitud» del registro.
2. Revise el estado y los datos de la ficha.
3. Si aparece «Un incidente en ruta impide continuar el traslado», lea el tipo de incidente. Si no puede continuar, use «Ir a suspender el traslado» y siga los pasos de «Suspender traslado».
4. En «Evaluar la solicitud», elija una opción de «Acción»: «Evaluar factibilidad», «Programar traslado» o «Rechazar solicitud».
5. Complete lo que pida la opción: «Fecha y hora de la programación», o «Motivo del rechazo» con «Servicio solicitante notificado» y «Observación». Guarde con el botón de envío de esa sección.
6. Si la solicitud está programada sin fecha, use «Fijar la fecha de programación»: escriba la fecha y presione «Fijar fecha».
7. Para asignar móvil, seleccione «Móvil disponible» y complete la «Tripulación (al menos un Tango y un Charly)». Use «Agregar funcionario» si hace falta y presione «Confirmar despacho».
8. Para pausar el traslado, use «Suspender traslado»: seleccione el motivo, agregue una observación y presione «Suspender traslado».
9. Para crear una solicitud nueva vinculada, use «Reprogramar traslado» y presione «Crear solicitud reprogramada».

### Resultado esperado

La ficha muestra el nuevo estado y las acciones que corresponden a ese estado.

### Errores comunes

- **Aparece «No se encontró la solicitud.»**: Verifique el enlace o vuelva a la «Bandeja».
- **Aparece «Esta pantalla es para la operadora de solicitudes.»**: Ese rol no actúa sobre solicitudes. Use la bandeja en modo de consulta.
- **No aparece la acción que busca**: Cada acción solo aparece en el estado que la permite (por ejemplo, «Asignar móvil y tripulación» exige la fecha fijada). Verifique el estado actual de la ficha.
- **Aparece «La fecha indicada ya pasó. Puede continuar, pero verifique que sea la fecha correcta.»**: Puede continuar, pero confirme que la fecha es la correcta antes de guardar.

<a id="gestion-cama"></a>

## Gestión de cama

Roles: Gestor de cama.

### Para qué sirve

Solicitudes en gestión de cama que esperan la confirmación de un cupo en el recinto de destino. Registre cada intento de cupo y su resultado.

### Paso a paso

1. Abra «Gestión de cama» en el menú.
2. Revise la lista de solicitudes en espera.
3. Abra una solicitud para ver su «Detalle de gestión de cama».
4. En «Registrar intento de cupo», seleccione el «Recinto» y marque el «Resultado»: «Aceptada», «Rechazada» o «Sin respuesta».
5. Si la pantalla lo pide, complete «Cargo del receptor» y «Servicio, sala y cama en destino».
6. Presione «Registrar intento».
7. Si no hay cupo, use «Suspender por cupo» y presione «Confirmar suspensión».

### Resultado esperado

El intento queda registrado en el detalle de la solicitud, con su resultado.

### Errores comunes

- **Aparece «No se pudo cargar la gestión de camas. Intente nuevamente.»**: Recargue la página y vuelva a intentarlo.
- **La lista está vacía**: Aparece «No hay solicitudes en gestión de cama.». Las solicitudes aparecen cuando la operadora deriva una que requiere cama.
- **Aparece «Esta pantalla es para la gestión de camas.»**: Ese rol no gestiona camas. El registro lo hace la persona gestora de cama.
- **Aparece «Use solo datos sintéticos en los campos del intento.»**: Reemplace el dato personal por un código sintético y vuelva a registrar el intento.

<a id="historial-solicitud"></a>

## Historial de la solicitud

Roles: Operadora, Gestor de cama, Jefatura, Administrador, Auditor.

### Para qué sirve

Solo lectura. Muestra los eventos registrados de una solicitud, en orden, con cuándo ocurrió cada uno.

### Paso a paso

1. Abra el historial desde la «Bandeja de solicitudes», en el enlace de la fila.
2. Revise los datos generales de la solicitud al inicio de la pantalla.
3. Recorra la «Línea de tiempo»: cada evento indica qué pasó y cuándo.

### Resultado esperado

Ve todos los eventos de la solicitud en orden. No puede modificarlos.

### Errores comunes

- **Aparece «No se encontró la solicitud.»**: Verifique el enlace o vuelva a la «Bandeja».
- **Aparece «No se pudo cargar el historial. Recargue la página para volver a intentarlo.»**: Presione «Reintentar» o recargue la página.
- **Aparece «Esta pantalla está disponible para operadora, gestor de cama, jefatura, administración y auditoría.»**: Su rol no ve el historial. Solicite acceso a la persona administradora del proyecto.

<a id="indicadores-gestion"></a>

## Indicadores de gestión

Roles: Jefatura.

### Para qué sirve

Resumen estadístico de la operación (proceso y despacho) para el período elegido. Cada indicador muestra su estado frente a su meta.

### Paso a paso

1. Abra «Indicadores» en el menú.
2. Seleccione «Desde», «Hasta» y, si lo necesita, la «Clave de traslado».
3. Presione «Aplicar filtros» para calcular.
4. Lea cada indicador junto a su insignia de estado.

### Resultado esperado

Cada indicador aparece con su valor y su insignia: «Cumple meta», «Bajo meta» u otra.

### Errores comunes

- **Aparece «Revise los filtros:»**: Corrija el campo indicado (por ejemplo, la fecha «Hasta» anterior a «Desde») y consulte de nuevo.
- **Aparece «La consulta supera el límite de registros. Reduzca el período o seleccione una clave de traslado.»**: Acorte el rango de fechas o elija una clave de traslado y vuelva a consultar.
- **Un indicador muestra «Sin medición»**: No hay datos suficientes para calcularlo en el período. No es un error de la aplicación.
- **Un indicador muestra «Oculto por privacidad»**: El valor se oculta para proteger la confidencialidad: la celda tiene entre 1 y 4 casos.

<a id="exportacion-estadistica"></a>

## Exportación estadística

Roles: Jefatura, Administrador, Auditor.

### Para qué sirve

Registro agregado mensual, sin identificadores, alineado con la planilla de digitación de la unidad. Solo jefatura genera archivos; los demás roles consultan el registro.

### Paso a paso

1. Abra «Exportación» en el menú.
2. Si es jefatura, en «Generar archivo», complete «Desde» y «Hasta».
3. En «Formato», elija «CSV agregado» o «XLSX agregado».
4. Presione «Descargar exportación».
5. Revise «Registro de exportaciones»: cada descarga queda con su «Código de verificación».

### Resultado esperado

La descarga inicia al confirmar y el archivo queda registrado en «Registro de exportaciones».

### Errores comunes

- **No veo la sección «Generar archivo»**: Solo jefatura genera archivos. Administración y auditoría solo consultan el registro.
- **Aparece «No fue posible cargar el registro de exportaciones.»**: Recargue la página. Si persiste, avise a coordinación.

<a id="administracion-usuarios"></a>

## Administrar usuarios

Roles: Administrador.

### Para qué sirve

Cree cuentas, cambie el rol o el estado de cada cuenta, restablezca contraseñas y cierre sus sesiones activas. Al crear una cuenta, la consola genera una contraseña temporal que se muestra una sola vez. Entréguela por un canal seguro; la persona la cambia en su primer ingreso, en «Cambiar contraseña». Al restablecer una contraseña, la anterior deja de funcionar y las sesiones de la cuenta se cierran; un acceso ya abierto puede seguir activo hasta que venza su token.

### Paso a paso

1. Abra «Usuarios» en el menú.
2. Para crear una cuenta, complete «Correo», «Nombre visible» y «Rol», y presione «Crear cuenta».
3. Lea la «Contraseña temporal» que muestra la pantalla «Cuenta creada». Entréguela por un canal seguro.
4. Para cambiar el rol o el estado, presione «Gestionar cuenta» en la fila, elija «Rol de» o «Estado de» (Activa o Inactiva) y presione «Guardar cambios de» la cuenta.
5. Para restablecer una contraseña olvidada, presione «Gestionar cuenta» en la fila, marque «Confirmo que quiero restablecer la contraseña de {nombre}» y presione «Restablecer contraseña de {nombre}».
6. Para cortar los accesos abiertos, presione «Cerrar sesiones de» la cuenta, dentro de la misma fila.

### Resultado esperado

Aparece «Cuenta creada» con la «Contraseña temporal» de la cuenta, o «Contraseña restablecida» tras un restablecimiento. En los cambios de la fila, el cambio queda guardado.

### Errores comunes

- **Aparece «Ese correo ya tiene una cuenta. Use otro correo.»**: La cuenta ya existe: búsquela en la lista y edítela en vez de crearla.
- **Aparece «No puede dejar el sistema sin un administrador activo.»**: Mantenga al menos una cuenta administradora activa.
- **Aparece «No puede desactivar su propia cuenta.»**: Pida a otra persona administradora que realice ese cambio.
- **Aparece «Revise los datos del formulario.»**: Revise «Correo», «Nombre visible» y «Rol», corrija el dato que falte y presione «Crear cuenta» otra vez.
- **Aparece «No puede restablecer su propia contraseña desde esta pantalla. Pida a otro administrador que lo haga.»**: Pida a otra persona administradora que restablezca la contraseña de su cuenta.
- **Aparece «Se cerraron las sesiones de la cuenta.»**: Es una confirmación. Un acceso ya abierto puede seguir activo hasta que venza su token: la pantalla lo indica.

<a id="administracion-catalogos"></a>

## Administrar catálogos

Roles: Administrador.

### Para qué sirve

Agregue elementos o desactívelos en los catálogos: «Claves de traslado», «Bases», «Recintos», «Móviles» y «Requerimientos».

### Paso a paso

1. Abra «Catálogos» en el menú.
2. Elija el catálogo en la barra de catálogos.
3. Para agregar, complete el formulario de «Agregar en» el catálogo elegido y presione «Agregar elemento».
4. Para quitar un elemento de uso, presione «Desactivar» junto a su código. Para volver a usarlo, presione «Reactivar».

### Resultado esperado

Aparece «Situación del elemento guardada.» y el elemento muestra «Vigente» o «Desactivado».

### Errores comunes

- **Aparece «Ya existe un elemento con ese código o nombre.»**: El elemento ya está cargado: búsquelo en la lista en vez de agregarlo.
- **Aparece «La base o el tipo de móvil elegido no existe.»**: Seleccione una base y un tipo de móvil vigentes del catálogo.
- **Aparece «No se puede agregar un móvil hasta que haya una base vigente.»**: Active una base en el catálogo «Bases» y vuelva a intentarlo.
- **Aparece «Revise los datos del formulario. Los campos marcados como obligatorios no pueden quedar vacíos.»**: Complete los campos obligatorios y presione «Agregar elemento» otra vez.

<a id="administracion-auditoria"></a>

## Auditoría de accesos

Roles: Jefatura, Administrador.

### Para qué sirve

Revise quién accedió, cuándo y con qué resultado. Los registros no incluyen el contenido de los eventos.

### Paso a paso

1. Abra «Auditoría» en el menú.
2. Elija «Usuario», «Resultado», «Desde» o «Hasta», y presione «Aplicar filtros». Para quitarlos, presione «Limpiar filtros». El rango admite como máximo 366 días.
3. Recorra «Registros de acceso». La línea «Mostrando» indica cuántos registros muestra.
4. Use los controles de paginación para ver registros anteriores: los filtros se mantienen.

### Resultado esperado

La tabla muestra los registros que cumplen los filtros, con el conteo indicado.

### Errores comunes

- **Aparece «La fecha final debe ser igual o posterior a la fecha inicial.»**: Corrija la fecha «Hasta» y presione «Aplicar filtros».
- **Aparece «El rango no puede superar {n} días.»**: Acorte el rango de fechas y presione «Aplicar filtros».
- **Aparece «Ningún registro coincide con los filtros.»**: Amplíe el rango de fechas o presione «Limpiar filtros».
- **Aparece «No se pudo cargar la auditoría. Recargue la página.»**: Recargue la página y vuelva a intentarlo.
- **Su rol no tiene acceso a esta pantalla**: El sistema lo lleva a la pantalla inicial de su rol y registra el intento. Pida a la persona responsable el rol que necesite.

<a id="pwa-atenciones"></a>

## Atenciones asignadas

Roles: Tripulación.

### Para qué sirve

Atenciones asignadas a su equipo de traslado. Es la pantalla de inicio de la tripulación: muestra el número de FAT, el código sintético, el estado, el origen, el destino y la programación.

### Paso a paso

1. Abra «Inicio» en el menú para ver «Atenciones asignadas».
2. Revise cada tarjeta: «FAT N.º», «Código sintético», «Estado:» y la programación.
3. Presione «Actualizar lista» para ver los traslados despachados después de abrir la pantalla.
4. Presione «Abrir FAT» para ver la «Ficha de atención».

### Resultado esperado

Se abre la «Ficha de atención» con las secciones «Hitos», «Control de signos», «Entrega y receptor» y «Cierre de la atención».

### ¿Qué hacer si se va el internet?

Si se corta el internet, la PWA muestra la última copia guardada con el aviso «Sin conexión: mostrando la última copia guardada.». Puede consultar lo ya cargado; los registros nuevos se guardan en el dispositivo y se envían al volver la red.

### Errores comunes

- **Aparece «No se pudo cargar la lista de atenciones. Recargue la página para intentarlo nuevamente.»**: Presione «Recargar lista». Si no hay conexión, espere a recuperar la red.
- **Aparece «No hay atenciones asignadas.»**: Las atenciones aparecerán cuando se despache un traslado a su equipo.
- **Aparece «Esta pantalla está disponible para la tripulación asignada.»**: Ingrese con la cuenta de tripulación asignada al traslado.

<a id="pwa-hitos"></a>

## Hitos de la atención

Roles: Tripulación.

### Para qué sirve

Registre el avance del traslado en la sección «Hitos» de la ficha. Los hitos van en orden: Despacho, Salida, Recepción, Transporte, Llegada, Entrega, Regreso, En base y Disponible.

### Paso a paso

1. En la «Ficha de atención», vaya a la sección «Hitos».
2. Presione el hito que corresponde al momento actual.
3. Lea el aviso que confirma el registro, por ejemplo «Hito {nombre} registrado.».
4. En «Requerimientos de la solicitud», presione cada elemento para cambiar su estado: aparece «Marcado» o «Sin marcar».

### Resultado esperado

Aparece «Hito {nombre} registrado.». Si el servidor aún no lo recibió, aparece «Hito {nombre} guardado en este dispositivo: pendiente de sincronizar.».

### ¿Qué hacer si se va el internet?

Los hitos se guardan en el dispositivo aunque no haya red y se envían al volver la conexión. La sección indica cuántos eventos siguen pendientes de sincronizar.

### Errores comunes

- **Me equivoqué al marcar la llegada**: La aplicación no borra ni corrige un hito registrado, y no indica el canal para corregirlo. Avise a coordinación con la hora del registro.
- **Aparece «Registre primero {hito}.»**: Ese hito va después del que falta. Registre primero el hito indicado.
- **Aparece «Este hito ya está registrado.»**: No lo vuelva a registrar. Verifique el estado en la ficha.
- **Aparece «No se pudo registrar el hito. Recargue la ficha para intentarlo nuevamente.»**: Recargue la ficha y verifique si el hito ya quedó marcado antes de repetirlo.
- **Aparece «Traslado suspendido: solo se permite la secuencia de regreso, en base y disponible.»**: Mientras el traslado esté suspendido, solo puede registrar Regreso, En base y Disponible.

<a id="pwa-signos-incidentes"></a>

## Control de signos e incidentes

Roles: Tripulación.

### Para qué sirve

Registre los controles de signos y los incidentes ocurridos en ruta.

### Paso a paso

1. En la ficha, vaya a la sección «Control de signos».
2. Complete los valores del control y presione «Registrar control».
3. Para un incidente, vaya a la sección «Incidente en ruta»: seleccione el «Tipo de incidente», escriba la «Descripción del incidente» y presione «Registrar incidente».
4. Si el incidente impide continuar el traslado, marque «El incidente impide continuar el traslado».

### Resultado esperado

Aparece el aviso «Control registrado en este dispositivo: pendiente de sincronizar.» o el equivalente para el incidente. Si el incidente impide continuar, el aviso dice que la operadora será consultada para suspender el traslado: la suspensión la decide la operadora, no usted.

### ¿Qué hacer si se va el internet?

Los controles y los incidentes se guardan en el dispositivo aunque no haya red y se envían al volver la conexión.

### Errores comunes

- **Aparece «No se pudo guardar el registro en este dispositivo. Intente nuevamente.»**: Vuelva a presionar el botón de registro. Si persiste, avise a coordinación.
- **El control o el incidente quedó pendiente de sincronizar**: Es normal sin red: se enviará solo al volver la conexión. Verifique el contador de la cola.

<a id="pwa-entrega"></a>

## Entrega y receptor

Roles: Tripulación.

### Para qué sirve

Declare la entrega del paciente en destino con los datos de quien recibe.

### Paso a paso

1. En la ficha, vaya a la sección «Entrega y receptor».
2. Seleccione el «Recinto de entrega».
3. Escriba el «Nombre del receptor» y el «Cargo del receptor».
4. Marque «El receptor conforma la entrega». Si no conforma, escriba la «Observación (obligatoria si el receptor no conforma)».
5. Presione «Registrar entrega».

### Resultado esperado

Aparece «Entrega declarada en este dispositivo: pendiente de sincronizar.» o la confirmación del servidor.

### ¿Qué hacer si se va el internet?

La entrega se guarda en el dispositivo aunque no haya red y se envía al volver la conexión.

### Errores comunes

- **Aparece «La entrega y el receptor ya están registrados.»**: La entrega ya quedó guardada: no la registre de nuevo. Verifique el estado en la ficha.
- **Aparece «No se pudo cargar el catálogo de recintos. Recargue la ficha para intentarlo nuevamente.»**: Recargue la ficha y vuelva a intentarlo.
- **Aparece «No se pudo guardar la entrega en este dispositivo. Intente nuevamente.»**: Revise los campos y vuelva a presionar «Registrar entrega».

<a id="pwa-cierre"></a>

## Cierre de la atención

Roles: Tripulación.

### Para qué sirve

Cierre la atención cuando todos los registros estén completos.

### Paso a paso

1. En la ficha, vaya a la sección «Cierre de la atención».
2. Revise el resumen. Si aparece «Faltan {n} registros para cerrar la atención.», complete lo que falta.
3. Presione «Cerrar atención». En la confirmación, lea «¿Desea cerrar la atención? El cierre queda registrado y no se puede deshacer.» y presione «Confirmar cierre». Para volver, presione «Volver».

### Resultado esperado

Aparece «Cierre guardado en este dispositivo: pendiente de sincronizar.» o la confirmación del servidor.

### ¿Qué hacer si se va el internet?

El cierre se guarda en el dispositivo aunque no haya red y se envía al volver la conexión. No cierre sesión con eventos pendientes.

### Errores comunes

- **El botón «Cerrar atención» no está disponible**: Faltan registros: complete los hitos, controles, entrega o datos que indique el resumen.
- **El cierre no se confirma**: Verifique su conexión y el contador de la cola. Si el error persiste, avise a coordinación.

<a id="imprimir-registro"></a>

## Imprimir registro

Roles: Operadora, Gestor de cama, Tripulación, Jefatura, Administrador, Auditor.

### Para qué sirve

En el historial de una solicitud o en la ficha de atención, presione «Imprimir registro». El papel incluye el número de folio o de FAT, la fecha y hora de impresión, y el aviso de piloto con datos sintéticos. No se imprimen el menú, los botones ni los bloques de control de signos e incidentes, entrega y cierre de la atención.

### Paso a paso

1. Abra el historial de la solicitud o la ficha de atención (FAT).
2. Presione «Imprimir registro».
3. En el diálogo de impresión del navegador, elija la impresora y confirme.

### Resultado esperado

Se abre el diálogo de impresión con el encabezado de Kintumed, el folio y la fecha y hora.

### Errores comunes

- **No veo «Imprimir registro»**: El botón aparece solo cuando la solicitud o la ficha cargan por completo. Recargue la página; si sigue sin aparecer, avise a coordinación.
- **Aparece «No se pudo cargar el historial. Recargue la página para volver a intentarlo.»**: Recargue la página. Si vuelve a aparecer, avise a coordinación con el folio de la solicitud.

<a id="conexion-sin-internet"></a>

## Conexión y guardado sin internet

Roles: Tripulación.

### Para qué sirve

Cómo funciona el guardado sin conexión en la PWA y qué significan los avisos de estado. La consola (bandeja, gestión de cama, indicadores, administración) necesita conexión.

### Paso a paso

1. Si pierde la red, siga trabajando. Verá «Sin conexión: se reintentará al recuperar la red.»: los registros se guardan en el dispositivo y se envían solos al volver la conexión.
2. Lea el contador de la cola. Con dos registros pendientes muestra 2 eventos pendientes de sincronizar; sin pendientes, muestra «Todo está guardado y enviado.».
3. Si hay eventos pendientes y hay red, presione «Reintentar ahora» para forzar el envío.
4. Si la ficha no tiene copia vigente, verá «Esta ficha no tiene una copia vigente. Conecte el dispositivo a una red e intente nuevamente.». Presione «Reintentar».

### Resultado esperado

El contador baja a «Todo está guardado y enviado.» cuando el servidor recibe todo.

### ¿Qué hacer si se va el internet?

Esta sección resume el modo sin conexión. La PWA funciona con la última copia guardada y muestra «Sin conexión: mostrando la última copia guardada.».

### Errores comunes

- **Aparece «Sin conexión: se reintentará al recuperar la red.»**: Es normal: los eventos esperan la red y se envían solos.
- **Aparece «No se pudieron sincronizar los eventos. Se reintentará automáticamente.»**: La aplicación lo reintenta sola. Si el aviso no desaparece, presione «Reintentar ahora».
- **Aparece «Sincronizando eventos pendientes.»**: Espere. No cierre la pestaña mientras aparezca este aviso.
- **Antes de cerrar sesión con registros pendientes**: Lea el aviso: «Si este dispositivo tiene registros sin sincronizar, cerrar sesión puede impedir enviarlos. Confirme solo si no tiene registros pendientes.»
- **No puede ingresar a la aplicación**: Pida ayuda a administración. La pantalla de inicio de sesión indica: «Si no puede acceder, contacte al administrador de su unidad.»

<a id="solucion-problemas"></a>

## Solución de problemas

Roles: Operadora, Gestor de cama, Tripulación, Jefatura, Administrador, Auditor.

### Para qué sirve

Situaciones frecuentes, con el aviso que verá y qué hacer. Si el problema sigue, avise a coordinación con la pantalla, la hora y el mensaje exacto.

### Paso a paso

1. Busque el aviso exacto en esta sección: el texto entre comillas aparece tal cual en la pantalla.
2. Siga los pasos indicados para ese aviso.
3. Si el aviso no aparece aquí, recargue la página y vuelva a intentarlo.

### Resultado esperado

Encuentra el aviso y sabe qué hacer, o sabe a quién avisar.

### Errores comunes

- **La consola me envía a «Iniciar sesión»**: Su sesión venció. Ingrese de nuevo con su cuenta.
- **Aparece «La sesión venció sin conexión. Conecte la red y vuelva a ingresar para ver esta ficha.»**: Conecte el dispositivo a una red y presione «Volver a ingresar».
- **Aparece «La sesión venció. Vuelva a ingresar para sincronizar.»**: Presione «Volver a ingresar» con red disponible. Los eventos pendientes siguen guardados en el dispositivo.
- **Aparece «Demasiados intentos fallidos. Su cuenta quedó bloqueada temporalmente; intente en {minutos} minutos.»**: Espere los minutos indicados en el aviso y vuelva a ingresar. Vea «Iniciar sesión».
- **Aparece «El texto parece contener datos personales y no se guardará.»**: El sistema no guardó el registro. Use solo códigos sintéticos (por ejemplo, PAC-0001), presione «Cerrar aviso» y vuelva a registrar.
- **Un evento queda «en revisión» y no se envía**: El servidor no aceptó el evento. Verifique la fecha y la hora del dispositivo: una hora adelantada respecto del servidor es rechazada. Recargue la ficha para ver su estado.
- **Aparece «{n} en revisión» o «Revise los eventos en revisión»**: Si el evento sigue en revisión, puede presionar «Descartar eventos en revisión» y luego «Confirmar descarte». Se elimina del dispositivo y no se puede recuperar: avise a coordinación antes.
- **Aparece «Cierre las otras pestañas de Kintumed y recargue esta página para guardar eventos.»**: Hay otra pestaña de Kintumed abierta. Ciérrela y recargue esta página.
- **Aparece «La cuenta cambió en otra pestaña.»**: Los eventos de la cuenta anterior siguen guardados y no se envían con la cuenta actual. Vuelva a ingresar con la cuenta anterior para enviarlos.
- **Aparece «Esta ficha no tiene una copia vigente.»**: Conecte el dispositivo a una red y presione «Reintentar».
- **Aparece «El estado reconstruido no coincide con el estado actual de la solicitud.»**: Avise a coordinación con el folio de la solicitud. Desde la pantalla no se corrige el historial.
- **Aparece «Su contraseña es temporal. Debe cambiarla antes de continuar.»**: Cambie la contraseña en «Cambiar contraseña». Mientras sea temporal, no se abren otras pantallas.

<a id="limites-piloto"></a>

## Límites del piloto y datos

Roles: Operadora, Gestor de cama, Tripulación, Jefatura, Administrador, Auditor.

### Para qué sirve

Conozca qué datos puede registrar y para qué no debe usar Kintumed durante el piloto.

### Paso a paso

1. Use solo códigos sintéticos para el paciente, por ejemplo «PAC-0001». Nunca escriba nombre ni RUT.
2. No use Kintumed para decidir atenciones clínicas. El piloto no reemplaza los sistemas del hospital.
3. Si el sistema detecta un posible dato personal, no guarda el registro: reemplácelo por un código sintético.

### Resultado esperado

Registra solo datos sintéticos y sabe qué hacer si el sistema detecta un dato personal.

### Errores comunes

- **Ingresé un dato real por error y el sistema lo guardó**: Avise de inmediato a coordinación con la pantalla y la hora. No intente borrarlo: la aplicación no borra registros.
- **¿Puedo usar Kintumed con pacientes reales?**: No. El piloto usa datos sintéticos y no está conectado a los sistemas del hospital.

<a id="accesibilidad"></a>

## Accesibilidad y uso con teclado

Roles: Operadora, Gestor de cama, Tripulación, Jefatura, Administrador, Auditor.

### Para qué sirve

Cómo recorrer este manual y Kintumed con teclado, lector de pantalla o un teléfono.

### Paso a paso

1. En este manual, presione Tab al inicio de la página para ver el enlace «Saltar al contenido del manual».
2. Use Tab para moverse entre botones, enlaces y campos. El elemento activo se marca con un anillo visible.
3. En «Buscar en el manual», escriba una palabra: el manual muestra solo las secciones que la contienen y anuncia cuántas coinciden.
4. Los botones y enlaces se diseñaron con un área táctil mínima de 44 píxeles para tocarlos con facilidad.
5. Si su dispositivo pide reducir el movimiento, la aplicación respeta esa preferencia.

### Resultado esperado

Recorre el manual y la aplicación con teclado y encuentra cada sección por texto.

### Errores comunes

- **No veo el anillo de foco al usar Tab**: Avise a coordinación con el navegador y la pantalla. Es un defecto de la aplicación.

<a id="glosario"></a>

## Glosario

- **Solicitud de traslado**: Pedido de traslado de un paciente desde su servicio de origen a un recinto de destino. Se identifica con su código sintético y su estado.
- **Código sintético**: Identificador ficticio del paciente, con el formato PAC-0001. Nunca es un nombre ni un RUT.
- **Clave de traslado**: Categoría del traslado. Si la clave requiere cama, la solicitud se evalúa antes de programarse.
- **Estados de la solicitud**: Registrada, En gestión de cama, Programada, Despachada, En curso, Entregada, Cerrada, Rechazada y Suspendida. Cada acción aparece solo en el estado que la permite.
- **PWA (aplicación de la tripulación)**: Versión de Kintumed para el teléfono de la tripulación. Se puede instalar y guarda los registros en el dispositivo cuando no hay red.
- **FAT (ficha de atención)**: Ficha operativa de una atención asignada a una tripulación, con su número de FAT.
- **Hito**: Marca del avance de la atención. Son nueve y se registran en orden: Despacho, Salida, Recepción, Transporte, Llegada, Entrega, Regreso, En base y Disponible.
- **Funciones de la tripulación**: Tango (TENS), Charly (conductor) y Otro funcionario. Una tripulación necesita al menos un Tango y un Charly.
- **Móvil y base**: Móvil es el vehículo asignado al traslado. Cada móvil pertenece a una base del catálogo.
- **Evento**: Registro de una acción, como una solicitud, un hito o un control. Los eventos no se editan ni se borran desde la aplicación.
- **Pendiente de sincronizar**: Registro guardado en el dispositivo que todavía no llegó al servidor. Se envía al volver la conexión.
- **En revisión**: Evento que el servidor no aceptó. Aparece en el contador de la cola y solo puede quitarse del dispositivo con «Descartar eventos en revisión».
- **Intento de cupo**: Registro de la respuesta de un recinto a la solicitud de cama: Aceptada, Rechazada o Sin respuesta.
- **Indicadores: Cumple meta, Bajo meta, Sin medición, Sin línea base, Informativo, Fuente externa**: Cumple o Bajo meta comparan el valor con su meta. Sin medición significa que faltan datos. Sin línea base significa que no hay período previo para comparar.
- **Oculto por privacidad**: Valor oculto porque la celda tiene entre 1 y 4 casos, para proteger la confidencialidad.
- **Código de verificación (hash SHA-256)**: Huella digital del archivo exportado. Permite comprobar que el archivo no cambió desde su descarga.
- **Registro de acceso**: Constancia de un ingreso o de un intento denegado, con usuario, fecha y resultado. No incluye el contenido de los eventos.
- **Contraseña temporal**: Clave que la consola genera al crear una cuenta o restablecer una contraseña. Se muestra una sola vez y la persona la cambia en su primer ingreso.
- **Verificación en dos pasos**: Segundo factor: un código de seis dígitos de una aplicación autenticadora que se pide al iniciar sesión.
