import { MILESTONE_TYPES } from "../../db/enums.ts";

export type DatosCierre = {
  hitos: readonly string[];
  entrega: boolean;
  controles: number;
};

// Espejo de public.atencion_faltantes_cierre (00048): mismo orden y mismos códigos (D-106).
export function faltantesCierre({ hitos, entrega, controles }: DatosCierre): string[] {
  const registrados = new Set(hitos);
  const faltantes: string[] = MILESTONE_TYPES.filter((codigo) => !registrados.has(codigo)).map(
    (codigo) => `hito_${codigo}`,
  );
  if (!entrega) faltantes.push("entrega");
  if (controles < 1) faltantes.push("control_signos");
  return faltantes;
}

export function puedeCerrarAtencion(datos: DatosCierre): boolean {
  return faltantesCierre(datos).length === 0;
}

const ETIQUETAS_FALTANTE: Record<string, string> = {
  hito_despacho: "Hito de despacho",
  hito_salida: "Hito de salida",
  hito_recepcion: "Hito de recepción",
  hito_transporte: "Hito de transporte",
  hito_llegada: "Hito de llegada",
  hito_entrega: "Hito de entrega",
  hito_regreso: "Hito de regreso",
  hito_en_base: "Hito en base",
  hito_disponible: "Hito disponible",
  entrega: "Registro del receptor",
  control_signos: "Al menos un control de signos",
};

export function etiquetaFaltante(codigo: string): string {
  return ETIQUETAS_FALTANTE[codigo] ?? codigo;
}

export type EventoColaCierre = {
  agregadoId: string;
  tipo: string;
  estado: "pendiente" | "en_revision";
};

// Solo los eventos pendientes cubren un faltante: uno en revisión ya fue rechazado por el servidor (RF-38).
export function faltantesTrasCola(
  faltantesServidor: readonly string[],
  eventos: readonly EventoColaCierre[],
  atencionId: string,
): string[] {
  const encolados = new Set(
    eventos
      .filter((evento) => evento.agregadoId === atencionId && evento.estado === "pendiente")
      .map((evento) => evento.tipo),
  );
  return faltantesServidor.filter((codigo) => !encolados.has(codigo));
}

export function estadoCierreEnCola(
  eventos: readonly EventoColaCierre[],
  atencionId: string,
): "ninguno" | "pendiente" | "en_revision" {
  const cierres = eventos.filter(
    (evento) => evento.agregadoId === atencionId && evento.tipo === "cerrar_atencion",
  );
  if (cierres.some((evento) => evento.estado === "pendiente")) return "pendiente";
  return cierres.some((evento) => evento.estado === "en_revision") ? "en_revision" : "ninguno";
}

// Todos los códigos que exige el cierre, en el orden de la función SQL.
export const CODIGOS_CIERRE: readonly string[] = faltantesCierre({ hitos: [], entrega: false, controles: 0 });
