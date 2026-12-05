import type { APIContext } from "astro";
import { vi } from "vitest";

export const ORIGEN_PRUEBA = "http://localhost:4321";

export interface OpcionesContextoApi {
  ruta: string;
  formulario?: Record<string, string>;
  json?: unknown;
  // undefined usa el origen de la app; null no envía cabecera Origin.
  origen?: string | null;
  locals?: Record<string, unknown>;
}

export function crearContextoApi(opciones: OpcionesContextoApi): { context: APIContext; redirect: ReturnType<typeof vi.fn> } {
  const url = new URL(`${ORIGEN_PRUEBA}${opciones.ruta}`);
  const cabeceras = new Headers();
  const origen = opciones.origen === undefined ? ORIGEN_PRUEBA : opciones.origen;
  if (origen) cabeceras.set("origin", origen);
  let cuerpo: string | undefined;
  if (opciones.json !== undefined) {
    cabeceras.set("content-type", "application/json");
    cuerpo = JSON.stringify(opciones.json);
  } else if (opciones.formulario) {
    cabeceras.set("content-type", "application/x-www-form-urlencoded");
    cuerpo = new URLSearchParams(opciones.formulario).toString();
  }
  const request = new Request(url, { method: "POST", headers: cabeceras, body: cuerpo });
  const redirect = vi.fn((destino: string, status = 302) => new Response(null, { status, headers: { Location: destino } }));
  const context = {
    url,
    request,
    clientAddress: "127.0.0.1",
    cookies: { get: vi.fn(), set: vi.fn(), delete: vi.fn() },
    locals: opciones.locals ?? {},
    redirect,
  } as unknown as APIContext;
  return { context, redirect };
}
