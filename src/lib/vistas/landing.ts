// Vista inicial por rol (Informe 2, CU-01: «redirige a la vista del rol»). El Informe no fija cada pantalla:
// estas decisiones son del dueño (registro en docs/decisiones.md, D-62).
import type { UserRole } from "@/db/enums";

export type VistaInicial =
  | { tipo: "ruta"; ruta: string }
  | { tipo: "pendiente"; issues: readonly string[] };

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
      // La bandeja ya existe (KIN-011); la vista de jefatura sigue pendiente de historial e indicadores.
      return { tipo: "pendiente", issues: ["KIN-012 · #18 historial", "KIN-026 · #32 indicadores"] };
    case "auditor":
      return { tipo: "pendiente", issues: ["KIN-029 · #35 auditoría", "KIN-012 · #18 historial"] };
    case "tripulacion":
      return { tipo: "pendiente", issues: ["KIN-016 · #22 PWA instalable"] };
  }
}
