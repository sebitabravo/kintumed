const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;
const CAMPOS_EVENTO = new Set([
  "id",
  "usuarioId",
  "dispositivoId",
  "agregado",
  "agregadoId",
  "tipo",
  "ocurridoEn",
  "datos",
]);

const inválido = () => new Error("fixture inválido: use solo eventos sintéticos y no incluya datos reales.");

/** @param {unknown} valor @param {unknown} ordenCatalogo */
export function validarFixtureSync(valor, ordenCatalogo) {
  if (!esObjeto(valor) || Object.keys(valor).some((clave) => clave !== "eventos")) throw inválido();
  if (!Array.isArray(valor.eventos) || valor.eventos.length < 1 || valor.eventos.length > 50) {
    throw new Error("fixture inválido: entre 1 y 50 eventos por lote.");
  }
  const ordenesHito = validarOrdenCatalogo(ordenCatalogo);

  const ids = new Set();
  const ordenesHitoPorAtencion = new Map();
  let usuarioId;
  for (const evento of valor.eventos) {
    if (!esObjeto(evento) || Object.keys(evento).some((clave) => !CAMPOS_EVENTO.has(clave))) throw inválido();
    if (
      !uuid(evento.id) || !uuid(evento.usuarioId) || !uuid(evento.agregadoId) ||
      (evento.dispositivoId !== undefined && !uuid(evento.dispositivoId)) ||
      evento.agregado !== "atencion" || !esObjeto(evento.datos) ||
      !fechaIso(evento.ocurridoEn)
    ) throw inválido();
    if (ids.has(evento.id)) throw inválido();
    ids.add(evento.id);
    if (usuarioId !== undefined && usuarioId !== evento.usuarioId) {
      throw new Error("fixture inválido: use una sola cuenta por corrida.");
    }
    usuarioId = evento.usuarioId;

    const [, codigoHito] = /^hito_([a-z_]{1,15})$/u.exec(evento.tipo) ?? [];
    const ordenHito = codigoHito && Object.prototype.hasOwnProperty.call(ordenesHito, codigoHito)
      ? ordenesHito[codigoHito]
      : undefined;
    const camposDatos = Object.keys(evento.datos);
    const codigoDeclarado = evento.datos.tipoHito ?? evento.datos.tipo_hito;
    if (
      !Number.isSafeInteger(ordenHito) ||
      ordenHito < 1 ||
      camposDatos.some((clave) => clave !== "tipoHito" && clave !== "tipo_hito") ||
      (codigoDeclarado !== undefined && codigoDeclarado !== codigoHito)
    ) {
      throw new Error("fixture inválido: hito fuera del catálogo o con texto libre.");
    }

    const ordenAnterior = ordenesHitoPorAtencion.get(evento.agregadoId);
    if (ordenAnterior !== undefined && ordenHito <= ordenAnterior) {
      throw new Error("fixture inválido: hitos de una misma atención deben seguir el orden de tipo_hito.");
    }
    ordenesHitoPorAtencion.set(evento.agregadoId, ordenHito);
  }

  return { eventos: valor.eventos, usuarioId };
}

/** @param {unknown} valor @returns {Record<string, number>} */
function validarOrdenCatalogo(valor) {
  if (
    !esObjeto(valor) ||
    Object.keys(valor).length === 0 ||
    Object.entries(valor).some(([codigo, orden]) =>
      !/^[a-z_]{1,15}$/u.test(codigo) || !Number.isSafeInteger(orden) || orden < 1
    )
  ) {
    throw new Error("fixture inválido: orden del catálogo tipo_hito inválido.");
  }
  return valor;
}

/** @param {unknown} valor @returns {valor is Record<string, any>} */
function esObjeto(valor) {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}

/** @param {unknown} valor */
function uuid(valor) {
  return typeof valor === "string" && UUID.test(valor);
}

/** @param {unknown} valor */
function fechaIso(valor) {
  return typeof valor === "string" &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/u.test(valor) &&
    Number.isFinite(Date.parse(valor));
}
