#!/usr/bin/env node
// Lote sintético reciente para demostración en vivo (append-only, sin tocar datos previos ni D-31).
// Agrega una base piloto sintética vigente, móviles disponibles (ATS/BAS/AVA) y 46 solicitudes
// sintéticas recientes para probar el flujo completo (alta → cama → despacho → PWA → cierre)
// y poblar la ventana por defecto de /consola/indicadores sin violar la inmutabilidad de `evento`.
import { pathToFileURL } from "node:url";
import { getTableColumns, getTableName } from "drizzle-orm";
import type { AnyPgTable } from "drizzle-orm/pg-core";
import { Pool, type PoolConfig } from "pg";
import { MILESTONE_TYPES, type MilestoneType, type RequestState } from "../../src/db/enums.ts";
import * as tablas from "../../src/db/schema.ts";
import { crearRng, crearUuid, enteroEnRango } from "./aleatorio.ts";
import { IDS_TIPO_HITO, IDS_TIPO_MOVIL } from "./catalogos.ts";
import { exigirEntornoLocal, exigirEntornoRemoto } from "./entorno.ts";
import type {
  AtencionSeed,
  EntregaSeed,
  EventoSeed,
  HitoSeed,
  IntentoCamaSeed,
  PacienteSeed,
  SolicitudSeed,
  TripulanteSeed,
} from "./generar-casos.ts";
import type { ClienteSql } from "./persistencia.ts";
import { ID_CATALOGO_BASE } from "./semilla.ts";

export const SEMILLA_DEMO_RECIENTE = 20261208;
export const FECHA_BASE_DEMO = "2026-12-08T18:00:00.000Z";
export const ID_BASE_DEMO = 9101;
export const FOLIO_DEMO_BASE = 8001;
export const FAT_DEMO_BASE = 9001;
export const PACIENTE_DEMO_BASE = 2001;

const MINUTO_MS = 60_000;
const DIA_MS = 86_400_000;
const MOTIVO_SUSPENSION_CLINICO_ID = ID_CATALOGO_BASE + 1; // 9002 = "clínico"
const RECINTO_DESTINO_ID = ID_CATALOGO_BASE + 1; // 9002 = HCUM
const RECINTO_DOMICILIO_ID = ID_CATALOGO_BASE + 5; // 9006 = DOMICILIO
const SERVICIO_ORIGEN_ID = ID_CATALOGO_BASE; // 9001 = Servicio A sintético
const VIA_INGRESO_ID = ID_CATALOGO_BASE; // 9001 = correo

const DESFASE_HITO_MIN: Record<MilestoneType, number> = {
  despacho: 0,
  salida: 8,
  recepcion: 22,
  transporte: 34,
  llegada: 58,
  entrega: 68,
  regreso: 82,
  en_base: 102,
  disponible: 112,
};

export interface ActoresDemo {
  operadoraId: string;
  gestorId: string;
  tripulacionIds: readonly [string, string];
}

interface ControlSignosDemo {
  id: string;
  atencionId: string;
  medidoEn: string;
  fc: number;
  sat: number;
  paSistolica: number | null;
  paDiastolica: number | null;
  fr: number | null;
  temperatura: string | null;
  hgt: number | null;
  glasgow: number;
  registradoPor: string;
}

export interface LoteDemoReciente {
  base: { id: number; codigo: string; nombre: string; vigente: boolean };
  moviles: { id: number; numero: string; tipoMovilId: number; baseId: number; estado: "disponible" }[];
  pacientes: PacienteSeed[];
  solicitudes: SolicitudSeed[];
  atenciones: AtencionSeed[];
  tripulantes: TripulanteSeed[];
  eventos: EventoSeed[];
  hitos: HitoSeed[];
  intentos: IntentoCamaSeed[];
  controlSignos: ControlSignosDemo[];
  entregas: EntregaSeed[];
}

interface PlanCaso {
  estado: RequestState;
  claveId: 4 | 6 | 15;
  tipoMovil: "ATS" | "BAS" | "AVA";
  diasAtras: number;
  programadaHorasAdelante?: number;
}

