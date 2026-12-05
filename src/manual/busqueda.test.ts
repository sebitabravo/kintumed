import { describe, expect, it } from "vitest";
import {
  normalizarBusqueda,
  rangosEnTexto,
  seccionVisible,
  textoAvisoConteo,
} from "./busqueda";
import { ETIQUETA_ROL_MANUAL, SECCIONES_MANUAL } from "./contenido";

// Lógica pura de los filtros de /manual: normalización con diacríticos, rangos a resaltar
// sobre el texto original y decisión de visibilidad por texto + rol.

describe("normalizarBusqueda", () => {
  it("quita diacríticos y minúsculas", () => {
    expect(normalizarBusqueda("Contraseña")).toBe("contrasena");
    expect(normalizarBusqueda("Conexión")).toBe("conexion");
    expect(normalizarBusqueda("LLEGADA")).toBe("llegada");
  });

  it("deja la consulta con markup como texto plano", () => {
    expect(normalizarBusqueda("<img src=x onerror=alert(1)>")).toBe("<img src=x onerror=alert(1)>");
  });
});

describe("rangosEnTexto", () => {
  it("devuelve el rango del fragmento original con diacríticos", () => {
    const original = "Conexión y guardado sin internet";
    const rangos = rangosEnTexto(original, "conexion");
    expect(rangos).toEqual([{ inicio: 0, fin: 8 }]);
    expect(original.slice(rangos[0]!.inicio, rangos[0]!.fin)).toBe("Conexión");
  });

  it("encuentra «contraseña» sin tilde en la consulta", () => {
    const original = "Olvidé mi contraseña";
    const rangos = rangosEnTexto(original, "contrasena");
    expect(rangos).toHaveLength(1);
    expect(original.slice(rangos[0]!.inicio, rangos[0]!.fin)).toBe("contraseña");
  });

  it("devuelve todas las ocurrencias no solapadas", () => {
    const original = "Escriba su contraseña. Presione «Mostrar contraseña» para verificarla.";
    const rangos = rangosEnTexto(original, "contrasena");
    expect(rangos).toHaveLength(2);
    for (const rango of rangos) expect(original.slice(rango.inicio, rango.fin)).toBe("contraseña");
  });

  it("no distingue mayúsculas", () => {
    expect(rangosEnTexto("Hito Llegada confirmado.", "llegada")).toEqual([{ inicio: 5, fin: 12 }]);
  });

  it("vacío ante consulta vacía, sin coincidencia o con markup", () => {
    expect(rangosEnTexto("Iniciar sesión", "")).toEqual([]);
    expect(rangosEnTexto("Iniciar sesión", "contrasena")).toEqual([]);
    expect(rangosEnTexto("Iniciar sesión", "<img src=x onerror=alert(1)>")).toEqual([]);
    expect(rangosEnTexto("Olvidé mi contraseña", "<img src=x onerror=alert(1)>")).toEqual([]);
  });
});

describe("seccionVisible", () => {
  it("sin filtros todo es visible", () => {
    expect(seccionVisible(["operadora"], "", "Iniciar sesión", "")).toBe(true);
  });

  it("filtra por rol", () => {
    expect(seccionVisible(["tripulacion"], "tripulacion", "texto", "")).toBe(true);
    expect(seccionVisible(["operadora"], "tripulacion", "texto", "")).toBe(false);
  });

  it("filtra por texto sin diacríticos", () => {
    expect(seccionVisible(["operadora"], "", "Escriba su contraseña", "contrasena")).toBe(true);
    expect(seccionVisible(["operadora"], "", "Escriba su contraseña", "llegada")).toBe(false);
  });

  it("combina rol y texto", () => {
    expect(seccionVisible(["tripulacion"], "tripulacion", "Marcar la llegada", "llegada")).toBe(true);
    expect(seccionVisible(["tripulacion"], "operadora", "Marcar la llegada", "llegada")).toBe(false);
    expect(seccionVisible(["tripulacion"], "tripulacion", "Marcar la llegada", "cama")).toBe(false);
  });
});

describe("textoAvisoConteo", () => {
  it("cubre total, vacío, uno y varios", () => {
    expect(textoAvisoConteo(18, 18, false)).toBe("18 secciones en total.");
    expect(textoAvisoConteo(18, 0, true)).toBe("Ninguna sección coincide con la búsqueda.");
    expect(textoAvisoConteo(18, 1, true)).toBe("1 sección coincide.");
    expect(textoAvisoConteo(18, 2, true)).toBe("2 secciones coinciden.");
  });
});

// Sonda de aceptación: lo que el navegador debe mostrar al escribir «contrasena».
// El corpus replica los nodos de texto que recorre el resaltado (título, píldoras de rol,
// encabezados fijos, párrafo, pasos, offline y errores de cada sección visible).
const ENCABEZADOS_FIJOS = [
  "Para qué sirve",
  "Paso a paso",
  "¿Qué hacer si se va el internet?",
  "Errores comunes",
];

const textosSeccion = (id: string): string[] => {
  const seccion = SECCIONES_MANUAL.find((candidata) => candidata.id === id);
  if (!seccion) throw new Error(`sección desconocida: ${id}`);
  return [
    seccion.titulo,
    ...seccion.roles.map((rol) => ETIQUETA_ROL_MANUAL[rol]),
    ...ENCABEZADOS_FIJOS,
    seccion.parrafo,
    ...seccion.pasos,
    seccion.offline ?? "",
    ...seccion.errores.flatMap((error) => [error.situacion, error.salida]),
  ];
};

describe("sonda «contrasena»", () => {
  it("deja visibles 4 secciones con 41 marcas de «contraseña»", () => {
    const visibles = SECCIONES_MANUAL.filter((seccion) =>
      seccionVisible(seccion.roles, "", textosSeccion(seccion.id).join("\n"), "contrasena"),
    ).map((seccion) => seccion.id);
    expect(visibles.sort()).toEqual([
      "administracion-usuarios",
      "cambiar-contrasena",
      "iniciar-sesion",
      "solucion-problemas",
    ]);
    expect(textoAvisoConteo(18, visibles.length, true)).toBe("4 secciones coinciden.");
    let total = 0;
    for (const id of visibles) {
      for (const texto of textosSeccion(id)) {
        for (const rango of rangosEnTexto(texto, "contrasena")) {
          expect(normalizarBusqueda(texto.slice(rango.inicio, rango.fin))).toBe("contrasena");
          total += 1;
        }
      }
    }
    expect(total).toBe(41);
  });
});
