import { expect, it, vi } from "vitest";
import ReprogramarSolicitud from "./ReprogramarSolicitud";
import { puedeReprogramarSolicitud, prepararReprogramacion } from "@/lib/solicitud/suspension-presentacion";

vi.mock("preact/hooks", () => ({ useState: (valor: unknown) => [valor, () => undefined] }));
const ID = "00000000-0021-4000-8000-000000000101";
type Nodo = { type?: string; props?: Record<string, unknown> };
function buscar(nodo: unknown, predicate: (elemento: Nodo) => boolean): Nodo[] {
  if (Array.isArray(nodo)) return nodo.flatMap((item) => buscar(item, predicate));
  if (!nodo || typeof nodo !== "object") return [];
  const elemento = nodo as Nodo;
  return [...(predicate(elemento) ? [elemento] : []), ...buscar(elemento.props?.children, predicate)];
}

it("ofrece reprogramar con observación opcional y objetivo de 44 px", () => {
  const vista = ReprogramarSolicitud({ origenId: ID });
  const boton = buscar(vista, ({ type }) => type === "button")[0];
  expect(boton.props?.disabled).toBe(false);
  expect(String(boton.props?.class)).toContain("min-h-11");
  expect(buscar(vista, ({ type }) => type === "textarea")).toHaveLength(1);
});

it("prepara el origen y bloquea PII", () => {
  expect(prepararReprogramacion(ID, "  Nuevo horario  ")).toEqual({
    ok: true, datos: { origenId: ID, observacion: "Nuevo horario" },
  });
  expect(prepararReprogramacion(ID, "nombre Persona")).toMatchObject({ ok: false, codigo: "posible_pii" });
  expect(prepararReprogramacion("invalido", "")).toMatchObject({ ok: false });
});

it("ofrece reprogramación solo desde suspendida", () => {
  expect(puedeReprogramarSolicitud("suspendida")).toBe(true);
  expect(puedeReprogramarSolicitud("despachada")).toBe(false);
  expect(puedeReprogramarSolicitud("cerrada")).toBe(false);
});