function construirPlanCasos(): PlanCaso[] {
  const plan: PlanCaso[] = [];
  // 4 registradas recientes (listas para evaluar en vivo).
  const regClaves: readonly (4 | 6)[] = [4, 6, 4, 6];
  const regTipos: readonly ("ATS" | "BAS" | "AVA")[] = ["BAS", "ATS", "AVA", "BAS"];
  for (let i = 0; i < 4; i++) {
    plan.push({ estado: "registrada", claveId: regClaves[i]!, tipoMovil: regTipos[i]!, diasAtras: 0.4 + i * 0.5 });
  }
  // 4 en gestión de cama recientes (listas para el gestor de cama).
  for (let i = 0; i < 4; i++) {
    plan.push({
      estado: "en_gestion_cama",
      claveId: 4,
      tipoMovil: i % 2 === 0 ? "BAS" : "AVA",
      diasAtras: 1.0 + i * 0.6,
    });
  }
  // 4 programadas recientes con fecha futura (mañana siguiente) listas para despachar en vivo.
  const progTipos: readonly ("ATS" | "BAS" | "AVA")[] = ["ATS", "BAS", "AVA", "BAS"];
  const progClaves: readonly (4 | 6)[] = [4, 6, 4, 6];
  for (let i = 0; i < 4; i++) {
    plan.push({
      estado: "programada",
      claveId: progClaves[i]!,
      tipoMovil: progTipos[i]!,
      diasAtras: 0.15 + i * 0.1,
      programadaHorasAdelante: 18 + i,
    });
  }
  // 17 cerradas dentro de los últimos 14 días (6 clave 4, 6 clave 6, 5 clave 15: todas superan umbral RNF-12 = 5).
  const cerradasRecientes: readonly (4 | 6 | 15)[] = [
    4, 4, 4, 4, 4, 4,
    6, 6, 6, 6, 6, 6,
    15, 15, 15, 15, 15,
  ];
  const tiposCiclo: readonly ("ATS" | "BAS" | "AVA")[] = ["ATS", "BAS", "AVA"];
  cerradasRecientes.forEach((claveId, i) => {
    plan.push({
      estado: "cerrada",
      claveId,
      tipoMovil: tiposCiclo[i % tiposCiclo.length]!,
      diasAtras: 2.0 + i * 0.7,
    });
  });
  // 5 suspendidas recientes con motivo del catálogo (supera umbral RNF-12 = 5 para KPI de excepciones).
  for (let i = 0; i < 5; i++) {
    plan.push({
      estado: "suspendida",
      claveId: i < 3 ? 4 : 6,
      tipoMovil: tiposCiclo[i % tiposCiclo.length]!,
      diasAtras: 3.0 + i * 1.4,
    });
  }
  // 12 cerradas en el período anterior (35..52 días atrás) para habilitar tendencias comparables.
  for (let i = 0; i < 12; i++) {
    plan.push({
      estado: "cerrada",
      claveId: i < 6 ? 4 : 6,
      tipoMovil: tiposCiclo[i % tiposCiclo.length]!,
      diasAtras: 35.0 + i * 1.4,
    });
  }
  return plan;
}

