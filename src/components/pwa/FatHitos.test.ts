import { describe, expect, it, vi } from "vitest";
import type { Fat } from "@/lib/supabase/fat";
import FatHitos, { cambiarChecklist, registrarHito } from "./FatHitos";

vi.mock("preact/hooks", () => ({
  useState: (valor: unknown) => [valor, () => undefined],
}));

const ATENCION_ID = "00000000-0000-4000-8000-000000000201";
const CODIGOS_HITO = [
  "despacho",
  "salida",
  "recepcion",
  "transporte",
  "llegada",
  "entrega",
  "regreso",
  "en_base",
  "disponible",
];

const fatConHitoRegistrado: Fat = {
  id: ATENCION_ID,
  numero: 7072,
  estado: "despachada",
  pacienteCodigo: "PAC-0001",
  origen: "Recinto sintético · Servicio sintético",
  destino: "Destino sintético",
  programadaPara: null,
  tipoMovil: "Básico",
  hitos: CODIGOS_HITO.map((codigo, indice) => ({
    id: codigo,
    codigo,
    orden: indice + 1,
    registrado: indice === 0
      ? { id: "00000000-0000-4000-8000-000000001999", ocurridoEn: "2026-10-26T13:07:00.000Z" }
      : null,
  })),
  documentos: [],
  preparaciones: [],
  requerimientos: [],
};

type Nodo = { props?: { id?: unknown; children?: unknown } };

const buscarPorId = (nodo: unknown, id: string): unknown => {
  if (Array.isArray(nodo)) return nodo.map((hijo) => buscarPorId(hijo, id)).find(Boolean);
  if (!nodo || typeof nodo !== "object") return undefined;
  const props = (nodo as Nodo).props;
  return props?.id === id ? nodo : buscarPorId(props?.children, id);
};

const textoNodo = (nodo: unknown): string => {
  if (typeof nodo === "string" || typeof nodo === "number") return String(nodo);
  if (Array.isArray(nodo)) return nodo.map(textoNodo).join("");
  if (!nodo || typeof nodo !== "object") return "";
  return textoNodo((nodo as Nodo).props?.children);
};

describe("acciones de la FAT", () => {
  it("muestra la hora localizada del hito con un solo punto final", () => {
    const elemento = FatHitos({ fat: fatConHitoRegistrado });
    const mensaje = textoNodo(buscarPorId(elemento, "hito-1-estado"));

    expect(mensaje).toMatch(/^Hito registrado el .+\.$/);
    expect(mensaje).not.toMatch(/\.\.$/);
  });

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
