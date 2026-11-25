import type { APIContext } from "astro";
import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { leerEncabezadosDesdeXlsx } from "@/lib/exportacion/xlsx";
import { ENCABEZADOS_HOJA_EXPORTACION } from "@/lib/exportacion/especificacion";
import { POST as exportacionPost } from "./api/exportacion";

const adaptador = vi.hoisted(() => ({
  cargarOrigenExportacion: vi.fn(),
  registrarExportacion: vi.fn(),
  listarExportaciones: vi.fn(),
}));

vi.mock("@/lib/supabase/exportacion", () => adaptador);

const RUTA = "/api/exportacion?desde=2026-11-01&hasta=2026-11-30";

const crearContexto = (ruta: string, rol = "jefatura") => {
  const url = new URL(`http://localhost:4321${ruta}`);
  return {
    url,
    request: new Request(url, { method: "POST", body: url.searchParams }),
    locals: { user: { id: "u1", rol }, supabase: {} },
  } as unknown as APIContext;
};

describe("POST /api/exportacion: descarga y errores (KIN-027)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-01T15:00:00.000Z"));
    adaptador.cargarOrigenExportacion.mockResolvedValue({
      ok: true,
      filas: [
        {
          recibidaEn: "2026-11-05T12:00:00.000Z",
          claveId: 6,
          recintoNombre: "DOMICILIO TEMUCO",
          tipoMovilNombre: "BASICO",
          baseCodigo: "13",
        },
      ],
    });
    adaptador.registrarExportacion.mockResolvedValue({ ok: true, id: "e1" });
  });

  afterEach(() => vi.useRealTimers());

  it("entrega un XLSX legible cuyo hash coincide con los bytes servidos", async () => {
    const respuesta = await exportacionPost(crearContexto(`${RUTA}&formato=xlsx`));
    const bytes = new Uint8Array(await respuesta.arrayBuffer());
    expect(respuesta.status).toBe(200);
    expect(respuesta.headers.get("Content-Type")).toBe(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    expect(respuesta.headers.get("X-Exportacion-Hash")).toBe(createHash("sha256").update(bytes).digest("hex"));
    expect(leerEncabezadosDesdeXlsx(bytes)[0]).toEqual([...ENCABEZADOS_HOJA_EXPORTACION]);
  });

  it("informa los días hábiles desde el cierre del período (SLA-03)", async () => {
    const respuesta = await exportacionPost(crearContexto(`${RUTA}&formato=csv`));
    expect(respuesta.headers.get("X-Exportacion-Dias-Habiles")).toBe("1");
  });

  it("entrega el CSV con BOM y el hash de los bytes exactos", async () => {
    const respuesta = await exportacionPost(crearContexto(`${RUTA}&formato=csv`));
    const bytes = new Uint8Array(await respuesta.arrayBuffer());
    expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(respuesta.headers.get("X-Exportacion-Hash")).toBe(createHash("sha256").update(bytes).digest("hex"));
  });

  it("rechaza una fecha inexistente con 422 sin consultar la base", async () => {
    const respuesta = await exportacionPost(
      crearContexto("/api/exportacion?desde=2026-13-45&hasta=2026-13-45&formato=csv"),
    );
    expect(respuesta.status).toBe(422);
    expect(await respuesta.json()).toMatchObject({ error: "datos_invalidos" });
    expect(adaptador.cargarOrigenExportacion).not.toHaveBeenCalled();
  });

  it("rechaza un rango de más de 24 meses con 422", async () => {
    const respuesta = await exportacionPost(
      crearContexto("/api/exportacion?desde=0001-01-01&hasta=9999-12-31&formato=csv"),
    );
    expect(respuesta.status).toBe(422);
    expect(adaptador.cargarOrigenExportacion).not.toHaveBeenCalled();
  });

  it("rechaza un formato desconocido con 422", async () => {
    const respuesta = await exportacionPost(crearContexto(`${RUTA}&formato=pdf`));
    expect(respuesta.status).toBe(422);
  });

  it("responde 500 si no se pueden leer las solicitudes", async () => {
    adaptador.cargarOrigenExportacion.mockResolvedValue({ ok: false });
    const respuesta = await exportacionPost(crearContexto(`${RUTA}&formato=csv`));
    expect(respuesta.status).toBe(500);
    expect(adaptador.registrarExportacion).not.toHaveBeenCalled();
  });

  it.each([
    ["rol_no_autorizado", 403],
    ["rango_invalido", 422],
    ["formato_invalido", 422],
    ["datos_invalidos", 422],
    ["error_interno", 500],
  ])("traduce el error de registro %s a HTTP %i y no entrega el archivo", async (codigo, estado) => {
    adaptador.registrarExportacion.mockResolvedValue({ ok: false, codigo });
    const respuesta = await exportacionPost(crearContexto(`${RUTA}&formato=csv`));
    expect(respuesta.status).toBe(estado);
    expect(respuesta.headers.get("Content-Disposition")).toBeNull();
  });
});
