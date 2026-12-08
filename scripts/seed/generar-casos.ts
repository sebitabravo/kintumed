import {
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
import {
  catalogosSinteticos,
  ID_ROLES,
  IDS_TIPO_HITO,
  IDS_TIPO_MOVIL,
  TIPOS_MOVIL_SINTETICOS,
  type CatalogosSeed,
} from "./catalogos.ts";
import {
  FAT_BASE,
  FOLIO_BASE,
  ID_CATALOGO_BASE,
  MARCA_SINTETICA,
  MARCA_USUARIO,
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

// D-120 deja la 11 vigente en el catálogo; su uso puntual no requiere incluirla en los casos sintéticos.
// El conjunto y orden históricos preservan la secuencia de la semilla, incluidos eventos e intentos de cama.
const CLAVES_SORTEO_SINTETICO = [4, 6, 15, 16] as const;

// Hitos por estado de atención: la cadena de 9 solo existe cuando el traslado terminó.
const HITOS_POR_ESTADO: Record<CareState, readonly MilestoneType[]> = {
  despachada: ["despacho"],
  en_curso: ["despacho", "salida", "recepcion"],
  entregada: MILESTONE_TYPES.slice(0, MILESTONE_TYPES.indexOf("entrega") + 1),
  cerrada: MILESTONE_TYPES,
};

// Listas cerradas de texto: nada sale de aquí, así no puede colarse un dato real (D-11). El guard
// de PII usa este conjunto, no una expresión suelta de caracteres.
const CARGOS = ["Enfermería", "Médico tratante", "Jefatura de turno", "Coordinación de traslado"] as const;
const OBSERVACIONES = ["Traslado sin observaciones", "Oxígeno sintético en ruta", "Sin incidencias"] as const;
const PREVISIONES = ["Sintética A", "Sintética B", "Sintética C"] as const;
const DESCRIPCIONES_INCIDENTE = ["Vía cortada sintética", "Móvil con falla sintética"] as const;
const OBSERVACION_NO_CONFORME = "Receptor sintético sin conformidad";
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
  OBSERVACION_NO_CONFORME,
  TEXTO_REPROGRAMACION,
  TEXTO_DETALLE,
  TEXTO_PERSONAL,
  MOTIVO_RECHAZO,
]);

// Los casos 70-74 nacen registrados desde los casos suspendidos 60-64 (solicitud_origen_id).
const REPROGRAMACIONES: Record<number, number> = { 70: 60, 71: 61, 72: 62, 73: 63, 74: 64 };
// Sin cama confirmada el intento no es aceptado: rechazo y sin respuesta se alternan (KIN-009).
const RESULTADOS_SIN_CAMA: readonly AttemptResult[] = ["rechazada", "sin_respuesta"];

