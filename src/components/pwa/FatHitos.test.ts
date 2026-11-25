import { describe, expect, it, vi } from "vitest";
import type { Fat } from "@/lib/supabase/fat";
import FatHitos, {
  celebracionDeHito,
  cambiarChecklist,
  claseEstadoEnvio,
  DURACION_CELEBRACION_MS,
  registrarHito,
  type RegistradorHito,
} from "./FatHitos";

/* Mock con estado de preact/hooks: reproduce useState/useEffect lo justo para montar la isla, pulsar
   botones y re-renderizar sin levantar preact de verdad. */
const hooksSimulados = vi.hoisted(() => {
  const celdas = new Map<number, { valor: unknown }>();
  const efectos = new Set<() => void>();
  let indice = 0;
  let base = 0;
  return {
    celdas,
    efectos,
    reiniciar: (): void => {
      indice = 0;
    },
    marca: (): number => indice,
    fijarBase: (valor: number): void => {
      base = valor;
    },
    reiniciarBase: (): void => {
      indice = base;
    },
    useState: (inicial: unknown): [unknown, (valor: unknown) => void] => {
      const clave = indice++;
      if (!celdas.has(clave)) celdas.set(clave, { valor: inicial });
      const celda = celdas.get(clave)!;
      const fijar = (valor: unknown): void => {
        celda.valor = typeof valor === "function"
          ? (valor as (anterior: unknown) => unknown)(celda.valor)
          : valor;
      };
      return [celda.valor, fijar];
    },
    useEffect: (efecto: () => void): void => {
      efectos.add(efecto);
    },
    ejecutarEfectos: (): void => {
      for (const efecto of [...efectos]) efecto();
    },
  };
});