export function generarLoteDemoReciente(opciones: {
  fechaBaseIso: string;
  actores: ActoresDemo;
}): LoteDemoReciente {
  const baseMs = Date.parse(opciones.fechaBaseIso);
  if (!Number.isFinite(baseMs)) throw new Error("fechaBaseIso inválida.");

  const rng = crearRng(SEMILLA_DEMO_RECIENTE);
  const { actores } = opciones;
  const plan = construirPlanCasos();

  const base = { id: ID_BASE_DEMO, codigo: "DEMO", nombre: "Base piloto sintética", vigente: true };
  const moviles: LoteDemoReciente["moviles"] = [
    { id: ID_BASE_DEMO, numero: "DEMO-ATS1", tipoMovilId: IDS_TIPO_MOVIL.ATS, baseId: ID_BASE_DEMO, estado: "disponible" },
    { id: ID_BASE_DEMO + 1, numero: "DEMO-BAS1", tipoMovilId: IDS_TIPO_MOVIL.BAS, baseId: ID_BASE_DEMO, estado: "disponible" },
    { id: ID_BASE_DEMO + 2, numero: "DEMO-AVA1", tipoMovilId: IDS_TIPO_MOVIL.AVA, baseId: ID_BASE_DEMO, estado: "disponible" },
    { id: ID_BASE_DEMO + 3, numero: "DEMO-BAS2", tipoMovilId: IDS_TIPO_MOVIL.BAS, baseId: ID_BASE_DEMO, estado: "disponible" },
    { id: ID_BASE_DEMO + 4, numero: "DEMO-AVA2", tipoMovilId: IDS_TIPO_MOVIL.AVA, baseId: ID_BASE_DEMO, estado: "disponible" },
  ];

  const pacientes: PacienteSeed[] = [];
  const solicitudes: SolicitudSeed[] = [];
  const atenciones: AtencionSeed[] = [];
  const tripulantes: TripulanteSeed[] = [];
  const eventos: EventoSeed[] = [];
  const hitos: HitoSeed[] = [];
  const intentos: IntentoCamaSeed[] = [];
  const controlSignos: ControlSignosDemo[] = [];
  const entregas: EntregaSeed[] = [];

  let contadorFat = 0;

  plan.forEach((caso, indice) => {
    const pacienteId = crearUuid(rng);
    const solicitudId = crearUuid(rng);
    const codigoSintetico = `PAC-${PACIENTE_DEMO_BASE + indice}`;
    pacientes.push({
      id: pacienteId,
      codigoSintetico,
      esSintetico: true,
      prevision: "Sintética A",
      edad: enteroEnRango(rng, 22, 82),
    });

    const recibidaMs = Math.round(baseMs - caso.diasAtras * DIA_MS);
    const requiereCama = caso.claveId === 4;
    const destinoId = caso.claveId === 6 ? RECINTO_DOMICILIO_ID : RECINTO_DESTINO_ID;
    const latenciaDespachoMin = 16 + (indice % 5) * 6;
    const programadaMs =
      caso.estado === "programada"
        ? baseMs + (caso.programadaHorasAdelante ?? 18) * 60 * MINUTO_MS
        : caso.estado === "cerrada"
          ? recibidaMs + latenciaDespachoMin * MINUTO_MS
          : null;

    solicitudes.push({
      id: solicitudId,
      folio: FOLIO_DEMO_BASE + indice,
      recibidaEn: new Date(recibidaMs).toISOString(),
      viaIngresoId: VIA_INGRESO_ID,
      operadoraId: actores.operadoraId,
      claveId: caso.claveId,
      servicioOrigenId: SERVICIO_ORIGEN_ID,
      salaCamaOrigen: `Sala demo ${indice + 1}`,
      solicitanteCargo: "Enfermería",
      pacienteId,
      destinoSolicitadoId: destinoId,
      destinoFinalId: caso.estado === "cerrada" ? destinoId : null,
      servicioSalaCamaDestino: caso.estado === "cerrada" ? "Recepción sintética" : null,
      diasEspera: caso.estado === "cerrada" ? 0 : Math.max(0, Math.floor(caso.diasAtras)),
      programadaPara: programadaMs !== null ? new Date(programadaMs).toISOString() : null,
      tipoMovilReqId: IDS_TIPO_MOVIL[caso.tipoMovil],
      estado: caso.estado,
      claveFinalId: caso.estado === "cerrada" ? caso.claveId : caso.estado === "suspendida" ? 16 : null,
      motivoSuspensionId: caso.estado === "suspendida" ? MOTIVO_SUSPENSION_CLINICO_ID : null,
      solicitudOrigenId: null,
      observaciones: "Caso sintético de demostración",
      registroDiferido: false,
      creadaEn: new Date(recibidaMs).toISOString(),
    });

    const agregarEvento = (entrada: {
      agregado?: string;
      agregadoId?: string;
      tipo: string;
      estadoAnterior: string | null;
      estadoNuevo: string | null;
      datos: Record<string, unknown>;
      actorId: string;
      origen?: "web" | "pwa";
      ocurridoMs: number;
      desfaseRecibidoMs?: number;
    }): string => {
      const id = crearUuid(rng);
      eventos.push({
        id,
        agregado: entrada.agregado ?? "solicitud_traslado",
        agregadoId: entrada.agregadoId ?? solicitudId,
        tipo: entrada.tipo,
        estadoAnterior: entrada.estadoAnterior,
        estadoNuevo: entrada.estadoNuevo,
        datos: entrada.datos,
        actorId: entrada.actorId,
        dispositivoId: null,
        origen: entrada.origen ?? "web",
        ocurridoEn: new Date(entrada.ocurridoMs).toISOString(),
        recibidoEn: new Date(entrada.ocurridoMs + (entrada.desfaseRecibidoMs ?? 2000)).toISOString(),
      });
      return id;
    };

    agregarEvento({
      tipo: "registrar",
      estadoAnterior: null,
      estadoNuevo: "registrada",
      datos: {},
      actorId: actores.operadoraId,
      ocurridoMs: recibidaMs,
    });

    if (caso.estado === "registrada") return;

    if (requiereCama) {
      agregarEvento({
        tipo: "evaluar",
        estadoAnterior: "registrada",
        estadoNuevo: "en_gestion_cama",
        datos: { clave: caso.claveId },
        actorId: actores.operadoraId,
        ocurridoMs: recibidaMs + 4 * MINUTO_MS,
      });

      const intentoId = crearUuid(rng);
      const resultadoIntento = caso.estado === "en_gestion_cama" ? "sin_respuesta" : "aceptada";
      const receptorCargo = resultadoIntento === "sin_respuesta" ? null : "Coordinación de traslado";
      const consultadoMs = recibidaMs + 9 * MINUTO_MS;
      intentos.push({
        id: intentoId,
        solicitudId,
        recintoId: RECINTO_DESTINO_ID,
        consultadoEn: new Date(consultadoMs).toISOString(),
        resultado: resultadoIntento,
        receptorCargo,
        gestorId: actores.gestorId,
      });
      agregarEvento({
        tipo: "intento_cama",
        estadoAnterior: null,
        estadoNuevo: null,
        datos: {
          intento_id: intentoId,
          recinto_id: RECINTO_DESTINO_ID,
          resultado: resultadoIntento,
          ...(receptorCargo ? { receptor_cargo: receptorCargo } : {}),
        },
        actorId: actores.gestorId,
        ocurridoMs: consultadoMs,
      });

      if (caso.estado === "en_gestion_cama") return;

      if (caso.estado === "suspendida") {
        agregarEvento({
          tipo: "suspender",
          estadoAnterior: "en_gestion_cama",
          estadoNuevo: "suspendida",
          datos: { motivo_suspension_id: MOTIVO_SUSPENSION_CLINICO_ID, motivo: "clínico" },
          actorId: actores.operadoraId,
          ocurridoMs: recibidaMs + 15 * MINUTO_MS,
        });
        return;
      }

      agregarEvento({
        tipo: "cama_confirmada",
        estadoAnterior: "en_gestion_cama",
        estadoNuevo: "programada",
        datos: { camaAceptada: true },
        actorId: actores.gestorId,
        ocurridoMs: recibidaMs + 12 * MINUTO_MS,
      });
    } else {
      agregarEvento({
        tipo: "programar",
        estadoAnterior: "registrada",
        estadoNuevo: "programada",
        datos: {
          clave: caso.claveId,
          ...(programadaMs !== null ? { programada_para: new Date(programadaMs).toISOString() } : {}),
        },
        actorId: actores.operadoraId,
        ocurridoMs: recibidaMs + 5 * MINUTO_MS,
      });

      if (caso.estado === "suspendida") {
        agregarEvento({
          tipo: "suspender",
          estadoAnterior: "programada",
          estadoNuevo: "suspendida",
          datos: { motivo_suspension_id: MOTIVO_SUSPENSION_CLINICO_ID, motivo: "clínico" },
          actorId: actores.operadoraId,
          ocurridoMs: recibidaMs + 14 * MINUTO_MS,
        });
        return;
      }
    }

    if (caso.estado === "programada") return;

    // Caso cerrado: despacho + 9 hitos PWA + control de signos + entrega + cierre.
    const atencionId = crearUuid(rng);
    const despachoMs = programadaMs ?? recibidaMs + 20 * MINUTO_MS;
    const cierreMs = despachoMs + (DESFASE_HITO_MIN.disponible + 5) * MINUTO_MS;
    atenciones.push({
      id: atencionId,
      solicitudId,
      numeroFat: FAT_DEMO_BASE + contadorFat++,
      movilId: ID_BASE_DEMO + 4, // DEMO-AVA2 (permanece disponible porque la atención está cerrada)
      despachadorId: actores.operadoraId,
      estado: "cerrada",
      observacionesTraslado: "Traslado sintético completado",
      cerradaEn: new Date(cierreMs).toISOString(),
    });

    tripulantes.push(
      { atencionId, usuarioId: actores.tripulacionIds[0], funcion: "tango" },
      { atencionId, usuarioId: actores.tripulacionIds[1], funcion: "charly" },
    );

    agregarEvento({
      tipo: "asignar_movil",
      estadoAnterior: "programada",
      estadoNuevo: "despachada",
      datos: { movil_id: ID_BASE_DEMO + 4 },
      actorId: actores.operadoraId,
      ocurridoMs: despachoMs,
    });
    agregarEvento({
      tipo: "hito_salida",
      estadoAnterior: "despachada",
      estadoNuevo: "en_curso",
      datos: {},
      actorId: actores.tripulacionIds[0],
      origen: "pwa",
      ocurridoMs: despachoMs + DESFASE_HITO_MIN.salida * MINUTO_MS,
      desfaseRecibidoMs: 2500,
    });
    agregarEvento({
      tipo: "registrar_entrega",
      estadoAnterior: "en_curso",
      estadoNuevo: "entregada",
      datos: {},
      actorId: actores.tripulacionIds[0],
      origen: "pwa",
      ocurridoMs: despachoMs + DESFASE_HITO_MIN.entrega * MINUTO_MS,
      desfaseRecibidoMs: 2500,
    });
    agregarEvento({
      tipo: "cerrar",
      estadoAnterior: "entregada",
      estadoNuevo: "cerrada",
      datos: { completa: true },
      actorId: actores.tripulacionIds[0],
      origen: "pwa",
      ocurridoMs: cierreMs,
      desfaseRecibidoMs: 2000,
    });

    for (const hito of MILESTONE_TYPES) {
      const hitoMs = despachoMs + DESFASE_HITO_MIN[hito] * MINUTO_MS;
      const hitoId = crearUuid(rng);
      const eventoId = agregarEvento({
        agregado: "atencion",
        agregadoId: atencionId,
        tipo: `hito_${hito}`,
        estadoAnterior: null,
        estadoNuevo: null,
        datos: { tipoHito: hito },
        actorId: actores.tripulacionIds[0],
        origen: "pwa",
        ocurridoMs: hitoMs,
        desfaseRecibidoMs: 2000 + (indice % 3) * 1000,
      });
      hitos.push({
        id: hitoId,
        atencionId,
        tipoHitoId: IDS_TIPO_HITO[hito],
        ocurridoEn: new Date(hitoMs).toISOString(),
        registradoPor: actores.tripulacionIds[0],
        eventoId,
      });
    }

    const medidoMs = despachoMs + 44 * MINUTO_MS;
    controlSignos.push({
      id: crearUuid(rng),
      atencionId,
      medidoEn: new Date(medidoMs).toISOString(),
      fc: enteroEnRango(rng, 68, 96),
      sat: enteroEnRango(rng, 95, 99),
      paSistolica: 120,
      paDiastolica: 76,
      fr: 16,
      temperatura: "36.6",
      hgt: 102,
      glasgow: 15,
      registradoPor: actores.tripulacionIds[0],
    });
    agregarEvento({
      agregado: "atencion",
      agregadoId: atencionId,
      tipo: "control_signos",
      estadoAnterior: null,
      estadoNuevo: null,
      datos: {},
      actorId: actores.tripulacionIds[0],
      origen: "pwa",
      ocurridoMs: medidoMs,
      desfaseRecibidoMs: 2000,
    });

    const entregadoMs = despachoMs + DESFASE_HITO_MIN.entrega * MINUTO_MS;
    entregas.push({
      id: crearUuid(rng),
      atencionId,
      recintoId: destinoId,
      receptorNombre: `Receptor sintético demo ${contadorFat}`,
      receptorCargo: "Enfermería",
      entregadoEn: new Date(entregadoMs).toISOString(),
      conforme: true,
      observacion: null,
    });
    agregarEvento({
      agregado: "atencion",
      agregadoId: atencionId,
      tipo: "entrega",
      estadoAnterior: null,
      estadoNuevo: null,
      datos: { conforme: true },
      actorId: actores.tripulacionIds[0],
      origen: "pwa",
      ocurridoMs: entregadoMs,
      desfaseRecibidoMs: 2000,
    });
    agregarEvento({
      agregado: "atencion",
      agregadoId: atencionId,
      tipo: "cerrar_atencion",
      estadoAnterior: null,
      estadoNuevo: "cerrada",
      datos: {},
      actorId: actores.tripulacionIds[0],
      origen: "pwa",
      ocurridoMs: cierreMs,
      desfaseRecibidoMs: 2000,
    });
  });

  return {
    base,
    moviles,
    pacientes,
    solicitudes,
    atenciones,
    tripulantes,
    eventos,
    hitos,
    intentos,
    controlSignos,
    entregas,
  };
}

