import type { APIRoute } from "astro";
import { medirSalud, responderSalud } from "./estado/_sondas";

export const GET: APIRoute = async ({ url }) => {
  // Sonda ligera de proceso (sin consultar BD ni Auth) para balanceadores y chequeos de vida.
  if (url.searchParams.get("probe") === "liveness") {
    return new Response(JSON.stringify({ estado: "ok", sonda: "liveness" }), {
      status: 200,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    });
  }
  return responderSalud(await medirSalud());
};
