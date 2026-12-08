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
  /^(3|9|13|15|18|20|ASA)$/,
  /^(HHHA|HCUM|CAT|CONAC|DIALISIS|DOMICILIO)$/,
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
  /^(Sala \d+ Cama \d+|Cama \d+|\d{1,2})$/,
  /^Rol [a-z_]+$/,
  /^(Transporte simple|Básico|Avanzado)$/,
  /^(ATS|BAS|AVA)$/,
  /^(despacho|salida|recepcion|transporte|llegada|entrega|regreso|en_base|disponible)$/,
  /^(tango|charly)$/,
  /^(aceptada|rechazada|sin_respuesta)$/,
  /^(destino|resultado)$/,
  /^(dispositivo|posicion|condicion)$/,
  /^(operadora|gestor_cama|tripulacion|jefatura|admin|auditor)$/,
  /^(solicitud_traslado|atencion)$/,
  /^(registrada|en_gestion_cama|programada|despachada|en_curso|entregada|cerrada|rechazada|suspendida)$/,
  /^(despachado|en_ruta|disponible|fuera_servicio)$/,
  /^(hospital_red|clinica|otro|dialisis|domicilio)$/,
  /^(sintetica)$/,
  /^(CAMILLA|SENTADO|INMOVILIZA|BIC|INCUBADORA|OXIGENO|CVC|TET|VVP|SNY|SNG|SFOLEY|CONTENCION|AISLAMIENT|NOVIDENTE|HIPOACUSIC|OBESO|POSTRADO)$/,
  /^(pwa)$/,
  /^(web)$/,
  /^(registrar|evaluar|programar|cama_confirmada|asignar_movil|cerrar|rechazar|suspender|reprogramar|intento_cama)$/,
  /^registrar_entrega$/,
  /^hito_[a-z_]+$/,
  /^Usuario sintético KIN-006 [\w ]+$/,
  /^Dispositivo KIN-006 [\w ]+$/,
  /^(Hospital Dr\. Hernán Henríquez Aravena|Hospital Clínico Universidad Mayor)$/,
  /^(Sin nombre en Informe 2 \(sigla CAT\)|Corporación Nacional del Cáncer|Centros de diálisis|Domicilio)$/,
  /^(correo|teléfono|presencial)$/,
  /^(cupo|clínico|administrativo|paciente|móvil|Camilla|Sentado|Inmovilización|BIC|Incubadora|Oxígeno|CVC|TET)$/,
  /^(Vía venosa|SNY|SNG|Sonda Foley|Contención|Aislamiento|No vidente|Hipoacúsico|Obeso|Postrado)$/,
  /^(Traslado a otro centro hospitalario|Traslado a domicilio|Otros trámites|Traslado no realizado o suspendido)$/,
  /^Clave observada en la digitación de la unidad; significado pendiente \(KIN-042\)$/,
  /^Receptor sintético \d+$/,
  /.*sintético KIN-006$/,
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

// Un intento de cama también es evento de la solicitud; las pruebas de transiciones solo leen transiciones.
const transicionesDe = (agregadoId: string) =>
  CASOS.eventos.filter((evento) => evento.agregadoId === agregadoId && evento.tipo !== "intento_cama");

