import type { APIRoute } from "astro";
import { medirSalud, responderSalud } from "./estado/_sondas";

export const GET: APIRoute = async () => responderSalud(await medirSalud());