vi.mock("preact/hooks", () => ({
  useState: hooksSimulados.useState,
  useEffect: hooksSimulados.useEffect,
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

const buscarNodos = (nodo: unknown, coincide: (elemento: Nodo) => boolean, raiz = true): Nodo[] => {
  // Cada recorrido parte del mismo índice de hooks: los componentes anidados leen sus celdas estables.
  if (raiz) hooksSimulados.reiniciarBase();
  if (Array.isArray(nodo)) return nodo.flatMap((hijo) => buscarNodos(hijo, coincide, false));
  if (!nodo || typeof nodo !== "object") return [];
  const elemento = nodo as Nodo;
  if (typeof elemento.type === "function") {
    return buscarNodos(elemento.type(elemento.props ?? {}), coincide, false);
  }
  return [
    ...(coincide(elemento) ? [elemento] : []),
    ...buscarNodos(elemento.props?.children, coincide, false),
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

const escenasDeCelebracion = (nodo: unknown): Nodo[] =>
  buscarNodos(nodo, ({ props }) =>
    typeof props?.class === "string" && String(props.class).includes("celebracion-escena"));

const avisosDeCelebracion = (nodo: unknown, titulo: string): Nodo[] =>
  buscarNodos(nodo, ({ props }) => props?.role === "status")
    .filter((aviso) => textoNodo(aviso).includes(titulo));

/* El disparo vive en el efecto de la isla (T9): recorre para registrarlo, ejecútalo y vuelve a recorrer.
   Requiere fake timers porque al ejecutar el efecto de FatHitos se agenda el cierre automático. */
const dispararEscena = (nodo: unknown): Nodo[] => {
  escenasDeCelebracion(nodo);
  hooksSimulados.ejecutarEfectos();
  return escenasDeCelebracion(nodo);
};

const renderFatHitos = (fat: Fat, registrar?: RegistradorHito): ReturnType<typeof FatHitos> => {
  hooksSimulados.reiniciar();
  const elemento = FatHitos({ fat, registrar });
  hooksSimulados.fijarBase(hooksSimulados.marca());
  return elemento;
};

// Monta la isla con estado fresco; re-renderizar con renderFatHitos conserva el estado, como la isla real.
const montar = (fat: Fat, registrar?: RegistradorHito): ReturnType<typeof FatHitos> => {
  hooksSimulados.celdas.clear();
  hooksSimulados.efectos.clear();
  return renderFatHitos(fat, registrar);
};

const fatSinHitos: Fat = {
  ...fatConHitoRegistrado,
  hitos: CODIGOS_HITO.map((codigo, indice) => ({ id: codigo, codigo, orden: indice + 1, registrado: null })),
};

const respuestaServidor = (tipoHito: string) => ({
  ok: true,
  hito: {
    id: "00000000-0000-4000-8000-000000002001",
    tipoHito,
    ocurridoEn: "2026-10-26T13:07:00.000Z",
  },
});

const pulsar = async (nodo: unknown, ariaLabel: string): Promise<void> => {
  const boton = botones(nodo).find(({ props }) => props?.["aria-label"] === ariaLabel);
  expect(boton).toBeDefined();
  await (boton!.props!.onClick as () => Promise<void>)();
};

describe("acciones de la FAT", () => {
  it("muestra la hora localizada del hito con un solo punto final", () => {
    const elemento = montar(fatConHitoRegistrado);
    const mensaje = textoNodo(buscarPorId(elemento, "hito-1-estado"));

    expect(mensaje).toMatch(/^Hito registrado el .+\.$/);
    expect(mensaje).not.toMatch(/\.\.$/);
  });

  it("conserva el estado del hito registrado sin ofrecer otra acción de registro", () => {
    const elemento = montar(fatConHitoRegistrado);
    const acciones = botones(elemento);

    expect(acciones.filter(({ props }) => props?.["aria-label"] === "Registrar despacho")).toHaveLength(0);
    expect(textoNodo(buscarPorId(elemento, "hito-1-estado"))).toMatch(/^Hito registrado el /);
    expect(acciones.find(({ props }) => props?.["aria-label"] === "Registrar salida")?.props?.disabled).toBe(false);
  });

  it("no ofrece el botón de entrega: se registra en Entrega y receptor (D-105, P-3)", () => {
    const elemento = montar({
      ...fatConHitoRegistrado,
      estado: "en_curso",
      solicitudEstado: "en_curso",
      hitos: fatConHitoRegistrado.hitos.map((hito, indice) => ({
        ...hito,
        registrado: indice < 5 ? { id: `h-${hito.codigo}`, ocurridoEn: "2026-10-26T13:07:00.000Z" } : null,
      })),
    });
    expect(botones(elemento).some(({ props }) => props?.["aria-label"] === "Registrar entrega")).toBe(false);
    expect(textoNodo(elemento)).toContain("Se registra en «Entrega y receptor».");
    expect(botones(elemento).find(({ props }) => props?.["aria-label"] === "Registrar regreso")?.props?.disabled)
      .toBe(true);
  });

  it("deshabilita documentos y preparación, marcados o no, al estar cerrada", () => {
    const elemento = montar({ ...fatConChecklists, estado: "cerrada" });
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
    const elemento = montar({ ...fatConChecklists, solicitudEstado: "suspendida" });
    const seccion = buscarNodos(elemento, ({ props }) => props?.["aria-labelledby"] === "hitos-titulo")[0];
    const hitos = buscarNodos(seccion, ({ type }) => type === "li");
    const acciones = botones(seccion);

    expect(hitos).toHaveLength(9);
    expect(acciones).toHaveLength(7);
    expect(acciones.some(({ props }) => props?.["aria-label"] === "Registrar entrega")).toBe(false);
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
    const elemento = montar({ ...fatConChecklists, solicitudEstado: "suspendida" });
    const controles = botones(elemento).filter(({ props }) => props?.role === "checkbox");
    expect(controles).toHaveLength(4);
    for (const { props } of controles) expect(props?.disabled).toBe(false);
  });

  it("no envía un hito si se invoca su manejador con la solicitud suspendida", async () => {
    const solicitar = vi.fn().mockResolvedValue(new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", solicitar);
    try {
      const elemento = montar({ ...fatConHitoRegistrado, solicitudEstado: "suspendida" });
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
      const elemento = montar({ ...fatConHitoRegistrado, solicitudEstado: "suspendida" });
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
    const elemento = montar({ ...fatConHitoRegistrado, estado: "cerrada" });
    const acciones = botones(elemento);

    expect(acciones.length).toBeGreaterThan(0);
    for (const { props } of acciones) {
      expect(props).toHaveProperty("disabled", true);
    }
  });

  it("mantiene disabled en hitos fuera de orden y preparaciones no vigentes", () => {
    const elemento = montar({
      ...fatConChecklists,
      preparaciones: [{ ...fatConChecklists.preparaciones[0], vigente: false }],
    });
    const acciones = botones(elemento);

    for (const nombre of ["Registrar recepción", "Marcar Paciente limpio"]) {
      expect(acciones.find(({ props }) => props?.["aria-label"] === nombre)?.props)
        .toHaveProperty("disabled", true);
    }
  });

  it("conserva el estilo disabled y el objetivo de 44 px de las acciones de hito", () => {
    const elemento = montar({ ...fatConChecklists, estado: "cerrada" });

    for (const { props } of botones(elemento).filter(({ props }) => props?.role !== "checkbox")) {
      const clases = String(props?.class).split(/\s+/);
      expect(clases).toEqual(expect.arrayContaining([
        "min-h-11", "disabled:bg-muted", "disabled:cursor-not-allowed", "text-canvas",
      ]));
    }
  });

  it("presenta checklists disabled con superficie suave, texto legible y objetivo de 44 px", () => {
    const elemento = montar({ ...fatConChecklists, estado: "cerrada" });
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
    const elemento = montar(fatConChecklists);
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
      signal: expect.any(AbortSignal),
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
      signal: expect.any(AbortSignal),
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

describe("celebración del envío de hitos (T10b/S4, D-112)", () => {
  it.each([
    ["despacho", "despacho"],
    ["salida", "alta"],
    ["recepcion", "alta"],
    ["transporte", "alta"],
    ["llegada", "llegada"],
    ["entrega", "llegada"],
    ["regreso", "alta"],
    ["en_base", "alta"],
    ["disponible", "alta"],
  ] as const)("mapea el hito %s al gesto de celebración %s", (codigo, fase) => {
    const celebracion = celebracionDeHito(codigo, respuestaServidor(codigo).hito);
    expect(celebracion?.fase).toBe(fase);
  });

  it("deriva los textos en español de datos ya presentes: etiqueta del catálogo y hora local", () => {
    const celebracion = celebracionDeHito("entrega", respuestaServidor("entrega").hito);
    expect(celebracion?.titulo).toBe("Hito Entrega confirmado.");
    expect(celebracion?.detalle).toMatch(/^Registrado el .+\.$/);
    expect(celebracion?.detalle).not.toMatch(/\.\.$/);
  });

  it("dice la verdad de un envío guardado en el dispositivo: pendiente, nunca «confirmado»", () => {
    const celebracion = celebracionDeHito("salida", {
      id: respuestaServidor("salida").hito.id,
      tipoHito: "salida",
      ocurridoEn: respuestaServidor("salida").hito.ocurridoEn,
      pendiente: true,
    });
    expect(celebracion?.titulo).toBe("Hito Salida guardado en este dispositivo.");
    expect(celebracion?.detalle).toMatch(/^Registrado el .+\. Pendiente de sincronizar\.$/);
    expect(celebracion?.titulo).not.toContain("confirmado");
    expect(celebracion?.detalle).not.toContain("confirmado");
  });

  it("celebra una sola vez un envío exitoso, con la fase del hito real y rol de estado", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
      new Response(JSON.stringify(respuestaServidor("salida")), { status: 201 }),
    ));
    try {
      const elemento = montar(fatConHitoRegistrado);
      expect(escenasDeCelebracion(elemento)).toHaveLength(0);
      await pulsar(elemento, "Registrar salida");

      const trasEnvio = renderFatHitos(fatConHitoRegistrado);
      const escenas = dispararEscena(trasEnvio);
      expect(escenas).toHaveLength(1);
      expect(escenas[0].props?.["data-fase"]).toBe("alta");
      expect(avisosDeCelebracion(trasEnvio, "Hito Salida confirmado.")).toHaveLength(1);
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });

  it("celebra el despacho con su gesto propio al confirmar el servidor", async () => {
    vi.useFakeTimers();
    const registrarEnCola: RegistradorHito = vi.fn().mockResolvedValue({
      ...respuestaServidor("despacho").hito,
    });
    try {
      const elemento = montar(fatSinHitos, registrarEnCola);
      await pulsar(elemento, "Registrar despacho");

      const trasEnvio = renderFatHitos(fatSinHitos, registrarEnCola);
      const escenas = dispararEscena(trasEnvio);
      expect(escenas).toHaveLength(1);
      expect(escenas[0].props?.["data-fase"]).toBe("despacho");
    } finally {
      vi.useRealTimers();
    }
  });

  it("no celebra cuando el envío termina en error y conserva la franja literal", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("No se pudo registrar el hito.")));
    try {
      const elemento = montar(fatConHitoRegistrado);
      await pulsar(elemento, "Registrar salida");

      const trasError = renderFatHitos(fatConHitoRegistrado);
      expect(escenasDeCelebracion(trasError)).toHaveLength(0);
      expect(textoNodo(trasError)).toContain(
        "No se pudo registrar el hito. Recargue la ficha para intentarlo nuevamente.",
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("celebra el envío guardado en el dispositivo con la verdad de su estado (S4)", async () => {
    vi.useFakeTimers();
    const registrarEnCola: RegistradorHito = vi.fn().mockResolvedValue({
      ...respuestaServidor("salida").hito,
      pendiente: true,
    });
    try {
      const elemento = montar(fatConHitoRegistrado, registrarEnCola);
      expect(escenasDeCelebracion(elemento)).toHaveLength(0);
      await pulsar(elemento, "Registrar salida");

      const trasEnvio = renderFatHitos(fatConHitoRegistrado, registrarEnCola);
      const escenas = dispararEscena(trasEnvio);
      expect(escenas).toHaveLength(1);
      expect(escenas[0].props?.["data-fase"]).toBe("alta");
      expect(avisosDeCelebracion(trasEnvio, "Hito Salida guardado en este dispositivo.")).toHaveLength(1);
      expect(textoNodo(trasEnvio)).toContain("pendiente de sincronizar.");
      expect(textoNodo(trasEnvio)).not.toContain("Hito Salida confirmado.");
      expect(registrarEnCola).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("la escena del envío en vivo no se duplica al re-renderizar ni reaparece al remontar (replay)", async () => {
    vi.useFakeTimers();
    const registrarEnCola: RegistradorHito = vi.fn().mockResolvedValue({
      ...respuestaServidor("salida").hito,
      pendiente: true,
    });
    try {
      const elemento = montar(fatConHitoRegistrado, registrarEnCola);
      await pulsar(elemento, "Registrar salida");

      const trasEnvio = renderFatHitos(fatConHitoRegistrado, registrarEnCola);
      expect(dispararEscena(trasEnvio)).toHaveLength(1);
      // Un re-render o efecto posterior sin acción nueva no añade una segunda escena.
      expect(dispararEscena(trasEnvio)).toHaveLength(1);
      // La reconciliación de la cola remonta la isla (replay): sin acción del usuario no hay escena.
      expect(escenasDeCelebracion(montar(fatConHitoRegistrado, registrarEnCola))).toHaveLength(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("reemplaza la escena anterior sin duplicarla cuando otro envío celebra", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(respuestaServidor("despacho")), { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(respuestaServidor("salida")), { status: 201 })));
    try {
      const elemento = montar(fatSinHitos);
      await pulsar(elemento, "Registrar despacho");
      const trasDespacho = renderFatHitos(fatSinHitos);
      expect(dispararEscena(trasDespacho)).toHaveLength(1);

      await pulsar(trasDespacho, "Registrar salida");
      const trasSalida = renderFatHitos(fatSinHitos);
      const escenas = dispararEscena(trasSalida);
      expect(escenas).toHaveLength(1);
      expect(escenas[0].props?.["data-fase"]).toBe("alta");
      expect(avisosDeCelebracion(trasSalida, "Hito Salida confirmado.")).toHaveLength(1);
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });

  it("se cierra sola tras la pausa de la escena y con su control de al menos 44 px", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
      new Response(JSON.stringify(respuestaServidor("salida")), { status: 201 }),
    ));
    try {
      const elemento = montar(fatConHitoRegistrado);
      await pulsar(elemento, "Registrar salida");

      const conCelebracion = renderFatHitos(fatConHitoRegistrado);
      const cerrar = botones(conCelebracion).find(({ props }) => textoNodo(props?.children) === "Cerrar");
      expect(cerrar).toBeDefined();
      expect(String(cerrar!.props!.class).split(/\s+/)).toContain("min-h-11");

      hooksSimulados.ejecutarEfectos();
      vi.advanceTimersByTime(DURACION_CELEBRACION_MS);
      expect(escenasDeCelebracion(renderFatHitos(fatConHitoRegistrado))).toHaveLength(0);
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });

  it("se cierra con su control sin esperar la pausa", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
      new Response(JSON.stringify(respuestaServidor("salida")), { status: 201 }),
    ));
    try {
      const elemento = montar(fatConHitoRegistrado);
      await pulsar(elemento, "Registrar salida");

      const conCelebracion = renderFatHitos(fatConHitoRegistrado);
      const cerrar = botones(conCelebracion).find(({ props }) => textoNodo(props?.children) === "Cerrar");
      await (cerrar!.props!.onClick as () => void)();
      expect(escenasDeCelebracion(renderFatHitos(fatConHitoRegistrado))).toHaveLength(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("no celebra al reordenar o remontar la lista: la escena es solo del envío en vivo", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
      new Response(JSON.stringify(respuestaServidor("salida")), { status: 201 }),
    ));
    try {
      const elemento = montar(fatConHitoRegistrado);
      await pulsar(elemento, "Registrar salida");
      expect(escenasDeCelebracion(renderFatHitos(fatConHitoRegistrado))).toHaveLength(1);

      const reordenada: Fat = {
        ...fatConHitoRegistrado,
        hitos: [...fatConHitoRegistrado.hitos].reverse(),
      };
      expect(escenasDeCelebracion(montar(reordenada))).toHaveLength(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
