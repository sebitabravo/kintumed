import { describe, expect, it } from "vitest";
import {
  avisoRegistro,
  faseAvisoSync,
  textoAvisoCierreSesion,
  textoAvisoRegistro,
  textoContador,
  textoEstado,
} from "./textos";

describe("avisos de incidente que impide continuar", () => {
  it("avisa que la operadora será consultada mientras el registro está pendiente", () => {
    expect(avisoRegistro("incidente_impide", "pendiente")).toEqual({
      tono: "exito",
      texto:
        "Incidente registrado en este dispositivo: pendiente de sincronizar. " +
        "Al sincronizar se pedirá a la operadora suspender el traslado.",
    });
  });

  it("confirma la solicitud de suspensión solo cuando el servidor acusó recibo", () => {
    expect(textoAvisoRegistro("incidente_impide", "enviado")).toBe(
      "Incidente registrado. Se pidió a la operadora suspender el traslado. Enviado al servidor.",
    );
  });

  it("no afirma la suspensión mientras el servidor revisa el registro", () => {
    expect(textoAvisoRegistro("incidente_impide", "en_revision")).toBe(
      "Incidente registrado. En revisión por el servidor.",
    );
  });
});

describe("textoContador y textoEstado", () => {
  it("redacta el contador en singular y plural", () => {
    expect(textoContador({ pendientes: 0, enRevision: 0 })).toBe(
      "Sin eventos pendientes de sincronizar.",
    );
    expect(textoContador({ pendientes: 1, enRevision: 0 })).toBe(
      "1 evento pendiente de sincronizar.",
    );
    expect(textoContador({ pendientes: 2, enRevision: 0 })).toBe(
      "2 eventos pendientes de sincronizar.",
    );
    expect(textoContador({ pendientes: 0, enRevision: 1 })).toBe("1 evento en revisión.");
    expect(textoContador({ pendientes: 2, enRevision: 1 })).toBe(
      "2 eventos pendientes de sincronizar y 1 en revisión.",
    );
  });

  it("explica el estado de error sin culpar a la persona", () => {
    expect(textoEstado({ pendientes: 0, enRevision: 0, sincronizando: false })).toBeNull();
    expect(
      textoEstado({ pendientes: 1, enRevision: 0, sincronizando: true }),
    ).toBe("Sincronizando eventos pendientes.");
    expect(
      textoEstado({ pendientes: 1, enRevision: 0, sincronizando: false, error: "sin_red" }),
    ).toBe("Sin conexión: se reintentará al recuperar la red.");
    expect(
      textoEstado({ pendientes: 1, enRevision: 0, sincronizando: false, error: "sesion_vencida" }),
    ).toBe("La sesión venció. Vuelva a ingresar para sincronizar.");
    expect(
      textoEstado({ pendientes: 1, enRevision: 0, sincronizando: false, error: "error" }),
    ).toBe("No se pudieron sincronizar los eventos. Se reintentará automáticamente.");
    expect(
      textoEstado({ pendientes: 0, enRevision: 0, sincronizando: false, error: "sin_almacen" }),
    ).toBe("No se pudo abrir la cola local; los eventos no se pueden guardar en este dispositivo.");
    expect(
      textoEstado({ pendientes: 0, enRevision: 0, sincronizando: false, error: "error_almacen" }),
    ).toBe(
      "No se pudo acceder a la cola local. Los eventos pendientes permanecen en este dispositivo y se enviarán cuando vuelva a responder; los eventos en revisión se conservan, pero no se envían automáticamente.",
    );
    expect(
      textoEstado({ pendientes: 1, enRevision: 0, sincronizando: false, error: "cuenta_cambiada" }),
    ).toBe(
      "La cuenta cambió en otra pestaña. Los eventos de la cuenta anterior " +
        "siguen guardados en este dispositivo y no se envían.",
    );
  });

  it("indica cómo resolver una actualización de IndexedDB bloqueada", () => {
    expect(
      textoEstado(
        { pendientes: 0, enRevision: 0, sincronizando: false, error: "sin_almacen" },
        "apertura_bloqueada",
      ),
    ).toBe("Cierre las otras pestañas de Kintumed y recargue esta página para guardar eventos.");
  });

  it("redacta el aviso de cierre de sesión según eventos pendientes", () => {
    expect(textoAvisoCierreSesion(0)).toBe(
      "No hay eventos pendientes de sincronizar en este dispositivo.",
    );
    expect(textoAvisoCierreSesion(1)).toBe(
      "Este dispositivo tiene 1 evento sin sincronizar. Se guardará aquí y se enviará cuando vuelva a ingresar con esta cuenta.",
    );
    expect(textoAvisoCierreSesion(3)).toBe(
      "Este dispositivo tiene 3 eventos sin sincronizar. Se guardarán aquí y se enviarán cuando vuelva a ingresar con esta cuenta.",
    );
  });
});

describe("aviso de registro tras la cola (issue 156)", () => {
  it("conserva el texto pendiente y cambia al aceptar o dejar en revisión", () => {
    expect(textoAvisoRegistro("recepcion", "pendiente")).toBe(
      "Recepción confirmada en este dispositivo: pendiente de sincronizar.",
    );
    expect(textoAvisoRegistro("entrega", "pendiente")).toBe(
      "Entrega declarada en este dispositivo: pendiente de sincronizar.",
    );
    expect(textoAvisoRegistro("control", "enviado")).toBe("Control registrado. Enviado al servidor.");
    expect(textoAvisoRegistro("incidente", "en_revision")).toBe(
      "Incidente registrado. En revisión por el servidor.",
    );
  });

  it("trata como enviado solo cuando ningún id seguido sigue en la cola", () => {
    expect(faseAvisoSync([], [{ id: "a", estado: "pendiente" }])).toBeNull();
    expect(faseAvisoSync(["a"], [{ id: "a", estado: "pendiente" }])).toBe("pendiente");
    expect(faseAvisoSync(["a", "b"], [{ id: "a", estado: "pendiente" }])).toBe("pendiente");
    expect(faseAvisoSync(["a"], [{ id: "a", estado: "en_revision" }])).toBe("en_revision");
    expect(faseAvisoSync(["a", "b"], [{ id: "b", estado: "en_revision" }])).toBe("en_revision");
    expect(faseAvisoSync(["a", "b"], [])).toBe("sin_acuse");
    expect(faseAvisoSync(["a", "b"], [], new Set(["a", "b"]))).toBe("enviado");
  });
});