describe("generarCasos", () => {
  it("uses active destination keys and closes completed transfers with the request key", () => {
    const keys = new Map(CASOS.catalogos.claveTraslado.map((key) => [key.id, key]));
    for (const request of CASOS.solicitudes) {
      const key = keys.get(request.claveId)!;
      expect(key.vigente).toBe(true);
      expect(key.tipo).toBe("destino");
      if (request.estado === "cerrada") {
        // D-106: un traslado completado cierra con la misma clave de la solicitud.
        expect(request.claveFinalId).toBe(request.claveId);
      } else {
        expect(request.claveFinalId).toBeNull();
      }
    }
  });

  it("genera 200 solicitudes con folios únicos y correlativos desde 6001", () => {
    expect(CASOS.solicitudes).toHaveLength(200);
    expect(CASOS.solicitudes.map((solicitud) => solicitud.folio)).toEqual(
      Array.from({ length: 200 }, (_, indice) => 6001 + indice),
    );
    expect(new Set(CASOS.solicitudes.map((solicitud) => solicitud.id)).size).toBe(200);
    for (const solicitud of CASOS.solicitudes) expect(esUuidValido(solicitud.id)).toBe(true);
  });

  it("marca las solicitudes de demostración como registros digitales normales", () => {
    expect(CASOS.solicitudes.every((solicitud) => solicitud.registroDiferido === false)).toBe(true);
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
    const indiceAem = CASOS.catalogos.tipoMovil.findIndex(({ codigo }) => codigo === "AEM");
    const rutaAem = `casos.catalogos.tipoMovil[${indiceAem}]`;

    expect(textos.length).toBeGreaterThan(0);
    for (const [ruta, valor] of textos) {
      expect(valor, `RUT en ${ruta}`).not.toMatch(RUT_PUNTO);
      expect(valor, `RUT en ${ruta}`).not.toMatch(RUT_GUION);
      // Los textos canónicos de AEM solo se permiten en sus campos del catálogo.
      const esTextoAem = (ruta === `${rutaAem}.codigo` && valor === "AEM")
        || (ruta === `${rutaAem}.nombre` && valor === "Aeromédico");
      const isReasonId = /^casos\.eventos\[\d+\]\.datos\.motivo$/.test(ruta)
        && CASOS.catalogos.motivoSuspension.some((reason) => String(reason.id) === valor);
      const permitido = esTextoAem || isReasonId || TEXTOS_NEGOCIO.has(valor)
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

  it("ancla cada despacho a la recepción y limita la espera a diez días", () => {
    const solicitudes = new Map(CASOS.solicitudes.map((solicitud) => [solicitud.id, solicitud]));
    const despachoPorAtencion = new Map(
      CASOS.hitos
        .filter((hito) => hito.tipoHitoId === IDS_TIPO_HITO.despacho)
        .map((hito) => [hito.atencionId, hito.ocurridoEn]),
    );

    for (const atencion of CASOS.atenciones) {
      const solicitud = solicitudes.get(atencion.solicitudId)!;
      const despacho = Date.parse(despachoPorAtencion.get(atencion.id)!);
      const recibida = Date.parse(solicitud.recibidaEn);
      const esperaMinutos = (despacho - recibida) / 60_000;

      expect(esperaMinutos).toBeGreaterThanOrEqual(0);
      expect(esperaMinutos).toBeLessThanOrEqual(10 * 1440);
      expect(solicitud.diasEspera).toBe(Math.floor(esperaMinutos / 1440));
      expect(solicitud.programadaPara).toBe(new Date(despacho).toISOString());
      for (const hito of CASOS.hitos.filter((item) => item.atencionId === atencion.id)) {
        expect(Date.parse(hito.ocurridoEn)).toBeGreaterThanOrEqual(recibida);
        const evento = CASOS.eventos.find((item) => item.id === hito.eventoId)!;
        expect(evento.recibidoEn).toBe(new Date(Date.parse(hito.ocurridoEn) + 60_000).toISOString());
      }
    }
    for (const solicitud of CASOS.solicitudes.filter((item) => item.programadaPara !== null)) {
      const diasProgramados = Math.floor(
        (Date.parse(solicitud.programadaPara!) - Date.parse(solicitud.recibidaEn)) / 86_400_000,
      );
      expect(solicitud.diasEspera).toBe(diasProgramados);
    }
  });

  it("mantiene las atenciones de cada móvil en intervalos no solapados", () => {
    const hitoPorAtencion = new Map<string, string[]>();
    for (const hito of CASOS.hitos) {
      const ocurrencias = hitoPorAtencion.get(hito.atencionId) ?? [];
      ocurrencias.push(hito.ocurridoEn);
      hitoPorAtencion.set(hito.atencionId, ocurrencias);
    }
    const intervalos = CASOS.atenciones.map((atencion) => {
      const fechas = hitoPorAtencion.get(atencion.id)!.map(Date.parse).sort((a, b) => a - b);
      return {
        movilId: atencion.movilId,
        inicio: fechas[0]!,
        fin: fechas.at(-1)! + 60_000,
      };
    });

    for (let indice = 0; indice < intervalos.length; indice++) {
      for (let siguiente = indice + 1; siguiente < intervalos.length; siguiente++) {
        const actual = intervalos[indice]!;
        const otro = intervalos[siguiente]!;
        if (actual.movilId !== otro.movilId) continue;
        expect(actual.inicio < otro.fin && otro.inicio < actual.fin).toBe(false);
      }
    }
  });

  it("usa origen web para la consola y pwa para hitos de tripulación", () => {
    const eventosSolicitud = CASOS.eventos.filter((evento) => evento.agregado === "solicitud_traslado");
    const eventosHito = CASOS.eventos.filter((evento) => evento.agregado === "atencion");

    expect(new Set(CASOS.eventos.map((evento) => evento.origen))).toEqual(new Set(["web", "pwa"]));
    expect(eventosSolicitud.every((evento) => evento.origen === "web")).toBe(true);
    expect(eventosHito.every((evento) => evento.origen === "pwa")).toBe(true);
  });

  it("emite hitos solo hasta entrega para entregadas y los nueve para cerradas", () => {
    const solicitudes = new Map(CASOS.solicitudes.map((solicitud) => [solicitud.id, solicitud]));
    const cantidadPorEstado = { entregada: 6, cerrada: 9 } as const;

    for (const atencion of CASOS.atenciones) {
      const solicitud = solicitudes.get(atencion.solicitudId)!;
      if (solicitud.estado !== "entregada" && solicitud.estado !== "cerrada") continue;
      const hitos = CASOS.hitos.filter((hito) => hito.atencionId === atencion.id);
      expect(hitos).toHaveLength(cantidadPorEstado[solicitud.estado]);
      expect(hitos.at(-1)?.tipoHitoId).toBe(
        solicitud.estado === "entregada" ? IDS_TIPO_HITO.entrega : IDS_TIPO_HITO.disponible,
      );
    }
  });

  it("sincroniza registrar_entrega con el hito entrega", () => {
    const solicitudes = new Map(CASOS.solicitudes.map((solicitud) => [solicitud.id, solicitud]));

    const entregadasOCerradas = CASOS.atenciones.filter(
      (item) => item.estado === "entregada" || item.estado === "cerrada",
    );
    for (const atencion of entregadasOCerradas) {
      const solicitud = solicitudes.get(atencion.solicitudId)!;
      const accionEntrega = CASOS.eventos.find(
        (evento) => evento.agregadoId === solicitud.id && evento.tipo === "registrar_entrega",
      );
      const hitoEntrega = CASOS.hitos.find(
        (hito) => hito.atencionId === atencion.id && hito.tipoHitoId === IDS_TIPO_HITO.entrega,
      );

      expect(accionEntrega?.ocurridoEn).toBe(hitoEntrega?.ocurridoEn);
    }
  });

  it("cierra una atención en el momento del evento cerrar", () => {
    const solicitudesPorId = new Map(CASOS.solicitudes.map((solicitud) => [solicitud.id, solicitud]));

    for (const atencion of CASOS.atenciones.filter((item) => item.estado === "cerrada")) {
      const solicitud = solicitudesPorId.get(atencion.solicitudId)!;
      const cierre = CASOS.eventos.find((evento) => evento.agregadoId === solicitud.id && evento.tipo === "cerrar");

      expect(atencion.cerradaEn).toBe(cierre?.ocurridoEn);
    }
  });

  it("programa directamente solo claves sin cama y confirma cama para las demás", () => {
    const requiereCamaPorId = new Map(
      CASOS.catalogos.claveTraslado.map((clave) => [clave.id, clave.requiereCama]),
    );

    for (const solicitud of CASOS.solicitudes) {
      const acciones = transicionesDe(solicitud.id);
      const programar = acciones.find((evento) => evento.tipo === "programar");
      if (programar) expect(requiereCamaPorId.get(solicitud.claveId)).toBe(false);

      const camaRequerida = requiereCamaPorId.get(solicitud.claveId);
      const estadoPosteriorACama = ["programada", "despachada", "en_curso", "entregada", "cerrada"]
        .includes(solicitud.estado);
      if (camaRequerida && estadoPosteriorACama) {
        expect(acciones.map((evento) => evento.tipo)).toContain("evaluar");
        expect(acciones.map((evento) => evento.tipo)).toContain("cama_confirmada");
        expect(acciones.map((evento) => evento.tipo)).not.toContain("programar");
      }
    }
  });

  it("mantiene coherencia entre evaluación, clave de cama e intentos", () => {
    const claves = new Map(CASOS.catalogos.claveTraslado.map((clave) => [clave.id, clave]));
    const claveCamaId = CASOS.catalogos.claveTraslado.find((clave) => clave.requiereCama)!.id;
    const eventosPorSolicitud = new Map<string, typeof CASOS.eventos>();
    for (const evento of CASOS.eventos.filter((item) => item.agregado === "solicitud_traslado")) {
      const eventos = eventosPorSolicitud.get(evento.agregadoId) ?? [];
      eventos.push(evento);
      eventosPorSolicitud.set(evento.agregadoId, eventos);
    }

    for (const solicitud of CASOS.solicitudes) {
      const eventos = eventosPorSolicitud.get(solicitud.id)!;
      const evaluarIndex = eventos.findIndex((evento) => evento.tipo === "evaluar");
      if (evaluarIndex >= 0) expect(solicitud.claveId).toBe(claveCamaId);

      const intentoCama = CASOS.intentos.some((intento) => intento.solicitudId === solicitud.id);
      if (intentoCama) {
        expect(evaluarIndex).toBeGreaterThanOrEqual(0);
        const confirmarIndex = eventos.findIndex((evento) => evento.tipo === "cama_confirmada");
        if (confirmarIndex >= 0) expect(evaluarIndex).toBeLessThan(confirmarIndex);
      }

      const programarIndex = eventos.findIndex((evento) => evento.tipo === "programar");
      if (programarIndex >= 0 && evaluarIndex < 0) {
        expect(claves.get(solicitud.claveId)?.requiereCama).toBe(false);
      }
    }
  });

  it("acepta un intento solo con cama confirmada, en el recinto del destino final", () => {
    const aceptadas = CASOS.intentos.filter((intento) => intento.resultado === "aceptada");
    const confirmadas = CASOS.eventos
      .filter((evento) => evento.agregado === "solicitud_traslado" && evento.tipo === "cama_confirmada")
      .map((evento) => evento.agregadoId);
    expect(aceptadas.map((intento) => intento.solicitudId).sort()).toEqual([...confirmadas].sort());
    for (const intento of aceptadas) {
      const solicitud = CASOS.solicitudes.find((item) => item.id === intento.solicitudId)!;
      expect(intento.recintoId).toBe(solicitud.destinoFinalId);
    }
  });

  it("registra cargo de receptor solo cuando hubo respuesta", () => {
    for (const intento of CASOS.intentos) {
      if (intento.resultado === "sin_respuesta") expect(intento.receptorCargo).toBeNull();
      else expect(intento.receptorCargo).not.toBeNull();
    }
  });

  it("genera un evento intento_cama por intento, con las claves que escribe registrar_intento_cama", () => {
    const eventosIntento = CASOS.eventos.filter((evento) => evento.tipo === "intento_cama");
    expect(eventosIntento).toHaveLength(CASOS.intentos.length);
    for (const intento of CASOS.intentos) {
      const evento = eventosIntento.find((item) => item.datos.intento_id === intento.id);
      expect(evento).toMatchObject({
        agregado: "solicitud_traslado",
        agregadoId: intento.solicitudId,
        actorId: intento.gestorId,
        datos: {
          recinto_id: intento.recintoId,
          resultado: intento.resultado,
          receptor_cargo: intento.receptorCargo,
        },
      });
    }
  });

  it("solo asigna clave final a solicitudes cerradas", () => {
    for (const solicitud of CASOS.solicitudes) {
      expect(solicitud.claveFinalId !== null).toBe(solicitud.estado === "cerrada");
    }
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

  it("genera controles solo tras entrega y los mide entre transporte y llegada", () => {
    type ControlEsperado = {
      atencionId: string;
      medidoEn: string;
      fc: number | null;
      sat: number | null;
      paSistolica: number | null;
      paDiastolica: number | null;
      fr: number | null;
      temperatura: string | number | null;
      hgt: number | null;
      glasgow: number | null;
      registradoPor: string;
    };
    const controls: ControlEsperado[] = CASOS.controlSignos;
    const transportePorAtencion = new Map(
      CASOS.hitos
        .filter((hito) => hito.tipoHitoId === IDS_TIPO_HITO.transporte)
        .map((hito) => [hito.atencionId, hito.ocurridoEn]),
    );
    const llegadaPorAtencion = new Map(
      CASOS.hitos
        .filter((hito) => hito.tipoHitoId === IDS_TIPO_HITO.llegada)
        .map((hito) => [hito.atencionId, hito.ocurridoEn]),
    );
    const elegibles = CASOS.atenciones.filter((atencion) =>
      ["entregada", "cerrada"].includes(atencion.estado),
    );

    expect(controls).toHaveLength(elegibles.length);
    for (const atencion of CASOS.atenciones) {
      const controles = controls.filter((control) => control.atencionId === atencion.id);
      expect(controles).toHaveLength(elegibles.includes(atencion) ? 1 : 0);
    }

    for (const control of controls) {
      expect(control.fc).toBeGreaterThanOrEqual(20);
      expect(control.fc).toBeLessThanOrEqual(250);
      expect(control.sat).toBeGreaterThanOrEqual(50);
      expect(control.sat).toBeLessThanOrEqual(100);
      expect(control.glasgow).toBeGreaterThanOrEqual(3);
      expect(control.glasgow).toBeLessThanOrEqual(15);
      expect(control.paSistolica).toBeNull();
      expect(control.paDiastolica).toBeNull();
      expect(control.fr).toBeNull();
      expect(control.temperatura).toBeNull();
      expect(control.hgt).toBeNull();

      const atencion = CASOS.atenciones.find((item) => item.id === control.atencionId)!;
      const transporte = Date.parse(transportePorAtencion.get(atencion.id)!);
      const llegada = Date.parse(llegadaPorAtencion.get(atencion.id)!);
      const medido = Date.parse(control.medidoEn);

      expect(medido).toBeGreaterThan(transporte);
      expect(medido).toBeLessThan(llegada);
      expect(CASOS.tripulantes).toContainEqual({
        atencionId: atencion.id,
        usuarioId: control.registradoPor,
        funcion: expect.any(String),
      });
      expect(CASOS.usuarios.find((usuario) => usuario.id === control.registradoPor)?.rolId)
        .toBe(ID_ROLES.tripulacion);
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

    expect(eventosDeHito).toHaveLength(380);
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
      const events = transicionesDe(request.id)
        .sort((left, right) => left.ocurridoEn.localeCompare(right.ocurridoEn));
      expect(events.length).toBeGreaterThan(0);
      let state: EstadoSolicitud | null = null;
      for (const [index, event] of events.entries()) {
        expect(event.agregado).toBe("solicitud_traslado");
        expect(event.estadoAnterior).toBe(state);
        const origin = CASOS.solicitudes.find((item) => item.id === request.solicitudOrigenId);
        const source = event.tipo === "reprogramar" && index === 0 ? origin!.estado : state;
        // El flag sale del catálogo por la clave persistida: el seed no guarda claveRequiereCama en datos.
        const claveRequiereCama = CASOS.catalogos.claveTraslado.find((clave) => clave.id === event.datos.clave)
          ?.requiereCama;
        const result = transicionar(source, event.tipo as AccionSolicitud, { ...event.datos, claveRequiereCama });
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
    const requiereCama = new Map(CASOS.catalogos.claveTraslado.map((clave) => [clave.id, clave.requiereCama]));
    const expectedPath = (estado: typeof REQUEST_STATES[number], cama: boolean): string[] => {
      if (estado === "registrada") return ["registrar"];
      if (estado === "rechazada") return ["registrar", "rechazar"];
      if (estado === "en_gestion_cama") return ["registrar", "evaluar"];
      if (estado === "suspendida") return ["registrar", "evaluar", "suspender"];
      const start = cama ? ["registrar", "evaluar", "cama_confirmada"] : ["registrar", "programar"];
      if (estado === "programada") return start;
      const withDispatch = [...start, "asignar_movil"];
      if (estado === "despachada") return withDispatch;
      const withDeparture = [...withDispatch, "hito_salida"];
      if (estado === "en_curso") return withDeparture;
      const withDelivery = [...withDeparture, "registrar_entrega"];
      if (estado === "entregada") return withDelivery;
      return [...withDelivery, "cerrar"];
    };
    let totalTransiciones = 0;
    for (const request of CASOS.solicitudes) {
      const expected = request.solicitudOrigenId
        ? ["reprogramar"]
        : expectedPath(request.estado, requiereCama.get(request.claveId) === true);
      totalTransiciones += expected.length;
      expect(transicionesDe(request.id).map((event) => event.tipo))
        .toEqual(expected);
    }
    expect(CASOS.eventos).toHaveLength(totalTransiciones + CASOS.hitos.length + CASOS.intentos.length);
    expect(CASOS.atenciones).toHaveLength(80);
    expect(CASOS.hitos).toHaveLength(380);
  });

  it("reprograma cinco solicitudes suspendidas en hijas registradas posteriores", () => {
    const children = CASOS.solicitudes.filter((request) => request.solicitudOrigenId !== null);
    expect(children).toHaveLength(5);
    for (const child of children) {
      const origin = CASOS.solicitudes.find((request) => request.id === child.solicitudOrigenId)!;
      const suspension = transicionesDe(origin.id).at(-1)!;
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

  it("se importa directamente desde Node sin resolver alias", () => {
    const result = spawnSync(process.execPath, ["--input-type=module", "--eval",
      "import { generarCasos } from './scripts/seed/generar-casos.ts'; generarCasos();",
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
