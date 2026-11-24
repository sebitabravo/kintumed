// Calcula WCAG 2.x para cada par de la paleta Hanami leyendo los valores reales de hanami.css.
// Texto contra fondo: 4,5:1 (7:1 para texto blanco sobre el primario). Bordes, foco y controles: 3:1.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const css = readFileSync(fileURLToPath(new URL("./hanami.css", import.meta.url)), "utf8");
const raiz = css.slice(css.indexOf(":root {"), css.indexOf("}", css.indexOf(":root {")));
const color = {};
for (const [, nombre, valor] of raiz.matchAll(/--color-([a-z-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) color[nombre] = valor.toLowerCase();

const luminancia = (hex) => {
  const [r, g, b] = [1, 3, 5]
    .map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const razon = (a, b) => {
  const [claro, oscuro] = [luminancia(a), luminancia(b)].sort((x, y) => y - x);
  return (claro + 0.05) / (oscuro + 0.05);
};

const fondosClaros = ["washi", "canvas", "surface-soft", "brand-soft"];
const pastel = ["pending-background", "active-background", "finished-background", "alert-background", "fuji-background"];
const estados = [
  ["pending", "pending-background", "pending-accent"],
  ["active", "active-background", "active-accent"],
  ["finished", "finished-background", "finished-accent"],
  ["alert", "alert-background", "alert-accent"],
  ["fuji", "fuji-background", "fuji-accent"],
];
const pares = [];
const texto = (nombre, fg, bg, minimo = 4.5) => pares.push({ tipo: "texto", nombre, fg, bg, minimo });
const borde = (nombre, fg, bg) => pares.push({ tipo: "borde", nombre, fg, bg, minimo: 3 });

for (const bg of [...fondosClaros, ...pastel]) for (const fg of ["ink", "body"]) texto(fg + " sobre " + bg, fg, bg);
for (const bg of fondosClaros) texto("muted sobre " + bg, "muted", bg);
texto("on-primary sobre primary (7:1)", "on-primary", "primary", 7);
texto("on-primary sobre primary-strong (7:1)", "on-primary", "primary-strong", 7);
for (const bg of fondosClaros) texto("brand sobre " + bg, "brand", bg);
texto("brand-strong sobre brand-soft", "brand-strong", "brand-soft");
for (const fg of ["navy-text", "navy-muted", "on-primary"]) texto(fg + " sobre navy", fg, "navy");

for (const bg of ["canvas", "washi", "surface-soft"]) borde("input-border contra " + bg, "input-border", bg);
for (const [, fondo, acento] of estados) {
  borde(acento + " contra " + fondo, acento, fondo);
  borde(acento + " contra canvas", acento, "canvas");
}
for (const bg of [...fondosClaros, ...pastel]) borde("focus contra " + bg, "focus", bg);
borde("primary contra canvas (borde del botón)", "primary", "canvas");
borde("input-border contra surface-soft (interruptor)", "input-border", "surface-soft");

let fallos = 0;
for (const par of pares) {
  const valor = razon(color[par.fg], color[par.bg]);
  const ok = valor >= par.minimo;
  if (!ok) fallos += 1;
  console.log((ok ? "OK    " : "FALLA ") + par.tipo.padEnd(6) + valor.toFixed(2).padStart(6) + " ≥ " + par.minimo + "  " + par.nombre);
}
console.log("\n" + pares.length + " pares, " + fallos + " bajo el mínimo.");
process.exit(fallos === 0 ? 0 : 1);