async function insertarAppendOnly(
  cliente: ClienteSql,
  opciones: {
    tabla: AnyPgTable;
    filas: readonly object[];
    omitir?: readonly string[];
    conflicto?: string;
    transformar?: Readonly<Record<string, (valor: unknown) => unknown>>;
  },
): Promise<void> {
  const { tabla, filas, omitir = [], conflicto = "ON CONFLICT (id) DO NOTHING", transformar = {} } = opciones;
  if (filas.length === 0) return;

  const columnas = Object.entries(getTableColumns(tabla))
    .filter(([propiedad]) => !omitir.includes(propiedad))
    .map(([propiedad, columna]) => [propiedad, columna.name] as const);

  const ancho = Math.max(1, Math.floor(3000 / columnas.length));
  for (let inicio = 0; inicio < filas.length; inicio += ancho) {
    const lote = filas.slice(inicio, inicio + ancho);
    const valores = lote
      .map((_, i) => `(${columnas.map((__, c) => `$${i * columnas.length + c + 1}`).join(", ")})`)
      .join(", ");
    const parametros = lote.flatMap((registro) =>
      columnas.map(([propiedad]) => {
        const valor = (registro as Record<string, unknown>)[propiedad];
        const fn = transformar[propiedad];
        return fn ? fn(valor) : valor;
      }),
    );
    await cliente.query(
      `INSERT INTO public.${getTableName(tabla)} (${columnas.map(([, nombre]) => nombre).join(", ")}) ` +
        `VALUES ${valores} ${conflicto}`,
      parametros,
    );
  }
}

