import { describe, expect, it } from "vitest";
import { escaparCeldaCsv, serializarCsvAuditoria } from "./csv";

describe("serializarCsvAuditoria", () => {
  it("antepone BOM UTF-8 y emite encabezados con saltos CRLF aunque no haya filas", () => {
    const csv = serializarCsvAuditoria([]);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toBe("\uFEFFFecha y hora,Actor,Acción,Recurso,Resultado\r\n");
  });

  it("serializa filas con actor, fecha chilena, acción, recurso y resultado normalizado", () => {
    const csv = serializarCsvAuditoria([
      {
        ocurridoEn: "2026-01-01T15:00:00.000Z",
        actor: { nombreVisible: "Operadora demo" },
        accion: "acceso_denegado",
        recurso: "/admin",
        resultado: "rechazo",
      },
      {
        ocurridoEn: "2026-01-01T14:59:00.000Z",
        actor: null,
        accion: "login",
        recurso: null,
        resultado: "ok",
      },
    ]);
    const lineas = csv.slice(1).trimEnd().split("\r\n");
    expect(lineas).toHaveLength(3);
    expect(lineas[1]).toContain("Operadora demo,acceso_denegado,/admin,Rechazado");
    expect(lineas[2]).toContain("Sin cuenta asociada,login,Sin recurso,Correcto");
  });

  it("escapa comas, comillas y saltos de línea según RFC 4180", () => {
    expect(escaparCeldaCsv('Jefatura, "Turno A"')).toBe('"Jefatura, ""Turno A"""');
    expect(escaparCeldaCsv("Línea 1\nLínea 2")).toBe('"Línea 1\nLínea 2"');
  });

  it("neutraliza prefijos de fórmula OWASP (=, +, -, @, tab y CR)", () => {
    for (const peligroso of ["=CMD|' /C calc'!A0", "+1+1", "-2+3", "@SUM(1+1)", "\t=1", "\r=1"]) {
      const escapado = escaparCeldaCsv(peligroso);
      expect(escapado.startsWith("'") || escapado.startsWith(`"'`)).toBe(true);
    }
  });
});
