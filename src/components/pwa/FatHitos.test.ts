import { describe, expect, it, vi } from "vitest";
import { cambiarChecklist, registrarHito } from "./FatHitos";

const ATENCION_ID = "00000000-0000-4000-8000-000000000201";

describe("acciones de la FAT", () => {
  it("envía el hito siguiente al endpoint de la atención con hora e id del dispositivo", async () => {
    const solicitar = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      ok: true,
      hito: {
        id: "00000000-0000-4000-8000-000000001999",
        tipoHito: "salida",
        ocurridoEn: "2026-10-26T13:07:00.000Z",
      },
    }), { status: 201 }));

    await registrarHito(
      solicitar as typeof fetch,
      ATENCION_ID,
      "salida",
      "00000000-0000-4000-8000-000000001999",
      "2026-10-26T13:07:00.000Z",
    );

    expect(solicitar).toHaveBeenCalledWith(`/api/atenciones/${ATENCION_ID}/hitos`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: "00000000-0000-4000-8000-000000001999",
        tipoHito: "salida",
        ocurridoEn: "2026-10-26T13:07:00.000Z",
      }),
    });
  });

  it.each([
    [true, "POST"],
    [false, "DELETE"],
  ] as const)("%s una marca de checklist con %s", async (marcado, method) => {
    const solicitar = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));

    await cambiarChecklist(solicitar as typeof fetch, ATENCION_ID, "documento", 7, marcado);

    expect(solicitar).toHaveBeenCalledWith(`/api/atenciones/${ATENCION_ID}/checklist`, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tipo: "documento", itemId: 7, marcado }),
    });
  });

  it("rechaza una respuesta de error del endpoint para mostrarla en la isla", async () => {
    const solicitar = vi.fn().mockResolvedValue(new Response("{}", { status: 409 }));

    await expect(
      cambiarChecklist(solicitar as typeof fetch, ATENCION_ID, "preparacion", 2, true),
    ).rejects.toThrow("No se pudo actualizar la lista de verificación.");
  });
});
