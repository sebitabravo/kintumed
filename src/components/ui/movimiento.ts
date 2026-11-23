import { animate, stagger } from "motion";

export interface EntradaOptions {
  retardo?: number;
  desplazamiento?: string;
}

type ObjetivoAnimacion = HTMLElement | SVGElement;

const DURACION_ENTRADA = 0.28;
const PASO_ESCALON = 0.04;
const PAUSA_MA = 0.08;
const TAMANO_GRUPO = 11;
const DISTANCIA_POR_DEFECTO = "8px";

// Motion no resuelve var() dentro de keyframes de transform: el token se lee ya en px.
function distanciaMovimiento(): string {
  if (typeof document === "undefined") return DISTANCIA_POR_DEFECTO;
  const valor = getComputedStyle(document.documentElement).getPropertyValue("--motion-distance").trim();
  return valor || DISTANCIA_POR_DEFECTO;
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
  const demoraInicial = PAUSA_MA + Math.min(retardoValido, retardoMaximo);

  // Los grupos conservan el paso mínimo tras la pausa ma y mantienen el escalonado dentro de la entrada.
  for (let inicio = 0; inicio < elementos.length; inicio += TAMANO_GRUPO) {
    const grupo = elementos.slice(inicio, inicio + TAMANO_GRUPO);
    controles.push(
      animate(grupo, keyframes, {
        duration: DURACION_ENTRADA,
        ease: [0.22, 1, 0.36, 1],
        delay: stagger(PASO_ESCALON, { startDelay: demoraInicial }),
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
    { duration: DURACION_ENTRADA, ease: [0.22, 1, 0.36, 1] },
  );
}
