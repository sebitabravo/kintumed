import { isDeepStrictEqual } from "node:util";
import { getTableColumns, getTableName } from "drizzle-orm";
import type { AnyPgTable } from "drizzle-orm/pg-core";
import type { PoolClient } from "pg";
import type { CasosSeed } from "./generar-casos.ts";
import * as tablas from "../../src/db/schema.ts";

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

const actualizarPorId = (columnas: readonly string[]): string =>
  `ON CONFLICT (id) DO UPDATE SET ${columnas.map((columna) => `${columna} = EXCLUDED.${columna}`).join(", ")}`;

export function columnasDe(tabla: AnyPgTable, omitir: readonly string[] = []): [string, string][] {
  return Object.entries(getTableColumns(tabla))
    .filter(([propiedad]) => !omitir.includes(propiedad))
    .map(([propiedad, columna]) => [propiedad, columna.name]);
}

type OpcionesConflicto =
  | { actualizar: readonly string[]; conflicto?: never; ignorarSiExiste?: never }
  | { conflicto: string; actualizar?: never; ignorarSiExiste?: never }
  | { ignorarSiExiste: true; actualizar?: never; conflicto?: never };

type Insercion = {
  tabla: AnyPgTable;
  filas: readonly object[];
  omitir?: readonly string[];
  alias?: Readonly<Record<string, string>>;
  transformar?: Readonly<Record<string, (valor: unknown) => unknown>>;
} & OpcionesConflicto;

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
  const { tabla, filas, omitir = [], alias = {}, transformar = {} } = datos;
  if (filas.length === 0) return;

  const columnas = columnasDe(tabla, omitir);
  const conflicto = "conflicto" in datos && datos.conflicto
    ? datos.conflicto
    : "actualizar" in datos && datos.actualizar
      ? actualizarPorId(datos.actualizar)
      : "ON CONFLICT (id) DO NOTHING";

  // Cada fila del lote lleva su serie de marcadores; la numeración arranca en $1 en cada sentencia,
  // porque el driver prepara cada lote por separado.
  const marcadoresDe = (filaIndice: number): string =>
    columnas.map((_, columna) => `$${filaIndice * columnas.length + columna + 1}`).join(", ");
  const ancho = Math.max(1, Math.floor(MAXIMO_PARAMETROS / columnas.length));

  for (let inicio = 0; inicio < filas.length; inicio += ancho) {
    const lote = filas.slice(inicio, inicio + ancho);
    const valores = lote.map((_, indice) => `(${marcadoresDe(indice)})`).join(", ");
    const parametros = lote.flatMap((registro) => columnas.map(([propiedad]) => {
      const fuente = alias[propiedad] ?? propiedad;
      const valor = (registro as Record<string, unknown>)[fuente];
      const aplicarTransformacion = transformar[propiedad];
      return aplicarTransformacion ? aplicarTransformacion(valor) : valor;
    }));
    await cliente.query(
      `INSERT INTO public.${getTableName(tabla)} (${columnas.map(([, nombre]) => nombre).join(", ")}) `
        + `VALUES ${valores} ${conflicto}`,
      parametros,
    );
  }
}

