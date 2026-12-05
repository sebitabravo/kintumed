// Vista inicial por rol (Informe 2, CU-01: «redirige a la vista del rol»). El Informe no fija cada pantalla:
// estas decisiones son del dueño (registro en docs/decisiones.md, D-62).
import type { UserRole } from "@/db/enums";

export type VistaInicial =
  | { tipo: "ruta"; ruta: string }
  | { tipo: "inicio" };

export function vistaInicial(rol: UserRole): VistaInicial {
  switch (rol) {
    case "operadora":
      // KIN-011: la bandeja es la vista inicial de la operadora (D-62).
      return { tipo: "ruta", ruta: "/consola/solicitudes" };
    case "gestor_cama":
      return { tipo: "ruta", ruta: "/consola/cama" };
    case "admin":
      return { tipo: "ruta", ruta: "/admin" };
    case "jefatura":
      return { tipo: "ruta", ruta: "/consola/indicadores" };
    case "auditor":
      return { tipo: "inicio" };
    case "tripulacion":
      return { tipo: "ruta", ruta: "/pwa/atenciones" };
  }
}

// Ruta donde el rol aterriza. «inicio» (auditor) cae en la consola, igual que src/pages/pwa/index.astro.
export function rutaVistaInicial(rol: UserRole): string {
  const vista = vistaInicial(rol);
  return vista.tipo === "ruta" ? vista.ruta : "/consola";
}
