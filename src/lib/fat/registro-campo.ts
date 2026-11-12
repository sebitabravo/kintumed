import { esquemaControlSignos, type ControlSignos } from "./signos";
import { esquemaIncidenteSync, type IncidenteSync } from "./incidente";

export type ErroresCampo = Record<string, string>;
export type ResultadoFormulario<T> = { ok: true; datos: T } | { ok: false; errores: ErroresCampo };

// Mismo criterio que la base (propuesta P-1 de D-104): controles e incidentes solo en ruta.
export const ESTADOS_EN_RUTA: readonly string[] = ["despachada", "en_curso"];

export function enRuta(estadoAtencion: string): boolean {
  return ESTADOS_EN_RUTA.includes(estadoAtencion);
}

const CAMPOS_CONTROL = [
  "fc",
  "sat",
  "glasgow",
  "paSistolica",
  "paDiastolica",
  "fr",
  "temperatura",
  "hgt",
] as const;

// Los formularios entregan texto. La coma decimal chilena se acepta y un campo vacío no cuenta.
export function leerNumeroCampo(valor: string): number | undefined {
  const limpio = valor.trim();
  if (limpio === "") return undefined;
  return Number(limpio.replace(",", "."));
}

function primerErrorPorCampo(
  issues: readonly { path: readonly PropertyKey[]; message: string }[],
): ErroresCampo {
  const errores: ErroresCampo = {};
  for (const issue of issues) {
    const campo = String(issue.path[0] ?? "general");
    errores[campo] ??= issue.message;
  }
  return errores;
}

export function construirControlSignos(
  valores: Partial<Record<(typeof CAMPOS_CONTROL)[number], string>>,
): ResultadoFormulario<ControlSignos> {
  const entrada: Record<string, number> = {};
  for (const campo of CAMPOS_CONTROL) {
    const numero = leerNumeroCampo(valores[campo] ?? "");
    if (numero !== undefined) entrada[campo] = numero;
  }
  if (Object.keys(entrada).length === 0) {
    return { ok: false, errores: { general: "Ingrese al menos un signo vital." } };
  }
  const validado = esquemaControlSignos.safeParse(entrada);
  if (!validado.success) return { ok: false, errores: primerErrorPorCampo(validado.error.issues) };
  return { ok: true, datos: validado.data };
}

export function construirIncidente(valores: {
  tipoIncidenteId: string;
  impideContinuar: boolean;
}): ResultadoFormulario<IncidenteSync> {
  const tipo = leerNumeroCampo(valores.tipoIncidenteId);
  if (tipo === undefined) {
    return { ok: false, errores: { tipoIncidenteId: "Seleccione el tipo de incidente." } };
  }
  const validado = esquemaIncidenteSync.safeParse({
    tipoIncidenteId: tipo,
    impideContinuar: valores.impideContinuar,
  });
  if (!validado.success) return { ok: false, errores: primerErrorPorCampo(validado.error.issues) };
  return { ok: true, datos: validado.data };
}
