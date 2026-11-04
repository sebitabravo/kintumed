import { describe, expect, it } from "vitest";
import { textoAvisoCierreSesion, textoContador, textoEstado } from "./textos";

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
      "No se pudo acceder a la cola local. Los eventos guardados siguen en este dispositivo y se enviarán cuando vuelva a responder.",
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
