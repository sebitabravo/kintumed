// Contenido canónico del manual de usuario (odd/tasks/manual-usuario.md).
// Única fuente: la página /manual y MANUAL_USUARIO.md se generan desde aquí.
// Cada texto entre «comillas» es el texto exacto de una pantalla: contenido.test.ts comprueba que
// exista en el código de la aplicación. Por eso no se citan pantallas ni mensajes que no existan.
// Idioma: español neutro y formal, con trato de usted («presione», «seleccione»).

import { USER_ROLES, type UserRole } from "../db/enums.ts";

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
  resultado: string;
  offline?: string;
  errores: readonly ErrorComunManual[];
}

export interface EntradaGlosario {
  termino: string;
  definicion: string;
}

export interface GrupoIndiceManual {
  titulo: string;
  ids: readonly string[];
}

export const TITULO_MANUAL = "Manual de usuario de Kintumed";

export const PROPOSITO_MANUAL =
  "Guía por pantalla para el personal del piloto: para qué sirve cada vista, " +
  "qué botones presionar, qué debe esperar ver y cómo resolver los problemas frecuentes. " +
  "El sistema trabaja solo con datos sintéticos y no se conecta a sistemas del hospital.";

export const CONVENCIONES_MANUAL =
  "Los textos entre comillas latinas son los que aparecen tal cual en la pantalla, para que pueda buscarlos. " +
  "Lo que va entre llaves cambia según el caso (un número, un nombre). " +
  "Las instrucciones usan el trato de usted: presione, escriba, seleccione.";

export const ETIQUETA_ROL_MANUAL: Record<UserRole, string> = {
  operadora: "Operadora",
  gestor_cama: "Gestor de cama",
  tripulacion: "Tripulación",
  jefatura: "Jefatura",
  admin: "Administrador",
  auditor: "Auditor",
};

const TODOS_LOS_ROLES: readonly UserRole[] = USER_ROLES;

