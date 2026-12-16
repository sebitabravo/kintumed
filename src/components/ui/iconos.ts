export type NombreIcono =
  | "inicio"
  | "solicitud"
  | "cama"
  | "usuarios"
  | "catalogos"
  | "salir"
  | "menu"
  | "cerrar"
  | "flecha-izquierda"
  | "flecha-derecha"
  | "reloj"
  | "edificio"
  | "clave"
  | "check"
  | "alerta"
  | "info"
  | "escudo"
  | "persona"
  | "hospital"
  | "traslado"
  | "documento"
  | "graficos"
  | "descargar"
  | "sincronizar"
  | "ojo"
  | "ojo-cerrado";

export const ICONO_NAVEGACION: Record<string, NombreIcono> = {
  "/admin": "inicio",
  "/admin/usuarios": "usuarios",
  "/admin/catalogos": "catalogos",
  "/admin/auditoria": "escudo",
  "/consola": "inicio",
  "/consola/solicitudes": "documento",
  "/consola/solicitudes/nueva": "solicitud",
  "/consola/cama": "cama",
  "/consola/indicadores": "graficos",
  "/consola/exportacion": "descargar",
  "/cuenta": "persona",
  "/pwa/atenciones": "inicio",
  "/manual": "info",
};
