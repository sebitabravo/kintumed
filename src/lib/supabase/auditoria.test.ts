import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  cargarActoresAuditoria,
  cargarAuditoria,
  direccionCliente,
  MENSAJES_ERROR_AUDITORIA,
  parametrosFiltrosAuditoria,
  registrarAcceso,
  validarConsultaAuditoria,
  VALORES_RESULTADO_AUDITORIA,
  type EntradaAuditoria,
} from "./auditoria";

const ENTRADA: EntradaAuditoria = {
  usuarioId: "00000000-0000-4000-8000-000000000001",
  accion: "acceso_denegado",
  recurso: "/admin",
  resultado: "rechazo",
  ip: "203.0.113.7",
  userAgent: "navegador-sintetico",
  ocurridoEn: new Date("2026-10-18T12:00:00.000Z"),
};

const clienteQueInserta = (insert: ReturnType<typeof vi.fn>) =>
  ({ from: vi.fn(() => ({ insert })) }) as unknown as SupabaseClient;

describe("direccionCliente", () => {
  it("devuelve la IP que expone el adaptador", () => {
    expect(direccionCliente({ clientAddress: "203.0.113.7" })).toBe("203.0.113.7");
  });

  it("devuelve null cuando el adaptador no expone la IP", () => {
    const contexto = {
      get clientAddress(): string {
        throw new Error("sin direccion de cliente");
      },
    };
    expect(direccionCliente(contexto)).toBeNull();
  });

  it("devuelve null cuando la IP llega vacía", () => {
    expect(direccionCliente({ clientAddress: "" })).toBeNull();
  });
});

describe("registrarAcceso", () => {
  it("inserta en auditoria_acceso con las columnas en snake_case", async () => {
    const insert = vi.fn().mockResolvedValue({ error: null });
    const admin = clienteQueInserta(insert);

    await registrarAcceso(admin, ENTRADA);

    expect(admin.from).toHaveBeenCalledWith("auditoria_acceso");
    expect(insert).toHaveBeenCalledWith({
      usuario_id: ENTRADA.usuarioId,
      accion: "acceso_denegado",
      recurso: "/admin",
      resultado: "rechazo",
      ip: "203.0.113.7",
      user_agent: "navegador-sintetico",
      ocurrido_en: "2026-10-18T12:00:00.000Z",
    });
  });

  it("lanza un error con el mensaje de Supabase cuando la inserción falla", async () => {
    const insert = vi.fn().mockResolvedValue({ error: { message: "permiso denegado" } });

    await expect(registrarAcceso(clienteQueInserta(insert), ENTRADA)).rejects.toThrow(
      "No se pudo registrar el acceso en auditoria_acceso: permiso denegado",
    );
  });
});

const USUARIO = "00000000-0000-4000-8000-000000000001";

describe("validarConsultaAuditoria con filtros (KIN-029, CU-15)", () => {
  it("acepta usuario, rango de fechas y resultado válidos", () => {
    expect(
      validarConsultaAuditoria({ usuario: USUARIO, desde: "2029-03-01", hasta: "2029-03-10", resultado: "exito" }),
    ).toEqual({
      ok: true,
      filtros: {
        pagina: 1,
        tamano: 20,
        usuario: USUARIO,
        desde: "2029-03-01",
        hasta: "2029-03-10",
        resultado: "exito",
      },
    });
  });

  it("no agrega al resultado los filtros que no llegaron", () => {
    const resultado = validarConsultaAuditoria({ pagina: "2", desde: "" });
    expect(resultado.ok && Object.keys(resultado.filtros)).toEqual(["pagina", "tamano"]);
  });

  it("rechaza un usuario que no es un identificador", () => {
    expect(validarConsultaAuditoria({ usuario: "Operadora demo" })).toEqual({
      ok: false,
      errores: [{ campo: "usuario", mensaje: MENSAJES_ERROR_AUDITORIA.usuario }],
    });
  });

  it("rechaza una fecha que no existe en el calendario", () => {
    expect(validarConsultaAuditoria({ desde: "2029-02-30" })).toMatchObject({
      ok: false,
      errores: [{ campo: "desde" }],
    });
  });

  it("rechaza una fecha final anterior a la inicial", () => {
    expect(validarConsultaAuditoria({ desde: "2029-03-10", hasta: "2029-03-09" })).toEqual({
      ok: false,
      errores: [{ campo: "hasta", mensaje: MENSAJES_ERROR_AUDITORIA.hasta }],
    });
  });

  it("acepta un año bisiesto completo (366 días) y rechaza un día más", () => {
    expect(validarConsultaAuditoria({ desde: "2028-01-01", hasta: "2028-12-31" }).ok).toBe(true);
    expect(validarConsultaAuditoria({ desde: "2028-01-01", hasta: "2029-01-01" })).toEqual({
      ok: false,
      errores: [{ campo: "hasta", mensaje: MENSAJES_ERROR_AUDITORIA.rango }],
    });
  });

  it("acepta solo los resultados de la pantalla, no los valores crudos de la base", () => {
    expect(validarConsultaAuditoria({ resultado: "ok" })).toEqual({
      ok: false,
      errores: [{ campo: "resultado", mensaje: MENSAJES_ERROR_AUDITORIA.resultado }],
    });
  });

  it("agrupa bajo cada opción los resultados que escribe la base", () => {
    expect(VALORES_RESULTADO_AUDITORIA.exito).toEqual(["exito", "ok", "correcto"]);
    expect(VALORES_RESULTADO_AUDITORIA.rechazo).toEqual(["rechazo", "rechazado"]);
  });
});

