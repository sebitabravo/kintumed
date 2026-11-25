// Contenido canónico del manual de usuario (odd/tasks/manual-usuario.md, T1/S1-S5).
// Única fuente: la página /manual y MANUAL_USUARIO.md se generan desde aquí.
// Solo documenta pantallas, botones, campos y mensajes que existen en el código.
// Idioma: español neutro y formal dirigido al personal («presione», «seleccione»).

import type { UserRole } from "../db/enums.ts";

export interface ErrorComunManual {
  situacion: string;
  salida: string;
}

export interface SeccionManual {
  id: string;
  titulo: string;
  roles: readonly UserRole[];
  parrafo: string;
  pasos: readonly string[];
  offline?: string;
  errores: readonly ErrorComunManual[];
}

export const TITULO_MANUAL = "Manual de usuario de Kintumed";

export const PROPOSITO_MANUAL =
  "Guía por pantalla para el personal del piloto: para qué sirve cada vista, " +
  "qué botones presionar y cómo resolver los errores comunes. " +
  "El sistema trabaja solo con datos sintéticos y no se conecta a sistemas del hospital.";

export const ETIQUETA_ROL_MANUAL: Record<UserRole, string> = {
  operadora: "Operadora",
  gestor_cama: "Gestor de cama",
  tripulacion: "Tripulación",
  jefatura: "Jefatura",
  admin: "Administrador",
  auditor: "Auditor",
};

