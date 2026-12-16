import { useEffect, useRef, useState } from "preact/hooks";
import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import type { UserRole } from "@/db/enums";
import {
  ETIQUETA_ESTADO_SOLICITUD,
  ETIQUETA_PROPIETARIO,
  ESTADOS_TERMINALES,
  GRUPO_ESTADO,
  INTERVALO_RESPALDO_MS,
  proximaAccionBandeja,
  propietarioActual,
  resumenCambios,
  suspensionPendienteVisible,
  textoSuspensionesPendientes,
  tiempoTranscurrido,
  type FilaBandeja,
  type GrupoEstado,
  type SuspensionPendiente,
} from "@/lib/solicitud/bandeja-vista";
import { puedeVerHistorial } from "@/lib/solicitud/historial";
import { ANILLO_FOCO, BOTON_SECUNDARIO, CIFRAS_TABULARES, ENLACE, FILA_TABLA, TARJETA } from "@/components/ui/clases";
import LimiteErrorIsla from "@/components/ui/LimiteErrorIsla";
import { emitirToast } from "@/components/ui/toast";
import {
  esLecturaObsoleta,
  formatearFrescura,
  guardarPreferenciaSonido,
  leerPreferenciaSonido,
  reproducirAvisoSonoro,
} from "@/lib/consola/aviso-sonoro";

interface Props {
  filas: FilaBandeja[];
  total: number;
  pagina: number;
  paginas: number;
  consulta: string;
  rol: UserRole;
  suspensiones?: SuspensionPendiente[];
}

type EstadoVivo = "conectando" | "activo" | "inactivo";

export function mensajeEstadoVivo(estado: EstadoVivo): string {
  if (estado === "activo") return "Actualización en vivo activa.";
  if (estado === "conectando") return "Conectando actualización en vivo.";
  const frecuencia = INTERVALO_RESPALDO_MS / 1000;
  return `Actualización en vivo no disponible. La bandeja se actualiza cada ${frecuencia} segundos.`;
}

type RespuestaBandeja = {
  filas: FilaBandeja[];
  total: number;
  pagina: number;
  paginas: number;
  suspensiones: SuspensionPendiente[];
};

// Píldora del grupo (DESIGN.md, Estados operativos): fondo tenue + borde del acento del grupo; el
// texto va en ink. Mismo contrato que EtiquetaEstado.astro para no divergir entre isla y página.
const CLASE_GRUPO: Record<GrupoEstado, string> = {
  pendiente: "border-pending-accent bg-pending-background",
  activo: "border-active-accent bg-active-background",
  finalizado: "border-finished-accent bg-finished-background",
  alerta: "border-alert-accent bg-alert-background",
};

const FORMATO_FECHA = new Intl.DateTimeFormat("es-CL", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Santiago",
});

// La columna «Recibida» parte la marca de tiempo en dos líneas legibles (fecha
// arriba, hora abajo) del mismo <time>; se formatean por separado para no adivinar el separador.
const FORMATO_FECHA_CORTA = new Intl.DateTimeFormat("es-CL", {
  dateStyle: "short",
  timeZone: "America/Santiago",
});

const FORMATO_HORA_CORTA = new Intl.DateTimeFormat("es-CL", {
  timeStyle: "short",
  timeZone: "America/Santiago",
});

const FORMATO_HORA = new Intl.DateTimeFormat("es-CL", {
  timeStyle: "medium",
  timeZone: "America/Santiago",
});

const fechaHora = (valor: string): string => {
  const fecha = new Date(valor);
  if (Number.isNaN(fecha.getTime())) return "Fecha no disponible";
  return FORMATO_FECHA.format(fecha);
};

const fechaHoraPartes = (valor: string): { fecha: string; hora: string | null } => {
  const fecha = new Date(valor);
  if (Number.isNaN(fecha.getTime())) return { fecha: "Fecha no disponible", hora: null };
  return { fecha: FORMATO_FECHA_CORTA.format(fecha), hora: FORMATO_HORA_CORTA.format(fecha) };
};

