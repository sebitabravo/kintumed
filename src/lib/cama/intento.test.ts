import { describe, expect, it } from "vitest";
import { USER_ROLES } from "@/db/enums";
import {
  esquemaIntentoCama,
  esquemaSuspensionCupo,
  puedeGestionarCama,
  revisarPiiIntento,
  traducirErrorCama,
} from "./intento";

const SOLICITUD_ID = "00000000-0000-4000-8000-000000000001";

const intentoBase = {
  solicitudId: "00000000-0000-4000-8000-000000000001",
  recintoId: 7,
};

describe("esquemaIntentoCama", () => {
  it.each([
    { ...intentoBase, resultado: "aceptada", receptorCargo: "Coordinadora", servicioSalaCama: "UCI 4" },
    { ...intentoBase, resultado: "rechazada", receptorCargo: "Coordinadora" },
    { ...intentoBase, resultado: "sin_respuesta" },
  ])("acepta intentos válidos", (datos) => {
    expect(esquemaIntentoCama.safeParse(datos).success).toBe(true);
  });

  it.each([
    { ...intentoBase, resultado: "rechazada" },
    { ...intentoBase, resultado: "sin_respuesta", receptorCargo: "Coordinadora" },
    { ...intentoBase, resultado: "aceptada", receptorCargo: "Coordinadora" },
    { ...intentoBase, resultado: "rechazada", receptorCargo: "Coordinadora", servicioSalaCama: "UCI 4" },
    { ...intentoBase, recintoId: 0, resultado: "sin_respuesta" },
    { ...intentoBase, recintoId: 32768, resultado: "sin_respuesta" },
    { ...intentoBase, recintoId: 1.5, resultado: "sin_respuesta" },
    { ...intentoBase, recintoId: "7", resultado: "sin_respuesta" },
    { ...intentoBase, resultado: "rechazada", receptorCargo: "x".repeat(61) },
    { ...intentoBase, resultado: "aceptada", receptorCargo: "Coord", servicioSalaCama: "x".repeat(81) },
    { ...intentoBase, resultado: "otra" },
    { ...intentoBase, solicitudId: "no-uuid", resultado: "sin_respuesta" },
    { ...intentoBase, resultado: "sin_respuesta", gestorId: "user-1" },
    { ...intentoBase, resultado: "aceptada", receptorCargo: " ", servicioSalaCama: "UCI 4" },
    { ...intentoBase, resultado: "aceptada", receptorCargo: "Coord", servicioSalaCama: " " },
  ])("rechaza datos inválidos", (datos) => {
    expect(esquemaIntentoCama.safeParse(datos).success).toBe(false);
  });
});

describe("revisarPiiIntento", () => {
  it("detecta nombres en texto libre y permite cargos", () => {
    expect(revisarPiiIntento({ receptorCargo: "Juan Pérez" })).toEqual([
      { campo: "receptorCargo", tipo: "nombre", fragmento: "Juan Pérez" },
    ]);
    expect(revisarPiiIntento({ receptorCargo: "nombre: Juan Pérez" })).toEqual([
      { campo: "receptorCargo", tipo: "nombre", fragmento: "Juan Pérez" },
    ]);
    expect(revisarPiiIntento({ receptorCargo: "Coordinadora de camas" })).toEqual([]);
  });
});

describe("esquemaSuspensionCupo", () => {
  it("acepta un identificador de solicitud válido", () => {
    expect(esquemaSuspensionCupo.safeParse({ solicitudId: SOLICITUD_ID }).success).toBe(true);
  });

  it.each([
    ["sin solicitud", {}],
    ["identificador que no es UUID", { solicitudId: "no-es-uuid" }],
    ["clave extra gestorId", { solicitudId: SOLICITUD_ID, gestorId: "usr-1" }],
    ["motivo enviado por el cliente", { solicitudId: SOLICITUD_ID, motivo: "clínico" }],
  ])("rechaza %s", (_nombre, datos) => {
    expect(esquemaSuspensionCupo.safeParse(datos).success).toBe(false);
  });
});

describe("puedeGestionarCama", () => {
  it.each(USER_ROLES)("autoriza solo gestor_cama (%s)", (rol) => {
    expect(puedeGestionarCama(rol)).toBe(rol === "gestor_cama");
  });
});

describe("traducirErrorCama", () => {
  const mensajesP0001 = [
    "clave_no_requiere_cama",
    "resultado_invalido",
    "receptor_requerido",
    "receptor_no_aplica",
    "servicio_requerido",
    "servicio_no_aplica",
    "sin_intentos",
  ];
  const errores: [{ code?: string; message?: string }, number, string][] = [
    [{ code: "42501", message: "arbitrary" }, 403, "rol_no_autorizado"],
    [{ code: "P0002", message: "arbitrary" }, 404, "solicitud_no_encontrada"],
    [{ code: "P0002", message: "motivo_cupo_no_existe" }, 500, "error_interno"],
    [{ code: "P0001", message: "estado_invalido" }, 409, "estado_invalido"],
    ...mensajesP0001.map((message): [{ code: string; message: string }, number, string] => [
      { code: "P0001", message },
      422,
      message,
    ]),
    [{ code: "P0001", message: "secreto de base" }, 422, "dato_invalido"],
    [{ code: "23503", message: "foreign key" }, 422, "dato_invalido"],
    [{ code: "23514", message: "check" }, 422, "dato_invalido"],
    [{ code: "23505", message: "unique" }, 409, "conflicto"],
    [{ code: "XX000", message: "secret" }, 500, "error_interno"],
    [{}, 500, "error_interno"],
  ];

  it.each(errores)("traduce %o sin exponer mensajes", (error, status, codigo) => {
    expect(traducirErrorCama(error)).toEqual({ status, codigo });
  });
});
