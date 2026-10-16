import {
  CLAVE_EVALUACION_CAMA,
  transicionar,
  type AccionSolicitud,
  type ContextoTransicion,
} from "../../src/lib/estados.ts";
import {
  MILESTONE_TYPES,
  REQUEST_STATES,
  USER_ROLES,
  type AttemptResult,
  type CareState,
  type MilestoneType,
  type RequestState,
} from "../../src/db/enums.ts";
import { crearRng, crearUuid, elegir, enteroEnRango, type Rng } from "./aleatorio.ts";
import { catalogosSinteticos, ID_ROLES, IDS_TIPO_HITO, type CatalogosSeed } from "./catalogos.ts";
import {
  FAT_BASE,
  FOLIO_BASE,
  ID_CATALOGO_BASE,
  MARCA_SINTETICA,
  MARCA_USUARIO,
  ORIGEN_EVENTO,
  PACIENTE_BASE,
  SEMILLA,
  TOTAL_PACIENTES,
  minutosDesdeBase,
  minutosDeHistoria,
} from "./semilla.ts";

export const DISTRIBUCION_ESTADOS: Record<RequestState, number> = {
  registrada: 40,
  en_gestion_cama: 30,
  programada: 30,
  despachada: 20,
  en_curso: 20,
  entregada: 20,
  cerrada: 20,
  rechazada: 10,
  suspendida: 10,
};

const ESTADOS_CON_ATENCION: readonly RequestState[] = ["despachada", "en_curso", "entregada", "cerrada"];

// Hitos por estado de atención: la cadena de 9 solo existe cuando el traslado terminó.
const HITOS_POR_ESTADO: Record<CareState, readonly MilestoneType[]> = {
  despachada: ["despacho"],
  en_curso: ["despacho", "salida", "recepcion"],
  entregada: MILESTONE_TYPES,
  cerrada: MILESTONE_TYPES,
};

// Listas cerradas de texto: nada sale de aquí, así no puede colarse un dato real (D-11). El guard
// de PII usa este conjunto, no una expresión suelta de caracteres.
const CARGOS = ["Enfermería", "Médico tratante", "Jefatura de turno", "Coordinación de traslado"] as const;
const OBSERVACIONES = ["Traslado sin observaciones", "Oxígeno sintético en ruta", "Sin incidencias"] as const;
const PREVISIONES = ["Sintética A", "Sintética B", "Sintética C"] as const;
const DESCRIPCIONES_INCIDENTE = ["Vía cortada sintética", "Móvil con falla sintética"] as const;
const TEXTO_REPROGRAMACION = "Reprogramación de caso sintético";
const TEXTO_DETALLE = "Detalle sintético";
const TEXTO_PERSONAL = "Personal sintético";
// Informe 2, fig. 17: rechazar [no factible] / registrar motivo. El rechazo no usa el catálogo de suspensión.
const MOTIVO_RECHAZO = "No factible";

export const TEXTOS_NEGOCIO: ReadonlySet<string> = new Set<string>([
  ...CARGOS,
  ...OBSERVACIONES,
  ...PREVISIONES,
  ...DESCRIPCIONES_INCIDENTE,
  TEXTO_REPROGRAMACION,
  TEXTO_DETALLE,
  TEXTO_PERSONAL,
  MOTIVO_RECHAZO,
]);

