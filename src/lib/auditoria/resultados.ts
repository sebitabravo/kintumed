// Vocabulario de `resultado` en auditoria_acceso. Lo escriben triggers y RPC (migraciones 00005, 00031 y 00055).
// Cada opción abarca sus variantes de base, o el filtro omitiría filas de administración. «correcto» se
// suma porque la pantalla ya lo rotula como éxito.
export type GrupoResultado = "finalizado" | "alerta";

export interface OpcionResultadoAuditoria {
  valores: readonly string[];
  etiqueta: string;
  etiquetaFiltro: string;
  grupo: GrupoResultado;
}

export const RESULTADOS_AUDITORIA = {
  exito: {
    valores: ["exito", "ok", "correcto"],
    etiqueta: "Correcto",
    etiquetaFiltro: "Solo correctos",
    grupo: "finalizado",
  },
  rechazo: {
    valores: ["rechazo", "rechazado"],
    etiqueta: "Rechazado",
    etiquetaFiltro: "Solo rechazados",
    grupo: "alerta",
  },
} as const satisfies Record<string, OpcionResultadoAuditoria>;

export type ResultadoFiltroAuditoria = keyof typeof RESULTADOS_AUDITORIA;
