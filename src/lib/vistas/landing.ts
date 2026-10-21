// Vista inicial por rol (Informe 2, CU-01: «redirige a la vista del rol»). El Informe no fija cada pantalla:
// estas decisiones son del dueño (registro en docs/decisiones.md, D-62).
import type { UserRole } from "@/db/enums";

export type VistaInicial =
  | { tipo: "ruta"; ruta: string }
  | { tipo: "pendiente"; issues: readonly string[] };

export function vistaInicial(rol: UserRole): VistaInicial {
  switch (rol) {
    // TODO(KIN-011, #17): cuando exista la bandeja, operadora aterriza en /consola/solicitudes (CU-08).
    case "operadora":
      return { tipo: "ruta", ruta: "/consola/solicitudes/nueva" };
    case "gestor_cama":
      return { tipo: "ruta", ruta: "/consola/cama" };
    case "admin":
      return { tipo: "ruta", ruta: "/admin" };
    case "jefatura":
      return { tipo: "pendiente", issues: ["KIN-011 · #17 bandeja", "KIN-012 · #18 historial", "KIN-026 · #32 indicadores"] };
    case "auditor":
      return { tipo: "pendiente", issues: ["KIN-029 · #35 auditoría", "KIN-012 · #18 historial"] };
    case "tripulacion":
      return { tipo: "pendiente", issues: ["KIN-016 · #22 PWA instalable"] };
  }
}
