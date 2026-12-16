import type { UserRole } from "@/db/enums";

export interface EnlaceNavegacion {
  texto: string;
  href: string;
}

export const ETIQUETA_ROL: Record<UserRole, string> = {
  operadora: "Operadora",
  gestor_cama: "Gestor de cama",
  tripulacion: "Tripulación",
  jefatura: "Jefatura",
  admin: "Administrador",
  auditor: "Auditor",
};

const CERRAR_SESION: EnlaceNavegacion = { texto: "Cerrar sesión", href: "/logout" };
const AYUDA_MANUAL: EnlaceNavegacion = { texto: "Ayuda", href: "/manual" };
const MI_CUENTA: EnlaceNavegacion = { texto: "Mi cuenta", href: "/cuenta" };

// Enlaces de la cabecera por rol. Los placeholders de vistas pendientes apuntan a su pantalla de inicio.
export function enlacesDeNavegacion(rol: UserRole): EnlaceNavegacion[] {
  switch (rol) {
    case "admin":
      return [
        { texto: "Inicio", href: "/admin" },
        { texto: "Bandeja", href: "/consola/solicitudes" },
        { texto: "Exportación", href: "/consola/exportacion" },
        { texto: "Usuarios", href: "/admin/usuarios" },
        { texto: "Auditoría", href: "/admin/auditoria" },
        { texto: "Catálogos", href: "/admin/catalogos" },
        MI_CUENTA,
        AYUDA_MANUAL,
        CERRAR_SESION,
      ];
    case "operadora":
      return [
        { texto: "Bandeja", href: "/consola/solicitudes" },
        { texto: "Nueva solicitud", href: "/consola/solicitudes/nueva" },
        MI_CUENTA,
        AYUDA_MANUAL,
        CERRAR_SESION,
      ];
    case "gestor_cama":
      return [
        { texto: "Gestión de cama", href: "/consola/cama" },
        { texto: "Bandeja", href: "/consola/solicitudes" },
        MI_CUENTA,
        AYUDA_MANUAL,
        CERRAR_SESION,
      ];
    case "jefatura":
      return [
        { texto: "Indicadores", href: "/consola/indicadores" },
        { texto: "Bandeja", href: "/consola/solicitudes" },
        { texto: "Exportación", href: "/consola/exportacion" },
        { texto: "Auditoría", href: "/admin/auditoria" },
        MI_CUENTA,
        AYUDA_MANUAL,
        CERRAR_SESION,
      ];
    case "auditor":
      return [
        { texto: "Inicio", href: "/consola" },
        { texto: "Bandeja", href: "/consola/solicitudes" },
        { texto: "Exportación", href: "/consola/exportacion" },
        MI_CUENTA,
        AYUDA_MANUAL,
        CERRAR_SESION,
      ];
    case "tripulacion":
      return [{ texto: "Inicio", href: "/pwa/atenciones" }, MI_CUENTA, AYUDA_MANUAL, CERRAR_SESION];
  }
}