const esEstadoTerminal = (estado: FilaBandeja["estado"]): boolean =>
  ESTADOS_TERMINALES.some((terminal) => terminal === estado);

const enlaceHistorial = (fila: FilaBandeja): string =>
  `/consola/historial/${encodeURIComponent(fila.id)}`;

const enlaceDetalle = (fila: FilaBandeja, rol: UserRole): string | null => {
  if (rol === "operadora") return `/consola/solicitudes/${encodeURIComponent(fila.id)}`;
  if (rol === "gestor_cama" && fila.estado === "en_gestion_cama") {
    return `/consola/cama/${encodeURIComponent(fila.id)}`;
  }
  if (puedeVerHistorial(rol)) return enlaceHistorial(fila);
  return null;
};

const enlacePagina = (numero: number, consulta: string): string => {
  const parametros = new URLSearchParams(consulta);
  if (numero > 1) parametros.set("pagina", String(numero));
  else parametros.delete("pagina");
  const query = parametros.toString();
  return query ? `/consola/solicitudes?${query}` : "/consola/solicitudes";
};

const EtiquetaEstado = ({ estado }: { estado: FilaBandeja["estado"] }) => (
  <span
    class={`inline-flex min-h-7 max-w-full items-center rounded-pill border px-3 py-1
      text-label font-semibold text-ink ${CLASE_GRUPO[GRUPO_ESTADO[estado]]}`}
  >
    {ETIQUETA_ESTADO_SOLICITUD[estado]}
  </span>
);

const EnlaceDetalle = ({
  fila,
  rol,
  apilado = false,
  estirarTarjeta = false,
}: {
  fila: FilaBandeja;
  rol: UserRole;
  apilado?: boolean;
  estirarTarjeta?: boolean;
}) => {
  const enlace = enlaceDetalle(fila, rol);
  const historial = puedeVerHistorial(rol) ? enlaceHistorial(fila) : null;
  const etiqueta = enlace === historial ? "Ver historial" : "Ver detalle";
  return (
    // En la tabla ancha las acciones se apilan dentro de la última columna y conservan su área táctil.
    <div
      class={apilado
        ? "flex flex-nowrap gap-2 min-[1408px]:flex-col min-[1408px]:items-start"
        : "flex flex-nowrap gap-2"}
    >
      {enlace ? (
        <a
          href={enlace}
          aria-label={`${etiqueta} de la solicitud ${fila.folio}`}
          class={`${ENLACE} whitespace-nowrap font-semibold${estirarTarjeta ? " after:absolute after:inset-0" : ""}`}
        >
          {etiqueta}
        </a>
      ) : (
        <span class="text-body">Solo lectura</span>
      )}
      {historial && enlace !== historial ? (
        <a
          href={historial}
          aria-label={`Ver historial de la solicitud ${fila.folio}`}
          class={`${ENLACE} whitespace-nowrap font-semibold${estirarTarjeta ? " relative z-10" : ""}`}
        >
          Ver historial
        </a>
      ) : null}
    </div>
  );
};

// Aviso de la operadora (CU-19, flujo alterno). Tono alerta de Aviso.astro (DESIGN.md, Estados operativos).
const AvisoSuspensiones = ({ suspensiones }: { suspensiones: SuspensionPendiente[] }) => (
  <section
    role="alert"
    aria-labelledby="aviso-suspensiones-titulo"
    class="space-y-2 rounded-surface border border-pending-accent bg-pending-background p-4 text-base text-ink"
  >
    <h2 id="aviso-suspensiones-titulo" class="text-heading-small font-semibold text-ink">
      {textoSuspensionesPendientes(suspensiones.length)}
    </h2>
    <ul class="list-disc space-y-1 pl-5">
      {suspensiones.map((pendiente) => (
        <li key={pendiente.id}>
          <a
            href={`/consola/solicitudes/${encodeURIComponent(pendiente.id)}#suspender`}
            class={`inline-flex min-h-11 items-center rounded-control font-semibold underline underline-offset-4 ${ANILLO_FOCO}`}
          >
            Folio N.º {pendiente.folio}
          </a>
        </li>
      ))}
    </ul>
  </section>
);

