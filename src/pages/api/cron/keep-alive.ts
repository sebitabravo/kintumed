import type { APIRoute } from "astro";
import { GET as checkHealthEndpoint } from "../health";
import { authorize } from "./_auth";

// El handler de salud ya usa checkHealth con las sondas reales de Postgres y Auth.
export const GET: APIRoute = (context) => authorize(context.request) ?? checkHealthEndpoint(context);
