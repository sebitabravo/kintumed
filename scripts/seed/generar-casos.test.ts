import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ATTEMPT_RESULTS, REQUEST_STATES } from "../../src/db/enums";
import { transicionar, type AccionSolicitud, type EstadoSolicitud } from "../../src/lib/estados";
import { esUuidValido } from "./aleatorio";
import { ID_ROLES, IDS_TIPO_HITO } from "./catalogos";
import { catalogosBase, CLAVES_TRASLADO_BASE } from "./catalogos-base";
import { DISTRIBUCION_ESTADOS, generarCasos, TEXTOS_NEGOCIO } from "./generar-casos";

const CASOS = generarCasos();
const RUT_PUNTO = /\d{1,2}\.\d{3}\.\d{3}(-\d{1})?/;
const RUT_GUION = /\b\d{7,8}-[0-9Kk]\b/;

// Formas estructurales: identificadores que el generador construye, no texto de negocio.
const FORMAS_ESTRUCTURALES = [
  /^PAC-\d{4}$/,
  /^KIN006-[A-Z0-9-]+$/,
  /^KIN008-[A-Z]$/,
  /^B-KIN006$/,
  /^REC-KIN006-[AB]$/,
  /^REC-KIN008-[AB]$/,
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
  /^(Sala \d+ Cama \d+|Cama \d+|\d{1,2})$/,
  /^Rol [a-z_]+$/,
  /^Móvil (ATS|BAS|AVA)$/,
  /^(ATS|BAS|AVA)$/,
  /^(despacho|salida|recepcion|transporte|llegada|entrega|regreso|en_base|disponible)$/,
  /^(tango|charly)$/,
  /^(aceptada|rechazada|sin_respuesta)$/,
  /^(destino|resultado)$/,
  /^(operadora|gestor_cama|tripulacion|jefatura|admin|auditor)$/,
  /^(solicitud_traslado|atencion)$/,
  /^(registrada|en_gestion_cama|programada|despachada|en_curso|entregada|cerrada|rechazada|suspendida)$/,
  /^(despachado|en_ruta|disponible|fuera_servicio)$/,
  /^(hospital)$/,
  /^(sintetica)$/,
  /^(pwa)$/,
  /^(registrar|evaluar|programar|asignar_movil|registrar_entrega|cerrar|rechazar|suspender|reprogramar|hito_[a-z_]+)$/,
  /^Usuario sintético KIN-006 [\w ]+$/,
  /^Dispositivo KIN-006 [\w ]+$/,
  /^Receptor sintético \d+$/,
  /.*sintético KIN-006$/,
  /.*sintético KIN-008$/,
];

// Descripciones de las claves del catálogo base de KIN-008. Van literales, no como patrón: cambiar una
// descripción obliga a revisar el guard en vez de abrirle la puerta a cualquier texto.
const DESCRIPCIONES_CLAVE_BASE = [
  "Evaluación de cama (Informe 2, fig. 17)",
  "Registro de solicitud de traslado",
  "Clave 15: significado pendiente de la unidad",
  "Suspensión de traslado",
];

const recolectarTextos = (valor: unknown, ruta: string, salida: [string, string][]): void => {
  if (typeof valor === "string") {
    salida.push([ruta, valor]);
    return;
  }
  if (Array.isArray(valor)) {
    valor.forEach((item, indice) => recolectarTextos(item, `${ruta}[${indice}]`, salida));
    return;
  }
  if (valor && typeof valor === "object") {
    for (const [clave, item] of Object.entries(valor)) recolectarTextos(item, `${ruta}.${clave}`, salida);
  }
};