export const SECCIONES_MANUAL: readonly SeccionManual[] = [
  {
    id: "antes-de-empezar",
    titulo: "Antes de empezar",
    roles: TODOS_LOS_ROLES,
    parrafo:
      "Kintumed coordina y registra solicitudes y atenciones de traslado. " +
      "El menú superior muestra solo las pantallas que su rol puede usar.",
    pasos: [
      "Ingrese con su cuenta institucional. La sección «Iniciar sesión» explica cada campo.",
      "Revise el menú superior. Las opciones cambian según su rol.",
      "Presione «Ayuda» para abrir este manual desde cualquier pantalla con sesión iniciada.",
      "Si aparece el panel «Primeros pasos», siga sus pasos en orden. Cada paso abre la sección " +
        "del manual que lo explica.",
      "Si el menú no está disponible, abra la dirección /manual para leer esta guía.",
    ],
    resultado:
      "Ingresa a la pantalla inicial de su rol y sabe dónde encontrar la ayuda.",
    errores: [
      {
        situacion: "No veo el panel «Primeros pasos»",
        salida:
          "El panel aparece solo en la pantalla inicial de su rol. Si lo ocultó en este navegador, " +
          "presione «Ver primeros pasos» para mostrarlo de nuevo.",
      },
      {
        situacion: "No veo «Ayuda» en el menú",
        salida:
          "El menú se muestra con sesión iniciada. Sin sesión, use la tarjeta «Ayuda / Manual» de la portada.",
      },
    ],
  },
  {
    id: "iniciar-sesion",
    titulo: "Iniciar sesión",
    roles: TODOS_LOS_ROLES,
    parrafo:
      "Puerta de entrada a Kintumed. Sin sesión iniciada, la aplicación lo devuelve a esta pantalla " +
      "(dirección /login).",
    pasos: [
      "Abra la página de inicio de sesión: presione «Iniciar sesión» en la portada.",
      "Escriba su «Correo electrónico institucional».",
      "Escriba su «Contraseña». Para verla, presione el botón con el ícono de ojo, a la derecha del campo.",
      "Presione «Iniciar sesión».",
      "Si su cuenta tiene verificación en dos pasos, escriba el código de seis dígitos en «Código de verificación» y presione «Verificar código».",
    ],
    resultado:
      "Se abre la pantalla inicial de su rol: la consola (operadora, gestor de cama, jefatura o auditor), " +
      "la administración (administrador) o la PWA de la tripulación (tripulación).",
    errores: [
      {
        situacion: "Olvidé mi contraseña",
        salida:
          "Presione «¿Olvidó su contraseña?» en la pantalla de inicio de sesión (dirección /recuperar-clave), " +
          "escriba su correo electrónico institucional y presione «Solicitar enlace de recuperación». " +
          "Al abrir el enlace recibido en su correo, presione «Verificar enlace» y defina una nueva clave de acceso. " +
          "Si no tiene acceso a su casilla o no puede acceder, contacte a la persona administradora de su unidad " +
          "para que le genere una contraseña temporal.",
      },
      {
        situacion: "Aparece «Credenciales inválidas. Verifique su correo electrónico y contraseña.»",
        salida: "Revise que el correo y la contraseña estén bien escritos y vuelva a intentarlo.",
      },
      {
        situacion: "Aparece «Demasiados intentos fallidos. Su cuenta quedó bloqueada temporalmente; " +
          "intente en {minutos} minutos.»",
        salida:
          "Espere los minutos indicados y vuelva a intentarlo. Si el bloqueo se repite, " +
          "contacte a la persona administradora.",
      },
      {
        situacion: "Aparece «Su cuenta no posee un rol institucional asignado. Contacte al administrador.»",
        salida: "La cuenta no puede ingresar sin rol. Pida a la persona administradora que le asigne uno.",
      },
      {
        situacion: "Aparece «Su sesión ha expirado. Inicie sesión nuevamente.»",
        salida: "La sesión venció. Ingrese de nuevo con su cuenta.",
      },
      {
        situacion: "Aparece «Solicitud rechazada por seguridad. Recargue la página e inténtelo nuevamente.»",
        salida: "Recargue la página y vuelva a presionar «Iniciar sesión». Si se repite, avise a administración.",
      },
      {
        situacion: "Aparece «No se pudo registrar el acceso. Intente nuevamente en unos minutos.»",
        salida: "El servicio de acceso no responde. Espere unos minutos y vuelva a intentarlo.",
      },
      {
        situacion: "Aparece «Ingrese un correo electrónico y una contraseña válidos.»",
        salida: "Complete ambos campos con un correo y una contraseña válidos.",
      },
    ],
  },
  {
    id: "portada",
    titulo: "Portada",
    roles: TODOS_LOS_ROLES,
    parrafo:
      "Pantalla pública de Kintumed, en la dirección principal del sistema. " +
      "Presenta la coordinación y trazabilidad de traslados y ofrece dos tarjetas de acceso.",
    pasos: [
      "Abra la dirección de Kintumed que le entregó su unidad.",
      "Lea la presentación del sistema.",
      "Presione «Iniciar sesión» para entrar, o «Ayuda / Manual» para leer esta guía.",
    ],
    resultado: "Se abre la página de inicio de sesión o este manual, según la tarjeta elegida.",
    errores: [
      {
        situacion: "No veo la tarjeta «Iniciar sesión»",
        salida:
          "La tarjeta solo aparece sin sesión iniciada. Si ya ingresó, use el menú para ir a la pantalla de su rol.",
      },
    ],
  },
  {
    id: "cerrar-sesion",
    titulo: "Cerrar sesión",
    roles: TODOS_LOS_ROLES,
    parrafo:
      "Termina su sesión en este dispositivo. Si el dispositivo tiene registros sin sincronizar, " +
      "lea el aviso antes de confirmar.",
    pasos: [
      "Presione «Cerrar sesión» en el menú.",
      "Lea el aviso: «Si este dispositivo tiene registros sin sincronizar, cerrar sesión puede impedir " +
        "enviarlos. Confirme solo si no tiene registros pendientes.»",
      "Para salir, presione «Cerrar sesión» en la pantalla de confirmación. Para seguir, presione «Cancelar».",
    ],
    resultado: "La sesión termina y la aplicación muestra la pantalla de inicio de sesión.",
    errores: [
      {
        situacion: "Cerré sesión con registros pendientes",
        salida:
          "Vuelva a ingresar con la misma cuenta en el mismo dispositivo. El registro sigue guardado: " +
          "«Este dispositivo tiene 1 evento sin sincronizar.» y se enviará al volver a ingresar.",
      },
    ],
  },
  {
    id: "cambiar-contrasena",
    titulo: "Cambiar contraseña",
    roles: TODOS_LOS_ROLES,
    parrafo:
      "Cambie la contraseña de su cuenta desde «Mi cuenta». Si la contraseña es temporal, " +
      "la aplicación lo lleva a esta pantalla y no permite abrir otras hasta que la cambie.",
    pasos: [
      "Presione «Mi cuenta» en el menú y luego «Cambiar contraseña».",
      "Escriba su «Contraseña actual».",
      "Escriba la «Contraseña nueva (mínimo {minimo} caracteres)» y repítala en «Repita la contraseña nueva».",
      "Presione «Guardar nueva contraseña».",
    ],
    resultado: "Tras guardar, la aplicación lo lleva a «Iniciar sesión». Ingrese con la contraseña nueva.",
    errores: [
      {
        situacion: "Aparece «La contraseña actual no coincide. Verifique e inténtelo nuevamente.»",
        salida: "Escriba la contraseña que usa hoy. Si no la recuerda, contacte a la persona administradora de su unidad.",
      },
      {
        situacion: "Aparece «La contraseña nueva debe tener al menos 12 caracteres.»",
        salida: "Elija una contraseña nueva de al menos 12 caracteres.",
      },
      {
        situacion: "Aparece «La confirmación no coincide con la contraseña nueva.»",
        salida: "Escriba la misma contraseña nueva en «Contraseña nueva» y en «Repita la contraseña nueva».",
      },
      {
        situacion: "Aparece «La contraseña nueva debe ser distinta de la actual.»",
        salida: "Elija otra contraseña, distinta de la actual.",
      },
      {
        situacion: "Aparece «La contraseña nueva coincide con una anterior. Elija otra.»",
        salida: "Elija una contraseña que no haya usado antes.",
      },
    ],
  },
  {
    id: "verificacion-dos-pasos",
    titulo: "Verificación en dos pasos",
    roles: TODOS_LOS_ROLES,
    parrafo:
      "Al iniciar sesión, Kintumed pide un código de seis dígitos de su aplicación autenticadora. " +
      "Para activarla, abra «Mi cuenta», genere el código QR, escanéelo y confirme con el código que muestra " +
      "la aplicación. Las cuentas de administración deben tenerla activa para entrar a la administración.",
    pasos: [
      "Presione «Mi cuenta» en el menú y luego «Verificación en dos pasos».",
      "En «Agregar una aplicación autenticadora», presione «Generar código QR».",
      "Escanee el código QR con su aplicación. Si no puede escanearlo, use el secreto que muestra la pantalla.",
      "Escriba en «Código de la aplicación» el código de seis dígitos y presione «Confirmar y activar».",
      "Para quitar una verificación, presione «Quitar verificación» en la lista «Verificaciones activas».",
    ],
    resultado:
      "Aparece «Verificación en dos pasos activada. Desde ahora se pedirá el código al iniciar sesión.»",
    errores: [
      {
        situacion:
          "Aparece «El código no es válido o ya venció. Ingrese el código que muestra su aplicación autenticadora.»",
        salida: "Escriba el código que muestra la aplicación en este momento. Un código vencido ya no sirve.",
      },
      {
        situacion: "Aparece «Demasiados intentos fallidos; intente en {minutos} minutos.»",
        salida: "Espere los minutos indicados y vuelva a intentarlo.",
      },
      {
        situacion:
          "Aparece «Es la única verificación de esta cuenta de administración. Agregue otra antes de quitarla.»",
        salida: "Agregue otra verificación con «Generar código QR» y, después, quite esta.",
      },
      {
        situacion: "Aparece «Verifique su identidad con el código antes de quitar una verificación.»",
        salida: "Cierre sesión, vuelva a ingresar y escriba el código de su aplicación cuando se lo pida.",
      },
      {
        situacion: "Aparece «No se pudo generar el código QR. Recargue la página e inténtelo nuevamente.»",
        salida: "Recargue la página y presione «Generar código QR» otra vez.",
      },
      {
        situacion: "Perdí el acceso a mi aplicación autenticadora",
        salida:
          "Contacte al administrador de su unidad, como indica la pantalla: «Si perdió el acceso a su aplicación, " +
          "contacte al administrador de su unidad.» Esa pantalla solo permite ingresar un código o cerrar sesión.",
      },
    ],
  },
  {
    id: "cierre-por-inactividad",
    titulo: "Cierre por inactividad",
    roles: ["operadora", "gestor_cama", "jefatura", "admin", "auditor"],
    parrafo:
      "Si la consola no recibe actividad durante 30 minutos, aparece el aviso «Sesión por cerrarse». " +
      "Tiene 60 segundos: elija «Seguir conectado» para mantener la sesión, o «Cerrar sesión ahora». " +
      "Si no responde, la sesión se cierra y deberá ingresar nuevamente. " +
      "El uso de otra pestaña de Kintumed también cuenta como actividad. " +
      "La tecla Esc equivale a «Seguir conectado». Las pantallas de la PWA no muestran este aviso.",
    pasos: [
      "Si aparece «Sesión por cerrarse», lea el tiempo que indica el aviso.",
      "Para seguir trabajando, presione «Seguir conectado».",
      "Para salir ahora, presione «Cerrar sesión ahora».",
    ],
    resultado:
      "Con «Seguir conectado», el aviso se cierra y la espera de 30 minutos empieza de nuevo. " +
      "Sin respuesta, la sesión termina.",
    errores: [
      {
        situacion: "Aparece «Sesión por cerrarse» mientras trabaja",
        salida: "Presione «Seguir conectado». Si la sesión ya se cerró, vuelva a ingresar con su cuenta.",
      },
      {
        situacion: "Cerré la sesión sin querer con «Cerrar sesión ahora»",
        salida: "Vuelva a ingresar con su cuenta.",
      },
    ],
  },
  {
    id: "bandeja-solicitudes",
    titulo: "Bandeja de solicitudes",
    roles: ["operadora", "gestor_cama", "jefatura", "admin", "auditor"],
    parrafo:
      "Lista de solicitudes visibles para su rol, con datos sintéticos. Permite buscar y filtrar. " +
      "Solo la operadora puede abrir el detalle de una solicitud para actuar sobre ella.",
    pasos: [
      "Abra «Bandeja» en el menú.",
      "Escriba en «Buscar» un texto, o elija «Estado» o «Clave».",
      "Para más filtros, presione «Más filtros»: «Tipo de móvil requerido», «Propietario», " +
        "«Recibida desde» y «Recibida hasta».",
      "Presione «Filtrar». Para quitar los filtros, presione «Limpiar filtros».",
      "Si su rol es operadora, seleccione una fila para abrir su detalle.",
      "Si una fila muestra «Suspender: incidente impide continuar», la tripulación informó un incidente que " +
        "impide continuar el traslado. Solo la operadora ve esa acción.",
      "Si aparece un aviso arriba de la bandeja con traslados en ruta con un incidente que impide continuar, " +
        "cada folio lleva a su detalle.",
      "Para ver esas filas en la tabla, elija «Todos» en «Propietario».",
    ],
    resultado:
      "La lista muestra solo las solicitudes que cumplen los filtros. Sin coincidencias aparece " +
      "«No hay solicitudes con estos filtros.».",
    errores: [
      {
        situacion: "Veo «Su rol es de solo lectura: puede consultar y filtrar, no ejecutar acciones.»",
        salida:
          "Su rol puede consultar y filtrar, no ejecutar acciones. Si necesita operar, " +
          "pida a la persona administradora que revise su rol.",
      },
      {
        situacion: "No hay filas para los filtros elegidos",
        salida:
          "Aparece «No hay solicitudes con estos filtros. Revise los filtros o límpielos para ver todas " +
          "las solicitudes de su rol.». Quite algún filtro y presione «Filtrar».",
      },
    ],
  },
  {
    id: "nueva-solicitud",
    titulo: "Nueva solicitud de traslado",
    roles: ["operadora"],
    parrafo:
      "Registra una solicitud con el código sintético del paciente y los datos de origen y destino. " +
      "El registro queda en el historial y no se puede deshacer.",
    pasos: [
      "Abra «Nueva solicitud» en el menú.",
      "Escriba el «Código sintético del paciente (ej.: PAC-0001)». Nunca escriba nombre ni RUT.",
      "Seleccione la «Clave de traslado», la «Vía de ingreso» y el «Servicio de origen».",
      "Si corresponde, escriba la «Sala o cama de origen (opcional)».",
      "Seleccione el «Recinto de destino» y el «Tipo de móvil requerido».",
      "Marque los «Requerimientos y condiciones (opcional)» que apliquen. " +
        "Si hace falta, escriba «Observaciones (opcional)».",
      "Presione «Registrar solicitud».",
    ],
    resultado:
      "Aparece la confirmación del registro con el enlace «Evaluar la solicitud». " +
      "La solicitud queda en la bandeja.",
    errores: [
      {
        situacion: "El formulario muestra un aviso con los campos que faltan",
        salida:
          "Complete el campo indicado (por ejemplo, la «Clave de traslado») y vuelva a presionar " +
          "«Registrar solicitud».",
      },
      {
        situacion: "Aparece «El texto parece contener datos personales y no se guardará.»",
        salida:
          "El sistema detectó un posible dato personal y no guardó la solicitud. Reemplácelo por un " +
          "código sintético, por ejemplo PAC-0001. Presione «Cerrar aviso» y vuelva a registrar.",
      },
      {
        situacion: "Aparece «Solo la operadora puede registrar solicitudes.»",
        salida: "Ese rol no registra solicitudes. Pida a la operadora de turno que haga el registro.",
      },
      {
        situacion: "Aparece «No se pudo registrar la solicitud. Intente nuevamente.»",
        salida:
          "Revise su conexión y presione «Registrar solicitud» otra vez. Si el error persiste, " +
          "avise a coordinación.",
      },
    ],
  },
  {
    id: "detalle-solicitud",
    titulo: "Detalle de solicitud",
    roles: ["operadora"],
    parrafo:
      "Ficha de una solicitud: su estado actual y las acciones que el estado permite. " +
      "Cada acción aparece solo cuando corresponde a su estado.",
    pasos: [
      "Abra la solicitud desde la «Bandeja» o desde el enlace «Evaluar la solicitud» del registro.",
      "Revise el estado y los datos de la ficha.",
      "Si aparece «Un incidente en ruta impide continuar el traslado», lea el tipo de incidente. Si no puede " +
        "continuar, use «Ir a suspender el traslado» y siga los pasos de «Suspender traslado».",
      "En «Evaluar la solicitud», elija una opción de «Acción»: «Evaluar factibilidad», " +
        "«Programar traslado» o «Rechazar solicitud».",
      "Complete lo que pida la opción: «Fecha y hora de la programación», o «Motivo del rechazo» " +
        "con «Servicio solicitante notificado» y «Observación». Guarde con el botón de envío de esa sección.",
      "Si la solicitud está programada sin fecha, use «Fijar la fecha de programación»: escriba la fecha " +
        "y presione «Fijar fecha».",
      "Para asignar móvil, seleccione «Móvil disponible» y complete la «Tripulación (al menos un Tango y " +
        "un Charly)». Use «Agregar funcionario» si hace falta y presione «Confirmar despacho».",
      "Para pausar el traslado, use «Suspender traslado»: seleccione el motivo, agregue una observación " +
        "y presione «Suspender traslado».",
      "Para crear una solicitud nueva vinculada, use «Reprogramar traslado» y presione " +
        "«Crear solicitud reprogramada».",
    ],
    resultado:
      "La ficha muestra el nuevo estado y las acciones que corresponden a ese estado.",
    errores: [
      {
        situacion: "Aparece «No se encontró la solicitud.»",
        salida: "Verifique el enlace o vuelva a la «Bandeja».",
      },
      {
        situacion: "Aparece «Esta pantalla es para la operadora de solicitudes.»",
        salida: "Ese rol no actúa sobre solicitudes. Use la bandeja en modo de consulta.",
      },
      {
        situacion: "No aparece la acción que busca",
        salida:
          "Cada acción solo aparece en el estado que la permite (por ejemplo, «Asignar móvil y tripulación» " +
          "exige la fecha fijada). Verifique el estado actual de la ficha.",
      },
      {
        situacion: "Aparece «La fecha indicada ya pasó. Puede continuar, pero verifique que sea la fecha correcta.»",
        salida: "Puede continuar, pero confirme que la fecha es la correcta antes de guardar.",
      },
    ],
  },
  {
    id: "gestion-cama",
    titulo: "Gestión de cama",
    roles: ["gestor_cama"],
    parrafo:
      "Solicitudes en gestión de cama que esperan la confirmación de un cupo en el recinto de destino. " +
      "Registre cada intento de cupo y su resultado.",
    pasos: [
      "Abra «Gestión de cama» en el menú.",
      "Revise la lista de solicitudes en espera.",
      "Abra una solicitud para ver su «Detalle de gestión de cama».",
      "En «Registrar intento de cupo», seleccione el «Recinto» y marque el «Resultado»: «Aceptada», " +
        "«Rechazada» o «Sin respuesta».",
      "Si la pantalla lo pide, complete «Cargo del receptor» y «Servicio, sala y cama en destino».",
      "Presione «Registrar intento».",
      "Si no hay cupo, use «Suspender por cupo» y presione «Confirmar suspensión».",
    ],
    resultado: "El intento queda registrado en el detalle de la solicitud, con su resultado.",
    errores: [
      {
        situacion: "Aparece «No se pudo cargar la gestión de camas. Intente nuevamente.»",
        salida: "Recargue la página y vuelva a intentarlo.",
      },
      {
        situacion: "La lista está vacía",
        salida:
          "Aparece «No hay solicitudes en gestión de cama.». Las solicitudes aparecen cuando la " +
          "operadora deriva una que requiere cama.",
      },
      {
        situacion: "Aparece «Esta pantalla es para la gestión de camas.»",
        salida: "Ese rol no gestiona camas. El registro lo hace la persona gestora de cama.",
      },
      {
        situacion: "Aparece «Use solo datos sintéticos en los campos del intento.»",
        salida: "Reemplace el dato personal por un código sintético y vuelva a registrar el intento.",
      },
    ],
  },
  {
    id: "historial-solicitud",
    titulo: "Historial de la solicitud",
    roles: ["operadora", "gestor_cama", "jefatura", "admin", "auditor"],
    parrafo:
      "Solo lectura. Muestra los eventos registrados de una solicitud, en orden, con cuándo ocurrió cada uno.",
    pasos: [
      "Abra el historial desde la «Bandeja de solicitudes», en el enlace de la fila.",
      "Revise los datos generales de la solicitud al inicio de la pantalla.",
      "Recorra la «Línea de tiempo»: cada evento indica qué pasó y cuándo.",
    ],
    resultado: "Ve todos los eventos de la solicitud en orden. No puede modificarlos.",
    errores: [
      {
        situacion: "Aparece «No se encontró la solicitud.»",
        salida: "Verifique el enlace o vuelva a la «Bandeja».",
      },
      {
        situacion: "Aparece «No se pudo cargar el historial. Recargue la página para volver a intentarlo.»",
        salida: "Presione «Reintentar» o recargue la página.",
      },
      {
        situacion: "Aparece «Esta pantalla está disponible para operadora, gestor de cama, jefatura, " +
          "administración y auditoría.»",
        salida: "Su rol no ve el historial. Solicite acceso a la persona administradora del proyecto.",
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
      "Seleccione «Desde», «Hasta» y, si lo necesita, la «Clave de traslado».",
      "Presione «Aplicar filtros» para calcular.",
      "Lea cada indicador junto a su insignia de estado.",
    ],
    resultado: "Cada indicador aparece con su valor y su insignia: «Cumple meta», «Bajo meta» u otra.",
    errores: [
      {
        situacion: "Aparece «Revise los filtros:»",
        salida: "Corrija el campo indicado (por ejemplo, la fecha «Hasta» anterior a «Desde») y consulte de nuevo.",
      },
      {
        situacion:
          "Aparece «La consulta supera el límite de registros. Reduzca el período o seleccione una clave de traslado.»",
        salida: "Acorte el rango de fechas o elija una clave de traslado y vuelva a consultar.",
      },
      {
        situacion: "Un indicador muestra «Sin medición»",
        salida: "No hay datos suficientes para calcularlo en el período. No es un error de la aplicación.",
      },
      {
        situacion: "Un indicador muestra «Oculto por privacidad»",
        salida:
          "El valor se oculta para proteger la confidencialidad: la celda tiene entre 1 y 4 casos.",
      },
    ],
  },
  {
    id: "exportacion-estadistica",
    titulo: "Exportación estadística",
    roles: ["jefatura", "admin", "auditor"],
    parrafo:
      "Registro agregado mensual, sin identificadores, alineado con la planilla de digitación de la unidad. " +
      "Solo jefatura genera archivos; los demás roles consultan el registro.",
    pasos: [
      "Abra «Exportación» en el menú.",
      "Si es jefatura, en «Generar archivo», complete «Desde» y «Hasta».",
      "En «Formato», elija «CSV agregado» o «XLSX agregado».",
      "Presione «Descargar exportación».",
      "Revise «Registro de exportaciones»: cada descarga queda con su «Código de verificación».",
    ],
    resultado:
      "La descarga inicia al confirmar y el archivo queda registrado en «Registro de exportaciones».",
    errores: [
      {
        situacion: "No veo la sección «Generar archivo»",
        salida: "Solo jefatura genera archivos. Administración y auditoría solo consultan el registro.",
      },
      {
        situacion: "Aparece «No fue posible cargar el registro de exportaciones.»",
        salida: "Recargue la página. Si persiste, avise a coordinación.",
      },
    ],
  },
  {
    id: "administracion-usuarios",
    titulo: "Administrar usuarios",
    roles: ["admin"],
    parrafo:
      "Cree cuentas, cambie el rol o el estado de cada cuenta, restablezca contraseñas y cierre sus " +
      "sesiones activas. Al crear una cuenta, la consola genera una contraseña temporal que se muestra una sola " +
      "vez. Entréguela por un canal seguro; la persona la cambia en su primer ingreso, en «Cambiar contraseña». " +
      "Al restablecer una contraseña, la anterior deja de funcionar y las sesiones de la cuenta se cierran; " +
      "un acceso ya abierto puede seguir activo hasta que venza su token.",
    pasos: [
      "Abra «Usuarios» en el menú.",
      "Para crear una cuenta, complete «Correo», «Nombre visible» y «Rol», y presione «Crear cuenta».",
      "Lea la «Contraseña temporal» que muestra la pantalla «Cuenta creada». Entréguela por un canal seguro.",
      "Para cambiar el rol o el estado, presione «Gestionar cuenta» en la fila, elija «Rol de» o " +
        "«Estado de» (Activa o Inactiva) y presione «Guardar cambios de» la cuenta.",
      "Para restablecer una contraseña olvidada, presione «Gestionar cuenta» en la fila, marque «Confirmo que quiero restablecer la contraseña de {nombre}» y presione «Restablecer contraseña de {nombre}».",
      "Para cortar los accesos abiertos, presione «Cerrar sesiones de» la cuenta, dentro de la misma fila.",
    ],
    resultado:
      "Aparece «Cuenta creada» con la «Contraseña temporal» de la cuenta, o «Contraseña restablecida» tras un " +
      "restablecimiento. En los cambios de la fila, el cambio queda guardado.",
    errores: [
      {
        situacion: "Aparece «Ese correo ya tiene una cuenta. Use otro correo.»",
        salida: "La cuenta ya existe: búsquela en la lista y edítela en vez de crearla.",
      },
      {
        situacion: "Aparece «No puede dejar el sistema sin un administrador activo.»",
        salida: "Mantenga al menos una cuenta administradora activa.",
      },
      {
        situacion: "Aparece «No puede desactivar su propia cuenta.»",
        salida: "Pida a otra persona administradora que realice ese cambio.",
      },
      {
        situacion: "Aparece «Revise los datos del formulario.»",
        salida: "Revise «Correo», «Nombre visible» y «Rol», corrija el dato que falte y presione «Crear cuenta» otra vez.",
      },
      {
        situacion:
          "Aparece «No puede restablecer su propia contraseña desde esta pantalla. Pida a otro administrador que lo haga.»",
        salida: "Pida a otra persona administradora que restablezca la contraseña de su cuenta.",
      },
      {
        situacion: "Aparece «Se cerraron las sesiones de la cuenta.»",
        salida:
          "Es una confirmación. Un acceso ya abierto puede seguir activo hasta que venza su token: " +
          "la pantalla lo indica.",
      },
    ],
  },
  {
    id: "administracion-catalogos",
    titulo: "Administrar catálogos",
    roles: ["admin"],
    parrafo:
      "Agregue elementos o desactívelos en los catálogos: «Claves de traslado», «Bases», «Recintos», " +
      "«Móviles» y «Requerimientos».",
    pasos: [
      "Abra «Catálogos» en el menú.",
      "Elija el catálogo en la barra de catálogos.",
      "Para agregar, complete el formulario de «Agregar en» el catálogo elegido y presione «Agregar elemento».",
      "Para quitar un elemento de uso, presione «Desactivar» junto a su código. " +
        "Para volver a usarlo, presione «Reactivar».",
    ],
    resultado:
      "Aparece «Situación del elemento guardada.» y el elemento muestra «Vigente» o «Desactivado».",
    errores: [
      {
        situacion: "Aparece «Ya existe un elemento con ese código o nombre.»",
        salida: "El elemento ya está cargado: búsquelo en la lista en vez de agregarlo.",
      },
      {
        situacion: "Aparece «La base o el tipo de móvil elegido no existe.»",
        salida: "Seleccione una base y un tipo de móvil vigentes del catálogo.",
      },
      {
        situacion: "Aparece «No se puede agregar un móvil hasta que haya una base vigente.»",
        salida: "Active una base en el catálogo «Bases» y vuelva a intentarlo.",
      },
      {
        situacion:
          "Aparece «Revise los datos del formulario. Los campos marcados como obligatorios no pueden quedar vacíos.»",
        salida: "Complete los campos obligatorios y presione «Agregar elemento» otra vez.",
      },
    ],
  },
  {
    id: "administracion-auditoria",
    titulo: "Auditoría de accesos",
    roles: ["jefatura", "admin"],
    parrafo:
      "Revise quién accedió, cuándo y con qué resultado. Los registros no incluyen el contenido de los eventos.",
    pasos: [
      "Abra «Auditoría» en el menú.",
      "Elija «Usuario», «Resultado», «Desde» o «Hasta», y presione «Aplicar filtros». " +
        "Para quitarlos, presione «Limpiar filtros». El rango admite como máximo 366 días.",
      "Recorra «Registros de acceso». La línea «Mostrando» indica cuántos registros muestra.",
      "Use los controles de paginación para ver registros anteriores: los filtros se mantienen.",
    ],
    resultado: "La tabla muestra los registros que cumplen los filtros, con el conteo indicado.",
    errores: [
      {
        situacion: "Aparece «La fecha final debe ser igual o posterior a la fecha inicial.»",
        salida: "Corrija la fecha «Hasta» y presione «Aplicar filtros».",
      },
      {
        situacion: "Aparece «El rango no puede superar {n} días.»",
        salida: "Acorte el rango de fechas y presione «Aplicar filtros».",
      },
      {
        situacion: "Aparece «Ningún registro coincide con los filtros.»",
        salida: "Amplíe el rango de fechas o presione «Limpiar filtros».",
      },
      {
        situacion: "Aparece «No se pudo cargar la auditoría. Recargue la página.»",
        salida: "Recargue la página y vuelva a intentarlo.",
      },
      {
        situacion: "Su rol no tiene acceso a esta pantalla",
        salida:
          "El sistema lo lleva a la pantalla inicial de su rol y registra el intento. " +
          "Pida a la persona responsable el rol que necesite.",
      },
    ],
  },
  {
    id: "pwa-atenciones",
    titulo: "Atenciones asignadas",
    roles: ["tripulacion"],
    parrafo:
      "Atenciones asignadas a su equipo de traslado. Es la pantalla de inicio de la tripulación: " +
      "muestra el número de FAT, el código sintético, el estado, el origen, el destino y la programación.",
    pasos: [
      "Abra «Inicio» en el menú para ver «Atenciones asignadas».",
      "Revise cada tarjeta: «FAT N.º», «Código sintético», «Estado:» y la programación.",
      "Presione «Actualizar lista» para ver los traslados despachados después de abrir la pantalla.",
      "Presione «Abrir FAT» para ver la «Ficha de atención».",
    ],
    resultado: "Se abre la «Ficha de atención» con las secciones «Hitos», «Control de signos», " +
      "«Entrega y receptor» y «Cierre de la atención».",
    offline:
      "Si se corta el internet, la PWA muestra la última copia guardada con el aviso " +
      "«Sin conexión: mostrando la última copia guardada.». Puede consultar lo ya cargado; " +
      "los registros nuevos se guardan en el dispositivo y se envían al volver la red.",
    errores: [
      {
        situacion: "Aparece «No se pudo cargar la lista de atenciones. Recargue la página para intentarlo nuevamente.»",
        salida: "Presione «Recargar lista». Si no hay conexión, espere a recuperar la red.",
      },
      {
        situacion: "Aparece «No hay atenciones asignadas.»",
        salida: "Las atenciones aparecerán cuando se despache un traslado a su equipo.",
      },
      {
        situacion: "Aparece «Esta pantalla está disponible para la tripulación asignada.»",
        salida: "Ingrese con la cuenta de tripulación asignada al traslado.",
      },
    ],
  },
  {
    id: "pwa-hitos",
    titulo: "Hitos de la atención",
    roles: ["tripulacion"],
    parrafo:
      "Registre el avance del traslado en la sección «Hitos» de la ficha. Los hitos van en orden: " +
      "Despacho, Salida, Recepción, Transporte, Llegada, Entrega, Regreso, En base y Disponible.",
    pasos: [
      "En la «Ficha de atención», vaya a la sección «Hitos».",
      "Presione el hito que corresponde al momento actual.",
      "Lea el aviso que confirma el registro, por ejemplo «Hito {nombre} registrado.».",
      "En «Requerimientos de la solicitud», presione cada elemento para cambiar su estado: " +
        "aparece «Marcado» o «Sin marcar».",
    ],
    resultado:
      "Aparece «Hito {nombre} registrado.». Si el servidor aún no lo recibió, aparece «Hito {nombre} " +
      "guardado en este dispositivo: pendiente de sincronizar.».",
    offline:
      "Los hitos se guardan en el dispositivo aunque no haya red y se envían al volver la conexión. " +
      "La sección indica cuántos eventos siguen pendientes de sincronizar.",
    errores: [
      {
        situacion: "Me equivoqué al marcar la llegada",
        salida:
          "La aplicación no borra ni corrige un hito registrado, y no indica el canal para corregirlo. " +
          "Avise a coordinación con la hora del registro.",
      },
      {
        situacion: "Aparece «Registre primero {hito}.»",
        salida: "Ese hito va después del que falta. Registre primero el hito indicado.",
      },
      {
        situacion: "Aparece «Este hito ya está registrado.»",
        salida: "No lo vuelva a registrar. Verifique el estado en la ficha.",
      },
      {
        situacion: "Aparece «No se pudo registrar el hito. Recargue la ficha para intentarlo nuevamente.»",
        salida: "Recargue la ficha y verifique si el hito ya quedó marcado antes de repetirlo.",
      },
      {
        situacion: "Aparece «Traslado suspendido: solo se permite la secuencia de regreso, en base y disponible.»",
        salida: "Mientras el traslado esté suspendido, solo puede registrar Regreso, En base y Disponible.",
      },
    ],
  },
  {
    id: "pwa-signos-incidentes",
    titulo: "Control de signos e incidentes",
    roles: ["tripulacion"],
    parrafo: "Registre los controles de signos y los incidentes ocurridos en ruta.",
    pasos: [
      "En la ficha, vaya a la sección «Control de signos».",
      "Complete los valores del control y presione «Registrar control».",
      "Para un incidente, vaya a la sección «Incidente en ruta»: seleccione el «Tipo de incidente», " +
        "escriba la «Descripción del incidente» y presione «Registrar incidente».",
      "Si el incidente impide continuar el traslado, marque «El incidente impide continuar el traslado».",
    ],
    resultado: "Aparece el aviso «Control registrado en este dispositivo: pendiente de sincronizar.» " +
      "o el equivalente para el incidente. Si el incidente impide continuar, el aviso dice que la operadora " +
      "será consultada para suspender el traslado: la suspensión la decide la operadora, no usted.",
    offline:
      "Los controles y los incidentes se guardan en el dispositivo aunque no haya red y se envían " +
      "al volver la conexión.",
    errores: [
      {
        situacion: "Aparece «No se pudo guardar el registro en este dispositivo. Intente nuevamente.»",
        salida: "Vuelva a presionar el botón de registro. Si persiste, avise a coordinación.",
      },
      {
        situacion: "El control o el incidente quedó pendiente de sincronizar",
        salida: "Es normal sin red: se enviará solo al volver la conexión. Verifique el contador de la cola.",
      },
    ],
  },
  {
    id: "pwa-entrega",
    titulo: "Entrega y receptor",
    roles: ["tripulacion"],
    parrafo: "Declare la entrega del paciente en destino con los datos de quien recibe.",
    pasos: [
      "En la ficha, vaya a la sección «Entrega y receptor».",
      "Seleccione el «Recinto de entrega».",
      "Escriba el «Nombre del receptor» y el «Cargo del receptor».",
      "Marque «El receptor conforma la entrega». Si no conforma, escriba la " +
        "«Observación (obligatoria si el receptor no conforma)».",
      "Presione «Registrar entrega».",
    ],
    resultado: "Aparece «Entrega declarada en este dispositivo: pendiente de sincronizar.» " +
      "o la confirmación del servidor.",
    offline:
      "La entrega se guarda en el dispositivo aunque no haya red y se envía al volver la conexión.",
    errores: [
      {
        situacion: "Aparece «La entrega y el receptor ya están registrados.»",
        salida: "La entrega ya quedó guardada: no la registre de nuevo. Verifique el estado en la ficha.",
      },
      {
        situacion: "Aparece «No se pudo cargar el catálogo de recintos. Recargue la ficha para intentarlo nuevamente.»",
        salida: "Recargue la ficha y vuelva a intentarlo.",
      },
      {
        situacion: "Aparece «No se pudo guardar la entrega en este dispositivo. Intente nuevamente.»",
        salida: "Revise los campos y vuelva a presionar «Registrar entrega».",
      },
    ],
  },
  {
    id: "pwa-cierre",
    titulo: "Cierre de la atención",
    roles: ["tripulacion"],
    parrafo: "Cierre la atención cuando todos los registros estén completos.",
    pasos: [
      "En la ficha, vaya a la sección «Cierre de la atención».",
      "Revise el resumen. Si aparece «Faltan {n} registros para cerrar la atención.», complete lo que falta.",
      "Presione «Cerrar atención». En la confirmación, lea «¿Desea cerrar la atención? El cierre queda " +
        "registrado y no se puede deshacer.» y presione «Confirmar cierre». Para volver, presione «Volver».",
    ],
    resultado: "Aparece «Cierre guardado en este dispositivo: pendiente de sincronizar.» " +
      "o la confirmación del servidor.",
    offline:
      "El cierre se guarda en el dispositivo aunque no haya red y se envía al volver la conexión. " +
      "No cierre sesión con eventos pendientes.",
    errores: [
      {
        situacion: "El botón «Cerrar atención» no está disponible",
        salida: "Faltan registros: complete los hitos, controles, entrega o datos que indique el resumen.",
      },
      {
        situacion: "El cierre no se confirma",
        salida: "Verifique su conexión y el contador de la cola. Si el error persiste, avise a coordinación.",
      },
    ],
  },
  {
    id: "imprimir-registro",
    titulo: "Imprimir registro",
    roles: TODOS_LOS_ROLES,
    parrafo:
      "En el historial de una solicitud o en la ficha de atención, presione «Imprimir registro». " +
      "El papel incluye el número de folio o de FAT, la fecha y hora de impresión, y el aviso de piloto " +
      "con datos sintéticos. No se imprimen el menú, los botones ni los bloques de control de signos e " +
      "incidentes, entrega y cierre de la atención.",
    pasos: [
      "Abra el historial de la solicitud o la ficha de atención (FAT).",
      "Presione «Imprimir registro».",
      "En el diálogo de impresión del navegador, elija la impresora y confirme.",
    ],
    resultado: "Se abre el diálogo de impresión con el encabezado de Kintumed, el folio y la fecha y hora.",
    errores: [
      {
        situacion: "No veo «Imprimir registro»",
        salida:
          "El botón aparece solo cuando la solicitud o la ficha cargan por completo. Recargue la página; " +
          "si sigue sin aparecer, avise a coordinación.",
      },
      {
        situacion: "Aparece «No se pudo cargar el historial. Recargue la página para volver a intentarlo.»",
        salida: "Recargue la página. Si vuelve a aparecer, avise a coordinación con el folio de la solicitud.",
      },
    ],
  },
  {
    id: "conexion-sin-internet",
    titulo: "Conexión y guardado sin internet",
    roles: ["tripulacion"],
    parrafo:
      "Cómo funciona el guardado sin conexión en la PWA y qué significan los avisos de estado. " +
      "La consola (bandeja, gestión de cama, indicadores, administración) necesita conexión.",
    pasos: [
      "Si pierde la red, siga trabajando. Verá «Sin conexión: se reintentará al recuperar la red.»: " +
        "los registros se guardan en el dispositivo y se envían solos al volver la conexión.",
      "Lea el contador de la cola. Con dos registros pendientes muestra 2 eventos pendientes de sincronizar; " +
        "sin pendientes, muestra «Todo está guardado y enviado.».",
      "Si hay eventos pendientes y hay red, presione «Reintentar ahora» para forzar el envío.",
      "Si la ficha no tiene copia vigente, verá «Esta ficha no tiene una copia vigente. Conecte el dispositivo " +
        "a una red e intente nuevamente.». Presione «Reintentar».",
    ],
    resultado: "El contador baja a «Todo está guardado y enviado.» cuando el servidor recibe todo.",
    offline:
      "Esta sección resume el modo sin conexión. La PWA funciona con la última copia guardada y muestra " +
      "«Sin conexión: mostrando la última copia guardada.».",
    errores: [
      {
        situacion: "Aparece «Sin conexión: se reintentará al recuperar la red.»",
        salida: "Es normal: los eventos esperan la red y se envían solos.",
      },
      {
        situacion: "Aparece «No se pudieron sincronizar los eventos. Se reintentará automáticamente.»",
        salida: "La aplicación lo reintenta sola. Si el aviso no desaparece, presione «Reintentar ahora».",
      },
      {
        situacion: "Aparece «Sincronizando eventos pendientes.»",
        salida: "Espere. No cierre la pestaña mientras aparezca este aviso.",
      },
      {
        situacion: "Antes de cerrar sesión con registros pendientes",
        salida:
          "Lea el aviso: «Si este dispositivo tiene registros sin sincronizar, cerrar sesión puede impedir " +
          "enviarlos. Confirme solo si no tiene registros pendientes.»",
      },
      {
        situacion: "No puede ingresar a la aplicación",
        salida:
          "Pida ayuda a administración. La pantalla de inicio de sesión indica: " +
          "«Si no puede acceder, contacte al administrador de su unidad.»",
      },
    ],
  },
  {
    id: "solucion-problemas",
    titulo: "Solución de problemas",
    roles: TODOS_LOS_ROLES,
    parrafo:
      "Situaciones frecuentes, con el aviso que verá y qué hacer. Si el problema sigue, avise a coordinación " +
      "con la pantalla, la hora y el mensaje exacto.",
    pasos: [
      "Busque el aviso exacto en esta sección: el texto entre comillas aparece tal cual en la pantalla.",
      "Siga los pasos indicados para ese aviso.",
      "Si el aviso no aparece aquí, recargue la página y vuelva a intentarlo.",
    ],
    resultado: "Encuentra el aviso y sabe qué hacer, o sabe a quién avisar.",
    errores: [
      {
        situacion: "La consola me envía a «Iniciar sesión»",
        salida: "Su sesión venció. Ingrese de nuevo con su cuenta.",
      },
      {
        situacion: "Aparece «La sesión venció sin conexión. Conecte la red y vuelva a ingresar para ver esta ficha.»",
        salida: "Conecte el dispositivo a una red y presione «Volver a ingresar».",
      },
      {
        situacion: "Aparece «La sesión venció. Vuelva a ingresar para sincronizar.»",
        salida:
          "Presione «Volver a ingresar» con red disponible. Los eventos pendientes siguen guardados en el dispositivo.",
      },
      {
        situacion:
          "Aparece «Demasiados intentos fallidos. Su cuenta quedó bloqueada temporalmente; " +
          "intente en {minutos} minutos.»",
        salida: "Espere los minutos indicados en el aviso y vuelva a ingresar. Vea «Iniciar sesión».",
      },
      {
        situacion: "Aparece «El texto parece contener datos personales y no se guardará.»",
        salida:
          "El sistema no guardó el registro. Use solo códigos sintéticos (por ejemplo, PAC-0001), " +
          "presione «Cerrar aviso» y vuelva a registrar.",
      },
      {
        situacion: "Un evento queda «en revisión» y no se envía",
        salida:
          "El servidor no aceptó el evento. Verifique la fecha y la hora del dispositivo: una hora " +
          "adelantada respecto del servidor es rechazada. Recargue la ficha para ver su estado.",
      },
      {
        situacion: "Aparece «{n} en revisión» o «Revise los eventos en revisión»",
        salida:
          "Si el evento sigue en revisión, puede presionar «Descartar eventos en revisión» y luego " +
          "«Confirmar descarte». Se elimina del dispositivo y no se puede recuperar: avise a coordinación antes.",
      },
      {
        situacion: "Aparece «Cierre las otras pestañas de Kintumed y recargue esta página para guardar eventos.»",
        salida: "Hay otra pestaña de Kintumed abierta. Ciérrela y recargue esta página.",
      },
      {
        situacion: "Aparece «La cuenta cambió en otra pestaña.»",
        salida:
          "Los eventos de la cuenta anterior siguen guardados y no se envían con la cuenta actual. " +
          "Vuelva a ingresar con la cuenta anterior para enviarlos.",
      },
      {
        situacion: "Aparece «Esta ficha no tiene una copia vigente.»",
        salida: "Conecte el dispositivo a una red y presione «Reintentar».",
      },
      {
        situacion: "Aparece «El estado reconstruido no coincide con el estado actual de la solicitud.»",
        salida: "Avise a coordinación con el folio de la solicitud. Desde la pantalla no se corrige el historial.",
      },
      {
        situacion: "Aparece «Su contraseña es temporal. Debe cambiarla antes de continuar.»",
        salida: "Cambie la contraseña en «Cambiar contraseña». Mientras sea temporal, no se abren otras pantallas.",
      },
    ],
  },
  {
    id: "limites-piloto",
    titulo: "Límites del piloto y datos",
    roles: TODOS_LOS_ROLES,
    parrafo: "Conozca qué datos puede registrar y para qué no debe usar Kintumed durante el piloto.",
    pasos: [
      "Use solo códigos sintéticos para el paciente, por ejemplo «PAC-0001». Nunca escriba nombre ni RUT.",
      "No use Kintumed para decidir atenciones clínicas. El piloto no reemplaza los sistemas del hospital.",
      "Si el sistema detecta un posible dato personal, no guarda el registro: reemplácelo por un código sintético.",
    ],
    resultado: "Registra solo datos sintéticos y sabe qué hacer si el sistema detecta un dato personal.",
    errores: [
      {
        situacion: "Ingresé un dato real por error y el sistema lo guardó",
        salida:
          "Avise de inmediato a coordinación con la pantalla y la hora. No intente borrarlo: la aplicación " +
          "no borra registros.",
      },
      {
        situacion: "¿Puedo usar Kintumed con pacientes reales?",
        salida:
          "No. El piloto usa datos sintéticos y no está conectado a los sistemas del hospital.",
      },
    ],
  },
  {
    id: "accesibilidad",
    titulo: "Accesibilidad y uso con teclado",
    roles: TODOS_LOS_ROLES,
    parrafo: "Cómo recorrer este manual y Kintumed con teclado, lector de pantalla o un teléfono.",
    pasos: [
      "En este manual, presione Tab al inicio de la página para ver el enlace «Saltar al contenido del manual».",
      "Use Tab para moverse entre botones, enlaces y campos. El elemento activo se marca con un anillo visible.",
      "En «Buscar en el manual», escriba una palabra: el manual muestra solo las secciones que la contienen " +
        "y anuncia cuántas coinciden.",
      "Los botones y enlaces se diseñaron con un área táctil mínima de 44 píxeles para tocarlos con facilidad.",
      "Si su dispositivo pide reducir el movimiento, la aplicación respeta esa preferencia.",
    ],
    resultado: "Recorre el manual y la aplicación con teclado y encuentra cada sección por texto.",
    errores: [
      {
        situacion: "No veo el anillo de foco al usar Tab",
        salida: "Avise a coordinación con el navegador y la pantalla. Es un defecto de la aplicación.",
      },
    ],
  },
];

export const GLOSARIO_MANUAL: readonly EntradaGlosario[] = [
  {
    termino: "Solicitud de traslado",
    definicion:
      "Pedido de traslado de un paciente desde su servicio de origen a un recinto de destino. " +
      "Se identifica con su código sintético y su estado.",
  },
  {
    termino: "Código sintético",
    definicion: "Identificador ficticio del paciente, con el formato PAC-0001. Nunca es un nombre ni un RUT.",
  },
  {
    termino: "Clave de traslado",
    definicion:
      "Categoría del traslado. Si la clave requiere cama, la solicitud se evalúa antes de programarse.",
  },
  {
    termino: "Estados de la solicitud",
    definicion:
      "Registrada, En gestión de cama, Programada, Despachada, En curso, Entregada, Cerrada, Rechazada " +
      "y Suspendida. Cada acción aparece solo en el estado que la permite.",
  },
  {
    termino: "PWA (aplicación de la tripulación)",
    definicion:
      "Versión de Kintumed para el teléfono de la tripulación. Se puede instalar y guarda los registros " +
      "en el dispositivo cuando no hay red.",
  },
  {
    termino: "FAT (ficha de atención)",
    definicion: "Ficha operativa de una atención asignada a una tripulación, con su número de FAT.",
  },
  {
    termino: "Hito",
    definicion:
      "Marca del avance de la atención. Son nueve y se registran en orden: Despacho, Salida, Recepción, " +
      "Transporte, Llegada, Entrega, Regreso, En base y Disponible.",
  },
  {
    termino: "Funciones de la tripulación",
    definicion:
      "Tango (TENS), Charly (conductor) y Otro funcionario. Una tripulación necesita al menos un Tango y un Charly.",
  },
  {
    termino: "Móvil y base",
    definicion: "Móvil es el vehículo asignado al traslado. Cada móvil pertenece a una base del catálogo.",
  },
  {
    termino: "Evento",
    definicion:
      "Registro de una acción, como una solicitud, un hito o un control. " +
      "Los eventos no se editan ni se borran desde la aplicación.",
  },
  {
    termino: "Pendiente de sincronizar",
    definicion:
      "Registro guardado en el dispositivo que todavía no llegó al servidor. Se envía al volver la conexión.",
  },
  {
    termino: "En revisión",
    definicion:
      "Evento que el servidor no aceptó. Aparece en el contador de la cola y solo puede quitarse del " +
      "dispositivo con «Descartar eventos en revisión».",
  },
  {
    termino: "Intento de cupo",
    definicion: "Registro de la respuesta de un recinto a la solicitud de cama: Aceptada, Rechazada o Sin respuesta.",
  },
  {
    termino: "Indicadores: Cumple meta, Bajo meta, Sin medición, Sin línea base, Informativo, Fuente externa",
    definicion:
      "Cumple o Bajo meta comparan el valor con su meta. Sin medición significa que faltan datos. " +
      "Sin línea base significa que no hay período previo para comparar.",
  },
  {
    termino: "Oculto por privacidad",
    definicion: "Valor oculto porque la celda tiene entre 1 y 4 casos, para proteger la confidencialidad.",
  },
  {
    termino: "Código de verificación (hash SHA-256)",
    definicion:
      "Huella digital del archivo exportado. Permite comprobar que el archivo no cambió desde su descarga.",
  },
  {
    termino: "Registro de acceso",
    definicion:
      "Constancia de un ingreso o de un intento denegado, con usuario, fecha y resultado. " +
      "No incluye el contenido de los eventos.",
  },
  {
    termino: "Contraseña temporal",
    definicion:
      "Clave que la consola genera al crear una cuenta o restablecer una contraseña. " +
      "Se muestra una sola vez y la persona la cambia en su primer ingreso.",
  },
  {
    termino: "Verificación en dos pasos",
    definicion:
      "Segundo factor: un código de seis dígitos de una aplicación autenticadora que se pide al iniciar sesión.",
  },
];

export const GRUPOS_INDICE: readonly GrupoIndiceManual[] = [
  {
    titulo: "Acceso",
    ids: [
      "antes-de-empezar",
      "iniciar-sesion",
      "portada",
      "cerrar-sesion",
      "cambiar-contrasena",
      "verificacion-dos-pasos",
      "cierre-por-inactividad",
    ],
  },
  {
    titulo: "Consola de solicitudes",
    ids: ["bandeja-solicitudes", "nueva-solicitud", "detalle-solicitud", "gestion-cama", "historial-solicitud"],
  },
  {
    titulo: "Gestión y administración",
    ids: [
      "indicadores-gestion",
      "exportacion-estadistica",
      "administracion-usuarios",
      "administracion-catalogos",
      "administracion-auditoria",
    ],
  },
  {
    titulo: "PWA de tripulación",
    ids: ["pwa-atenciones", "pwa-hitos", "pwa-signos-incidentes", "pwa-entrega", "pwa-cierre"],
  },
  { titulo: "Modo sin conexión", ids: ["conexion-sin-internet"] },
  { titulo: "Solución de problemas", ids: ["solucion-problemas"] },
  { titulo: "Seguridad y accesibilidad", ids: ["limites-piloto", "accesibilidad"] },
  { titulo: "Referencia", ids: ["imprimir-registro", "glosario"] },
];

export const ID_GLOSARIO_MANUAL = "glosario";

// Secciones y glosario como un solo listado: la página, el índice y el Markdown lo recorren igual.
export const BLOQUES_MANUAL: readonly { id: string; titulo: string }[] = [
  ...SECCIONES_MANUAL.map((seccion) => ({ id: seccion.id, titulo: seccion.titulo })),
  { id: ID_GLOSARIO_MANUAL, titulo: "Glosario" },
];

/** Secciones del manual que aplican al rol indicado, en el orden canónico. */
export function seccionesParaRol(rol: UserRole): readonly SeccionManual[] {
  return SECCIONES_MANUAL.filter((seccion) => seccion.roles.includes(rol));
}