const COLOR_PUNTO_VIVO: Record<EstadoVivo, string> = {
  activo: "bg-finished-accent",
  conectando: "bg-pending-accent",
  inactivo: "bg-alert-accent",
};

export default function BandejaSolicitudes(props: Props) {
  return (
    <LimiteErrorIsla nombreSeccion="la bandeja de solicitudes">
      <BandejaSolicitudesInterna {...props} />
    </LimiteErrorIsla>
  );
}

function BandejaSolicitudesInterna({
  filas: filasIniciales,
  total: totalInicial,
  pagina: paginaInicial,
  paginas: paginasIniciales,
  consulta,
  rol,
  suspensiones: suspensionesIniciales = [],
}: Props) {
  const [filas, setFilas] = useState(filasIniciales);
  const [total, setTotal] = useState(totalInicial);
  const [pagina, setPagina] = useState(paginaInicial);
  const [paginas, setPaginas] = useState(paginasIniciales);
  const [suspensiones, setSuspensiones] = useState(suspensionesIniciales);
  const [estadoVivo, setEstadoVivo] = useState<EstadoVivo>("conectando");
  const [anuncioCambios, setAnuncioCambios] = useState("");
  const [actualizadoEn, setActualizadoEn] = useState<Date | null>(null);
  const [actualizando, setActualizando] = useState(false);
  const [sonidoActivo, setSonidoActivo] = useState(false);
  const [relojMs, setRelojMs] = useState(() => Date.now());
  const [errorActualizacion, setErrorActualizacion] = useState<string | null>(null);
  const filasActuales = useRef(filasIniciales);
  const suspensionesPrevias = useRef(suspensionesIniciales.length);
  const sonidoActivoRef = useRef(false);
  const recargarRef = useRef<(() => Promise<void>) | null>(null);
  const consultaRef = useRef(consulta);
  consultaRef.current = consulta;
  const paginaRef = useRef(pagina);
  paginaRef.current = pagina;
  const secuencia = useRef(0);
  const enVuelo = useRef<AbortController | null>(null);

  useEffect(() => {
    const preferencia = leerPreferenciaSonido();
    sonidoActivoRef.current = preferencia;
    setSonidoActivo(preferencia);
    const reloj = setInterval(() => setRelojMs(Date.now()), 60_000);
    return () => clearInterval(reloj);
  }, []);

  useEffect(() => {
    let cancelado = false;
    let cliente: SupabaseClient | null = null;
    let canal: RealtimeChannel | null = null;
    let temporizadorToken: ReturnType<typeof setTimeout> | null = null;
    let temporizadorRespaldo: ReturnType<typeof setInterval> | null = null;
    let temporizadorRecarga: ReturnType<typeof setTimeout> | null = null;
    let temporizadorAnuncio: ReturnType<typeof setTimeout> | null = null;

    const recargar = async (): Promise<void> => {
      const actual = ++secuencia.current;
      enVuelo.current?.abort();
      const controlador = new AbortController();
      enVuelo.current = controlador;
      setActualizando(true);
      try {
        const parametros = new URLSearchParams(consultaRef.current);
        parametros.set("pagina", String(paginaRef.current));
        let respuesta: Response | null = null;
        for (let intento = 0; intento < 2; intento += 1) {
          try {
            const intentoRespuesta = await fetch(`/api/bandeja?${parametros.toString()}`, {
              credentials: "same-origin",
              cache: "no-store",
              signal: controlador.signal,
            });
            if (intentoRespuesta.ok || intentoRespuesta.status < 500 || intento === 1) {
              respuesta = intentoRespuesta;
              break;
            }
          } catch (error) {
            if (controlador.signal.aborted || intento === 1) throw error;
          }
        }
        if (!respuesta || !respuesta.ok) throw new Error("respuesta_no_ok");
        const cuerpo = (await respuesta.json()) as RespuestaBandeja;
        if (actual !== secuencia.current) return;
        const cambios = resumenCambios(filasActuales.current, cuerpo.filas);
        const nuevasSuspensiones = cuerpo.suspensiones.length > suspensionesPrevias.current;
        filasActuales.current = cuerpo.filas;
        suspensionesPrevias.current = cuerpo.suspensiones.length;
        if (sonidoActivoRef.current) {
          if (nuevasSuspensiones) reproducirAvisoSonoro("urgente");
          else if (cambios > 0) reproducirAvisoSonoro("cambio");
        }
        if (temporizadorAnuncio) clearTimeout(temporizadorAnuncio);
        if (cambios > 0) {
          const textoCambios = cambios === 1
            ? "1 solicitud nueva o cambiada"
            : `${cambios} solicitudes nuevas o cambiadas`;
          temporizadorAnuncio = setTimeout(() => {
            setAnuncioCambios(textoCambios);
            emitirToast(textoCambios, nuevasSuspensiones ? "alerta" : "info");
          }, 250);
        } else {
          setAnuncioCambios("");
        }
        setFilas(cuerpo.filas);
        setSuspensiones(cuerpo.suspensiones);
        setTotal(cuerpo.total);
        setPagina(cuerpo.pagina);
        setPaginas(cuerpo.paginas);
        const instante = new Date();
        setActualizadoEn(instante);
        setRelojMs(instante.getTime());
        setErrorActualizacion(null);
      } catch {
        if (controlador.signal.aborted) return;
        setErrorActualizacion(
          "No se pudo actualizar la bandeja. Se muestra la última información disponible.",
        );
      } finally {
        if (enVuelo.current === controlador) {
          enVuelo.current = null;
          setActualizando(false);
        }
      }
    };
    recargarRef.current = recargar;

    const programarRecarga = (): void => {
      if (temporizadorRecarga) clearTimeout(temporizadorRecarga);
      temporizadorRecarga = setTimeout(() => {
        void recargar();
      }, 250);
    };

    const renovarToken = async (): Promise<{ token: string; expiraEn: number } | null> => {
      try {
        const respuesta = await fetch("/api/auth/token", {
          credentials: "same-origin",
          cache: "no-store",
        });
        if (!respuesta.ok) return null;
        const cuerpo = (await respuesta.json()) as { accessToken?: unknown; expiresAt?: unknown };
        if (typeof cuerpo.accessToken !== "string" || typeof cuerpo.expiresAt !== "number") {
          return null;
        }
        return { token: cuerpo.accessToken, expiraEn: cuerpo.expiresAt * 1000 };
      } catch {
        return null;
      }
    };

    const programarRenovacion = (expiraEn: number): void => {
      if (temporizadorToken) clearTimeout(temporizadorToken);
      const espera = Math.max(0, expiraEn - Date.now() - 60_000);
      temporizadorToken = setTimeout(async () => {
        const renovado = await renovarToken();
        if (cancelado) return;
        if (!renovado || !cliente) {
          setEstadoVivo("inactivo");
          return;
        }
        await cliente.realtime.setAuth(renovado.token);
        programarRenovacion(renovado.expiraEn);
      }, espera);
    };

    const conectar = async (): Promise<void> => {
      const inicial = await renovarToken();
      if (cancelado) return;
      if (!inicial) {
        setEstadoVivo("inactivo");
        return;
      }
      const { crearClienteRealtime } = await import("@/lib/supabase/client");
      if (cancelado) return;
      cliente = crearClienteRealtime();
      await cliente.realtime.setAuth(inicial.token);
      if (cancelado) return;
      programarRenovacion(inicial.expiraEn);
      canal = cliente
        .channel(`bandeja-${rol}`)
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "solicitud_traslado" },
          programarRecarga,
        )
        .on(
          "postgres_changes",
          { event: "UPDATE", schema: "public", table: "solicitud_traslado" },
          programarRecarga,
        )
        .on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "evento",
            filter: "agregado=eq.solicitud_traslado",
          },
          programarRecarga,
        )
        .subscribe((estado) => {
          if (cancelado) return;
          if (estado === "SUBSCRIBED") setEstadoVivo("activo");
          else if (estado === "CHANNEL_ERROR" || estado === "TIMED_OUT" || estado === "CLOSED") {
            setEstadoVivo("inactivo");
          }
        });
    };

    void conectar().catch(() => {
      if (!cancelado) setEstadoVivo("inactivo");
    });

    temporizadorRespaldo = setInterval(() => {
      if (document.visibilityState === "visible") void recargar();
    }, INTERVALO_RESPALDO_MS);

    const alVolver = (): void => {
      if (document.visibilityState === "visible") void recargar();
    };
    document.addEventListener("visibilitychange", alVolver);

    return () => {
      cancelado = true;
      if (temporizadorToken) clearTimeout(temporizadorToken);
      if (temporizadorRespaldo) clearInterval(temporizadorRespaldo);
      if (temporizadorRecarga) clearTimeout(temporizadorRecarga);
      if (temporizadorAnuncio) clearTimeout(temporizadorAnuncio);
      document.removeEventListener("visibilitychange", alVolver);
      enVuelo.current?.abort();
      if (cliente && canal) void cliente.removeChannel(canal);
    };
  }, [rol]);

  const alternarSonido = () => {
    const siguiente = !sonidoActivo;
    sonidoActivoRef.current = siguiente;
    setSonidoActivo(siguiente);
    guardarPreferenciaSonido(siguiente);
    if (siguiente) reproducirAvisoSonoro("cambio");
  };

  const estadoVivoTexto = mensajeEstadoVivo(estadoVivo);

  const sinFilas = filas.length === 0;
  const ahora = new Date(relojMs);
  const lecturaObsoleta = esLecturaObsoleta(actualizadoEn ? actualizadoEn.getTime() : null, relojMs);

  return (
    <section id="bandeja-solicitudes" class="space-y-4" aria-labelledby="bandeja-titulo-lista">
      {suspensiones.length > 0 ? <AvisoSuspensiones suspensiones={suspensiones} /> : null}
      <div class="flex flex-wrap items-center justify-between gap-3">
        <h2 id="bandeja-titulo-lista" class="text-heading-medium font-semibold text-ink">
          Solicitudes
        </h2>
        <div class="flex flex-wrap items-center gap-2">
          <p data-testid="bandeja-estado-vivo" role="status" class="inline-flex items-center gap-2 text-base text-body">
            <span aria-hidden="true" class={`size-2.5 shrink-0 rounded-full ${COLOR_PUNTO_VIVO[estadoVivo]}`} />
            {estadoVivoTexto}
          </p>
          <button
            type="button"
            disabled={actualizando}
            aria-busy={actualizando || undefined}
            onClick={() => void recargarRef.current?.()}
            class={BOTON_SECUNDARIO}
          >
            {actualizando ? "Actualizando…" : "Actualizar"}
          </button>
          <button
            type="button"
            aria-pressed={sonidoActivo}
            onClick={alternarSonido}
            class={BOTON_SECUNDARIO}
          >
            {sonidoActivo ? "Sonido activo" : "Avisos sonoros"}
          </button>
        </div>
      </div>
      <p data-testid="bandeja-resumen-cambios" role="status" aria-live="polite" class="sr-only">
        {anuncioCambios}
      </p>
      {actualizadoEn ? (
        <p data-testid="bandeja-actualizado" class="flex flex-wrap items-center gap-2 text-caption text-body">
          <span>
            Actualizado: {FORMATO_HORA.format(actualizadoEn)} ({formatearFrescura(actualizadoEn.getTime(), relojMs)})
          </span>
          {lecturaObsoleta ? (
            <span class="inline-flex rounded-pill border border-pending-accent bg-pending-background px-2.5 py-0.5 text-caption font-medium text-ink">
              Lectura con más de 2 min; use Actualizar
            </span>
          ) : null}
        </p>
      ) : null}
      {errorActualizacion ? (
        <div
          role="alert"
          class="flex flex-wrap items-center justify-between gap-3 rounded-control border border-alert-accent bg-alert-background p-4 text-base text-ink"
        >
          <p>{errorActualizacion}</p>
          <button type="button" onClick={() => void recargarRef.current?.()} class={BOTON_SECUNDARIO}>
            Reintentar
          </button>
        </div>
      ) : null}
      {sinFilas ? (
        <p class="rounded-control border border-input-border bg-surface-soft p-4 text-base text-ink">
          {pagina > 1
            ? "No hay solicitudes en esta página."
            : "No hay solicitudes con estos filtros. " +
              "Revise los filtros o límpielos para ver todas las solicitudes de su rol."}{" "}
          {pagina > 1 ? (
            <a
              href={enlacePagina(1, consulta)}
              class={`inline-flex min-h-11 items-center rounded-control font-semibold text-ink underline
                underline-offset-4 ${ANILLO_FOCO}`}
            >
              Volver a la primera página
            </a>
          ) : null}
        </p>
      ) : (
        <>
          <div class={`hidden overflow-hidden xl:block ${TARJETA}`}>
            {/* Layout fijo (maqueta Hanami: tabla al 100 % del contenedor). Mínimos de una línea
              medidos con la fuente real del producto (sonda offline, Source Sans 3 Variable):
              clave 230, fecha 72, píldora de estado ≈ 101, propietario 116, «Cierre por la
              tripulación» 163 y solicitud 80 px. A 1280 px medidos en el DOM real «Suspendida» y
              «Operadora» no pueden partirse por palabra. El contenedor mide 944 px a 1280 (barra
              256) y queda fijo en 1072 px desde 1408. KIN-032 exige objetivo táctil 44×44 en «Ver
              detalle» e «Historial»: debajo de 1408 comparten línea (celda ≈ 175 px: 73 + 8 + 82
              + paddings, KIN-032) y Tiempo vuelve a dos líneas; desde 1408 se apilan como antes
              (dos renglones en la fila de 48 px) y Tiempo, Estado, Propietario y Próxima acción
              vuelven a una línea. Traslado conserva el mínimo de la clave nowrap en ambos rangos.
              Los porcentajes no llegan al 100 % (suman 86,2 % en el rango base y 98,1 % desde
              1408): en table-fixed el sobrante se reparte proporcionalmente entre las col con
              width fijado, así que ninguna columna baja de su mínimo. Medido en el DOM real: cada
              col recibe ×1,16 a 1280 px (contenedor de 944 px) y ×1,019 desde 1408 (1072 px), y la
              tabla no se desborda (scrollWidth == clientWidth en ambos anchos). */}
            <table class="w-full table-fixed border-collapse text-left text-base">
              <caption class="sr-only">
                Solicitudes de traslado, ordenadas por fecha de recepción, más antiguas primero
              </caption>
              <colgroup>
                <col class="w-[7.4%]" />
                <col class="w-[21.3%] min-[1408px]:w-[21.5%]" />
                <col class="w-[6.7%] min-[1408px]:w-[7%]" />
                <col class="w-[8.3%] min-[1408px]:w-[10.7%]" />
                <col class="w-[9.3%] min-[1408px]:w-[14.9%]" />
                <col class="w-[8.1%] min-[1408px]:w-[11%]" />
                <col class="w-[8.8%] min-[1408px]:w-[15.4%]" />
                <col class="w-[16.3%] min-[1408px]:w-[9%]" />
              </colgroup>
              <thead>
                <tr class="border-b border-hairline bg-surface-soft text-label text-body">
                  {[
                    "Solicitud",
                    "Traslado",
                    "Recibida",
                    "Tiempo transcurrido",
                    "Estado",
                    "Propietario",
                    "Próxima acción",
                    "Detalle",
                  ].map((titulo, indice) => (
                    <th
                      scope="col"
                      aria-sort={indice === 2 ? "ascending" : undefined}
                      class="h-12 border-r border-hairline px-1 font-semibold first:pl-2 last:border-r-0
                        last:pr-2"
                    >
                      {titulo}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody class="divide-y divide-hairline">
                {/* Escalonado de entrada (DESIGN.md, Movimiento): el índice por fila alimenta el retardo
                  escalonado de global.css, saturado en la fila 6 (retardo máximo ≈ 200 ms); solo
                  transform y opacity, y sin animación bajo prefers-reduced-motion. */}
                {filas.map((fila, indice) => {
                  const propietario = propietarioActual(fila.estado);
                  const accion = proximaAccionBandeja(
                    fila.estado,
                    fila.claveRequiereCama,
                    suspensionPendienteVisible(fila, rol),
                  );
                  const terminal = esEstadoTerminal(fila.estado);
                  const recibida = fechaHoraPartes(fila.recibidaEn);
                  return (
                    <tr
                      key={fila.id}
                      data-testid={`bandeja-fila-${fila.id}`}
                      style={{ "--fila-indice": String(Math.min(indice, 5)) }}
                      class={`${FILA_TABLA} fila-escalonada transition-colors hover:bg-brand-soft`}
                    >
                      <td
                        class="whitespace-nowrap border-r border-hairline px-1 font-semibold text-ink
                          first:pl-2 last:border-r-0"
                      >
                        <span class={`block ${CIFRAS_TABULARES}`}>{fila.folio}</span>
                        <span class="block text-body">{fila.pacienteCodigo}</span>
                      </td>
                      <td class="border-r border-hairline px-1 last:border-r-0">
                        <div class="min-w-0 max-w-xs">
                          <span class="block whitespace-nowrap text-ink" title={fila.clave}>
                            {fila.clave}
                          </span>
                          <span class="block break-words text-caption text-muted" title={fila.destino}>
                            {fila.destino}
                          </span>
                        </div>
                      </td>
                      <td class="border-r border-hairline px-1 last:border-r-0">
                        <time datetime={fila.recibidaEn} class={`block ${CIFRAS_TABULARES}`}>
                          <span class="block whitespace-nowrap text-ink">{recibida.fecha}</span>
                          {recibida.hora ? (
                            <span class="block whitespace-nowrap text-caption text-muted">
                              {recibida.hora}
                            </span>
                          ) : null}
                        </time>
                      </td>
                      <td
                        class={`min-w-0 border-r border-hairline px-1 text-ink last:border-r-0
                          ${CIFRAS_TABULARES}`}
                      >
                        {tiempoTranscurrido(fila.recibidaEn, ahora)}
                      </td>
                      <td class="border-r border-hairline px-1 last:border-r-0">
                        <EtiquetaEstado estado={fila.estado} />
                      </td>
                      <td class="min-w-0 border-r border-hairline px-1 text-ink last:border-r-0">
                        {propietario
                          ? ETIQUETA_PROPIETARIO[propietario]
                          : terminal
                            ? "No aplica"
                            : "Sin propietario"}
                      </td>
                      <td class="min-w-0 border-r border-hairline px-1 text-ink last:border-r-0">
                        {accion?.etiqueta ?? (terminal ? "Sin acción pendiente" : "Sin próxima acción")}
                      </td>
                      <td class="px-1 last:border-r-0 last:pr-2">
                        <EnlaceDetalle fila={fila} rol={rol} apilado />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <ul class="grid gap-3 md:grid-cols-2 xl:hidden">
            {filas.map((fila) => {
              const propietario = propietarioActual(fila.estado);
              const accion = proximaAccionBandeja(
                fila.estado,
                fila.claveRequiereCama,
                suspensionPendienteVisible(fila, rol),
              );
              const terminal = esEstadoTerminal(fila.estado);
              return (
                <li
                  key={fila.id}
                  data-testid={`bandeja-fila-${fila.id}`}
                  class="relative rounded-surface border border-hairline bg-canvas p-4 sombra-suave transition-colors
                      hover:border-brand has-[a:focus-visible]:border-brand"
                >
                  <div class="flex flex-wrap items-center justify-between gap-2">
                    <p class="text-base font-semibold tabular-nums text-ink">
                      Solicitud {fila.folio}
                    </p>
                    <EtiquetaEstado estado={fila.estado} />
                  </div>
                  <dl class="mt-3 divide-y divide-hairline text-base">
                    <div class="grid grid-cols-12 items-start gap-x-3 py-2 first:pt-0">
                      <dt class="col-span-5 font-medium text-muted">Paciente</dt>
                      <dd class="col-span-7 min-w-0 break-words text-ink">{fila.pacienteCodigo}</dd>
                    </div>
                    <div class="grid grid-cols-12 items-start gap-x-3 py-2">
                      <dt class="col-span-5 font-medium text-muted">Traslado</dt>
                      <dd class="col-span-7 min-w-0 break-words text-ink">
                        <div class="max-w-xs">
                          <span class="block break-words text-ink">{fila.clave}</span>
                          <span class="block break-words text-caption text-muted">{fila.destino}</span>
                        </div>
                      </dd>
                    </div>
                    <div class="grid grid-cols-12 items-start gap-x-3 py-2">
                      <dt class="col-span-5 font-medium text-muted">Recibida</dt>
                      <dd class="col-span-7 min-w-0 tabular-nums text-ink">{fechaHora(fila.recibidaEn)}</dd>
                    </div>
                    <div class="grid grid-cols-12 items-start gap-x-3 py-2">
                      <dt class="col-span-5 font-medium text-muted">Tiempo transcurrido</dt>
                      <dd class="col-span-7 min-w-0 tabular-nums text-ink">
                        {tiempoTranscurrido(fila.recibidaEn, ahora)}
                      </dd>
                    </div>
                    <div class="grid grid-cols-12 items-start gap-x-3 py-2">
                      <dt class="col-span-5 font-medium text-muted">Propietario</dt>
                      <dd class="col-span-7 min-w-0 text-ink">
                        {propietario
                          ? ETIQUETA_PROPIETARIO[propietario]
                          : terminal
                            ? "No aplica"
                            : "Sin propietario"}
                      </dd>
                    </div>
                    <div class="grid grid-cols-12 items-start gap-x-3 py-2 last:pb-0">
                      <dt class="col-span-5 font-medium text-muted">Próxima acción</dt>
                      <dd class="col-span-7 min-w-0 text-ink">
                        {accion?.etiqueta ?? (terminal ? "Sin acción pendiente" : "Sin próxima acción")}
                      </dd>
                    </div>
                  </dl>
                  <div class="mt-2 border-t border-hairline pt-2">
                    <EnlaceDetalle fila={fila} rol={rol} estirarTarjeta />
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {total > 0 && pagina <= paginas ? (
        <nav
          aria-label="Paginación de la bandeja"
          class="flex flex-wrap items-center justify-between gap-3"
        >
          <p class="text-caption text-body">
            Página {pagina} de {paginas} · {total} {total === 1 ? "solicitud" : "solicitudes"}
          </p>
          <div class="flex gap-2">
            {pagina > 1 ? (
              <a
                href={enlacePagina(pagina - 1, consulta)}
                class="inline-flex min-h-11 items-center rounded-control border border-input-border px-4
                  text-base text-ink focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
              >
                Anterior
              </a>
            ) : (
              <span
                aria-disabled="true"
                class="inline-flex min-h-11 items-center rounded-control border border-input-border px-4
                  text-base text-body"
              >
                Anterior
              </span>
            )}
            {pagina < paginas ? (
              <a
                href={enlacePagina(pagina + 1, consulta)}
                class="inline-flex min-h-11 items-center rounded-control border border-input-border px-4
                  text-base text-ink focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
              >
                Siguiente
              </a>
            ) : (
              <span
                aria-disabled="true"
                class="inline-flex min-h-11 items-center rounded-control border border-input-border px-4
                  text-base text-body"
              >
                Siguiente
              </span>
            )}
          </div>
        </nav>
      ) : null}
    </section>
  );
}
