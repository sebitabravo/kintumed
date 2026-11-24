import { expect, it, vi } from "vitest";
import RegistroSignosIncidente from "./RegistroSignosIncidente";

vi.mock("preact/hooks", () => ({
  useState: (inicial: unknown) => [inicial, vi.fn()],
  useEffect: vi.fn(),
}));

type Nodo = { type?: string; props?: { children?: unknown; maxLength?: number } };

function buscarTextarea(nodo: unknown): Nodo | undefined {
  if (Array.isArray(nodo)) {
    for (const hijo of nodo) {
      const encontrado = buscarTextarea(hijo);
      if (encontrado) return encontrado;
    }
  }
  if (!nodo || typeof nodo !== "object") return;
  const elemento = nodo as Nodo;
  return elemento.type === "textarea" ? elemento : buscarTextarea(elemento.props?.children);
}

it("deja que el formulario valide la descripción en vez de truncarla en el campo", () => {
  const formulario = RegistroSignosIncidente({
    atencionId: "atencion-demo",
    usuarioId: "usuario-demo",
    versionManifiesto: "demo",
    estadoAtencion: "en_curso",
    tipos: [{ id: 3, nombre: "Vía cortada" }],
  });

  const textarea = buscarTextarea(formulario);
  expect(textarea).toBeDefined();
  expect(textarea?.props?.maxLength).toBeUndefined();
});
