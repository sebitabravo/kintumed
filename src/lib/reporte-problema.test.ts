import { expect, test } from "vitest";
import { prepararReporteProblema } from "./reporte-problema";

const momento = new Date("2026-12-05T22:30:01.000Z");

test("adjunta la versión, dispositivo, navegador, ruta, hora UTC y código de soporte", () => {
  const reporte = prepararReporteProblema({
    ruta: "/pwa/atenciones/[id]",
    agente: [
      "Mozilla/5.0 (Linux; Android 10; Modelo de prueba) ",
      "AppleWebKit/537.36 Chrome/110.0.0.0 Mobile Safari/537.36",
    ].join(""),
    momento,
    idPeticion: "abcdef012345",
  });

  expect(reporte).toBe([
    "Versión: v1.0.0",
    "Dispositivo: Android",
    "Navegador: Chrome",
    "Ruta: /pwa/atenciones/[id]",
    "Hora UTC: 2026-12-05T22:30:01.000Z",
    "Código de esta página: abcdef012345",
  ].join("\n"));
});

test("distingue Edge de Chrome y omite un código no válido", () => {
  const reporte = prepararReporteProblema({
    ruta: "/consola/solicitudes",
    agente: "Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/110.0.0.0 Safari/537.36 Edg/110.0.0.0",
    momento,
    idPeticion: "valor-no-valido",
  });
  expect(reporte).toContain("Dispositivo: Windows\nNavegador: Edge");
  expect(reporte).not.toContain("Código de esta página");
});
