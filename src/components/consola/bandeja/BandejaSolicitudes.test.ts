import { describe, expect, it } from "vitest";
import * as BandejaSolicitudes from "./BandejaSolicitudes";

describe("mensajeEstadoVivo", () => {
  it("genera el texto visible del respaldo de 30 segundos", () => {
    expect(BandejaSolicitudes.mensajeEstadoVivo("inactivo")).toBe(
      "Actualización en vivo no disponible. La bandeja se actualiza cada 30 segundos.",
    );
  });
});
