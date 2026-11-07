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
      signal: expect.any(AbortSignal),
      body: JSON.stringify({
        eventos: [
          {
            id: UUID,
            usuarioId: USUARIO_ID,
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
      "usuarioId",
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

  it("aborta y lanza SinRedError cuando fetch nunca resuelve tras 15 s y permite reintento exitoso", async () => {
    vi.useFakeTimers();
    try {
      let llamado = 0;
      const solicitar = vi.fn((_url: string, init?: RequestInit) => {
        llamado++;
        if (llamado === 1) {
          return new Promise<Response>((_, reject) => {
            init?.signal?.addEventListener("abort", () => {
              const err = new Error("The operation was aborted.");
              err.name = "AbortError";
              reject(err);
            });
          });
        }
        return Promise.resolve(respuesta({ resultados: [{ id: UUID, estado: "aceptado" }] }));
      }) as unknown as typeof fetch;

      const transporte = crearTransporteHttp({ solicitar });
      const promesaEnvio = transporte.enviar([evento()]);

      vi.advanceTimersByTime(15_000);
      await expect(promesaEnvio).rejects.toBeInstanceOf(SinRedError);

      const exito = await transporte.enviar([evento()]);
      expect(exito).toEqual([{ id: UUID, estado: "aceptado" }]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("aborta y lanza SinRedError cuando json() queda colgado tras 15 s", async () => {
    vi.useFakeTimers();
    try {
      const respuestaColgada = {
        ok: true,
        status: 200,
        json: () => new Promise<unknown>(() => {}),
      } as unknown as Response;

      const solicitar = vi.fn(async () => respuestaColgada) as unknown as typeof fetch;
      const transporte = crearTransporteHttp({ solicitar });

      const promesaEnvio = transporte.enviar([evento()]);
      vi.advanceTimersByTime(15_000);

      await expect(promesaEnvio).rejects.toBeInstanceOf(SinRedError);
    } finally {
      vi.useRealTimers();
    }
  });

  it("cancela el temporizador al recibir respuesta exitosa", async () => {
    vi.useFakeTimers();
    try {
      const solicitar = vi.fn(async () =>
        respuesta({ resultados: [{ id: UUID, estado: "aceptado" }] }),
      ) as unknown as typeof fetch;
      const transporte = crearTransporteHttp({ solicitar });

      await transporte.enviar([evento()]);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("la petición incluye signal y Content-Type", async () => {
    const solicitar = vi.fn(async () =>
      respuesta({ resultados: [{ id: UUID, estado: "aceptado" }] }),
    ) as unknown as typeof fetch;
    const transporte = crearTransporteHttp({ solicitar });

    await transporte.enviar([evento()]);

    const init = vi.mocked(solicitar).mock.calls[0]?.[1];
    expect(init?.headers).toEqual({ "Content-Type": "application/json" });
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it.each([400, 403, 404, 408, 409, 413, 422, 429, 500])(
    "ServidorError conserva status %i",
    async (status) => {
      const solicitar = vi.fn(async () =>
        respuesta({ error: "fallo" }, status),
      ) as unknown as typeof fetch;
      const transporte = crearTransporteHttp({ solicitar });

      await expect(transporte.enviar([evento()])).rejects.toMatchObject({
        name: "ServidorError",
        status,
      });
    },
  );
});