describe("parametrosFiltrosAuditoria", () => {
  it("devuelve solo los filtros activos para conservarlos al cambiar de página", () => {
    const filtros = { pagina: 3, tamano: 20, desde: "2029-03-01", resultado: "rechazo" } as const;
    expect(parametrosFiltrosAuditoria(filtros)).toEqual({
      desde: "2029-03-01",
      resultado: "rechazo",
    });
  });

  it("devuelve un objeto vacío cuando no hay filtros", () => {
    expect(parametrosFiltrosAuditoria({ pagina: 1, tamano: 20 })).toEqual({});
  });
});

type LlamadaConsulta = { tabla: string; metodo: string; argumentos: unknown[] };

// Consulta de PostgREST simulada: registra cada encadenado y resuelve la respuesta al hacer await.
class ConsultaFalsa implements PromiseLike<unknown> {
  constructor(
    private readonly tabla: string,
    private readonly llamadas: LlamadaConsulta[],
    private readonly respuesta: unknown,
  ) {}

  select(...argumentos: unknown[]) {
    return this.registrar("select", argumentos);
  }

  order(...argumentos: unknown[]) {
    return this.registrar("order", argumentos);
  }

  range(...argumentos: unknown[]) {
    return this.registrar("range", argumentos);
  }

  eq(...argumentos: unknown[]) {
    return this.registrar("eq", argumentos);
  }

  gte(...argumentos: unknown[]) {
    return this.registrar("gte", argumentos);
  }

  lt(...argumentos: unknown[]) {
    return this.registrar("lt", argumentos);
  }

  in(...argumentos: unknown[]) {
    return this.registrar("in", argumentos);
  }

  then<R1 = unknown, R2 = never>(
    alCumplir?: ((valor: unknown) => R1 | PromiseLike<R1>) | null,
    alFallar?: ((razon: unknown) => R2 | PromiseLike<R2>) | null,
  ): Promise<R1 | R2> {
    return Promise.resolve(this.respuesta).then(alCumplir, alFallar);
  }

  private registrar(metodo: string, argumentos: unknown[]): this {
    this.llamadas.push({ tabla: this.tabla, metodo, argumentos });
    return this;
  }
}

function clienteAuditoria(opciones: { filas?: unknown[]; cuentas?: unknown[]; error?: unknown } = {}) {
  const llamadas: LlamadaConsulta[] = [];
  const cliente = {
    from: (tabla: string) => {
      const respuesta =
        tabla === "usuario"
          ? { data: opciones.cuentas ?? [], error: opciones.error ?? null }
          : { data: opciones.filas ?? [], error: opciones.error ?? null, count: (opciones.filas ?? []).length };
      return new ConsultaFalsa(tabla, llamadas, respuesta);
    },
  };
  return { cliente: cliente as unknown as SupabaseClient, llamadas };
}

describe("cargarAuditoria con filtros (KIN-029, CU-15)", () => {
  it("sin filtros la consulta solo ordena y pagina", async () => {
    const { cliente, llamadas } = clienteAuditoria();
    await cargarAuditoria(cliente, { pagina: 1, tamano: 20 });
    expect(llamadas.map((llamada) => llamada.metodo)).toEqual(["select", "order", "order", "range"]);
  });

  it("traduce usuario, día de Santiago y resultado a filtros parametrizados", async () => {
    const { cliente, llamadas } = clienteAuditoria();
    await cargarAuditoria(cliente, {
      pagina: 2,
      tamano: 10,
      usuario: USUARIO,
      desde: "2029-03-10",
      hasta: "2029-03-10",
      resultado: "rechazo",
    });
    expect(llamadas.map(({ metodo, argumentos }) => [metodo, ...argumentos])).toEqual([
      ["select", expect.any(String), { count: "exact" }],
      ["eq", "usuario_id", USUARIO],
      ["gte", "ocurrido_en", "2029-03-10T03:00:00.000Z"],
      ["lt", "ocurrido_en", "2029-03-11T03:00:00.000Z"],
      ["in", "resultado", ["rechazo", "rechazado"]],
      ["order", "ocurrido_en", { ascending: false }],
      ["order", "id", { ascending: false }],
      ["range", 10, 19],
    ]);
  });
});

describe("cargarActoresAuditoria", () => {
  it("lista las cuentas por nombre visible y descarta las filas incompletas", async () => {
    const { cliente, llamadas } = clienteAuditoria({
      cuentas: [
        { id: USUARIO, nombre_visible: "Jefatura demo" },
        { id: "00000000-0000-4000-8000-000000000002", nombre_visible: null },
      ],
    });
    expect(await cargarActoresAuditoria(cliente)).toEqual([{ id: USUARIO, nombre: "Jefatura demo" }]);
    expect(llamadas).toEqual([
      { tabla: "usuario", metodo: "select", argumentos: ["id, nombre_visible"] },
      { tabla: "usuario", metodo: "order", argumentos: ["nombre_visible", { ascending: true }] },
    ]);
  });

  it("devuelve null cuando la consulta falla, para distinguirlo de una lista vacía", async () => {
    const { cliente } = clienteAuditoria({ error: { message: "permiso denegado" } });
    expect(await cargarActoresAuditoria(cliente)).toBeNull();
  });
});
