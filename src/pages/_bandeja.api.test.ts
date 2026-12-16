import type { APIContext } from "astro";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MENSAJES_ERROR_BANDEJA } from "@/lib/solicitud/bandeja";
import { GET as bandejaGet } from "./api/bandeja";

const adaptador = vi.hoisted(() => ({
  cargarClaves: vi.fn(),
  cargarBandeja: vi.fn(),
}));

vi.mock("@/lib/supabase/bandeja", () => adaptador);

const CLAVES = [
  { id: 6, descripcion: "Clave demo", requiereCama: true, vigente: true },
];

const crearContexto = (
  opciones: {
    usuario?: { id: string; rol: string } | null;
    ruta?: string;
    origen?: string;
  } = {},
) => {
  const url = new URL(`http://localhost:4321${opciones.ruta ?? "/api/bandeja"}`);
  const headers: Record<string, string> = {};
  if (opciones.origen) headers.Origin = opciones.origen;
  return {
    url,
    request: new Request(url, { headers }),
    locals: {
      user: opciones.usuario === undefined ? { id: "u1", rol: "operadora" } : opciones.usuario,
      supabase: { from: vi.fn() },
    },
  } as unknown as APIContext;
};

describe("GET /api/bandeja", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    adaptador.cargarClaves.mockResolvedValue(CLAVES);
    adaptador.cargarBandeja.mockResolvedValue({ ok: true, filas: [], total: 0, suspensiones: [] });
  });

  it("devuelve la página y el total con no-store", async () => {
    const respuesta = await bandejaGet(
      crearContexto({ ruta: "/api/bandeja?q=6001&pagina=2&tipoMovil=ATS" }),
    );
    const cuerpo = await respuesta.json();
    expect(respuesta.status).toBe(200);
    expect(cuerpo).toMatchObject({
      total: 0,
      pagina: 2,
      tamanoPagina: 20,
      paginas: 1,
      filas: expect.any(Array),
    });
    expect(respuesta.headers.get("Cache-Control")).toContain("no-store");
    expect(adaptador.cargarBandeja).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        q: "6001",
        propietario: "operadora",
        pagina: 2,
        tipoMovil: "ATS",
      }),
      CLAVES,
      { conSuspensiones: true },
    );
  });

  it("calcula las páginas con el total exacto", async () => {
    adaptador.cargarBandeja.mockResolvedValue({ ok: true, filas: [], total: 45 });
    const respuesta = await bandejaGet(crearContexto({ ruta: "/api/bandeja?pagina=3" }));
    expect(await respuesta.json()).toMatchObject({ total: 45, pagina: 3, paginas: 3 });
  });

  it("pide las suspensiones pendientes solo a la operadora y las devuelve", async () => {
    adaptador.cargarBandeja.mockResolvedValue({
      ok: true,
      filas: [],
      total: 0,
      suspensiones: [{ id: "en-ruta", folio: 6003 }],
    });
    const respuesta = await bandejaGet(crearContexto());
    expect(await respuesta.json()).toMatchObject({ suspensiones: [{ id: "en-ruta", folio: 6003 }] });
    expect(adaptador.cargarBandeja).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      CLAVES,
      { conSuspensiones: true },
    );
  });

  it("no pide suspensiones a los demás roles", async () => {
    await bandejaGet(crearContexto({ usuario: { id: "u2", rol: "jefatura" } }));
    expect(adaptador.cargarBandeja).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      CLAVES,
      { conSuspensiones: false },
    );
  });

  it("rechaza identidad antes de consultar", async () => {
    const respuesta = await bandejaGet(crearContexto({ ruta: "/api/bandeja?q=00.000.000-0" }));
    expect(respuesta.status).toBe(400);
    const cuerpo = await respuesta.json();
    expect(cuerpo).toMatchObject({ error: "filtros_invalidos" });
    expect(JSON.stringify(cuerpo)).not.toContain("00.000.000-0");
    expect(adaptador.cargarClaves).not.toHaveBeenCalled();
    expect(adaptador.cargarBandeja).not.toHaveBeenCalled();
  });

  it("rechaza un tipo de móvil fuera del catálogo con el error de filtro", async () => {
    const respuesta = await bandejaGet(
      crearContexto({ ruta: "/api/bandeja?tipoMovil=ZZZ" }),
    );

    expect(respuesta.status).toBe(400);
    expect(await respuesta.json()).toMatchObject({
      error: "filtros_invalidos",
      campos: [{ campo: "tipoMovil", mensaje: MENSAJES_ERROR_BANDEJA.tipo_movil_invalido }],
    });
    expect(adaptador.cargarClaves).not.toHaveBeenCalled();
    expect(adaptador.cargarBandeja).not.toHaveBeenCalled();
  });

  it("rechaza sesión, rol y origen", async () => {
    expect((await bandejaGet(crearContexto({ usuario: null }))).status).toBe(401);
    expect(
      (await bandejaGet(crearContexto({ usuario: { id: "u1", rol: "tripulacion" } }))).status,
    ).toBe(403);
    expect((await bandejaGet(crearContexto({ origen: "https://evil.example" }))).status).toBe(403);
  });

  it("devuelve 500 genérico si falla la base", async () => {
    adaptador.cargarBandeja.mockResolvedValue({ ok: false });
    const respuesta = await bandejaGet(crearContexto());
    expect(respuesta.status).toBe(500);
    expect(await respuesta.json()).toEqual({ error: "error_interno" });
  });

  it("rechaza parámetros duplicados (HTTP Parameter Pollution) con 400", async () => {
    const respuesta = await bandejaGet(crearContexto({ ruta: "/api/bandeja?estado=cerrada&estado=registrada" }));
    expect(respuesta.status).toBe(400);
    expect(await respuesta.json()).toEqual({ error: "filtros_invalidos" });
    expect(adaptador.cargarBandeja).not.toHaveBeenCalled();
  });

  it("devuelve 500 si falla el catálogo de claves", async () => {
    adaptador.cargarClaves.mockResolvedValue(null);
    const respuesta = await bandejaGet(crearContexto());
    expect(respuesta.status).toBe(500);
    expect(adaptador.cargarBandeja).not.toHaveBeenCalled();
  });
});
