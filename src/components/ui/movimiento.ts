import { animate, stagger } from "motion";

export interface EntradaOptions {
  retardo?: number;
  desplazamiento?: string;
}

type ObjetivoAnimacion = HTMLElement | SVGElement;

const DURACION_ENTRADA = 0.28;
const DURACION_REVELADO = 0.36; // --motion-slow
const RETARDO_REVELADO = 0.12; // --motion-ma + --motion-stagger
const DURACION_MORFO = 140; // --motion-fast en ms: el fundido del texto va fuera de Motion
const DURACION_FUNDIDO = 280; // --motion-base en ms
const PASO_ESCALON = 0.04;
const PAUSA_MA = 0.08;
const TAMANO_GRUPO = 11;
const DISTANCIA_POR_DEFECTO = "8px";
const CURVA = [0.22, 1, 0.36, 1] as const;

let distanciaEnCache: string | null = null;

// Motion no resuelve var() dentro de keyframes de transform: el token se lee ya en px una sola vez.
function distanciaMovimiento(): string {
  if (typeof document === "undefined") return DISTANCIA_POR_DEFECTO;
  if (distanciaEnCache !== null) return distanciaEnCache;
  const valor = getComputedStyle(document.documentElement).getPropertyValue("--motion-distance").trim();
  distanciaEnCache = valor || DISTANCIA_POR_DEFECTO;
  return distanciaEnCache;
}

export function reducirMovimiento(): boolean {
  return typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function entrarElementos(
  elementos: ObjetivoAnimacion[],
  { retardo = 0, desplazamiento = distanciaMovimiento() }: EntradaOptions = {},
) {
  if (elementos.length === 0) return [];

  const reducido = reducirMovimiento();
  const keyframes = reducido
    ? { opacity: [0, 1] }
    : {
        opacity: [0, 1],
        transform: [`translateY(${desplazamiento})`, "translateY(0px)"],
      };
  const controles = [];
  const retardoValido = Number.isFinite(retardo) ? Math.max(retardo, 0) : 0;
  const elementosPorGrupo = Math.min(TAMANO_GRUPO, elementos.length);
  const retardoMaximo = DURACION_ENTRADA - PASO_ESCALON * (elementosPorGrupo - 1);
  // El retardo se acota por bloque: con grupos completos el presupuesto llega a cero y el retardo no
  // retrocede debajo de la pausa ma (un retardo negativo adelantaría la entrada antes del primer gesto).
  const retardoAcotado = Math.max(0, Math.min(retardoValido, retardoMaximo));
  const demoraInicial = PAUSA_MA + retardoAcotado;

  // Los grupos conservan el paso mínimo tras la pausa ma y mantienen el escalonado dentro de la entrada;
  // cada grupo posterior arranca tras otra pausa ma para que el escalonado se lea grupo a grupo.
  let indiceGrupo = 0;
  for (let inicio = 0; inicio < elementos.length; inicio += TAMANO_GRUPO, indiceGrupo += 1) {
    const grupo = elementos.slice(inicio, inicio + TAMANO_GRUPO);
    controles.push(
      animate(grupo, keyframes, {
        duration: DURACION_ENTRADA,
        ease: CURVA,
        delay: stagger(PASO_ESCALON, { startDelay: demoraInicial + PAUSA_MA * indiceGrupo }),
      }),
    );
  }

  return controles;
}

export function llenarPasos(elemento: ObjetivoAnimacion, fraccion: 0 | 1) {
  if (reducirMovimiento()) {
    elemento.style.transform = `scaleX(${fraccion})`;
    return undefined;
  }

  return animate(
    elemento,
    { transform: [`scaleX(${fraccion === 1 ? 0 : fraccion})`, `scaleX(${fraccion})`] },
    { duration: DURACION_ENTRADA, ease: CURVA },
  );
}

/* El revelado CSS (.entrada-js [data-revelar]) cubre el marcado estático; esta utilidad repite el gesto para nodos
   de islas o inyectados después de la carga. Con movimiento reducido el título se muestra estático (D-112). */
export function revelarTitulo(elemento: ObjetivoAnimacion) {
  if (reducirMovimiento()) {
    return animate(elemento, { opacity: [1, 1] }, { duration: 0, ease: CURVA });
  }

  return animate(
    elemento,
    { transform: ["translateY(110%)", "translateY(0)"] },
    { duration: DURACION_REVELADO, delay: RETARDO_REVELADO, ease: CURVA },
  );
}

/* Morfo de la etiqueta de estado: el fondo y el borde los cambia el CSS; aquí se funde el texto con
   data-morfo-cambia y se escribe el nuevo tras la trama. Devuelve la limpieza del temporizador.
   El texto vive en [data-morfo-texto]; sin ese nodo se funde sobre la propia etiqueta. */
export function morfoEtiqueta(etiqueta: HTMLElement, texto: string): () => void {
  const nodoTexto = etiqueta.querySelector<HTMLElement>("[data-morfo-texto]") ?? etiqueta;

  if (reducirMovimiento()) {
    nodoTexto.textContent = texto;
    return () => undefined;
  }

  etiqueta.setAttribute("data-morfo-cambia", "true");
  const temporizador = setTimeout(() => {
    nodoTexto.textContent = texto;
    etiqueta.removeAttribute("data-morfo-cambia");
  }, DURACION_MORFO);

  return () => {
    clearTimeout(temporizador);
    etiqueta.removeAttribute("data-morfo-cambia");
  };
}

/* Fundido al filtrar listas: apaga [data-fundido] con data-filtrando, reconstruye tras la trama base y
   vuelve a mostrar. Devuelve la limpieza: corta el temporizador y deja la lista visible sin reconstruir. */
export function fundidoFiltro(lista: HTMLElement, reconstruir: () => void): () => void {
  if (reducirMovimiento()) {
    reconstruir();
    return () => undefined;
  }

  lista.setAttribute("data-filtrando", "true");
  const temporizador = setTimeout(() => {
    reconstruir();
    lista.setAttribute("data-filtrando", "false");
  }, DURACION_FUNDIDO);

  return () => {
    clearTimeout(temporizador);
    lista.setAttribute("data-filtrando", "false");
  };
}
