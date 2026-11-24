import { describe, expect, it } from "vitest";
import { evaluarEntradaSync, validarPayloadEventoSync, type EventoSync } from "./protocolo";

const USUARIO_ID = "550e8400-e29b-41d4-a716-446655440020";
const ATENCION_ID = "550e8400-e29b-41d4-a716-446655440010";
const FECHA = "2026-10-31T12:00:00.000Z";

const crearEvento = (indice: number, cambios: Partial<EventoSync> = {}): EventoSync => ({
  id: `550e8400-e29b-41d4-a716-44665544${String(indice).padStart(4, "0")}`,
  usuarioId: USUARIO_ID,
  agregado: "atencion",
  agregadoId: ATENCION_ID,
  tipo: "incidente",
  ocurridoEn: FECHA,
  datos: { tipoIncidenteId: 3, impideContinuar: false, descripcion: "Vía cortada sintética" },
  ...cambios,
});

describe("sync de incidente (KIN-019, CU-19)", () => {
  it("acepta un incidente con tipo de catálogo e impideContinuar", () => {
    const resultado = validarPayloadEventoSync(crearEvento(1));
    expect(resultado.ok).toBe(true);
    if (resultado.ok) expect(resultado.operacion.clase).toBe("incidente");
  });

  it("devuelve al RPC los 200 caracteres de descripción sin los espacios finales", () => {
    const descripcion = "a".repeat(200);
    const evento = crearEvento(5);
    const limpio = { ...evento, datos: { ...evento.datos, descripcion } };
    const conEspacios = { ...evento, datos: { ...evento.datos, descripcion: `${descripcion}  \t` } };
    const usuario = { id: USUARIO_ID, rol: "tripulacion" } as const;

    expect(evaluarEntradaSync({ eventos: [conEspacios] }, usuario)).toEqual({ ok: true, eventos: [limpio] });
    expect(evaluarEntradaSync({ eventos: [limpio] }, usuario)).toEqual({ ok: true, eventos: [limpio] });
  });

  it("rechaza con 422 una descripción que supera 200 caracteres después de recortarla", () => {
    const evento = crearEvento(6);
    evento.datos.descripcion = `${"a".repeat(201)}   `;

    expect(evaluarEntradaSync({ eventos: [evento] }, { id: USUARIO_ID, rol: "tripulacion" })).toEqual({
      ok: false,
      status: 422,
      codigo: "dato_invalido",
    });
  });

  it("rechaza una descripción con RUN o sin descripción con dato_invalido", () => {
    const conRun = validarPayloadEventoSync(
      crearEvento(2, {
        datos: { tipoIncidenteId: 3, impideContinuar: false, descripcion: "Paciente 12.345.678-5" },
      }),
    );
    expect(conRun).toEqual({ ok: false, codigo: "dato_invalido" });
    const sinDescripcion = validarPayloadEventoSync(
      crearEvento(4, { datos: { tipoIncidenteId: 3, impideContinuar: false } }),
    );
    expect(sinDescripcion).toEqual({ ok: false, codigo: "dato_invalido" });
  });

  it("rechaza el lote con 400 si aparece una clave desconocida en datos", () => {
    const entrada = {
      eventos: [
        crearEvento(3, {
          datos: { tipoIncidenteId: 3, impideContinuar: true, descripcion: "Vía cortada", notas: "x" },
        }),
      ],
    };
    expect(evaluarEntradaSync(entrada, { id: USUARIO_ID, rol: "tripulacion" }).ok).toBe(false);
  });
});
