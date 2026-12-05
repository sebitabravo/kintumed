import { randomInt } from "node:crypto";

export const LARGO_CLAVE_TEMPORAL = 16;

// Sin 0, O, 1, l, I: la clave se lee en pantalla y se dicta o copia a mano.
const MAYUSCULAS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const MINUSCULAS = "abcdefghijkmnopqrstuvwxyz";
const DIGITOS = "23456789";
// Sin comillas, espacios ni caracteres de separación de cabeceras o formularios.
const SIMBOLOS = "!#%&*+?@";
const CLASES = [MAYUSCULAS, MINUSCULAS, DIGITOS, SIMBOLOS] as const;
const TODOS = CLASES.join("");

export type Entropia = (maximo: number) => number;

const elegir = (conjunto: string, entropia: Entropia): string => conjunto[entropia(conjunto.length)]!;

function mezclar(caracteres: string[], entropia: Entropia): string[] {
  for (let i = caracteres.length - 1; i > 0; i -= 1) {
    const j = entropia(i + 1);
    [caracteres[i], caracteres[j]] = [caracteres[j]!, caracteres[i]!];
  }
  return caracteres;
}

// Una muestra de cada clase garantiza la política aunque la BD o el proyecto exijan clases completas.
export function generarClaveTemporal(entropia: Entropia = (maximo) => randomInt(maximo)): string {
  const caracteres = CLASES.map((clase) => elegir(clase, entropia));
  while (caracteres.length < LARGO_CLAVE_TEMPORAL) caracteres.push(elegir(TODOS, entropia));
  return mezclar(caracteres, entropia).join("");
}