// Aplica los casos en la transacción que ya tenga abierto el cliente. La usa la prueba de
// integración, que necesita envolver la carga y revertirla al final.
export async function aplicarCasos(cliente: ClienteSql, casos: CasosSeed): Promise<ResumenSeed> {
  const { catalogos } = casos;
  await checkImmutableRows(cliente, casos);

  await insertar(cliente, { tabla: tablas.rol, filas: catalogos.roles, ignorarSiExiste: true });
  // Los catálogos base los cargan las migraciones `00018` (seis) y `00020` (vía de ingreso), igual que
  // `rol` con `00001`. El seed solo rellena lo que falte; un cambio de catálogo requiere una migración
  // nueva (forward-only, D-04).
  await insertar(cliente, {
    tabla: tablas.tipoMovil,
    filas: catalogos.tipoMovil,
    ignorarSiExiste: true,
  });
  await insertar(cliente, {
    tabla: tablas.base,
    filas: catalogos.base,
    ignorarSiExiste: true,
  });
  await insertar(cliente, {
    tabla: tablas.recinto,
    filas: catalogos.recinto,
    omitir: ["vigente"],
    ignorarSiExiste: true,
  });
  await insertar(cliente, {
    tabla: tablas.servicio,
    filas: catalogos.servicio,
    actualizar: ["recinto_id", "nombre", "anexo"],
  });
  await insertar(cliente, {
    tabla: tablas.viaIngreso,
    filas: catalogos.viaIngreso,
    ignorarSiExiste: true,
  });
  await insertar(cliente, {
    tabla: tablas.claveTraslado,
    filas: catalogos.claveTraslado,
    ignorarSiExiste: true,
  });
  await insertar(cliente, {
    tabla: tablas.motivoSuspension,
    filas: catalogos.motivoSuspension,
    ignorarSiExiste: true,
  });
  await insertar(cliente, {
    tabla: tablas.requerimiento,
    filas: catalogos.requerimiento,
    omitir: ["vigente"],
    ignorarSiExiste: true,
  });
  await insertar(cliente, {
    tabla: tablas.tipoIncidente,
    filas: catalogos.tipoIncidente,
    actualizar: ["nombre", "impide_continuar_def"],
  });
  await insertar(cliente, {
    tabla: tablas.tipoHito,
    filas: catalogos.tipoHito,
    actualizar: ["codigo", "orden"],
  });
  await insertar(cliente, {
    tabla: tablas.movil,
    filas: catalogos.movil,
    omitir: ["vigente"],
    actualizar: ["numero", "tipo_movil_id", "base_id", "estado"],
  });
  await insertar(cliente, {
    tabla: tablas.usuario,
    filas: casos.usuarios,
    actualizar: ["rol_id", "nombre_visible", "cargo", "base_id", "activo"],
  });
  await insertar(cliente, {
    tabla: tablas.dispositivo,
    filas: casos.dispositivos,
    actualizar: ["usuario_id", "etiqueta", "ultimo_sync_en"],
  });
  await insertar(cliente, {
    tabla: tablas.paciente,
    filas: casos.pacientes,
    actualizar: ["codigo_sintetico", "es_sintetico", "prevision", "edad"],
  });
  await insertar(cliente, {
    tabla: tablas.solicitudTraslado,
    filas: casos.solicitudes,
    omitir: ["solicitanteTelefono"],
    actualizar: [
      "estado",
      "destino_final_id",
      "clave_final_id",
      "motivo_suspension_id",
      "programada_para",
      "observaciones",
      "registro_diferido",
    ],
  });
  await insertar(cliente, {
    tabla: tablas.solicitudRequerimiento,
    filas: casos.requerimientos,
    conflicto: "ON CONFLICT (solicitud_id, requerimiento_id) DO UPDATE SET detalle = EXCLUDED.detalle",
  });
  await insertar(cliente, {
    tabla: tablas.atencionTraslado,
    filas: casos.atenciones,
    actualizar: ["estado", "observaciones_traslado", "cerrada_en"],
  });
  await insertar(cliente, {
    tabla: tablas.tripulanteAtencion,
    filas: casos.tripulantes,
    conflicto: "ON CONFLICT (atencion_id, usuario_id) DO UPDATE SET funcion = EXCLUDED.funcion",
  });
  await insertar(cliente, {
    tabla: tablas.controlSignos,
    filas: casos.controlSignos,
    actualizar: [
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
  });
  await insertar(cliente, {
    tabla: tablas.evento,
    filas: casos.eventos,
    transformar: { datos: (valor) => JSON.stringify(valor) },
    ignorarSiExiste: true,
  });
  // D-86: la carga histórica conserva eventos y atenciones cerradas; BEFORE INSERT precede a ON CONFLICT.
  await cliente.query("ALTER TABLE public.hito_atencion DISABLE TRIGGER hito_atencion_registrar");
  try {
    await insertar(cliente, {
      tabla: tablas.hitoAtencion,
      filas: casos.hitos,
      ignorarSiExiste: true,
    });
  } finally {
    await cliente.query("ALTER TABLE public.hito_atencion ENABLE TRIGGER hito_atencion_registrar");
  }
  await insertar(cliente, {
    tabla: tablas.incidente,
    filas: casos.incidentes,
    actualizar: ["atencion_id", "tipo_incidente_id", "ocurrido_en", "descripcion", "impide_continuar"],
  });
  await insertar(cliente, {
    tabla: tablas.intentoCama,
    filas: casos.intentos,
    actualizar: ["resultado", "consultado_en"],
  });
  await insertar(cliente, {
    tabla: tablas.entregaPaciente,
    filas: casos.entregas,
    actualizar: [
      "atencion_id",
      "recinto_id",
      "receptor_nombre",
      "receptor_cargo",
      "entregado_en",
      "conforme",
    ],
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
