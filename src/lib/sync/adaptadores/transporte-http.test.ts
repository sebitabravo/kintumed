import { describe, expect, it, vi } from "vitest";
import { crearEventoCola, type EventoCola } from "../cola";
import {
  SesionVencidaError,
  ServidorError,
  SinRedError,
} from "../transporte";
import { crearTransporteHttp } from "./transporte-http";

const UUID = "550e8400-e29b-41d4-a716-446655440000";
const AGREGADO_ID = "550e8400-e29b-41d4-a716-446655440010";
const USUARIO_ID = "550e8400-e29b-41d4-a716-446655440020";
const AHORA = 1_764_000_000_000;

const evento = (cambios: Partial<EventoCola> = {}): EventoCola => ({
  ...crearEventoCola(
    {
      agregado: "atencion",
      agregadoId: AGREGADO_ID,
      tipo: "hito_salida",
      datos: { tipoHito: "salida" },
    },
    {
      usuarioId: USUARIO_ID,
      ahoraMs: AHORA,
      versionManifiesto: "abc123def456",
      generarUuid: () => UUID,
    },
  ),
  ...cambios,
});

const respuesta = (cuerpo: unknown, status = 200): Response =>
  new Response(JSON.stringify(cuerpo), {
    status,
    headers: { "Content-Type": "application/json" },
  });

describe("crearTransporteHttp", () => {
  it("envía el lote a /api/sync con el contrato de eventos", async () => {
    const solicitar = vi.fn(async () =>
      respuesta({ resultados: [{ id: UUID, estado: "aceptado" }] }),
    ) as unknown as typeof fetch;
    const transporte = crearTransporteHttp(solicitar);

    const resultados = await transporte.enviar([evento()]);

    expect(solicitar).toHaveBeenCalledWith("/api/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        eventos: [
          {
            id: UUID,
            agregado: "atencion",
            agregadoId: AGREGADO_ID,
            tipo: "hito_salida",
            ocurridoEn: new Date(AHORA).toISOString(),
            datos: { tipoHito: "salida" },
          },
        ],
      }),
    });
    expect(resultados).toEqual([{ id: UUID, estado: "aceptado" }]);
  });

  it("no envía la versión del manifiesto ni datos internos de la cola", async () => {
    const solicitar = vi.fn(async () => respuesta({ resultados: [] })) as unknown as typeof fetch;
    const transporte = crearTransporteHttp(solicitar);

    await transporte.enviar([evento({ intentos: 4, proximoIntentoEn: AHORA + 60_000 })]);

    const cuerpo = JSON.parse(String(vi.mocked(solicitar).mock.calls[0]?.[1]?.body)) as {
      eventos: Record<string, unknown>[];
    };
    expect(Object.keys(cuerpo.eventos[0] ?? {})).toEqual([
      "id",
      "agregado",
      "agregadoId",
      "tipo",
      "ocurridoEn",
      "datos",
    ]);
  });

  it("conserva el mismo UUID cuando el evento se reenvía", async () => {
    const solicitar = vi.fn(async () =>
      respuesta({ resultados: [{ id: UUID, estado: "duplicado" }] }),
    ) as unknown as typeof fetch;
    const transporte = crearTransporteHttp(solicitar);
    const original = evento();

    await transporte.enviar([original]);
    await transporte.enviar([original]);

    const cuerpos = vi.mocked(solicitar).mock.calls.map(
      ([, init]) => JSON.parse(String(init?.body)) as { eventos: { id: string }[] },
    );
    expect(cuerpos.map((cuerpo) => cuerpo.eventos[0]?.id)).toEqual([UUID, UUID]);
  });

  it("convierte un 401 en sesión vencida", async () => {
    const solicitar = vi.fn(async () => respuesta({ error: "sesion_requerida" }, 401)) as unknown as typeof fetch;

    await expect(crearTransporteHttp(solicitar).enviar([evento()])).rejects.toBeInstanceOf(
      SesionVencidaError,
    );
  });

  it("convierte un 5xx en error de servidor reintentable", async () => {
    const solicitar = vi.fn(async () => respuesta({ error: "error_interno" }, 503)) as unknown as typeof fetch;

    await expect(crearTransporteHttp(solicitar).enviar([evento()])).rejects.toMatchObject({
      name: "ServidorError",
      status: 503,
    });
  });

  it("convierte un rechazo de red en error sin red", async () => {
    const solicitar = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    }) as unknown as typeof fetch;

    await expect(crearTransporteHttp(solicitar).enviar([evento()])).rejects.toBeInstanceOf(
      SinRedError,
    );
  });

  it("rechaza una respuesta que no cumple el contrato", async () => {
    const solicitar = vi.fn(async () => respuesta({ resultados: [{ id: "no-uuid", estado: "otro" }] })) as
      unknown as typeof fetch;

    await expect(crearTransporteHttp(solicitar).enviar([evento()])).rejects.toBeInstanceOf(
      ServidorError,
    );
  });

  it("rechaza una respuesta que no es JSON", async () => {
    const solicitar = vi.fn(async () => new Response("texto", { status: 200 })) as unknown as typeof fetch;

    await expect(crearTransporteHttp(solicitar).enviar([evento()])).rejects.toBeInstanceOf(
      ServidorError,
    );
  });
});