export async function resolverActoresActivos(cliente: ClienteSql): Promise<ActoresDemo> {
  const res = await cliente.query<{ id: string; codigo: string }>(
    `SELECT u.id, r.codigo
     FROM public.usuario u
     JOIN public.rol r ON r.id = u.rol_id
     WHERE u.activo IS TRUE AND r.codigo IN ('operadora', 'gestor_cama', 'tripulacion')
     ORDER BY u.creado_en ASC, u.id ASC`,
  );
  const porRol = (codigo: string): string[] =>
    res.rows.filter((fila) => fila.codigo === codigo).map((fila) => fila.id);

  const operadoraId = porRol("operadora")[0];
  const gestorId = porRol("gestor_cama")[0];
  const tripulaciones = porRol("tripulacion");
  if (!operadoraId || !gestorId || tripulaciones.length < 2) {
    throw new Error(
      "Se requieren cuentas activas de operadora (≥1), gestor_cama (≥1) y tripulacion (≥2) para el lote demo.",
    );
  }
  return {
    operadoraId,
    gestorId,
    tripulacionIds: [tripulaciones[0]!, tripulaciones[1]!],
  };
}

export async function aplicarLoteDemoReciente(
  cliente: ClienteSql,
  lote: LoteDemoReciente,
): Promise<{ solicitudes: number; moviles: number; atenciones: number }> {
  await insertarAppendOnly(cliente, { tabla: tablas.base, filas: [lote.base] });
  await insertarAppendOnly(cliente, { tabla: tablas.movil, filas: lote.moviles, omitir: ["vigente"] });
  await insertarAppendOnly(cliente, { tabla: tablas.paciente, filas: lote.pacientes });
  await insertarAppendOnly(cliente, {
    tabla: tablas.solicitudTraslado,
    filas: lote.solicitudes,
    omitir: ["solicitanteTelefono"],
  });
  await insertarAppendOnly(cliente, { tabla: tablas.atencionTraslado, filas: lote.atenciones });
  await insertarAppendOnly(cliente, {
    tabla: tablas.tripulanteAtencion,
    filas: lote.tripulantes,
    conflicto: "ON CONFLICT (atencion_id, usuario_id) DO NOTHING",
  });
  await insertarAppendOnly(cliente, { tabla: tablas.controlSignos, filas: lote.controlSignos });
  await insertarAppendOnly(cliente, {
    tabla: tablas.evento,
    filas: lote.eventos,
    transformar: { datos: (valor) => JSON.stringify(valor) },
  });
  await cliente.query("ALTER TABLE public.hito_atencion DISABLE TRIGGER hito_atencion_registrar");
  await insertarAppendOnly(cliente, { tabla: tablas.hitoAtencion, filas: lote.hitos });
  await cliente.query("ALTER TABLE public.hito_atencion ENABLE TRIGGER hito_atencion_registrar");
  await insertarAppendOnly(cliente, { tabla: tablas.intentoCama, filas: lote.intentos });
  await insertarAppendOnly(cliente, { tabla: tablas.entregaPaciente, filas: lote.entregas });

  return {
    solicitudes: lote.solicitudes.length,
    moviles: lote.moviles.length,
    atenciones: lote.atenciones.length,
  };
}

