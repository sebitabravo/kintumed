import { isDeepStrictEqual } from "node:util";
import type { PoolClient } from "pg";
import type { CasosSeed } from "./generar-casos.ts";

// La CLI y las pruebas entregan un cliente de `pg` o un doble con la misma forma.
export type ClienteSql = Pick<PoolClient, "query">;

export type ResumenSeed = {
  catalogos: number;
  usuarios: number;
  pacientes: number;
  solicitudes: number;
  atenciones: number;
  eventos: number;
  hitos: number;
  intentos: number;
  incidentes: number;
  entregas: number;
  requerimientos: number;
  tripulantes: number;
  controlSignos: number;
};

const MAXIMO_PARAMETROS = 3000;

type Columna = readonly [string, unknown];

type Opciones = {
  /** Columnas que se actualizan; por defecto, todas menos la clave primaria. */
  actualizar?: readonly string[];
  /** Clave del conflicto distinta de `id`, para tablas con PK compuesta. */
  conflicto?: string;
  /** `true` cuando la fila no debe modificarse si ya existe (historial append-only). */
  ignorarSiExiste?: boolean;
};

const fila = (columnas: readonly Columna[]): unknown[] => columnas.map(([, valor]) => valor);

const actualizarPorId = (columnas: readonly string[]): string =>
  `ON CONFLICT (id) DO UPDATE SET ${columnas.map((columna) => `${columna} = EXCLUDED.${columna}`).join(", ")}`;

type Insercion = {
  tabla: string;
  columnas: readonly string[];
  filas: readonly (readonly unknown[])[];
} & Opciones;

type ImmutableRow = { table_name: "evento" | "hito_atencion"; row_data: Record<string, unknown> };