// Los casos 70-74 nacen registrados desde los casos suspendidos 60-64 (solicitud_origen_id).
const REPROGRAMACIONES: Record<number, number> = { 70: 60, 71: 61, 72: 62, 73: 63, 74: 64 };
const TRANSITION_PATHS: Record<RequestState, readonly AccionSolicitud[]> = {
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
const CON_INTENTO_DE_CAMA: readonly RequestState[] = ["en_gestion_cama", "programada"];
const RESULTADOS_INTENTO: readonly AttemptResult[] = [
  ...Array<AttemptResult>(24).fill("aceptada"),
  ...Array<AttemptResult>(24).fill("rechazada"),
  ...Array<AttemptResult>(12).fill("sin_respuesta"),
];

// Minuto en que ocurre cada hito del turno. La entrega se fecha en el hito `entrega`, que es lo que
// registra `entrega_paciente.entregado_en`: el rastro no puede contradecir la fila.
const MINUTO_POR_HITO: Record<MilestoneType, number> = {
  despacho: 60,
  salida: 120,
  recepcion: 180,
  transporte: 240,
  llegada: 300,
  entrega: 360,
  regreso: 420,
  en_base: 480,
  disponible: 540,
};

export type UsuarioSeed = {
  id: string;
  rolId: number;
  nombreVisible: string;
  cargo: string;
  baseId: number;
  activo: boolean;
  creadoEn: string;
};
export type DispositivoSeed = { id: string; usuarioId: string; etiqueta: string; ultimoSyncEn: string };
export type PacienteSeed = {
  id: string;
  codigoSintetico: string;
  esSintetico: boolean;
  prevision: string;
  edad: number;
};
export type SolicitudSeed = {
  id: string;
  folio: number;
  recibidaEn: string;
  viaIngresoId: number;
  operadoraId: string;
  claveId: number;
  servicioOrigenId: number;
  salaCamaOrigen: string;
  solicitanteCargo: string;
  pacienteId: string;
  destinoSolicitadoId: number;
  destinoFinalId: number | null;
  servicioSalaCamaDestino: string | null;
  diasEspera: number;
  programadaPara: string | null;
  tipoMovilReqId: number;
  estado: RequestState;
  claveFinalId: number | null;
  motivoSuspensionId: number | null;
  solicitudOrigenId: string | null;
  observaciones: string | null;
  creadaEn: string;
};
export type AtencionSeed = {
  id: string;
  solicitudId: string;
  numeroFat: number;
  movilId: number;
  despachadorId: string;
  estado: CareState;
  observacionesTraslado: string | null;
  cerradaEn: string | null;
};
export type EventoSeed = {
  id: string;
  agregado: string;
  agregadoId: string;
  tipo: string;
  estadoAnterior: string | null;
  estadoNuevo: string | null;
  datos: Record<string, unknown>;
  actorId: string;
  dispositivoId: string | null;
  origen: string;
  ocurridoEn: string;
  recibidoEn: string;
};
export type HitoSeed = {
  id: string;
  atencionId: string;
  tipoHitoId: number;
  ocurridoEn: string;
  registradoPor: string;
  eventoId: string;
};
export type IntentoCamaSeed = {
  id: string;
  solicitudId: string;
  recintoId: number;
  consultadoEn: string;
  receptorCargo: string;
  resultado: AttemptResult;
  gestorId: string;
};
export type IncidenteSeed = {
  id: string;
  atencionId: string;
  tipoIncidenteId: number;
  ocurridoEn: string;
  descripcion: string;
  impideContinuar: boolean;
};
export type EntregaSeed = {
  id: string;
  atencionId: string;
  recintoId: number;
  receptorNombre: string;
  receptorCargo: string;
  entregadoEn: string;
  conforme: boolean;
};
export type RequerimientoSeed = { solicitudId: string; requerimientoId: number; detalle: string | null };
export type TripulanteSeed = { atencionId: string; usuarioId: string; funcion: "tango" | "charly" };

export type CasosSeed = {
  catalogos: CatalogosSeed;
  usuarios: UsuarioSeed[];
  dispositivos: DispositivoSeed[];
  pacientes: PacienteSeed[];
  solicitudes: SolicitudSeed[];
  atenciones: AtencionSeed[];
  eventos: EventoSeed[];
  hitos: HitoSeed[];
  intentos: IntentoCamaSeed[];
  incidentes: IncidenteSeed[];
  entregas: EntregaSeed[];
  requerimientos: RequerimientoSeed[];
  tripulantes: TripulanteSeed[];
};

type Contexto = {
  catalogos: CatalogosSeed;
  usuarios: UsuarioSeed[];
  operativa: UsuarioSeed;
  gestores: UsuarioSeed[];
  tripulaciones: UsuarioSeed[];
  dispositivos: DispositivoSeed[];
  dispositivoPorUsuario: Map<string, string>;
};

export function generarCasos(semilla: number = SEMILLA): CasosSeed {
  const rng = crearRng(semilla);
  const catalogos = catalogosSinteticos();
  const contexto = crearContexto(rng, catalogos);
  const pacientes = generarPacientes(rng);
  const solicitudes = generarSolicitudes(rng, contexto, pacientes);
  aplicarReprogramaciones(solicitudes);
  const atenciones = generarAtenciones(rng, contexto, solicitudes);
  const { eventos, hitos } = generarEventosYHitos(rng, contexto, solicitudes, atenciones);

  return {
    catalogos,
    usuarios: contexto.usuarios,
    dispositivos: contexto.dispositivos,
    pacientes,
    solicitudes,
    atenciones,
    eventos,
    hitos,
    intentos: generarIntentosCama(rng, contexto, solicitudes),
    incidentes: generarIncidentes(rng, contexto, atenciones),
    entregas: generarEntregas(rng, contexto, atenciones),
    requerimientos: generarRequerimientos(catalogos, solicitudes),
    tripulantes: generarTripulantes(contexto, atenciones),
  };
}

function crearContexto(rng: Rng, catalogos: CatalogosSeed): Contexto {
  // Un usuario por rol y tres adicionales (dos tripulaciones, un gestor de cama) para las atenciones.
  const plantilla: { rol: (typeof USER_ROLES)[number]; extra: number }[] = [
    { rol: "operadora", extra: 0 },
    { rol: "gestor_cama", extra: 0 },
    { rol: "gestor_cama", extra: 1 },
    { rol: "tripulacion", extra: 0 },
    { rol: "tripulacion", extra: 1 },
    { rol: "tripulacion", extra: 2 },
    { rol: "jefatura", extra: 0 },
    { rol: "admin", extra: 0 },
    { rol: "auditor", extra: 0 },
  ];
  const usuarios: UsuarioSeed[] = plantilla.map(({ rol, extra }) => ({
    id: crearUuid(rng),
    rolId: ID_ROLES[rol],
    nombreVisible: `${MARCA_USUARIO} ${rol}${extra > 0 ? ` ${extra + 1}` : ""}`,
    cargo: TEXTO_PERSONAL,
    baseId: ID_CATALOGO_BASE,
    activo: true,
    creadoEn: minutosDesdeBase(-60 * 1440),
  }));
  const dispositivos: DispositivoSeed[] = usuarios.map((usuario) => ({
    id: crearUuid(rng),
    usuarioId: usuario.id,
    etiqueta: `Dispositivo ${MARCA_SINTETICA} ${usuario.nombreVisible.replace(MARCA_USUARIO, "").trim()}`,
    ultimoSyncEn: minutosDesdeBase(0),
  }));

  return {
    catalogos,
    usuarios,
    operativa: usuarios[0]!,
    gestores: usuarios.filter((usuario) => usuario.rolId === ID_ROLES.gestor_cama),
    tripulaciones: usuarios.filter((usuario) => usuario.rolId === ID_ROLES.tripulacion),
    dispositivos,
    dispositivoPorUsuario: new Map(dispositivos.map((dispositivo) => [dispositivo.usuarioId, dispositivo.id])),
  };
}

function generarPacientes(rng: Rng): PacienteSeed[] {
  return Array.from({ length: TOTAL_PACIENTES }, (_, indice) => ({
    id: crearUuid(rng),
    codigoSintetico: `PAC-${String(PACIENTE_BASE + indice).padStart(4, "0")}`,
    esSintetico: true,
    prevision: elegir(rng, PREVISIONES),
    edad: enteroEnRango(rng, 18, 94),
  }));
}

function generarSolicitudes(rng: Rng, contexto: Contexto, pacientes: PacienteSeed[]): SolicitudSeed[] {
  const { catalogos } = contexto;
  // El orden de REQUEST_STATES fija el bloque de cada estado: los índices son deterministas.
  const estados = REQUEST_STATES.flatMap((estado) =>
    Array.from({ length: DISTRIBUCION_ESTADOS[estado] }, () => estado),
  );

  // Intercambiar bloques conserva los conteos sin dejar orígenes suspendidos después de sus hijas.
  for (let offset = 0; offset < 5; offset++) {
    [estados[60 + offset], estados[190 + offset]] = [estados[190 + offset]!, estados[60 + offset]!];
    [estados[70 + offset], estados[offset]] = [estados[offset]!, estados[70 + offset]!];
  }

  return estados.map((estado, indice) => {
    const minutos = minutosDeHistoria(indice);
    const servicio = elegir(rng, catalogos.servicio);
    const destinoSolicitado =
      servicio.recintoId === ID_CATALOGO_BASE ? ID_CATALOGO_BASE + 1 : ID_CATALOGO_BASE;
    const conMovimiento = ESTADOS_CON_ATENCION.includes(estado);

    return {
      id: crearUuid(rng),
      folio: FOLIO_BASE + indice,
      recibidaEn: minutosDesdeBase(minutos),
      viaIngresoId: elegir(rng, catalogos.viaIngreso).id,
      operadoraId: contexto.operativa.id,
      claveId: elegir(rng, catalogos.claveTraslado).id,
      servicioOrigenId: servicio.id,
      salaCamaOrigen: `Sala ${enteroEnRango(rng, 1, 4)} Cama ${enteroEnRango(rng, 1, 12)}`,
      solicitanteCargo: elegir(rng, CARGOS),
      pacienteId: pacientes[indice % TOTAL_PACIENTES]!.id,
      destinoSolicitadoId: destinoSolicitado,
      destinoFinalId: conMovimiento ? destinoSolicitado : null,
      servicioSalaCamaDestino: conMovimiento ? `Cama ${enteroEnRango(rng, 1, 20)}` : null,
      diasEspera: enteroEnRango(rng, 0, 12),
      programadaPara: conMovimiento || estado === "programada" ? minutosDesdeBase(minutos + 240) : null,
      tipoMovilReqId: elegir(rng, catalogos.tipoMovil).id,
      estado,
      claveFinalId: conMovimiento ? elegir(rng, catalogos.claveTraslado).id : null,
      motivoSuspensionId: estado === "suspendida" ? elegir(rng, catalogos.motivoSuspension).id : null,
      solicitudOrigenId: null,
      observaciones: elegir(rng, OBSERVACIONES),
      creadaEn: minutosDesdeBase(minutos),
    };
  });
}

function aplicarReprogramaciones(solicitudes: SolicitudSeed[]): void {
  for (const [destino, origen] of Object.entries(REPROGRAMACIONES)) {
    const reprogramada = solicitudes[Number(destino)]!;
    const source = solicitudes[origen]!;
    reprogramada.solicitudOrigenId = source.id;
    // La nueva solicitud nace después del último paso (suspender) de su origen.
    reprogramada.recibidaEn = new Date(Date.parse(source.recibidaEn)
      + TRANSITION_PATHS[source.estado].length * 60000).toISOString();
    reprogramada.creadaEn = reprogramada.recibidaEn;
    reprogramada.observaciones = TEXTO_REPROGRAMACION;
  }
}

function generarAtenciones(rng: Rng, contexto: Contexto, solicitudes: SolicitudSeed[]): AtencionSeed[] {
  const conAtencion = solicitudes.filter((solicitud) => ESTADOS_CON_ATENCION.includes(solicitud.estado));

  return conAtencion.map((solicitud, indice) => ({
    id: crearUuid(rng),
    solicitudId: solicitud.id,
    numeroFat: FAT_BASE + indice,
    movilId: contexto.catalogos.movil[indice % contexto.catalogos.movil.length]!.id,
    // Despacha una operadora: `atencion_traslado_insert` (00001) exige ese rol y que
    // `despachador_id` sea quien inserta. La tripulación registra hitos, no despachos.
    despachadorId: contexto.operativa.id,
    estado: solicitud.estado as CareState,
    observacionesTraslado: elegir(rng, OBSERVACIONES),
    cerradaEn: solicitud.estado === "cerrada" ? minutosDesdeBase(720) : null,
  }));
}

function generarEventosYHitos(
  rng: Rng,
  contexto: Contexto,
  solicitudes: SolicitudSeed[],
  atenciones: AtencionSeed[],
): { eventos: EventoSeed[]; hitos: HitoSeed[] } {
  const eventos: EventoSeed[] = [];
  const hitos: HitoSeed[] = [];

  for (const request of solicitudes) {
    const actions = request.solicitudOrigenId ? ["reprogramar" as const] : TRANSITION_PATHS[request.estado];
    let state: RequestState | null = null;
    for (const [index, action] of actions.entries()) {
      const context: ContextoTransicion = {};
      if (action === "evaluar") context.clave = CLAVE_EVALUACION_CAMA;
      if (action === "programar") context.clave = request.claveId;
      if (action === "suspender") {
        context.motivo = String(request.motivoSuspensionId ?? contexto.catalogos.motivoSuspension[0]!.id);
      }
      if (action === "rechazar") context.motivo = MOTIVO_RECHAZO;
      if (action === "cerrar") context.completa = true;
      if (action === "reprogramar") context.solicitudOrigenId = request.solicitudOrigenId!;
      const result = transicionar(action === "reprogramar" ? "suspendida" : state, action, context);
      if (!result.ok) throw new Error(`Historia sintética inválida: ${request.folio}, ${action}`);
      const occurredAt = Date.parse(request.recibidaEn) + index * 60000;
      eventos.push({
        id: crearUuid(rng),
        agregado: "solicitud_traslado",
        agregadoId: request.id,
        tipo: action,
        estadoAnterior: state,
        estadoNuevo: result.estadoNuevo,
        datos: { ...context },
        // Tabla 20 del Informe 2: solo operadora crea y actualiza estado de solicitud_traslado.
        actorId: contexto.operativa.id,
        dispositivoId: null,
        origen: ORIGEN_EVENTO,
        ocurridoEn: new Date(occurredAt).toISOString(),
        recibidoEn: new Date(occurredAt + 60000).toISOString(),
      });
      state = result.estadoNuevo;
    }
  }

  for (const atencion of atenciones) {
    const hitosDelTurno = HITOS_POR_ESTADO[atencion.estado];
    hitosDelTurno.forEach((hito, posicion) => {
      const ocurridoEn = minutosDesdeBase(MINUTO_POR_HITO[hito]);
      const actor = contexto.tripulaciones[posicion % contexto.tripulaciones.length]!;
      // El hito no es un estado de la atención: viaja en `tipo` y en `datos`, y las columnas de
      // estado quedan en null: la máquina canónica gobierna solicitudes, no estos hitos.
      const evento: EventoSeed = {
        id: crearUuid(rng),
        agregado: "atencion",
        agregadoId: atencion.id,
        tipo: `hito_${hito}`,
        estadoAnterior: null,
        estadoNuevo: null,
        datos: { hito },
        actorId: actor.id,
        dispositivoId: contexto.dispositivoPorUsuario.get(actor.id)!,
        origen: ORIGEN_EVENTO,
        ocurridoEn,
        recibidoEn: minutosDesdeBase(MINUTO_POR_HITO[hito] + 1),
      };
      eventos.push(evento);
      hitos.push({
        id: crearUuid(rng),
        atencionId: atencion.id,
        tipoHitoId: IDS_TIPO_HITO[hito],
        ocurridoEn,
        registradoPor: actor.id,
        eventoId: evento.id,
      });
    });
  }

  return { eventos, hitos };
}

function generarIntentosCama(rng: Rng, contexto: Contexto, solicitudes: SolicitudSeed[]): IntentoCamaSeed[] {
  const candidatas = solicitudes.filter((solicitud) => CON_INTENTO_DE_CAMA.includes(solicitud.estado));

  return candidatas.map((solicitud, indice) => ({
    id: crearUuid(rng),
    solicitudId: solicitud.id,
    recintoId: solicitud.destinoSolicitadoId,
    consultadoEn: minutosDesdeBase(minutosDeHistoria(indice) + 120),
    receptorCargo: elegir(rng, CARGOS),
    resultado: RESULTADOS_INTENTO[indice]!,
    gestorId: contexto.gestores[indice % contexto.gestores.length]!.id,
  }));
}

function generarIncidentes(rng: Rng, contexto: Contexto, atenciones: AtencionSeed[]): IncidenteSeed[] {
  const candidatas = atenciones.filter((atencion) => atencion.estado !== "despachada").slice(0, 6);

  return candidatas.map((atencion, indice) => ({
    id: crearUuid(rng),
    atencionId: atencion.id,
    tipoIncidenteId: contexto.catalogos.tipoIncidente[indice % 2]!.id,
    ocurridoEn: minutosDesdeBase(300 + indice),
    descripcion: elegir(rng, DESCRIPCIONES_INCIDENTE),
    impideContinuar: indice % 3 === 0,
  }));
}

function generarEntregas(rng: Rng, contexto: Contexto, atenciones: AtencionSeed[]): EntregaSeed[] {
  const entregadas = atenciones.filter(
    (atencion) => atencion.estado === "entregada" || atencion.estado === "cerrada",
  );

  return entregadas.map((atencion, indice) => ({
    id: crearUuid(rng),
    atencionId: atencion.id,
    recintoId: contexto.catalogos.recinto[1]!.id,
    receptorNombre: `Receptor sintético ${indice + 1}`,
    receptorCargo: elegir(rng, CARGOS),
    entregadoEn: minutosDesdeBase(MINUTO_POR_HITO.entrega),
    conforme: indice % 7 !== 0,
  }));
}

function generarRequerimientos(catalogos: CatalogosSeed, solicitudes: SolicitudSeed[]): RequerimientoSeed[] {
  const salida: RequerimientoSeed[] = [];

  solicitudes.forEach((solicitud, indice) => {
    if (indice % 3 === 0) {
      salida.push({
        solicitudId: solicitud.id,
        requerimientoId: catalogos.requerimiento[indice % catalogos.requerimiento.length]!.id,
        detalle: null,
      });
    }
    if (indice % 9 === 0) {
      salida.push({
        solicitudId: solicitud.id,
        requerimientoId: catalogos.requerimiento[(indice + 1) % catalogos.requerimiento.length]!.id,
        detalle: "Detalle sintético",
      });
    }
  });

  return salida;
}

function generarTripulantes(contexto: Contexto, atenciones: AtencionSeed[]): TripulanteSeed[] {
  const salida: TripulanteSeed[] = [];

  atenciones.forEach((atencion, indice) => {
    const tango = contexto.tripulaciones[indice % contexto.tripulaciones.length]!;
    const charly = contexto.tripulaciones[(indice + 1) % contexto.tripulaciones.length]!;
    salida.push({ atencionId: atencion.id, usuarioId: tango.id, funcion: "tango" });
    salida.push({ atencionId: atencion.id, usuarioId: charly.id, funcion: "charly" });
  });

  return salida;
}