const USO = `Uso: pnpm db:seed:demo [--permitir-remoto]
Carga un lote sintético reciente (append-only) con base DEMO vigente, 5 móviles disponibles y 46 casos
recientes sin modificar datos previos ni las bases D-31. Con --permitir-remoto exige DATABASE_URL,
KIN_SEED_CONFIRMAR=si y KIN_SEED_HOSTS_PERMITIDOS (y KIN_SEMILLA_POOLER=si si usa pooler 5432).`;

async function main(args: string[]): Promise<void> {
  if (args.length === 1 && ["--help", "-h"].includes(args[0]!)) {
    console.log(USO);
    return;
  }
  const remoto = args.length === 1 && args[0] === "--permitir-remoto";
  if (args.length && !remoto) throw new Error(USO);

  const config: PoolConfig = remoto ? exigirEntornoRemoto() : { connectionString: exigirEntornoLocal() };
  const pool = new Pool(config);
  try {
    const cliente = await pool.connect();
    try {
      await cliente.query("BEGIN");
      const actores = await resolverActoresActivos(cliente);
      const fechaBaseIso = process.env.KIN_DEMO_FECHA_BASE?.trim() || FECHA_BASE_DEMO;
      const lote = generarLoteDemoReciente({ fechaBaseIso, actores });
      const resumen = await aplicarLoteDemoReciente(cliente, lote);
      await cliente.query("COMMIT");
      console.log(
        `Lote demo reciente aplicado (${resumen.solicitudes} solicitudes, ${resumen.atenciones} atenciones, ` +
          `${resumen.moviles} móviles disponibles en base DEMO).`,
      );
    } catch (error) {
      await cliente.query("ROLLBACK");
      throw error;
    } finally {
      cliente.release();
    }
  } finally {
    await pool.end();
  }
}

const EJECUCION_DIRECTA =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (EJECUCION_DIRECTA) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(`No se pudo aplicar el lote demo: ${(error as Error).message}`);
    process.exitCode = 1;
  });
}
