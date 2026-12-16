import { describe, expect, it, vi } from "vitest";
import type { Fat } from "@/lib/supabase/fat";
import FatHitos, {
  cambiarChecklist,
  claseEstadoEnvio,
  DURACION_RESALTADO_HITO_MS,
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

const filasRecienGuardadas = (nodo: unknown): Nodo[] =>
  buscarNodos(nodo, ({ props }) => props?.["data-recien-guardado"] === "true");

const barraProgresoHitos = (nodo: unknown): Nodo | undefined =>
  buscarNodos(nodo, ({ props }) => props?.["data-progreso-hitos-barra"] !== undefined)[0];

const renderFatHitos = (
  fat: Fat,
  registrar?: RegistradorHito,
  alRegistrar?: (actualizar: (actual: Fat) => Fat) => void,
): ReturnType<typeof FatHitos> => {
  hooksSimulados.reiniciar();
  const elemento = FatHitos({ fat, registrar, alRegistrar });
  hooksSimulados.fijarBase(hooksSimulados.marca());
  return elemento;
};

// Monta la isla con estado fresco; re-renderizar con renderFatHitos conserva el estado, como la isla real.
const montar = (
  fat: Fat,
  registrar?: RegistradorHito,
  alRegistrar?: (actualizar: (actual: Fat) => Fat) => void,
): ReturnType<typeof FatHitos> => {
  hooksSimulados.celdas.clear();
  hooksSimulados.efectos.clear();
  return renderFatHitos(fat, registrar, alRegistrar);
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

  it("resume cuántos elementos de cada checklist están marcados", () => {
    const texto = textoNodo(montar(fatConChecklists)).replace(/\s+/g, " ");
    const marcados = (items: readonly { marcado: boolean }[]) => items.filter(({ marcado }) => marcado).length;
    const { documentos, preparaciones } = fatConChecklists;

    expect(texto).toContain(`Documentos de salida${marcados(documentos)} de ${documentos.length} marcados`);
    expect(texto).toContain(`Aseo y seguridad${marcados(preparaciones)} de ${preparaciones.length} marcados`);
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

  it("diferencia visualmente el checklist marcado del sin marcar sin conflicto de clases en Tailwind", () => {
    const elemento = montar(fatConChecklists);
    const controles = botones(elemento).filter(({ props }) => props?.role === "checkbox");
    const sinMarcar = controles.find(({ props }) => props?.["aria-checked"] === false);
    const marcado = controles.find(({ props }) => props?.["aria-checked"] === true);

    const clasesSinMarcar = String(sinMarcar?.props?.class).split(/\s+/);
    const clasesMarcado = String(marcado?.props?.class).split(/\s+/);

    expect(clasesSinMarcar).toEqual(expect.arrayContaining([
      "rounded-pill", "justify-center", "border", "border-input-border", "bg-canvas", "text-ink",
    ]));
    expect(clasesSinMarcar).not.toContain("bg-brand-soft");
    expect(clasesSinMarcar).not.toContain("border-brand");

    expect(clasesMarcado).toEqual(expect.arrayContaining([
      "rounded-pill", "justify-center", "border-2", "border-brand", "bg-brand-soft", "text-brand-strong",
    ]));
    // Evita que la cascada de Tailwind v4 pise bg-brand-soft/border-brand con las clases de reposo.
    expect(clasesMarcado).not.toContain("bg-canvas");
    expect(clasesMarcado).not.toContain("border-input-border");
  });

  it("mantiene la altura mínima del checklist al deshabilitarse para que la lista no salte al guardar", () => {
    const alturasMinimas = (fat: Fat): string[][] => botones(montar(fat))
      .filter(({ props }) => props?.role === "checkbox")
      .map(({ props }) => String(props?.class).split(/\s+/).filter((clase) => clase.startsWith("min-h-")));

    const habilitados = alturasMinimas(fatConChecklists);

    expect(habilitados).toHaveLength(4);
    expect(alturasMinimas({ ...fatConChecklists, estado: "cerrada" })).toEqual(habilitados);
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

describe("progreso funcional y confirmación en sitio al registrar hitos", () => {
  it("inicia en 0 de 9 hitos con barra en cero cuando aún no hay registros", () => {
    const elemento = montar(fatSinHitos);
    expect(textoNodo(elemento)).toContain("0 de 9 hitos");
    expect(barraProgresoHitos(elemento)?.props?.style).toEqual({ transform: "scaleX(0)" });
    expect(filasRecienGuardadas(elemento)).toHaveLength(0);
  });

  it("muestra el progreso vivo de 9 hitos y avanza la barra sin renderizar bloques decorativos", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
      new Response(JSON.stringify(respuestaServidor("salida")), { status: 201 }),
    ));
    try {
      const elemento = montar(fatConHitoRegistrado);
      expect(textoNodo(elemento)).toContain("1 de 9 hitos");
      expect(filasRecienGuardadas(elemento)).toHaveLength(0);
      expect(barraProgresoHitos(elemento)).toBeDefined();

      await pulsar(elemento, "Registrar salida");
      const trasEnvio = renderFatHitos(fatConHitoRegistrado);
      expect(textoNodo(trasEnvio)).toContain("2 de 9 hitos");
      expect(textoNodo(trasEnvio)).toContain("Hito Salida registrado.");
      expect(filasRecienGuardadas(trasEnvio)).toHaveLength(1);
      // Sin caja decorativa que empuje el layout.
      expect(
        buscarNodos(trasEnvio, ({ props }) =>
          typeof props?.class === "string" && String(props.class).includes("celebracion-escena")),
      ).toHaveLength(0);

      hooksSimulados.ejecutarEfectos();
      vi.advanceTimersByTime(DURACION_RESALTADO_HITO_MS);
      expect(filasRecienGuardadas(renderFatHitos(fatConHitoRegistrado))).toHaveLength(0);
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });

  it("dice la verdad cuando el hito queda guardado en cola local pendiente de sincronizar", async () => {
    vi.useFakeTimers();
    const registrarEnCola: RegistradorHito = vi.fn().mockResolvedValue({
      ...respuestaServidor("salida").hito,
      pendiente: true,
    });
    try {
      const elemento = montar(fatConHitoRegistrado, registrarEnCola);
      await pulsar(elemento, "Registrar salida");

      const trasEnvio = renderFatHitos(fatConHitoRegistrado, registrarEnCola);
      expect(textoNodo(trasEnvio)).toContain("Hito Salida guardado en este dispositivo: pendiente de sincronizar.");
      expect(filasRecienGuardadas(trasEnvio)).toHaveLength(1);
      // Al remontar la isla sin acción nueva (replay), no vuelve a resaltar la fila.
      expect(filasRecienGuardadas(montar(fatConHitoRegistrado, registrarEnCola))).toHaveLength(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("actualiza el aviso al instante cuando el hito encolado se sincroniza en el servidor", async () => {
    let fatControlada = fatConHitoRegistrado;
    const alRegistrar = (actualizar: (actual: Fat) => Fat): void => {
      fatControlada = actualizar(fatControlada);
    };
    const registrarEnCola: RegistradorHito = vi.fn().mockResolvedValue({
      ...respuestaServidor("salida").hito,
      pendiente: true,
    });

    const elemento = montar(fatControlada, registrarEnCola, alRegistrar);
    await pulsar(elemento, "Registrar salida");

    const mientrasPendiente = renderFatHitos(fatControlada, registrarEnCola, alRegistrar);
    expect(textoNodo(mientrasPendiente)).toContain(
      "Hito Salida guardado en este dispositivo: pendiente de sincronizar.",
    );

    // La cola vacía reconcilia la FAT y quita `pendiente`: el aviso deja de decir «pendiente de sincronizar».
    fatControlada = {
      ...fatControlada,
      hitos: fatControlada.hitos.map((hito) =>
        hito.codigo === "salida" && hito.registrado
          ? { ...hito, registrado: { id: hito.registrado.id, ocurridoEn: hito.registrado.ocurridoEn } }
          : hito,
      ),
    };
    const trasSincronizar = renderFatHitos(fatControlada, registrarEnCola, alRegistrar);
    expect(textoNodo(trasSincronizar)).toContain("Hito Salida sincronizado y registrado.");
    expect(textoNodo(trasSincronizar)).not.toContain("pendiente de sincronizar");
  });

  it("no resalta ninguna fila cuando el envío falla y conserva el aviso de error", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("No se pudo registrar el hito.")));
    try {
      const elemento = montar(fatConHitoRegistrado);
      await pulsar(elemento, "Registrar salida");

      const trasError = renderFatHitos(fatConHitoRegistrado);
      expect(filasRecienGuardadas(trasError)).toHaveLength(0);
      expect(textoNodo(trasError)).toContain(
        "No se pudo registrar el hito. Recargue la ficha para intentarlo nuevamente.",
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("marcado de listas sin esperas", () => {
  const casilla = (nodo: unknown, nombre: string) =>
    botones(nodo).find(({ props }) => props?.role === "checkbox" && String(props["aria-label"]).endsWith(nombre));

  it("marca al instante y deja el resto de la ficha disponible mientras guarda", async () => {
    let responder!: (respuesta: Response) => void;
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>((resolver) => { responder = resolver; })));
    try {
      const envio = pulsar(montar(fatConChecklists), "Marcar Interconsulta");
      const guardando = renderFatHitos(fatConChecklists);

      expect(casilla(guardando, "Interconsulta")?.props?.["aria-checked"]).toBe(true);
      for (const { props } of botones(guardando).filter(({ props: p }) => p?.role === "checkbox")) {
        expect(props?.disabled).toBe(false);
      }
      expect(botones(guardando).find(({ props }) => props?.["aria-label"] === "Registrar salida")?.props?.disabled)
        .toBe(false);
      expect(textoNodo(guardando)).toContain("2 de 2 marcados");
      expect(textoNodo(guardando)).toContain("Guardando…");

      responder(new Response("{}", { status: 200 }));
      await envio;
      const guardado = renderFatHitos(fatConChecklists);
      expect(textoNodo(guardado)).not.toContain("Guardando…");
      expect(textoNodo(guardado)).toContain("Guardado");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("devuelve la casilla a su valor y avisa en el ítem si el servidor no guarda la marca", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}", { status: 409 })));
    try {
      await pulsar(montar(fatConChecklists), "Marcar Interconsulta");
      const trasError = renderFatHitos(fatConChecklists);

      expect(casilla(trasError, "Interconsulta")?.props?.["aria-checked"]).toBe(false);
      expect(textoNodo(buscarPorId(trasError, "checklist-documento-1-estado")))
        .toContain("No se pudo actualizar la lista de verificación.");
      expect(textoNodo(trasError)).not.toContain("Guardado");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
