import type { UserRole } from "@/db/enums";

export interface PasoPrimerosPasos {
  titulo: string;
  descripcion: string;
  seccionManual: string;
}

// Orden del flujo real de cada rol. Cada seccionManual es un id de SECCIONES_MANUAL: la prueba
// verifica que exista y que liste el rol. El límite de cinco cabe en una pantalla móvil.
export const PRIMEROS_PASOS: Record<UserRole, readonly PasoPrimerosPasos[]> = {
  operadora: [
    {
      titulo: "Revisar la bandeja",
      descripcion: "Busque y filtre las solicitudes por estado, clave o texto antes de actuar sobre ellas.",
      seccionManual: "bandeja-solicitudes",
    },
    {
      titulo: "Registrar una solicitud",
      descripcion: "Ingrese el código sintético del paciente y los datos de origen y destino.",
      seccionManual: "nueva-solicitud",
    },
    {
      titulo: "Evaluar y programar",
      descripcion: "Desde el detalle, evalúe la solicitud y fije la programación, el móvil y la tripulación.",
      seccionManual: "detalle-solicitud",
    },
    {
      titulo: "Seguir el historial",
      descripcion: "Consulte los eventos registrados de cada solicitud, con su folio y sus fechas.",
      seccionManual: "historial-solicitud",
    },
  ],
  gestor_cama: [
    {
      titulo: "Confirmar el cupo",
      descripcion: "Revise las solicitudes en espera y registre cada intento de cupo en el recinto de destino.",
      seccionManual: "gestion-cama",
    },
    {
      titulo: "Consultar la bandeja",
      descripcion: "En la bandeja general de solicitudes, busque por folio o estado cuando necesite su contexto completo.",
      seccionManual: "bandeja-solicitudes",
    },
    {
      titulo: "Revisar el historial",
      descripcion: "Antes de decidir, consulte los eventos registrados de la solicitud.",
      seccionManual: "historial-solicitud",
    },
  ],
  jefatura: [
    {
      titulo: "Revisar indicadores",
      descripcion: "Compare cada indicador con su meta para el período elegido.",
      seccionManual: "indicadores-gestion",
    },
    {
      titulo: "Exportar estadística",
      descripcion: "Consulte el registro agregado mensual, sin identificadores, que alimenta la planilla de la unidad.",
      seccionManual: "exportacion-estadistica",
    },
    {
      titulo: "Consultar la bandeja",
      descripcion: "Revise las solicitudes en solo lectura: puede consultar y filtrar, sin ejecutar acciones.",
      seccionManual: "bandeja-solicitudes",
    },
    {
      titulo: "Revisar la auditoría de accesos",
      descripcion: "Verifique quién accedió, cuándo y con qué resultado.",
      seccionManual: "administracion-auditoria",
    },
  ],
  admin: [
    {
      titulo: "Administrar usuarios",
      descripcion: "Cree cuentas, cambie el rol o el estado de cada cuenta y cierre sus sesiones activas.",
      seccionManual: "administracion-usuarios",
    },
    {
      titulo: "Administrar catálogos",
      descripcion: "Agregue o desactive claves, recintos, móviles, bases y requerimientos.",
      seccionManual: "administracion-catalogos",
    },
    {
      titulo: "Revisar la auditoría de accesos",
      descripcion: "Verifique quién accedió, cuándo y con qué resultado. Los registros no muestran el contenido.",
      seccionManual: "administracion-auditoria",
    },
  ],
  auditor: [
    {
      titulo: "Consultar la bandeja",
      descripcion: "Revise las solicitudes en solo lectura, con su estado y su historial.",
      seccionManual: "bandeja-solicitudes",
    },
    {
      titulo: "Revisar el historial",
      descripcion: "Consulte los eventos registrados de cada solicitud, sin modificarlos.",
      seccionManual: "historial-solicitud",
    },
    {
      titulo: "Revisar exportaciones",
      descripcion: "Consulte el registro agregado mensual. Solo jefatura genera archivos.",
      seccionManual: "exportacion-estadistica",
    },
  ],
  tripulacion: [
    {
      titulo: "Revisar las atenciones asignadas",
      descripcion: "Abra cada FAT asignada a su equipo para ver origen, destino, móvil y programación.",
      seccionManual: "pwa-atenciones",
    },
    {
      titulo: "Registrar hitos, signos e incidentes",
      descripcion: "Avance el traslado en orden y registre los controles de signos y los incidentes en ruta.",
      seccionManual: "pwa-hitos",
    },
    {
      titulo: "Declarar la entrega",
      descripcion: "Registre la entrega del paciente en destino con los datos de quien recibe.",
      seccionManual: "pwa-entrega",
    },
    {
      titulo: "Cerrar la atención",
      descripcion: "Cierre la atención cuando todos los registros estén completos.",
      seccionManual: "pwa-cierre",
    },
    {
      titulo: "Trabajar sin conexión",
      descripcion: "Vea cómo se guardan los registros sin internet y qué significan los indicadores de estado.",
      seccionManual: "conexion-sin-internet",
    },
  ],
};

export function pasosPrimerosPasos(rol: UserRole): readonly PasoPrimerosPasos[] {
  return PRIMEROS_PASOS[rol];
}

export function hrefPaso(paso: PasoPrimerosPasos): string {
  return `/manual#${paso.seccionManual}`;
}
