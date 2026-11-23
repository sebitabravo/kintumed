import { describe, expect, it, vi } from "vitest";
import type { Fat } from "@/lib/supabase/fat";
import FatHitos, { cambiarChecklist, claseEstadoEnvio, registrarHito } from "./FatHitos";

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
  solicitudEstado: "despachada",
  motivoSuspension: null,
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

const fatConChecklists: Fat = {
  ...fatConHitoRegistrado,
  documentos: [
    { id: 1, nombre: "Interconsulta", marcado: false },
    { id: 2, nombre: "Epicrisis", marcado: true },
  ],
  preparaciones: [
    { id: 1, codigo: "LIMPIO", nombre: "Paciente limpio", vigente: true, marcado: false },
    { id: 2, codigo: "VESTIDO", nombre: "Vestido", vigente: true, marcado: true },
  ],
};

type Nodo = {
  type?: string | ((props: Record<string, unknown>) => unknown);
  props?: Record<string, unknown>;
};

const buscarNodos = (nodo: unknown, coincide: (elemento: Nodo) => boolean): Nodo[] => {
  if (Array.isArray(nodo)) return nodo.flatMap((hijo) => buscarNodos(hijo, coincide));
  if (!nodo || typeof nodo !== "object") return [];
  const elemento = nodo as Nodo;
  if (typeof elemento.type === "function") {
    return buscarNodos(elemento.type(elemento.props ?? {}), coincide);
  }
  return [
    ...(coincide(elemento) ? [elemento] : []),
    ...buscarNodos(elemento.props?.children, coincide),
  ];
};

const botones = (nodo: unknown): Nodo[] => buscarNodos(nodo, ({ type }) => type === "button");

