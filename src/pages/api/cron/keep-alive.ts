import type { APIRoute } from "astro";
import { COMPONENTES } from "@/lib/estado/dominio";
import { aplicarRetencionMuestras, guardarMuestra } from "../estado/_servidor";
import { medirSalud, responderSalud } from "../estado/_sondas";
import { authorize } from "./_auth";

export const GET: APIRoute = async ({ request }) => {
  const rechazo = authorize(request);
  if (rechazo) return rechazo;

  const salud = await medirSalud();
  const resultados = await Promise.allSettled([
    ...COMPONENTES.map((componente) => guardarMuestra(componente, salud[componente])),
    aplicarRetencionMuestras(Date.now()),
  ]);
  if (resultados.some((resultado) => resultado.status === "rejected")) {
    console.warn("[cron/keep-alive] No se pudo completar el registro o la retención de sondas.");
  }
  return responderSalud(salud);
};