describe("generarCasos", () => {
  it("genera 200 solicitudes con folios únicos y correlativos desde 6001", () => {
    expect(CASOS.solicitudes).toHaveLength(200);
    expect(CASOS.solicitudes.map((solicitud) => solicitud.folio)).toEqual(
      Array.from({ length: 200 }, (_, indice) => 6001 + indice),
    );
    expect(new Set(CASOS.solicitudes.map((solicitud) => solicitud.id)).size).toBe(200);
    for (const solicitud of CASOS.solicitudes) expect(esUuidValido(solicitud.id)).toBe(true);
  });

  it("reparte los 200 casos en los 9 estados y la suma cuadra", () => {
    const cuenta = new Map<string, number>();
    for (const solicitud of CASOS.solicitudes) {
      cuenta.set(solicitud.estado, (cuenta.get(solicitud.estado) ?? 0) + 1);
    }
    expect(Object.fromEntries(cuenta)).toEqual(DISTRIBUCION_ESTADOS);
    expect(Object.values(DISTRIBUCION_ESTADOS).reduce((total, parcial) => total + parcial, 0)).toBe(200);
    for (const estado of REQUEST_STATES) expect(cuenta.get(estado)).toBeGreaterThan(0);
  });

  it("crea 150 pacientes solo con código sintético", () => {
    expect(CASOS.pacientes).toHaveLength(150);
    for (const paciente of CASOS.pacientes) {
      expect(paciente.codigoSintetico).toMatch(/^PAC-\d{4}$/);
      expect(paciente.esSintetico).toBe(true);
    }
    expect(new Set(CASOS.pacientes.map((paciente) => paciente.codigoSintetico)).size).toBe(150);
  });

  it("no repite los códigos que reservan los fixtures de integración", () => {
    // El seed comparte la base local con `tests/integration/_bootstrap.ts`, que usa PAC-0001..0004
    // y `codigo_sintetico` es único: si el seed los repite, la suite de integración no puede montar.
    const reservados = new Set(["PAC-0001", "PAC-0002", "PAC-0003", "PAC-0004"]);
    const codigos = CASOS.pacientes.map((paciente) => paciente.codigoSintetico);

    for (const codigo of codigos) expect(reservados.has(codigo), codigo).toBe(false);
  });

  it("toma los catálogos base del módulo de KIN-008, sin filas inventadas", () => {
    expect(CASOS.catalogos.claveTraslado).toEqual(catalogosBase().claveTraslado);
    expect(CASOS.catalogos.recinto).toEqual(catalogosBase().recinto);
    expect(CASOS.catalogos.tipoMovil).toEqual(catalogosBase().tipoMovil);
    expect(CASOS.catalogos.motivoSuspension).toEqual(catalogosBase().motivoSuspension);
    expect(CASOS.catalogos.requerimiento).toEqual(catalogosBase().requerimiento);
    for (const solicitud of CASOS.solicitudes) {
      expect([...CLAVES_TRASLADO_BASE]).toContain(solicitud.claveId);
    }
  });

  it("no contiene PII: ni RUT ni textos fuera de la lista sintética", () => {
    const textos: [string, string][] = [];
    recolectarTextos(CASOS, "casos", textos);

    expect(textos.length).toBeGreaterThan(0);
    for (const [ruta, valor] of textos) {
      expect(valor, `RUT en ${ruta}`).not.toMatch(RUT_PUNTO);
      expect(valor, `RUT en ${ruta}`).not.toMatch(RUT_GUION);
      // Solo pasa un texto de las listas cerradas del generador o una forma estructural conocida:
      // un nombre propio no está en ninguna de las dos, así que el guard lo rechaza.
      const isReasonId = /^casos\.eventos\[\d+\]\.datos\.motivo$/.test(ruta)
        && CASOS.catalogos.motivoSuspension.some((reason) => String(reason.id) === valor);
      const permitido = isReasonId || TEXTOS_NEGOCIO.has(valor)
        || DESCRIPCIONES_CLAVE_BASE.includes(valor)
        || FORMAS_ESTRUCTURALES.some((forma) => forma.test(valor));
      expect(permitido, `texto no sintético en ${ruta}: ${valor}`).toBe(true);
    }
  });

  it("no inventa datos: cada referencia apunta a una fila generada", () => {
    const roles = new Set(CASOS.catalogos.roles.map((rol) => rol.id));
    const recintos = new Set(CASOS.catalogos.recinto.map((recinto) => recinto.id));
    const servicios = new Set(CASOS.catalogos.servicio.map((servicio) => servicio.id));
    const tiposMovil = new Set(CASOS.catalogos.tipoMovil.map((tipo) => tipo.id));
    const claves = new Set(CASOS.catalogos.claveTraslado.map((clave) => clave.id));
    const vias = new Set(CASOS.catalogos.viaIngreso.map((via) => via.id));
    const motivos = new Set(CASOS.catalogos.motivoSuspension.map((motivo) => motivo.id));
    const hitoIds = new Set(CASOS.catalogos.tipoHito.map((hito) => hito.id));
    const incidentes = new Set(CASOS.catalogos.tipoIncidente.map((incidente) => incidente.id));
    const requerimientos = new Set(CASOS.catalogos.requerimiento.map((requerimiento) => requerimiento.id));
    const usuarios = new Set(CASOS.usuarios.map((usuario) => usuario.id));
    const pacientes = new Set(CASOS.pacientes.map((paciente) => paciente.id));

    for (const solicitud of CASOS.solicitudes) {
      expect(usuarios.has(solicitud.operadoraId)).toBe(true);
      expect(pacientes.has(solicitud.pacienteId)).toBe(true);
      expect(vias.has(solicitud.viaIngresoId)).toBe(true);
      expect(claves.has(solicitud.claveId)).toBe(true);
      expect(servicios.has(solicitud.servicioOrigenId)).toBe(true);
      expect(recintos.has(solicitud.destinoSolicitadoId)).toBe(true);
      expect(tiposMovil.has(solicitud.tipoMovilReqId)).toBe(true);
      expect(
        roles.has(CASOS.usuarios.find((usuario) => usuario.id === solicitud.operadoraId)!.rolId),
      ).toBe(true);
      if (solicitud.motivoSuspensionId !== null) expect(motivos.has(solicitud.motivoSuspensionId)).toBe(true);
      if (solicitud.claveFinalId !== null) expect(claves.has(solicitud.claveFinalId)).toBe(true);
      if (solicitud.destinoFinalId !== null) expect(recintos.has(solicitud.destinoFinalId)).toBe(true);
      if (solicitud.solicitudOrigenId !== null) {
        expect(CASOS.solicitudes.some((otra) => otra.id === solicitud.solicitudOrigenId)).toBe(true);
      }
    }
    for (const atencion of CASOS.atenciones) {
      expect(CASOS.solicitudes.some((solicitud) => solicitud.id === atencion.solicitudId)).toBe(true);
      expect(CASOS.catalogos.movil.some((movil) => movil.id === atencion.movilId)).toBe(true);
      expect(usuarios.has(atencion.despachadorId)).toBe(true);
    }
    for (const hito of CASOS.hitos) {
      expect(CASOS.atenciones.some((atencion) => atencion.id === hito.atencionId)).toBe(true);
      expect(hitoIds.has(hito.tipoHitoId)).toBe(true);
      expect(CASOS.eventos.some((evento) => evento.id === hito.eventoId)).toBe(true);
      expect(usuarios.has(hito.registradoPor)).toBe(true);
    }
    for (const tripulante of CASOS.tripulantes) expect(usuarios.has(tripulante.usuarioId)).toBe(true);
    for (const intento of CASOS.intentos) {
      expect(usuarios.has(intento.gestorId)).toBe(true);
      expect(recintos.has(intento.recintoId)).toBe(true);
      expect(CASOS.solicitudes.some((solicitud) => solicitud.id === intento.solicitudId)).toBe(true);
    }
    for (const incidente of CASOS.incidentes) {
      expect(incidentes.has(incidente.tipoIncidenteId)).toBe(true);
      expect(CASOS.atenciones.some((atencion) => atencion.id === incidente.atencionId)).toBe(true);
    }
    for (const entrega of CASOS.entregas) {
      expect(CASOS.atenciones.some((atencion) => atencion.id === entrega.atencionId)).toBe(true);
      expect(recintos.has(entrega.recintoId)).toBe(true);
    }
    for (const requerimiento of CASOS.requerimientos) {
      expect(requerimientos.has(requerimiento.requerimientoId)).toBe(true);
      expect(CASOS.solicitudes.some((solicitud) => solicitud.id === requerimiento.solicitudId)).toBe(true);
    }
    for (const dispositivo of CASOS.dispositivos) expect(usuarios.has(dispositivo.usuarioId)).toBe(true);
    for (const evento of CASOS.eventos) {
      expect(usuarios.has(evento.actorId)).toBe(true);
      if (evento.dispositivoId !== null) {
        expect(CASOS.dispositivos.some((dispositivo) => dispositivo.id === evento.dispositivoId)).toBe(true);
      }
    }
  });

  it("cubre excepciones: suspensión con motivo, rechazo sin atención, incidentes y entrega no conforme", () => {
    for (const solicitud of CASOS.solicitudes.filter((s) => s.estado === "suspendida")) {
      expect(solicitud.motivoSuspensionId).not.toBeNull();
    }
    const rechazadas = CASOS.solicitudes.filter((solicitud) => solicitud.estado === "rechazada");
    expect(rechazadas).toHaveLength(10);
    for (const solicitud of rechazadas) {
      expect(CASOS.atenciones.some((atencion) => atencion.solicitudId === solicitud.id)).toBe(false);
    }
    expect(new Set(CASOS.intentos.map((intento) => intento.resultado))).toEqual(new Set(ATTEMPT_RESULTS));
    expect(CASOS.incidentes.filter((incidente) => incidente.impideContinuar).length).toBeGreaterThan(0);
    expect(CASOS.entregas.filter((entrega) => !entrega.conforme).length).toBeGreaterThan(0);
    expect(CASOS.catalogos.movil.some((movil) => movil.estado === "fuera_servicio")).toBe(true);
    expect(CASOS.solicitudes.filter((solicitud) => solicitud.solicitudOrigenId !== null)).toHaveLength(5);
  });

  it("el despacho lo hace una operadora, como exige la política de inserción", () => {
    // `atencion_traslado_insert` (00001) exige `rol_actual() = 'operadora' AND despachador_id = auth.uid()`.
    const idsOperadoras = new Set(
      CASOS.usuarios.filter((usuario) => usuario.rolId === ID_ROLES.operadora).map((usuario) => usuario.id),
    );

    expect(idsOperadoras.size).toBeGreaterThan(0);
    for (const atencion of CASOS.atenciones) expect(idsOperadoras.has(atencion.despachadorId)).toBe(true);
  });

  it("la entrega de cada atención coincide en tiempo con el hito entrega", () => {
    for (const entrega of CASOS.entregas) {
      const hitoEntrega = CASOS.hitos.find(
        (hito) => hito.atencionId === entrega.atencionId && hito.tipoHitoId === IDS_TIPO_HITO.entrega,
      );
      const hitoRegreso = CASOS.hitos.find(
        (hito) => hito.atencionId === entrega.atencionId && hito.tipoHitoId === IDS_TIPO_HITO.regreso,
      );
      expect(hitoEntrega, `sin hito de entrega en ${entrega.atencionId}`).toBeDefined();
      expect(hitoEntrega!.ocurridoEn).toBe(entrega.entregadoEn);
      if (hitoRegreso) expect(hitoEntrega!.ocurridoEn < hitoRegreso.ocurridoEn).toBe(true);
    }
  });

  it("el rechazo registra un motivo de texto, no un id del catálogo de suspensión", () => {
    const rechazos = CASOS.eventos.filter((evento) => evento.tipo === "rechazar");
    expect(rechazos.length).toBeGreaterThan(0);
    for (const evento of rechazos) {
      expect(evento.datos.motivo).toBe("No factible");
    }
  });

  it("los eventos de hito no inventan estados: el hito vive en el tipo y en los datos", () => {
    const eventosDeHito = CASOS.eventos.filter((evento) => evento.agregado === "atencion");

    expect(eventosDeHito).toHaveLength(440);
    for (const evento of eventosDeHito) {
      expect(evento.estadoAnterior).toBeNull();
      expect(evento.estadoNuevo).toBeNull();
      expect(evento.datos.hito).toBe(evento.tipo.replace("hito_", ""));
    }
  });

  it("conserva la coherencia entre atención, entrega y cierre", () => {
    const careStates = ["despachada", "en_curso", "entregada", "cerrada"];
    for (const care of CASOS.atenciones) {
      const request = CASOS.solicitudes.find((item) => item.id === care.solicitudId)!;
      expect(careStates).toContain(request.estado);
      expect(care.estado).toBe(request.estado);
      expect(CASOS.entregas.some((delivery) => delivery.atencionId === care.id)).toBe(
        request.estado === "entregada" || request.estado === "cerrada",
      );
      expect(care.cerradaEn !== null).toBe(request.estado === "cerrada");
    }
  });

  it("reproduce cada historia con la máquina canónica hasta el estado final", () => {
    for (const request of CASOS.solicitudes) {
      const events = CASOS.eventos.filter((event) => event.agregadoId === request.id)
        .sort((left, right) => left.ocurridoEn.localeCompare(right.ocurridoEn));
      expect(events.length).toBeGreaterThan(0);
      let state: EstadoSolicitud | null = null;
      for (const [index, event] of events.entries()) {
        expect(event.agregado).toBe("solicitud_traslado");
        expect(event.estadoAnterior).toBe(state);
        const origin = CASOS.solicitudes.find((item) => item.id === request.solicitudOrigenId);
        const source = event.tipo === "reprogramar" && index === 0 ? origin!.estado : state;
        const result = transicionar(source, event.tipo as AccionSolicitud, event.datos);
        expect(result.ok, `${request.folio}: ${event.tipo}`).toBe(true);
        if (!result.ok) throw new Error("Transición inválida");
        expect(event.estadoNuevo).toBe(result.estadoNuevo);
        expect(event.dispositivoId).toBeNull();
        expect(CASOS.usuarios.find((user) => user.id === event.actorId)?.rolId).toBe(ID_ROLES.operadora);
        expect(event.recibidoEn >= event.ocurridoEn).toBe(true);
        if (index > 0) expect(event.ocurridoEn > events[index - 1]!.ocurridoEn).toBe(true);
        if (event.tipo === "evaluar") expect(event.datos.clave).toBe(4);
        // El catálogo motivo_suspension solo aplica a suspender (RF-42); el rechazo registra texto (fig. 17).
        if (event.tipo === "suspender") {
          expect(CASOS.catalogos.motivoSuspension.some((reason) => String(reason.id) === event.datos.motivo))
            .toBe(true);
        }
        if (event.tipo === "rechazar") expect(event.datos.motivo).toBe("No factible");
        state = result.estadoNuevo;
      }
      expect(state).toBe(request.estado);
    }
    expect(transicionar("registrada", "cerrar", { completa: true })).toEqual({
      ok: false, razon: "unlisted_transition",
    });
  });

  it("emite las rutas canónicas y deriva el total desde sus acciones", () => {
    const paths = {
      registrada: ["registrar"],
      en_gestion_cama: ["registrar", "evaluar"],
      programada: ["registrar", "programar"],
      despachada: ["registrar", "programar", "asignar_movil"],
      en_curso: ["registrar", "programar", "asignar_movil", "hito_salida"],
      entregada: ["registrar", "programar", "asignar_movil", "hito_salida", "registrar_entrega"],
      cerrada: ["registrar", "programar", "asignar_movil", "hito_salida", "registrar_entrega", "cerrar"],
      rechazada: ["registrar", "rechazar"],
      suspendida: ["registrar", "evaluar", "suspender"],
    };
    for (const request of CASOS.solicitudes) {
      const expected = request.solicitudOrigenId ? ["reprogramar"] : paths[request.estado];
      expect(CASOS.eventos.filter((event) => event.agregadoId === request.id).map((event) => event.tipo))
        .toEqual(expected);
    }
    const transitions = REQUEST_STATES.reduce(
      (total, state) => total + paths[state].length * DISTRIBUCION_ESTADOS[state], 0,
    );
    expect(CASOS.eventos).toHaveLength(transitions + CASOS.hitos.length);
    expect(CASOS.atenciones).toHaveLength(80);
    expect(CASOS.hitos).toHaveLength(440);
  });

  it("reprograma cinco solicitudes suspendidas en hijas registradas posteriores", () => {
    const children = CASOS.solicitudes.filter((request) => request.solicitudOrigenId !== null);
    expect(children).toHaveLength(5);
    for (const child of children) {
      const origin = CASOS.solicitudes.find((request) => request.id === child.solicitudOrigenId)!;
      const suspension = CASOS.eventos.filter((event) => event.agregadoId === origin.id).at(-1)!;
      const first = CASOS.eventos.find((event) => event.agregadoId === child.id)!;
      expect(origin.estado).toBe("suspendida");
      expect(suspension.tipo).toBe("suspender");
      expect(suspension.estadoNuevo).toBe("suspendida");
      expect(child.estado).toBe("registrada");
      expect(first).toMatchObject({ tipo: "reprogramar", estadoAnterior: null, estadoNuevo: "registrada",
        datos: { solicitudOrigenId: origin.id } });
      expect(first.ocurridoEn > suspension.ocurridoEn).toBe(true);
    }
  });

  it("se importa desde Node sin depender del resolver de Astro", () => {
    const result = spawnSync(process.execPath, ["--input-type=module", "--eval",
      "import { loadSeedGenerator } from './scripts/seed/load-generator.ts'; "
      + "const { generarCasos } = await loadSeedGenerator(); generarCasos();",
    ], { cwd: new URL("../../", import.meta.url), encoding: "utf8" });
    expect(result.status, result.stderr).toBe(0);
  });

  it("es determinista: dos corridas dan el mismo hash", () => {
    const hash = (casos: unknown): string =>
      createHash("sha256").update(JSON.stringify(casos)).digest("hex");

    expect(hash(generarCasos())).toBe(hash(generarCasos()));
    expect(hash(generarCasos(7))).not.toBe(hash(generarCasos()));
  });

  it("el código del seed no usa azar ni reloj real", () => {
    const archivos = readdirSync(new URL(".", import.meta.url)).filter(
      (nombre) => nombre.endsWith(".ts") && !nombre.endsWith(".test.ts"),
    );

    expect(archivos.length).toBeGreaterThan(0);
    for (const archivo of archivos) {
      const fuente = readFileSync(new URL(archivo, import.meta.url), "utf8");
      expect(fuente, archivo).not.toMatch(/Math\.random\(/);
      expect(fuente, archivo).not.toMatch(/Date\.now\(/);
      expect(fuente, archivo).not.toMatch(/new Date\(\s*\)/);
    }
  });
});