const buscarPorId = (nodo: unknown, id: string): unknown =>
  buscarNodos(nodo, ({ props }) => props?.id === id)[0];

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

  it("conserva el estado del hito registrado sin ofrecer otra acción de registro", () => {
    const elemento = FatHitos({ fat: fatConHitoRegistrado });
    const acciones = botones(elemento);

    expect(acciones.filter(({ props }) => props?.["aria-label"] === "Registrar despacho")).toHaveLength(0);
    expect(textoNodo(buscarPorId(elemento, "hito-1-estado"))).toMatch(/^Hito registrado el /);
    expect(acciones.find(({ props }) => props?.["aria-label"] === "Registrar salida")?.props?.disabled).toBe(false);
  });

  it("deshabilita documentos y preparación, marcados o no, al estar cerrada", () => {
    const elemento = FatHitos({ fat: { ...fatConChecklists, estado: "cerrada" } });
    for (const [titulo, notaId] of [
      ["documentos-titulo", "checklist-documento-cerrada"],
      ["preparacion-titulo", "checklist-preparacion-cerrada"],
    ]) {
      const seccion = buscarNodos(elemento, ({ props }) => props?.["aria-labelledby"] === titulo)[0];
      const notas = buscarNodos(seccion, (nodo) => nodo.type === "p" &&
        textoNodo(nodo) === "La atención está cerrada.");
      expect(notas).toHaveLength(1);
      expect(notas[0].props?.id).toBe(notaId);
      const controles = botones(seccion);
      expect(controles).toHaveLength(2);
      for (const { props } of controles) {
        expect(props).toHaveProperty("disabled", true);
        expect(props?.["aria-describedby"]).toBe(notaId);
      }
      for (const item of buscarNodos(seccion, ({ type }) => type === "li")) {
        expect(buscarNodos(item, ({ type }) => type === "p")).toHaveLength(0);
      }
    }
  });

  it("habilita solo regreso para una solicitud suspendida y explica la secuencia permitida", () => {
    const elemento = FatHitos({ fat: { ...fatConChecklists, solicitudEstado: "suspendida" } });
    const seccion = buscarNodos(elemento, ({ props }) => props?.["aria-labelledby"] === "hitos-titulo")[0];
    const hitos = buscarNodos(seccion, ({ type }) => type === "li");
    const acciones = botones(seccion);

    expect(hitos).toHaveLength(9);
    expect(acciones).toHaveLength(8);
    for (const { props } of acciones) {
      expect(props?.disabled).toBe(props?.["aria-label"] !== "Registrar regreso");
      const ids = String(props?.["aria-describedby"]).split(/\s+/);
      expect(ids).toContain("hitos-suspension-aviso");
    }
    expect(textoNodo(buscarPorId(seccion, "hitos-suspension-aviso"))).toBe(
      "Traslado suspendido: solo se permite la secuencia de regreso, en base y disponible.",
    );
    expect(textoNodo(seccion)).toContain("Siguiente hito disponible.");
    expect(textoNodo(buscarPorId(seccion, "hito-1-estado"))).toMatch(/^Hito registrado el /);
  });

  it("una solicitud suspendida no cambia la disponibilidad de sus checklists", () => {
    const elemento = FatHitos({ fat: { ...fatConChecklists, solicitudEstado: "suspendida" } });
    const controles = botones(elemento).filter(({ props }) => props?.role === "checkbox");
    expect(controles).toHaveLength(4);
    for (const { props } of controles) expect(props?.disabled).toBe(false);
  });

  it("no envía un hito si se invoca su manejador con la solicitud suspendida", async () => {
    const solicitar = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", solicitar);
    try {
      const elemento = FatHitos({ fat: { ...fatConHitoRegistrado, solicitudEstado: "suspendida" } });
      const salida = botones(elemento).find(({ props }) => props?.["aria-label"] === "Registrar salida");
      expect(salida).toBeDefined();
      await (salida!.props!.onClick as () => Promise<void>)();
      expect(solicitar).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("envía regreso cuando es el siguiente hito permitido durante una suspensión", async () => {
    const solicitar = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      ok: true,
      hito: {
        id: "00000000-0000-4000-8000-000000001999",
        tipoHito: "regreso",
        ocurridoEn: "2026-10-26T13:07:00.000Z",
      },
    }), { status: 201 }));
    vi.stubGlobal("fetch", solicitar);
    try {
      const elemento = FatHitos({ fat: { ...fatConHitoRegistrado, solicitudEstado: "suspendida" } });
      const regreso = botones(elemento).find(({ props }) => props?.["aria-label"] === "Registrar regreso");
      expect(regreso?.props?.disabled).toBe(false);
      await (regreso!.props!.onClick as () => Promise<void>)();
      expect(solicitar).toHaveBeenCalledTimes(1);
      expect(solicitar.mock.calls[0]?.[0]).toBe(`/api/atenciones/${ATENCION_ID}/hitos`);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("mantiene deshabilitadas todas las acciones de registro de una atención cerrada", () => {
    const elemento = FatHitos({ fat: { ...fatConHitoRegistrado, estado: "cerrada" } });
    const acciones = botones(elemento);

    expect(acciones.length).toBeGreaterThan(0);
    for (const { props } of acciones) {
      expect(props).toHaveProperty("disabled", true);
    }
  });

  it("mantiene disabled en hitos fuera de orden y preparaciones no vigentes", () => {
    const elemento = FatHitos({
      fat: {
        ...fatConChecklists,
        preparaciones: [{ ...fatConChecklists.preparaciones[0], vigente: false }],
      },
    });
    const acciones = botones(elemento);

    for (const nombre of ["Registrar recepción", "Marcar Paciente limpio"]) {
      expect(acciones.find(({ props }) => props?.["aria-label"] === nombre)?.props)
        .toHaveProperty("disabled", true);
    }
  });

  it("conserva el estilo disabled y el objetivo de 44 px de las acciones de hito", () => {
    const elemento = FatHitos({ fat: { ...fatConChecklists, estado: "cerrada" } });

    for (const { props } of botones(elemento).filter(({ props }) => props?.role !== "checkbox")) {
      const clases = String(props?.class).split(/\s+/);
      expect(clases).toEqual(expect.arrayContaining([
        "min-h-11", "disabled:bg-muted", "disabled:cursor-not-allowed", "text-canvas",
      ]));
    }
  });

  it("presenta checklists disabled con superficie suave, texto legible y objetivo de 44 px", () => {
    const elemento = FatHitos({ fat: { ...fatConChecklists, estado: "cerrada" } });
    const controles = botones(elemento).filter(({ props }) => props?.role === "checkbox");

    expect(controles).toHaveLength(4);
    for (const control of controles) {
      const clases = String(control.props?.class).split(/\s+/);
      expect(clases).toEqual(expect.arrayContaining([
        "min-h-11", "bg-surface-soft", "text-body", "border-input-border", "cursor-not-allowed",
      ]));
      expect(clases).not.toContain("bg-primary");
      expect(clases).not.toContain("disabled:bg-muted");
      for (const { props } of buscarNodos(control, ({ type }) => type === "span")) {
        expect(String(props?.class).split(/\s+/)).not.toContain("text-canvas");
      }
    }
  });

  it("conserva las descripciones individuales y controles habilitados en una atención abierta", () => {
    const elemento = FatHitos({ fat: fatConChecklists });
    const controles = botones(elemento).filter(({ props }) => props?.role === "checkbox");
    const razones = controles.map(({ props }) => String(props?.["aria-describedby"]));

    expect(new Set(razones).size).toBe(4);
    for (const { props } of controles) {
      expect(props?.disabled).toBe(false);
      expect(textoNodo(buscarPorId(elemento, String(props?.["aria-describedby"]))))
        .toBe(props?.["aria-checked"] ? "Elemento marcado." : "Elemento sin marcar.");
    }
    expect(buscarPorId(elemento, "checklist-documento-cerrada")).toBeUndefined();
    expect(buscarPorId(elemento, "checklist-preparacion-cerrada")).toBeUndefined();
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

  it("presenta el resultado del envío como franja con el aviso base y su tono (T8/S2, D-112)", () => {
    // Éxito y error comparten la base y el color no es el único portador: el tono acompaña al texto.
    const exito = claseEstadoEnvio("exito").split(/\s+/);
    expect(exito).toEqual(expect.arrayContaining(["rounded-surface", "bg-finished-background"]));
    const error = claseEstadoEnvio("error").split(/\s+/);
    expect(error).toEqual(expect.arrayContaining(["rounded-surface", "bg-alert-background"]));
  });
});