const databaseRow = (row: object): Record<string, unknown> => Object.fromEntries(
  Object.entries(row).map(([key, value]) => [key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`), value]),
);

const normalizeTimestamp = (value: unknown): unknown => {
  if (typeof value !== "string" && !(value instanceof Date)) return value;
  const instant = new Date(value);
  if (!Number.isFinite(instant.getTime())) return value;
  const source = value instanceof Date ? value.toISOString() : value;
  // to_jsonb conserva microsegundos de Postgres; Date sola los truncaría y ocultaría diferencias.
  const fraction = (/:(?:\d{2})\.(\d+)/.exec(source)?.[1] ?? "").replace(/0+$/, "");
  return `${instant.toISOString().replace(/\.\d{3}Z$/, "")}.${fraction || "0"}Z`;
};

const normalizeRow = (row: Record<string, unknown>): Record<string, unknown> => Object.fromEntries(
  Object.entries(row).map(([key, value]) => [key, key.endsWith("_en") ? normalizeTimestamp(value) : value]),
);

export function assertImmutableRows(cases: CasosSeed, existing: readonly ImmutableRow[]): void {
  const expected = {
    evento: new Map(cases.eventos.map((event) => [event.id, databaseRow(event)])),
    hito_atencion: new Map(cases.hitos.map((milestone) => [milestone.id, databaseRow(milestone)])),
  };
  for (const { table_name: table, row_data: row } of existing) {
    const generated = expected[table].get(String(row.id));
    if (!generated || !isDeepStrictEqual(normalizeRow(generated), normalizeRow(row))) {
      throw new Error(
        "La semilla local no coincide con el generador. Reconstruye la base local, solo en local, "
        + "siguiendo docs/configuracion-supabase.md (no uses supabase db reset directo).",
      );
    }
  }
}

async function checkImmutableRows(client: ClienteSql, cases: CasosSeed): Promise<void> {
  // Ámbito: los agregados sembrados. Una fila extra bajo ellos no la emitió el generador: aborta sin escribir.
  const agregados = [...cases.solicitudes, ...cases.atenciones].map((agregado) => agregado.id);
  const result = await client.query<ImmutableRow>(
    `SELECT 'evento' AS table_name, to_jsonb(e) AS row_data FROM public.evento e
     WHERE e.agregado_id = ANY($1::uuid[])
     UNION ALL
     SELECT 'hito_atencion' AS table_name, to_jsonb(h) AS row_data
     FROM public.hito_atencion h WHERE h.atencion_id = ANY($2::uuid[])`,
    [agregados, cases.atenciones.map((atencion) => atencion.id)],
  );
  assertImmutableRows(cases, result.rows);
}

// Tabla y columna son literales de este archivo; todo valor viaja como parámetro ($1, $2...).
async function insertar(cliente: ClienteSql, datos: Insercion): Promise<void> {
  const { tabla, columnas, filas, ...opciones } = datos;
  if (filas.length === 0) return;

  const columnasActualizadas = opciones.actualizar ?? columnas.slice(1);
  const conflicto =
    opciones.conflicto ??
    (opciones.ignorarSiExiste ? "ON CONFLICT (id) DO NOTHING" : actualizarPorId(columnasActualizadas));

  // Cada fila del lote lleva su serie de marcadores; la numeración arranca en $1 en cada sentencia,
  // porque el driver prepara cada lote por separado.
  const marcadoresDe = (filaIndice: number): string =>
    columnas.map((_, columna) => `$${filaIndice * columnas.length + columna + 1}`).join(", ");
  const ancho = Math.max(1, Math.floor(MAXIMO_PARAMETROS / columnas.length));

  for (let inicio = 0; inicio < filas.length; inicio += ancho) {
    const lote = filas.slice(inicio, inicio + ancho);
    const valores = lote.map((_, indice) => `(${marcadoresDe(indice)})`).join(", ");
    const parametros = lote.flatMap((valoresFila) => [...valoresFila]);
    await cliente.query(
      `INSERT INTO public.${tabla} (${columnas.join(", ")}) VALUES ${valores} ${conflicto}`,
      parametros,
    );
  }
}

// Aplica los casos en la transacción que ya tenga abierto el cliente. La usa la prueba de
// integración, que necesita envolver la carga y revertirla al final.
export async function aplicarCasos(cliente: ClienteSql, casos: CasosSeed): Promise<ResumenSeed> {
  const { catalogos } = casos;
  await checkImmutableRows(cliente, casos);

  await insertar(
    cliente,
    {
      tabla: "rol",
      columnas: ["id", "codigo", "nombre", "descripcion"],
      filas: catalogos.roles.map((rol) =>
        fila([
          ["id", rol.id],
          ["codigo", rol.codigo],
          ["nombre", rol.nombre],
          ["descripcion", rol.descripcion],
        ]),
      ),
      // `rol` es catálogo canónico: lo crea `supabase/migrations/00001_rls_por_roles.sql` con sus
      // nombres y descripciones. El seed solo lo rellena si faltara; nunca lo sobrescribe.
      ignorarSiExiste: true,
    },
  );
  await insertar(
    cliente,
    {
      tabla: "tipo_movil",
      columnas: ["id", "codigo", "nombre", "dotacion_minima"],
      filas: catalogos.tipoMovil.map((tipo) =>
        fila([
          ["id", tipo.id],
          ["codigo", tipo.codigo],
          ["nombre", tipo.nombre],
          ["dotacion_minima", tipo.dotacionMinima],
        ]),
      ),
    });
  await insertar(
    cliente,
    {
      tabla: "base",
      columnas: ["id", "codigo", "nombre", "vigente"],
      filas: catalogos.base.map((base) =>
        fila([
          ["id", base.id],
          ["codigo", base.codigo],
          ["nombre", base.nombre],
          ["vigente", base.vigente],
        ]),
      ),
    });
  await insertar(
    cliente,
    {
      tabla: "recinto",
      columnas: ["id", "codigo", "nombre", "tipo", "comuna"],
      filas: catalogos.recinto.map((recinto) =>
        fila([
          ["id", recinto.id],
          ["codigo", recinto.codigo],
          ["nombre", recinto.nombre],
          ["tipo", recinto.tipo],
          ["comuna", recinto.comuna],
        ]),
      ),
    });
  await insertar(
    cliente,
    {
      tabla: "servicio",
      columnas: ["id", "recinto_id", "nombre", "anexo"],
      filas: catalogos.servicio.map((servicio) =>
        fila([
          ["id", servicio.id],
          ["recinto_id", servicio.recintoId],
          ["nombre", servicio.nombre],
          ["anexo", servicio.anexo],
        ]),
      ),
    });
  await insertar(
    cliente,
    {
      tabla: "via_ingreso",
      columnas: ["id", "nombre"],
      filas: catalogos.viaIngreso.map((via) =>
        fila([
          ["id", via.id],
          ["nombre", via.nombre],
        ]),
      ),
    });
  await insertar(
    cliente,
    {
      tabla: "clave_traslado",
      columnas: ["id", "descripcion", "tipo", "requiere_cama", "vigente"],
      filas: catalogos.claveTraslado.map((clave) =>
        fila([
          ["id", clave.id],
          ["descripcion", clave.descripcion],
          ["tipo", clave.tipo],
          ["requiere_cama", clave.requiereCama],
          ["vigente", clave.vigente],
        ]),
      ),
    });
  await insertar(
    cliente,
    {
      tabla: "motivo_suspension",
      columnas: ["id", "nombre"],
      filas: catalogos.motivoSuspension.map((motivo) =>
        fila([
          ["id", motivo.id],
          ["nombre", motivo.nombre],
        ]),
      ),
    });
  await insertar(
    cliente,
    {
      tabla: "requerimiento",
      columnas: ["id", "codigo", "nombre", "categoria"],
      filas: catalogos.requerimiento.map((requerimiento) =>
        fila([
          ["id", requerimiento.id],
          ["codigo", requerimiento.codigo],
          ["nombre", requerimiento.nombre],
          ["categoria", requerimiento.categoria],
        ]),
      ),
    });
  await insertar(
    cliente,
    {
      tabla: "tipo_incidente",
      columnas: ["id", "nombre", "impide_continuar_def"],
      filas: catalogos.tipoIncidente.map((tipo) =>
        fila([
          ["id", tipo.id],
          ["nombre", tipo.nombre],
          ["impide_continuar_def", tipo.impideContinuarDef],
        ]),
      ),
    });
  await insertar(
    cliente,
    {
      tabla: "tipo_hito",
      columnas: ["id", "codigo", "orden"],
      filas: catalogos.tipoHito.map((hito) =>
        fila([
          ["id", hito.id],
          ["codigo", hito.codigo],
          ["orden", hito.orden],
        ]),
      ),
    });
  await insertar(
    cliente,
    {
      tabla: "movil",
      columnas: ["id", "numero", "tipo_movil_id", "base_id", "estado"],
      filas: catalogos.movil.map((movil) =>
        fila([
          ["id", movil.id],
          ["numero", movil.numero],
          ["tipo_movil_id", movil.tipoMovilId],
          ["base_id", movil.baseId],
          ["estado", movil.estado],
        ]),
      ),
    });

  await insertar(
    cliente,
    {
      tabla: "usuario",
      columnas: ["id", "rol_id", "nombre_visible", "cargo", "base_id", "activo", "creado_en"],
      filas: casos.usuarios.map((usuario) =>
        fila([
          ["id", usuario.id],
          ["rol_id", usuario.rolId],
          ["nombre_visible", usuario.nombreVisible],
          ["cargo", usuario.cargo],
          ["base_id", usuario.baseId],
          ["activo", usuario.activo],
          ["creado_en", usuario.creadoEn],
        ]),
      ),
      actualizar: ["rol_id", "nombre_visible", "cargo", "base_id", "activo"],
    });
  await insertar(
    cliente,
    {
      tabla: "dispositivo",
      columnas: ["id", "usuario_id", "etiqueta", "ultimo_sync_en"],
      filas: casos.dispositivos.map((dispositivo) =>
        fila([
          ["id", dispositivo.id],
          ["usuario_id", dispositivo.usuarioId],
          ["etiqueta", dispositivo.etiqueta],
          ["ultimo_sync_en", dispositivo.ultimoSyncEn],
        ]),
      ),
    });
  await insertar(
    cliente,
    {
      tabla: "paciente",
      columnas: ["id", "codigo_sintetico", "es_sintetico", "prevision", "edad"],
      filas: casos.pacientes.map((paciente) =>
        fila([
          ["id", paciente.id],
          ["codigo_sintetico", paciente.codigoSintetico],
          ["es_sintetico", paciente.esSintetico],
          ["prevision", paciente.prevision],
          ["edad", paciente.edad],
        ]),
      ),
    });
  await insertar(
    cliente,
    {
      tabla: "solicitud_traslado",
      columnas: [
        "id",
        "folio",
        "recibida_en",
        "via_ingreso_id",
        "operadora_id",
        "clave_id",
        "servicio_origen_id",
        "sala_cama_origen",
        "solicitante_cargo",
        "paciente_id",
        "destino_solicitado_id",
        "destino_final_id",
        "servicio_sala_cama_destino",
        "dias_espera",
        "programada_para",
        "tipo_movil_req_id",
        "estado",
        "clave_final_id",
        "motivo_suspension_id",
        "solicitud_origen_id",
        "observaciones",
        "creada_en",
      ],
      filas: casos.solicitudes.map((solicitud) =>
        fila([
          ["id", solicitud.id],
          ["folio", solicitud.folio],
          ["recibida_en", solicitud.recibidaEn],
          ["via_ingreso_id", solicitud.viaIngresoId],
          ["operadora_id", solicitud.operadoraId],
          ["clave_id", solicitud.claveId],
          ["servicio_origen_id", solicitud.servicioOrigenId],
          ["sala_cama_origen", solicitud.salaCamaOrigen],
          ["solicitante_cargo", solicitud.solicitanteCargo],
          ["paciente_id", solicitud.pacienteId],
          ["destino_solicitado_id", solicitud.destinoSolicitadoId],
          ["destino_final_id", solicitud.destinoFinalId],
          ["servicio_sala_cama_destino", solicitud.servicioSalaCamaDestino],
          ["dias_espera", solicitud.diasEspera],
          ["programada_para", solicitud.programadaPara],
          ["tipo_movil_req_id", solicitud.tipoMovilReqId],
          ["estado", solicitud.estado],
          ["clave_final_id", solicitud.claveFinalId],
          ["motivo_suspension_id", solicitud.motivoSuspensionId],
          ["solicitud_origen_id", solicitud.solicitudOrigenId],
          ["observaciones", solicitud.observaciones],
          ["creada_en", solicitud.creadaEn],
        ]),
      ),
        actualizar: [
          "estado",
          "destino_final_id",
          "clave_final_id",
          "motivo_suspension_id",
          "programada_para",
          "observaciones",
        ],
    });
  await insertar(
    cliente,
    {
      tabla: "solicitud_requerimiento",
      columnas: ["solicitud_id", "requerimiento_id", "detalle"],
      filas: casos.requerimientos.map((requerimiento) =>
        fila([
          ["solicitud_id", requerimiento.solicitudId],
          ["requerimiento_id", requerimiento.requerimientoId],
          ["detalle", requerimiento.detalle],
        ]),
      ),
      conflicto: "ON CONFLICT (solicitud_id, requerimiento_id) DO UPDATE SET detalle = EXCLUDED.detalle",
    });
  await insertar(
    cliente,
    {
      tabla: "atencion_traslado",
      columnas: [
        "id",
        "solicitud_id",
        "numero_fat",
        "movil_id",
        "despachador_id",
        "estado",
        "observaciones_traslado",
        "cerrada_en",
      ],
      filas: casos.atenciones.map((atencion) =>
        fila([
          ["id", atencion.id],
          ["solicitud_id", atencion.solicitudId],
          ["numero_fat", atencion.numeroFat],
          ["movil_id", atencion.movilId],
          ["despachador_id", atencion.despachadorId],
          ["estado", atencion.estado],
          ["observaciones_traslado", atencion.observacionesTraslado],
          ["cerrada_en", atencion.cerradaEn],
        ]),
      ),
      actualizar: ["estado", "observaciones_traslado", "cerrada_en"],
    });
  await insertar(
    cliente,
    {
      tabla: "tripulante_atencion",
      columnas: ["atencion_id", "usuario_id", "funcion"],
      filas: casos.tripulantes.map((tripulante) =>
        fila([
          ["atencion_id", tripulante.atencionId],
          ["usuario_id", tripulante.usuarioId],
          ["funcion", tripulante.funcion],
        ]),
      ),
      conflicto: "ON CONFLICT (atencion_id, usuario_id) DO UPDATE SET funcion = EXCLUDED.funcion",
    });
  await insertar(
    cliente,
    {
      tabla: "control_signos",
      columnas: [
        "id",
        "atencion_id",
        "medido_en",
        "fc",
        "sat",
        "pa_sistolica",
        "pa_diastolica",
        "fr",
        "temperatura",
        "hgt",
        "glasgow",
        "registrado_por",
      ],
      filas: casos.controlSignos.map((control) =>
        fila([
          ["id", control.id],
          ["atencion_id", control.atencionId],
          ["medido_en", control.medidoEn],
          ["fc", control.fc],
          ["sat", control.sat],
          ["pa_sistolica", control.paSistolica],
          ["pa_diastolica", control.paDiastolica],
          ["fr", control.fr],
          ["temperatura", control.temperatura],
          ["hgt", control.hgt],
          ["glasgow", control.glasgow],
          ["registrado_por", control.registradoPor],
        ]),
      ),
    },
  );
  await insertar(
    cliente,
    {
      tabla: "evento",
      columnas: [
        "id",
        "agregado",
        "agregado_id",
        "tipo",
        "estado_anterior",
        "estado_nuevo",
        "datos",
        "actor_id",
        "dispositivo_id",
        "origen",
        "ocurrido_en",
        "recibido_en",
      ],
      filas: casos.eventos.map((evento) =>
        fila([
          ["id", evento.id],
          ["agregado", evento.agregado],
          ["agregado_id", evento.agregadoId],
          ["tipo", evento.tipo],
          ["estado_anterior", evento.estadoAnterior],
          ["estado_nuevo", evento.estadoNuevo],
          ["datos", JSON.stringify(evento.datos)],
          ["actor_id", evento.actorId],
          ["dispositivo_id", evento.dispositivoId],
          ["origen", evento.origen],
          ["ocurrido_en", evento.ocurridoEn],
          ["recibido_en", evento.recibidoEn],
        ]),
      ),
      // append-only (00005): el evento nunca se actualiza ni se borra, así que la segunda corrida
      // no lo duplica.
      ignorarSiExiste: true,
    },
  );
  await insertar(
    cliente,
    {
      tabla: "hito_atencion",
      columnas: ["id", "atencion_id", "tipo_hito_id", "ocurrido_en", "registrado_por", "evento_id"],
      filas: casos.hitos.map((hito) =>
        fila([
          ["id", hito.id],
          ["atencion_id", hito.atencionId],
          ["tipo_hito_id", hito.tipoHitoId],
          ["ocurrido_en", hito.ocurridoEn],
          ["registrado_por", hito.registradoPor],
          ["evento_id", hito.eventoId],
        ]),
      ),
      ignorarSiExiste: true,
    });
  await insertar(
    cliente,
    {
      tabla: "incidente",
      columnas: ["id", "atencion_id", "tipo_incidente_id", "ocurrido_en", "descripcion", "impide_continuar"],
      filas: casos.incidentes.map((incidente) =>
        fila([
          ["id", incidente.id],
          ["atencion_id", incidente.atencionId],
          ["tipo_incidente_id", incidente.tipoIncidenteId],
          ["ocurrido_en", incidente.ocurridoEn],
          ["descripcion", incidente.descripcion],
          ["impide_continuar", incidente.impideContinuar],
        ]),
      ),
    });
  await insertar(
    cliente,
    {
      tabla: "intento_cama",
      columnas: ["id", "solicitud_id", "recinto_id", "consultado_en", "receptor_cargo", "resultado", "gestor_id"],
      filas: casos.intentos.map((intento) =>
        fila([
          ["id", intento.id],
          ["solicitud_id", intento.solicitudId],
          ["recinto_id", intento.recintoId],
          ["consultado_en", intento.consultadoEn],
          ["receptor_cargo", intento.receptorCargo],
          ["resultado", intento.resultado],
          ["gestor_id", intento.gestorId],
        ]),
      ),
      actualizar: ["resultado", "consultado_en"],
    });
  await insertar(
    cliente,
    {
      tabla: "entrega_paciente",
      columnas: ["id", "atencion_id", "recinto_id", "receptor_nombre", "receptor_cargo", "entregado_en", "conforme"],
      filas: casos.entregas.map((entrega) =>
        fila([
          ["id", entrega.id],
          ["atencion_id", entrega.atencionId],
          ["recinto_id", entrega.recintoId],
          ["receptor_nombre", entrega.receptorNombre],
          ["receptor_cargo", entrega.receptorCargo],
          ["entregado_en", entrega.entregadoEn],
          ["conforme", entrega.conforme],
        ]),
      ),
    });

  return {
    catalogos:
      catalogos.roles.length +
      catalogos.tipoMovil.length +
      catalogos.tipoHito.length +
      catalogos.claveTraslado.length +
      catalogos.base.length +
      catalogos.recinto.length +
      catalogos.servicio.length +
      catalogos.viaIngreso.length +
      catalogos.motivoSuspension.length +
      catalogos.requerimiento.length +
      catalogos.tipoIncidente.length +
      catalogos.movil.length,
    usuarios: casos.usuarios.length,
    pacientes: casos.pacientes.length,
    solicitudes: casos.solicitudes.length,
    atenciones: casos.atenciones.length,
    eventos: casos.eventos.length,
    hitos: casos.hitos.length,
    intentos: casos.intentos.length,
    incidentes: casos.incidentes.length,
    entregas: casos.entregas.length,
    requerimientos: casos.requerimientos.length,
    tripulantes: casos.tripulantes.length,
    controlSignos: casos.controlSignos.length,
  };
}

// Una sola transacción: o entran los 200 casos o no entra ninguno.
export async function aplicarEnTransaccion(cliente: ClienteSql, casos: CasosSeed): Promise<ResumenSeed> {
  await cliente.query("BEGIN");

  try {
    const resumen = await aplicarCasos(cliente, casos);
    await cliente.query("COMMIT");
    return resumen;
  } catch (error) {
    await cliente.query("ROLLBACK");
    throw error;
  }
}