export const SECCIONES_MANUAL: readonly SeccionManual[] = [
  {
    id: "iniciar-sesion",
    titulo: "Iniciar sesión",
    roles: ["operadora", "gestor_cama", "tripulacion", "jefatura", "admin", "auditor"],
    parrafo:
      "Puerta de entrada a Kintumed. " +
      "Ingrese con su cuenta institucional para continuar; sin sesión la aplicación lo devuelve a esta pantalla.",
    pasos: [
      "Abra la página de inicio de sesión.",
      "Escriba su correo electrónico institucional.",
      "Escriba su contraseña. Si lo necesita, presione «Mostrar contraseña» para verificarla.",
      "Presione «Iniciar sesión».",
    ],
    errores: [
      {
        situacion: "Olvidé mi contraseña",
        salida:
          "La aplicación no ofrece recuperación automática de clave. " +
          "Pida a la persona administradora de su unidad que restablezca su clave. " +
          "La pantalla lo indica: «Si no puede acceder, contacte al administrador de su unidad».",
      },
      {
        situacion: "La pantalla muestra «Credenciales inválidas. Verifique su correo electrónico y contraseña.»",
        salida: "Revise que el correo y la clave estén bien escritos y vuelva a intentarlo.",
      },
      {
        situacion: "La pantalla indica un bloqueo temporal por intentos fallidos",
        salida:
          "Espere los minutos indicados e inténtelo de nuevo. " +
          "Si el problema persiste, contacte a la persona administradora.",
      },
      {
        situacion: "La pantalla dice que su cuenta no posee un rol institucional asignado",
        salida: "Contacte al administrador: su cuenta necesita un rol para poder ingresar.",
      },
    ],
  },
  {
    id: "portada",
    titulo: "Portada",
    roles: ["operadora", "gestor_cama", "tripulacion", "jefatura", "admin", "auditor"],
    parrafo:
      "Pantalla inicial de Kintumed: presenta la coordinación y trazabilidad de traslados " +
      "y lleva al inicio de sesión.",
    pasos: [
      "Abra la dirección de Kintumed en su navegador.",
      "Lea la presentación del sistema.",
      "Presione la tarjeta «Iniciar sesión» para continuar.",
    ],
    errores: [
      {
        situacion: "No veo la tarjeta de inicio de sesión",
        salida:
          "Si ya ingresó con su cuenta, la tarjeta no se ofrece. " +
          "Use el menú para ir a la pantalla de inicio de su rol.",
      },
      {
        situacion: "La portada muestra un error en vez del contenido",
        salida: "Verifique su conexión a la red y recargue la página.",
      },
    ],
  },
  {
    id: "bandeja-solicitudes",
    titulo: "Bandeja de solicitudes",
    roles: ["operadora", "gestor_cama", "jefatura", "admin", "auditor"],
    parrafo:
      "Solicitudes visibles para su rol, con datos sintéticos. " +
      "Permite buscar, filtrar y abrir cada solicitud. " +
      "Jefatura, administración y auditoría son de solo lectura: pueden consultar y filtrar, no ejecutar acciones.",
    pasos: [
      "Abra «Bandeja» en el menú.",
      "Use «Buscar» para filtrar por texto, o los filtros «Estado» y «Clave».",
      "Si necesita más filtros, abra las opciones avanzadas: tipo de móvil, propietario, " +
        "«Recibida desde» y «Recibida hasta».",
      "Presione «Filtrar» para aplicar. Para quitarlos, presione «Limpiar filtros».",
      "Seleccione una fila para abrir su detalle.",
    ],
    errores: [
      {
        situacion: "La pantalla muestra «Revise los filtros»",
        salida:
          "Corrija el filtro marcado (por ejemplo, una fecha «hasta» anterior a «desde») " +
          "y presione «Filtrar» de nuevo.",
      },
      {
        situacion: "Ve el aviso de solo lectura",
        salida:
          "Su rol puede consultar y filtrar, no ejecutar acciones. " +
          "Si necesita operar, pida el cambio de rol a administración.",
      },
      {
        situacion: "La lista no carga",
        salida: "Recargue la página. Si el error persiste, avise a coordinación.",
      },
    ],
  },
  {
    id: "nueva-solicitud",
    titulo: "Nueva solicitud de traslado",
    roles: ["operadora"],
    parrafo:
      "Registre la solicitud con el código sintético del paciente y los datos de origen y destino. " +
      "El registro queda en el historial y no se puede deshacer.",
    pasos: [
      "Abra «Nueva solicitud» en el menú.",
      "Escriba el «Código sintético del paciente (ej.: PAC-0001)». Nunca escriba nombre ni RUT.",
      "Seleccione la «Clave de traslado», la «Vía de ingreso» y el «Servicio de origen».",
      "Si corresponde, escriba la «Sala o cama de origen».",
      "Seleccione el «Recinto de destino» y el «Tipo de móvil requerido».",
      "Marque los «Requerimientos y condiciones» que apliquen y agregue «Observaciones» si hace falta.",
      "Presione «Registrar solicitud».",
    ],
    errores: [
      {
        situacion: "El formulario marca un campo en rojo",
        salida:
          "Complete el campo indicado (por ejemplo, seleccione una clave) " +
          "y vuelva a presionar «Registrar solicitud».",
      },
      {
        situacion: "Ve el aviso «Solo la operadora puede registrar solicitudes»",
        salida: "Ese rol no registra solicitudes. Pida a la operadora de turno que haga el registro.",
      },
      {
        situacion: "Ve «No se pudo registrar la solicitud. Intente nuevamente.»",
        salida: "Revise su conexión y reinténtelo. Si persiste, avise a coordinación.",
      },
    ],
  },
  {
    id: "detalle-solicitud",
    titulo: "Detalle de solicitud",
    roles: ["operadora"],
    parrafo:
      "Ficha de una solicitud: su estado actual y las acciones disponibles según el estado " +
      "(evaluar, fijar la fecha de programación, asignar móvil y tripulación, suspender o reprogramar).",
    pasos: [
      "Abra la solicitud desde la «Bandeja de solicitudes».",
      "Revise el estado actual y los datos de la ficha.",
      "En «Evaluar la solicitud», elija una acción («Evaluar factibilidad», «Programar traslado» " +
        "o «Rechazar solicitud»), complete lo que pida (fecha y hora, motivo del rechazo, " +
        "«Servicio solicitante notificado», observación) y guarde. " +
        "La acción resuelve la solicitud y no se puede deshacer.",
      "Si la solicitud está programada sin fecha, use «Fijar la fecha de programación»: " +
        "escriba la fecha y presione «Fijar fecha».",
      "Si ya tiene fecha, use «Asignar móvil y tripulación»: seleccione el «Móvil disponible», " +
        "complete la «Tripulación (al menos un Tango y un Charly)» con «Agregar funcionario» si hace falta, " +
        "y presione «Confirmar despacho». Al confirmar se crea la FAT y la solicitud pasa a despachada.",
      "Para pausar el traslado, use «Suspender traslado»: seleccione el motivo, agregue una observación " +
        "y presione «Suspender traslado». " +
        "Para crear una nueva solicitud vinculada sin borrar el historial, use «Reprogramar traslado» " +
        "y presione «Crear solicitud reprogramada».",
    ],
    errores: [
      {
        situacion: "Ve «No se pudo cargar la solicitud. Intente nuevamente.»",
        salida:
          "Recargue la página. Si la solicitud no existe, verá «No se encontró la solicitud».",
      },
      {
        situacion: "No aparece la acción que busca",
        salida:
          "Cada acción solo aparece en su estado (por ejemplo, asignar móvil exige fecha fijada). " +
          "Verifique el estado actual de la ficha.",
      },
      {
        situacion: "La pantalla avisa que la fecha indicada ya pasó",
        salida: "Puede continuar, pero verifique que sea la fecha correcta antes de guardar.",
      },
    ],
  },
  {
    id: "gestion-cama",
    titulo: "Gestión de cama",
    roles: ["gestor_cama"],
    parrafo:
      "Solicitudes derivadas que esperan la confirmación de un cupo en el recinto de destino. " +
      "Registre cada intento de cupo y su resultado.",
    pasos: [
      "Abra «Gestión de cama» en el menú.",
      "Revise la lista de solicitudes en espera (folio, recibida, clave y recinto solicitado).",
      "Abra una solicitud para ver su «Detalle de gestión de cama».",
      "En «Registrar intento de cupo», seleccione el «Recinto», marque el «Resultado» " +
        "(«Aceptada», «Rechazada» o «Sin respuesta»), complete «Cargo del receptor» o " +
        "«Servicio, sala y cama en destino» si la pantalla los pide, y presione «Registrar intento».",
      "Si no hay cupo, use «Suspender por cupo» y presione «Confirmar suspensión».",
    ],
    errores: [
      {
        situacion: "Ve «No se pudo cargar la gestión de camas. Intente nuevamente.»",
        salida: "Recargue la página y vuelva a intentarlo.",
      },
      {
        situacion: "La lista está vacía",
        salida:
          "Verá «No hay solicitudes en gestión de cama». " +
          "Aparecerán cuando la operadora derive una solicitud que requiere cama.",
      },
      {
        situacion: "Ve «Esta pantalla es para la gestión de camas»",
        salida: "Ese rol no gestiona camas. El registro lo hace la persona gestora de cama.",
      },
    ],
  },
  {
    id: "historial-solicitud",
    titulo: "Historial de la solicitud",
    roles: ["operadora", "gestor_cama", "jefatura", "admin", "auditor"],
    parrafo:
      "Solo lectura. Consulte los eventos registrados y cuándo se recibieron, " +
      "con su folio, clave y destino solicitado.",
    pasos: [
      "Abra el historial desde la bandeja o el detalle de la solicitud.",
      "Revise el resumen: folio, estado actual, recibida, clave y destino solicitado.",
      "Recorra la lista de eventos en orden: cada uno muestra qué pasó y cuándo.",
    ],
    errores: [
      {
        situacion: "Ve «No se encontró la solicitud»",
        salida: "Verifique el enlace o vuelva a la bandeja de solicitudes.",
      },
      {
        situacion: "Ve «No se pudo cargar el historial» con un enlace «Reintentar»",
        salida: "Presione «Reintentar» o recargue la página para volver a intentarlo.",
      },
      {
        situacion: "Ve que su cuenta no tiene acceso",
        salida:
          "Esta pantalla está disponible para operadora, gestor de cama, jefatura, " +
          "administración y auditoría. Solicite acceso a la persona administradora del proyecto.",
      },
    ],
  },
  {
    id: "indicadores-gestion",
    titulo: "Indicadores de gestión",
    roles: ["jefatura"],
    parrafo:
      "Resumen estadístico de la operación (proceso y despacho) para el período elegido. " +
      "Cada indicador muestra su estado frente a su meta.",
    pasos: [
      "Abra «Indicadores» en el menú.",
      "Seleccione «Desde», «Hasta» y la «Clave de traslado».",
      "Presione el botón de consulta para calcular.",
      "Lea cada indicador con su estado: «Cumple meta», «Bajo meta», «Sin medición», " +
        "«Informativo», «Sin línea base» o «Fuente externa».",
    ],
    errores: [
      {
        situacion: "El formulario marca un error en las fechas",
        salida: "Corrija el rango (la fecha «hasta» no puede ser anterior a «desde») y consulte de nuevo.",
      },
      {
        situacion: "La pantalla indica que el período es demasiado amplio",
        salida: "Acorte el rango de fechas y vuelva a consultar.",
      },
      {
        situacion: "Un indicador dice «Sin medición»",
        salida: "Significa que no hay datos suficientes para ese cálculo en el período. No es un error.",
      },
    ],
  },
  {
    id: "exportacion-estadistica",
    titulo: "Exportación estadística",
    roles: ["jefatura", "admin", "auditor"],
    parrafo:
      "Registro agregado mensual sin identificadores, alineado con la planilla de digitación de la unidad. " +
      "Solo jefatura genera archivos; los demás roles consultan el registro.",
    pasos: [
      "Abra «Exportación» en el menú.",
      "Si es jefatura, complete «Desde» y «Hasta».",
      "Elija el «Formato» («CSV agregado» o «XLSX agregado») y envíe el formulario para descargar.",
      "Cada descarga queda registrada con su hash SHA-256 en el registro de exportaciones.",
    ],
    errores: [
      {
        situacion: "No ve la opción de generar el archivo",
        salida:
          "Solo jefatura genera archivos. Administración y auditoría solo consultan el registro.",
      },
      {
        situacion: "Ve «No fue posible cargar el registro de exportaciones»",
        salida: "Recargue la página. Si persiste, avise a coordinación.",
      },
    ],
  },
  {
    id: "administracion-usuarios",
    titulo: "Administrar usuarios",
    roles: ["admin"],
    parrafo:
      "Cree cuentas, cambie el rol o el estado de cada cuenta y cierre las sesiones activas.",
    pasos: [
      "Abra «Usuarios» en el menú de administración.",
      "Para crear: complete el formulario de «Crear cuenta» " +
        "(la contraseña inicial debe tener al menos 12 caracteres) y presione «Crear cuenta». " +
        "Entregue la contraseña inicial por un canal seguro.",
      "Para modificar: cambie el rol o el estado de la fila y presione «Guardar cambios».",
      "Para cortar accesos: presione «Cerrar sesiones» en la fila de la cuenta.",
    ],
    errores: [
      {
        situacion: "Ve «Ese correo ya tiene una cuenta. Use otro correo.»",
        salida: "La cuenta ya existe: busque la fila y edítela en vez de crearla.",
      },
      {
        situacion: "Ve que no puede dejar el sistema sin una persona administradora activa",
        salida: "Mantenga al menos una cuenta administradora activa y no desactive su propia cuenta.",
      },
      {
        situacion: "Ve «Se cerraron las sesiones de la cuenta»",
        salida:
          "Es una confirmación. Tenga en cuenta que un acceso ya abierto puede seguir activo " +
          "hasta que venza su token.",
      },
    ],
  },
  {
    id: "administracion-catalogos",
    titulo: "Administrar catálogos",
    roles: ["admin"],
    parrafo: "Agregue o desactive claves, recintos, móviles, bases y requerimientos.",
    pasos: [
      "Abra «Catálogos» en el menú de administración.",
      "Seleccione el catálogo a editar.",
      "Para agregar: complete el formulario y presione «Agregar elemento».",
      "Para quitar vigencia: cambie la «Situación» del elemento y guarde.",
    ],
    errores: [
      {
        situacion: "Ve «Ya existe un elemento con ese código o nombre»",
        salida: "El elemento ya está cargado: búsquelo en la lista en vez de agregarlo.",
      },
      {
        situacion: "Ve «La base o el tipo de móvil elegido no existe»",
        salida: "Seleccione una base y un tipo de móvil vigentes del catálogo.",
      },
      {
        situacion: "Ve que debe revisar los datos del formulario",
        salida: "Complete los campos obligatorios y guarde de nuevo.",
      },
    ],
  },
  {
    id: "administracion-auditoria",
    titulo: "Auditoría de accesos",
    roles: ["jefatura", "admin"],
    parrafo:
      "Revise quién accedió, cuándo y con qué resultado. " +
      "Los registros no incluyen el contenido de los eventos.",
    pasos: [
      "Abra «Auditoría» en el menú.",
      "Recorra los «Registros de acceso» (la pantalla indica cuántos registros muestra).",
      "Cambie de página para ver registros anteriores.",
    ],
    errores: [
      {
        situacion: "Ve que su cuenta no tiene permiso",
        salida: "Pida a la persona responsable el rol de jefatura o administrador.",
      },
      {
        situacion: "Ve «No se pudo cargar la auditoría. Recargue la página.»",
        salida: "Recargue la página y vuelva a intentarlo.",
      },
    ],
  },
  {
    id: "pwa-atenciones",
    titulo: "Atenciones asignadas",
    roles: ["tripulacion"],
    parrafo:
      "Atenciones asignadas a su equipo de traslado, con su número de FAT, origen, destino, " +
      "móvil y programación. Es la pantalla de inicio de la tripulación.",
    pasos: [
      "Abra «Inicio» en la PWA para ver «Atenciones asignadas».",
      "Revise cada tarjeta: «FAT N.º», «Código sintético», origen, destino, móvil y fecha programada.",
      "Presione «Abrir FAT» para ver la «Ficha de atención».",
    ],
    offline:
      "Si se va el internet, la PWA muestra la última copia guardada con el aviso " +
      "«Sin conexión: mostrando la última copia guardada.». " +
      "Puede seguir consultando lo ya cargado; los registros nuevos se guardan en el dispositivo " +
      "y se sincronizan al volver la red.",
    errores: [
      {
        situacion: "Ve «No se pudo cargar la lista de atenciones»",
        salida: "Presione «Recargar lista». Si no hay conexión, espere a recuperar la red.",
      },
      {
        situacion: "Ve «No hay atenciones asignadas»",
        salida: "Las atenciones aparecerán aquí cuando se despache un traslado a su equipo.",
      },
      {
        situacion: "Ve «Esta pantalla está disponible para la tripulación asignada»",
        salida: "Ingrese con la cuenta de tripulación asignada al traslado.",
      },
    ],
  },
  {
    id: "pwa-hitos",
    titulo: "Hitos de la atención",
    roles: ["tripulacion"],
    parrafo:
      "Registre el avance del traslado en orden: Despacho, Salida, Recepción, Transporte, Llegada, " +
      "Entrega, Regreso, En base y Disponible.",
    pasos: [
      "En la «Ficha de atención», abra la sección «Hitos».",
      "Presione el botón del hito que corresponda al momento actual.",
      "Confirme el registro: verá «Hito Llegada guardado en este dispositivo: pendiente de " +
        "sincronizar.» si quedó pendiente de sincronizar, o «Hito Llegada confirmado.» " +
        "si el servidor ya lo recibió (el nombre cambia según el hito: Despacho, Salida, " +
        "Recepción, Transporte, Llegada, Entrega, Regreso, En base o Disponible).",
      "En «Requerimientos de la solicitud», marque cada elemento con «Marcar»; " +
        "para quitarlo use «Desmarcar».",
    ],
    offline:
      "Los hitos se guardan en la cola del dispositivo aunque no haya red " +
      "y se envían solos al volver la conexión. " +
      "La pantalla indica cuántos eventos siguen pendientes de sincronizar.",
    errores: [
      {
        situacion: "Me equivoqué al marcar la llegada",
        salida:
          "La aplicación no permite borrar ni corregir un hito ya registrado: queda en el historial. " +
          "Avise a coordinación para que registre la novedad por la vía correspondiente.",
      },
      {
        situacion: "Ve «No se pudo registrar el hito. Recargue la ficha para intentarlo nuevamente.»",
        salida: "Recargue la ficha y verifique si el hito ya quedó marcado antes de repetirlo.",
      },
      {
        situacion: "Ve que el servidor no aceptó un hito y pide revisar los eventos en revisión",
        salida: "Recargue la ficha para ver su estado actual. Si el aviso persiste, avise a coordinación.",
      },
    ],
  },
  {
    id: "pwa-signos-incidentes",
    titulo: "Control de signos e incidentes",
    roles: ["tripulacion"],
    parrafo: "Registre los controles de signos vitales y los incidentes ocurridos en ruta.",
    pasos: [
      "En la ficha, abra la sección «Control de signos».",
      "Complete los valores del control y presione «Registrar control».",
      "Para un incidente, abra «Incidente en ruta», seleccione el tipo, describa lo ocurrido " +
        "y presione «Registrar incidente».",
    ],
    offline:
      "Los controles y los incidentes se guardan en la cola del dispositivo aunque no haya red " +
      "y se envían solos al volver la conexión, con el aviso de pendiente de sincronizar.",
    errores: [
      {
        situacion: "El formulario marca un campo en rojo",
        salida: "Complete el valor indicado y vuelva a presionar el botón de registro.",
      },
      {
        situacion: "El registro quedó pendiente de sincronizar",
        salida:
          "Es normal sin red: se enviará solo al volver la conexión. " +
          "Verifique el contador de la cola.",
      },
    ],
  },
  {
    id: "pwa-entrega",
    titulo: "Entrega y receptor",
    roles: ["tripulacion"],
    parrafo: "Declare la entrega del paciente en destino con los datos de quien recibe.",
    pasos: [
      "En la ficha, abra la sección «Entrega y receptor».",
      "Seleccione el «Recinto de entrega».",
      "Escriba el «Nombre del receptor» y su «Cargo del receptor».",
      "Marque «El receptor conforma la entrega». " +
        "Si no conforma, escriba la «Observación (obligatoria si el receptor no conforma)».",
      "Presione «Registrar entrega».",
    ],
    offline:
      "La entrega se guarda en la cola del dispositivo aunque no haya red " +
      "y se envía sola al volver la conexión, con el aviso de pendiente de sincronizar.",
    errores: [
      {
        situacion: "Ve «La entrega y el receptor ya están registrados»",
        salida: "La entrega ya quedó guardada: no la registre de nuevo. Verifique el estado en la ficha.",
      },
      {
        situacion: "La pantalla pide una observación obligatoria",
        salida: "Si el receptor no conforma, la observación es obligatoria. Escríbala y reintente.",
      },
    ],
  },
  {
    id: "pwa-cierre",
    titulo: "Cierre de la atención",
    roles: ["tripulacion"],
    parrafo: "Cierre la atención cuando todos los registros estén completos.",
    pasos: [
      "En la ficha, abra la sección «Cierre de la atención».",
      "Revise el resumen: si dice «Faltan N registros para cerrar la atención», complete lo indicado.",
      "Presione «Cerrar atención», revise la confirmación " +
        "(«¿Desea cerrar la atención? El cierre queda registrado y no se puede deshacer») " +
        "y presione «Confirmar cierre». Para volver atrás, presione «Volver».",
    ],
    offline:
      "El cierre se guarda en la cola del dispositivo aunque no haya red " +
      "y se envía solo al volver la conexión. No cierre sesión con eventos pendientes.",
    errores: [
      {
        situacion: "El botón de cierre está deshabilitado",
        salida: "Faltan registros: complete los hitos, controles, entrega o datos que indique el resumen.",
      },
      {
        situacion: "El cierre no se confirma",
        salida: "Verifique su conexión y el contador de la cola. Si el error persiste, avise a coordinación.",
      },
    ],
  },
  {
    id: "conexion-sin-internet",
    titulo: "Conexión y guardado sin internet",
    roles: ["tripulacion"],
    parrafo:
      "Cómo funciona el guardado sin conexión en la PWA y qué significan los indicadores de estado. " +
      "La consola (bandeja, cama, administración) necesita conexión permanente.",
    pasos: [
      "Si pierde la red, siga trabajando: los registros se guardan en el dispositivo " +
        "y se envían solos al volver la conexión.",
      "Lea el contador de la cola: muestra, por ejemplo, «2 eventos pendientes de sincronizar» " +
        "o «Sin eventos pendientes de sincronizar.».",
      "Interprete los avisos: «Sincronizando eventos pendientes.», " +
        "«Sin conexión: se reintentará al recuperar la red.», " +
        "«No se pudieron sincronizar los eventos. Se reintentará automáticamente.» " +
        "o «La sesión venció. Vuelva a ingresar para sincronizar.».",
      "Si hay eventos pendientes, presione «Reintentar ahora» para forzar el envío.",
      "Si la ficha no tiene copia vigente, verá la página «Sin conexión» con el texto " +
        "«Esta ficha no tiene una copia vigente. Conecte el dispositivo a una red e inténtelo nuevamente.» " +
        "y el botón «Reintentar».",
      "Antes de cerrar sesión con pendientes, lea el aviso: " +
        "«Si este dispositivo tiene registros sin sincronizar, " +
        "cerrar sesión puede impedir enviarlos. Confirme solo si no tiene registros pendientes.». " +
        "Con un evento verá «Este dispositivo tiene 1 evento sin sincronizar. " +
        "Se guardará aquí y se enviará cuando vuelva a ingresar con esta cuenta.».",
    ],
    offline:
      "Esta pantalla resume el modo sin conexión: la PWA funciona con la última copia guardada " +
      "y muestra «Sin conexión: mostrando la última copia guardada.».",
    errores: [
      {
        situacion: "La cola no avanza aunque hay red",
        salida:
          "Presione «Reintentar ahora». " +
          "Si ve «La sesión venció. Vuelva a ingresar para sincronizar.», vuelva a ingresar.",
      },
      {
        situacion: "Cerró sesión con eventos pendientes",
        salida:
          "Vuelva a ingresar con la misma cuenta en el mismo dispositivo: " +
          "los eventos siguen guardados y se enviarán.",
      },
      {
        situacion: "No puede ingresar a la aplicación",
        salida:
          "En la pantalla de inicio verá el aviso: " +
          "«Si no puede acceder, contacte al administrador de su unidad». Pida ayuda a administración.",
      },
    ],
  },
];

/** Secciones del manual que aplican al rol indicado, en el orden canónico. */
export function seccionesParaRol(rol: UserRole): readonly SeccionManual[] {
  return SECCIONES_MANUAL.filter((seccion) => seccion.roles.includes(rol));
}