// Minuto en que ocurre cada hito del turno. La entrega se fecha en el hito `entrega`, que es lo que
// registra `entrega_paciente.entregado_en`: el rastro no puede contradecir la fila.
const MINUTO_POR_HITO: Record<MilestoneType, number> = {
  despacho: 0,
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
  registroDiferido: boolean;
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
  receptorCargo: string | null;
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
  observacion: string | null;
};
export type RequerimientoSeed = { solicitudId: string; requerimientoId: number; detalle: string | null };
export type TripulanteSeed = { atencionId: string; usuarioId: string; funcion: "tango" | "charly" };
export type ControlSignosSeed = {
  id: string;
  atencionId: string;
  medidoEn: string;
  fc: number;
  sat: number;
  paSistolica: null;
  paDiastolica: null;
  fr: null;
  temperatura: null;
  hgt: null;
  glasgow: number;
  registradoPor: string;
};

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
  controlSignos: ControlSignosSeed[];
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
  const tripulantes = generarTripulantes(contexto, atenciones);
  const intentos = generarIntentosCama(rng, contexto, solicitudes);

  return {
    catalogos,
    usuarios: contexto.usuarios,
    dispositivos: contexto.dispositivos,
    pacientes,
    solicitudes,
    atenciones,
    eventos: [...eventos, ...eventosDeIntentoCama(rng, intentos)],
    hitos,
    intentos,
    incidentes: generarIncidentes(rng, contexto, atenciones),
    entregas: generarEntregas(rng, contexto, atenciones, solicitudes),
    requerimientos: generarRequerimientos(catalogos, solicitudes),
    tripulantes,
    controlSignos: generarControlSignos(rng, atenciones, hitos, tripulantes),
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

function rutaTransicion(estado: RequestState, requiereCama: boolean): readonly AccionSolicitud[] {
  if (estado === "registrada") return ["registrar"];
  if (estado === "rechazada") return ["registrar", "rechazar"];

  const evaluada = estado === "en_gestion_cama" || estado === "suspendida" || requiereCama;
  const pasosIniciales: AccionSolicitud[] = evaluada
    ? ["registrar", "evaluar"]
    : ["registrar", "programar"];
  if (estado === "en_gestion_cama") return pasosIniciales;
  if (estado === "suspendida") return [...pasosIniciales, "suspender"];
  if (evaluada) pasosIniciales.push("cama_confirmada");
  if (estado === "programada") return pasosIniciales;

  const atencion: AccionSolicitud[] = [...pasosIniciales, "asignar_movil"];
  if (estado === "despachada") return atencion;
  atencion.push("hito_salida");
  if (estado === "en_curso") return atencion;
  atencion.push("registrar_entrega");
  if (estado === "entregada") return atencion;
  atencion.push("cerrar");
  return atencion;
}

function fechaAccion(solicitud: SolicitudSeed, accion: AccionSolicitud, indice: number): number {
  const despacho = solicitud.programadaPara ? Date.parse(solicitud.programadaPara) : Date.parse(solicitud.recibidaEn);
  if (accion === "asignar_movil") return despacho;
  if (accion === "hito_salida") return despacho + MINUTO_POR_HITO.salida * 60000;
  if (accion === "registrar_entrega") return despacho + MINUTO_POR_HITO.entrega * 60000;
  if (accion === "cerrar") return despacho + (MINUTO_POR_HITO.disponible + 1) * 60000;
  return Date.parse(solicitud.recibidaEn) + indice * 60000;
}

function generarSolicitudes(rng: Rng, contexto: Contexto, pacientes: PacienteSeed[]): SolicitudSeed[] {
  const { catalogos } = contexto;
  const clavesSorteo = CLAVES_SORTEO_SINTETICO.map((id) => {
    const clave = catalogos.claveTraslado.find((fila) => fila.id === id);
    if (!clave) throw new Error(`Falta la clave ${id} en el catálogo de la semilla.`);
    return clave;
  });
  const clavesDestino = clavesSorteo.filter((clave) => clave.vigente && clave.tipo === "destino");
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
    const recibidaEn = minutosDesdeBase(minutos);
    const programadaPara = estado === "programada"
      ? new Date(Date.parse(recibidaEn) + enteroEnRango(rng, 5, 10 * 1440) * 60000).toISOString()
      : null;

    const claveElegida = elegir(rng, clavesDestino);
    const requiereCama = rutaTransicion(estado, claveElegida.requiereCama).includes("evaluar");
    const claveId = requiereCama ? clavesDestino.find((clave) => clave.requiereCama)!.id : claveElegida.id;
    // Una programada con clave de cama ya tiene destino final: el recinto de su intento aceptado (KIN-009).
    const conMovimiento = ESTADOS_CON_ATENCION.includes(estado) || (estado === "programada" && requiereCama);

    return {
      id: crearUuid(rng),
      folio: FOLIO_BASE + indice,
      recibidaEn,
      viaIngresoId: elegir(rng, catalogos.viaIngreso).id,
      operadoraId: contexto.operativa.id,
      claveId,
      servicioOrigenId: servicio.id,
      salaCamaOrigen: `Sala ${enteroEnRango(rng, 1, 4)} Cama ${enteroEnRango(rng, 1, 12)}`,
      solicitanteCargo: elegir(rng, CARGOS),
      pacienteId: pacientes[indice % TOTAL_PACIENTES]!.id,
      destinoSolicitadoId: destinoSolicitado,
      destinoFinalId: conMovimiento ? destinoSolicitado : null,
      servicioSalaCamaDestino: conMovimiento ? `Cama ${enteroEnRango(rng, 1, 20)}` : null,
      diasEspera: programadaPara
        ? Math.floor((Date.parse(programadaPara) - Date.parse(recibidaEn)) / (1440 * 60000))
        : 0,
      programadaPara,
      tipoMovilReqId: IDS_TIPO_MOVIL[elegir(rng, TIPOS_MOVIL_SINTETICOS)],
      estado,
      // D-106: un traslado completado cierra con la misma clave de la solicitud; la clave 16 es solo de suspendidas.
      // El sorteo se conserva para no desplazar el resto de la semilla (ids, eventos, intentos de cama).
      claveFinalId: estado === "cerrada" ? (elegir(rng, clavesSorteo), claveId) : null,
      motivoSuspensionId: estado === "suspendida" ? elegir(rng, catalogos.motivoSuspension).id : null,
      solicitudOrigenId: null,
      observaciones: elegir(rng, OBSERVACIONES),
      registroDiferido: false,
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
    reprogramada.recibidaEn = new Date(Date.parse(source.recibidaEn) + 3 * 60000).toISOString();
    reprogramada.creadaEn = reprogramada.recibidaEn;
    reprogramada.programadaPara = null;
    reprogramada.diasEspera = 0;
    reprogramada.observaciones = TEXTO_REPROGRAMACION;
  }
}

function generarAtenciones(rng: Rng, contexto: Contexto, solicitudes: SolicitudSeed[]): AtencionSeed[] {
  const conAtencion = solicitudes
    .filter((solicitud) => ESTADOS_CON_ATENCION.includes(solicitud.estado))
    .sort((primera, segunda) => primera.recibidaEn.localeCompare(segunda.recibidaEn));
  const disponibilidadPorMovil = new Map(contexto.catalogos.movil.map((movil) => [movil.id, 0]));

  return conAtencion.map((solicitud, indice) => {
    const recibida = Date.parse(solicitud.recibidaEn);
    const limiteDespacho = recibida + 10 * 1440 * 60000;
    const despachoSolicitado = recibida + enteroEnRango(rng, 5, 10 * 1440) * 60000;
    const finAtencion = MINUTO_POR_HITO[HITOS_POR_ESTADO[solicitud.estado as CareState].at(-1)!];
    const duracionReservaMovil = finAtencion + 60;
    const movilesLibres = [...disponibilidadPorMovil.entries()].sort((primero, segundo) => primero[1] - segundo[1]);
    const movilDisponible = movilesLibres.find(([, disponibleEn]) => disponibleEn <= despachoSolicitado)
      ?? movilesLibres[0];
    if (!movilDisponible) throw new Error("No hay móviles sintéticos disponibles para la atención.");

    const [movilId, disponibleEn] = movilDisponible;
    const despacho = Math.max(despachoSolicitado, disponibleEn);
    if (despacho > limiteDespacho) {
      throw new Error(`No se pudo asignar un móvil dentro de diez días para el folio ${solicitud.folio}.`);
    }
    const programadaPara = new Date(despacho).toISOString();
    solicitud.programadaPara = programadaPara;
    solicitud.diasEspera = Math.floor((despacho - recibida) / (1440 * 60000));
    disponibilidadPorMovil.set(movilId, despacho + duracionReservaMovil * 60000);

    return {
      id: crearUuid(rng),
      solicitudId: solicitud.id,
      numeroFat: FAT_BASE + indice,
      movilId,
      // Despacha una operadora: `atencion_traslado_insert` (00001) exige ese rol y que
      // `despachador_id` sea quien inserta. La tripulación registra hitos, no despachos.
      despachadorId: contexto.operativa.id,
      estado: solicitud.estado as CareState,
      observacionesTraslado: elegir(rng, OBSERVACIONES),
      cerradaEn: solicitud.estado === "cerrada"
        ? new Date(despacho + (MINUTO_POR_HITO.disponible + 1) * 60000).toISOString()
        : null,
    };
  });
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
    const clave = contexto.catalogos.claveTraslado.find((item) => item.id === request.claveId);
    const actions = request.solicitudOrigenId
      ? ["reprogramar" as const]
      : rutaTransicion(request.estado, clave?.requiereCama === true);
    let state: RequestState | null = null;
    for (const [index, action] of actions.entries()) {
      const context: ContextoTransicion = {};
      if (action === "cama_confirmada") context.camaAceptada = true;
      if (action === "suspender") {
        context.motivo = String(request.motivoSuspensionId ?? contexto.catalogos.motivoSuspension[0]!.id);
      }
      if (action === "rechazar") context.motivo = MOTIVO_RECHAZO;
      if (action === "cerrar") context.completa = true;
      if (action === "reprogramar") context.solicitudOrigenId = request.solicitudOrigenId!;
      const result = transicionar(
        action === "reprogramar" ? "suspendida" : state,
        action,
        { ...context, claveRequiereCama: clave?.requiereCama },
      );
      if (!result.ok) throw new Error(`Historia sintética inválida: ${request.folio}, ${action}`);
      const occurredAt = fechaAccion(request, action, index);
      eventos.push({
        id: crearUuid(rng),
        agregado: "solicitud_traslado",
        agregadoId: request.id,
        tipo: action,
        estadoAnterior: state,
        estadoNuevo: result.estadoNuevo,
        datos: {
          ...context,
          ...(action === "evaluar" || action === "programar" ? { clave: request.claveId } : {}),
        },
        // Tabla 20 del Informe 2: solo operadora crea y actualiza estado de solicitud_traslado.
        actorId: contexto.operativa.id,
        dispositivoId: null,
        origen: "web",
        ocurridoEn: new Date(occurredAt).toISOString(),
        recibidoEn: new Date(occurredAt + 60000).toISOString(),
      });
      state = result.estadoNuevo;
    }
  }

  for (const atencion of atenciones) {
    const hitosDelTurno = HITOS_POR_ESTADO[atencion.estado];
    const solicitud = solicitudes.find((request) => request.id === atencion.solicitudId)!;
    const despacho = Date.parse(solicitud.programadaPara!);
    hitosDelTurno.forEach((hito, posicion) => {
      const ocurridoEn = new Date(despacho + MINUTO_POR_HITO[hito] * 60000).toISOString();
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
        origen: "pwa",
        ocurridoEn,
        recibidoEn: new Date(Date.parse(ocurridoEn) + 60000).toISOString(),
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
  const clavePorId = new Map(contexto.catalogos.claveTraslado.map((clave) => [clave.id, clave]));
  const candidatas = solicitudes.filter((solicitud) => {
    const requiereCama = clavePorId.get(solicitud.claveId)?.requiereCama === true;
    return requiereCama && rutaTransicion(solicitud.estado, requiereCama).includes("evaluar");
  });

  return candidatas.map((solicitud, indice) => {
    const id = crearUuid(rng);
    const cargo = elegir(rng, CARGOS);
    // Cama confirmada exige un intento aceptado en el recinto del destino final (KIN-009).
    const conCamaConfirmada = rutaTransicion(solicitud.estado, true).includes("cama_confirmada");
    const resultado = conCamaConfirmada ? "aceptada" : RESULTADOS_SIN_CAMA[indice % RESULTADOS_SIN_CAMA.length]!;
    return {
      id,
      solicitudId: solicitud.id,
      recintoId: solicitud.destinoSolicitadoId,
      consultadoEn: minutosDesdeBase(minutosDeHistoria(indice) + 120),
      receptorCargo: resultado === "sin_respuesta" ? null : cargo,
      resultado,
      gestorId: contexto.gestores[indice % contexto.gestores.length]!.id,
    };
  });
}

// Mismas claves que escribe registrar_intento_cama (00024): el seed reproduce lo que haría la función.
function eventosDeIntentoCama(rng: Rng, intentos: IntentoCamaSeed[]): EventoSeed[] {
  return intentos.map((intento) => ({
    id: crearUuid(rng),
    agregado: "solicitud_traslado",
    agregadoId: intento.solicitudId,
    tipo: "intento_cama",
    estadoAnterior: null,
    estadoNuevo: null,
    datos: {
      intento_id: intento.id,
      recinto_id: intento.recintoId,
      resultado: intento.resultado,
      receptor_cargo: intento.receptorCargo,
    },
    actorId: intento.gestorId,
    dispositivoId: null,
    origen: "web",
    ocurridoEn: intento.consultadoEn,
    recibidoEn: new Date(Date.parse(intento.consultadoEn) + 60000).toISOString(),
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

function generarEntregas(
  rng: Rng,
  contexto: Contexto,
  atenciones: AtencionSeed[],
  solicitudes: SolicitudSeed[],
): EntregaSeed[] {
  const entregadas = atenciones.filter(
    (atencion) => atencion.estado === "entregada" || atencion.estado === "cerrada",
  );
  const solicitudesPorId = new Map(solicitudes.map((solicitud) => [solicitud.id, solicitud]));

  return entregadas.map((atencion, indice) => {
    const solicitud = solicitudesPorId.get(atencion.solicitudId);
    if (!solicitud?.programadaPara) {
      throw new Error(`No hay fecha de despacho para la entrega de la atención ${atencion.id}.`);
    }
    return {
      id: crearUuid(rng),
      atencionId: atencion.id,
      recintoId: contexto.catalogos.recinto[1]!.id,
      receptorNombre: `Receptor sintético ${indice + 1}`,
      receptorCargo: elegir(rng, CARGOS),
      entregadoEn: new Date(
        Date.parse(solicitud.programadaPara) + MINUTO_POR_HITO.entrega * 60000,
      ).toISOString(),
      conforme: indice % 7 !== 0,
      // CU-20 3a: «no conforme» lleva observación obligatoria.
      observacion: indice % 7 !== 0 ? null : OBSERVACION_NO_CONFORME,
    };
  });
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

function generarControlSignos(
  rng: Rng,
  atenciones: AtencionSeed[],
  hitos: HitoSeed[],
  tripulantes: TripulanteSeed[],
): ControlSignosSeed[] {
  const hitosPorAtencion = new Map<string, Map<number, HitoSeed>>();
  for (const hito of hitos) {
    const hitosAtencion = hitosPorAtencion.get(hito.atencionId) ?? new Map<number, HitoSeed>();
    hitosAtencion.set(hito.tipoHitoId, hito);
    hitosPorAtencion.set(hito.atencionId, hitosAtencion);
  }

  return atenciones.flatMap((atencion) => {
    if (atencion.estado !== "entregada" && atencion.estado !== "cerrada") return [];

    const hitosAtencion = hitosPorAtencion.get(atencion.id);
    const transporte = hitosAtencion?.get(IDS_TIPO_HITO.transporte);
    const llegada = hitosAtencion?.get(IDS_TIPO_HITO.llegada);
    if (!transporte || !llegada) {
      throw new Error(`No hay ventana de transporte para los signos vitales de la atención ${atencion.id}.`);
    }

    const tripulante = tripulantes.find((fila) => fila.atencionId === atencion.id);
    if (!tripulante) throw new Error(`No hay tripulante asignado a la atención ${atencion.id}.`);

    const inicioMs = Date.parse(transporte.ocurridoEn);
    const llegadaMs = Date.parse(llegada.ocurridoEn);
    const medidoEn = new Date(inicioMs + Math.floor((llegadaMs - inicioMs) / 2)).toISOString();
    return [{
      id: crearUuid(rng),
      atencionId: atencion.id,
      medidoEn,
      fc: enteroEnRango(rng, 20, 250),
      sat: enteroEnRango(rng, 50, 100),
      paSistolica: null,
      paDiastolica: null,
      fr: null,
      temperatura: null,
      hgt: null,
      glasgow: enteroEnRango(rng, 3, 15),
      registradoPor: tripulante.usuarioId,
    }];
  });
}
