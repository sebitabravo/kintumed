import type { APIContext } from "astro";
import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as exportacionGet, POST as exportacionPost } from "./api/exportacion";

const adaptador = vi.hoisted(() => ({
  cargarOrigenExportacion: vi.fn(),
  registrarExportacion: vi.fn(),
  listarExportaciones: vi.fn(),
}));

vi.mock("@/lib/supabase/exportacion", () => adaptador);

const ORIGEN = {
  ok: true as const,
  filas: [
    {
      recibidaEn: "2026-11-05T12:00:00.000Z",
      claveId: 6,
      recintoNombre: "DOMICILIO TEMUCO",
      tipoMovilNombre: "BASICO",
      baseCodigo: "13",
    },
  ],
};

const crearContexto = (opciones: {
  usuario?: { id: string; rol: string } | null;
  ruta?: string;
  origen?: string;
  metodo?: "GET" | "POST";
} = {}) => {
  const url = new URL(`http://localhost:4321${opciones.ruta ?? "/api/exportacion"}`);
  const headers: Record<string, string> = {};
  if (opciones.origen) headers.Origin = opciones.origen;
  return {
    url,
    request: new Request(url, {
      headers, method: opciones.metodo,
      body: opciones.metodo === "POST" ? url.searchParams : undefined,
    }),
    locals: {
      user: opciones.usuario === undefined ? { id: "j1", rol: "jefatura" } : opciones.usuario,
      supabase: {},
    },
  } as unknown as APIContext;
};

describe("GET y POST /api/exportacion (KIN-027)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    adaptador.cargarOrigenExportacion.mockResolvedValue(ORIGEN);
    adaptador.registrarExportacion.mockResolvedValue({ ok: true, id: "e1" });
    adaptador.listarExportaciones.mockResolvedValue([]);
  });

  it("rechaza a operadora en descarga", async () => {
    const respuesta = await exportacionPost(
      crearContexto({
        usuario: { id: "o1", rol: "operadora" },
        ruta: "/api/exportacion?desde=2026-11-01&hasta=2026-11-30&formato=csv",
        metodo: "POST",
      }),
    );
    expect(respuesta.status).toBe(403);
    expect(adaptador.cargarOrigenExportacion).not.toHaveBeenCalled();
  });

  it("no genera ni registra archivos desde una navegación GET", async () => {
    const respuesta = await exportacionGet(crearContexto({
      ruta: "/api/exportacion?desde=2026-11-01&hasta=2026-11-30&formato=csv",
    }));
    expect(respuesta.status).toBe(405);
    expect(adaptador.cargarOrigenExportacion).not.toHaveBeenCalled();
    expect(adaptador.registrarExportacion).not.toHaveBeenCalled();
  });

  it("rechaza rango invertido", async () => {
    const respuesta = await exportacionPost(
      crearContexto({ ruta: "/api/exportacion?desde=2026-11-30&hasta=2026-11-01&formato=csv", metodo: "POST" }),
    );
    expect(respuesta.status).toBe(422);
    const cuerpo = await respuesta.json();
    expect(cuerpo).toMatchObject({ error: "datos_invalidos" });
  });

  it("entrega CSV con hash consistente para jefatura", async () => {
    const respuesta = await exportacionPost(
      crearContexto({ ruta: "/api/exportacion?desde=2026-11-01&hasta=2026-11-30&formato=csv", metodo: "POST" }),
    );
    const bytes = new Uint8Array(await respuesta.arrayBuffer());
    const cuerpo = new TextDecoder("utf-8", { ignoreBOM: true }).decode(bytes);
    const hash = createHash("sha256").update(bytes).digest("hex");
    expect(respuesta.status).toBe(200);
    expect(respuesta.headers.get("X-Exportacion-Hash")).toBe(hash);
    expect(cuerpo).toContain("NOVIEMBRE 2026");
    expect(cuerpo).not.toMatch(/PAC-[0-9]+/i);
    expect(adaptador.registrarExportacion).toHaveBeenCalledWith(
      "j1",
      expect.objectContaining({ hashSha256: hash, formato: "csv" }),
    );
  });
});
