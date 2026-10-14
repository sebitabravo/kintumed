import { describe, expect, it } from "vitest";
import type { User } from "@supabase/supabase-js";
import { USER_ROLES } from "@/db/enums";
import {
  validarRolUsuario,
  obtenerRolDesdeClaims,
  obtenerRolDesdeUsuario,
  crearSesionUsuario,
} from "./auth";

describe("validarRolUsuario", () => {
  it("valida todos los roles reconocidos en USER_ROLES", () => {
    for (const rol of USER_ROLES) {
      expect(validarRolUsuario(rol)).toBe(true);
    }
  });

  it("rechaza roles inexistentes o no reconocidos", () => {
    expect(validarRolUsuario("rol_falso")).toBe(false);
    expect(validarRolUsuario("medico")).toBe(false);
    expect(validarRolUsuario("superadmin")).toBe(false);
    expect(validarRolUsuario("ADMIN")).toBe(false); // mayúsculas no coinciden
  });

  it("rechaza tipos no válidos (null, undefined, números, objetos, booleanos)", () => {
    expect(validarRolUsuario(null)).toBe(false);
    expect(validarRolUsuario(undefined)).toBe(false);
    expect(validarRolUsuario(123)).toBe(false);
    expect(validarRolUsuario({})).toBe(false);
    expect(validarRolUsuario(["admin"])).toBe(false);
    expect(validarRolUsuario(true)).toBe(false);
    expect(validarRolUsuario("")).toBe(false);
  });
});

describe("obtenerRolDesdeClaims", () => {
  it("extrae el rol cuando viene directamente en user_role", () => {
    expect(obtenerRolDesdeClaims({ user_role: "tripulacion" })).toBe("tripulacion");
  });

  it("extrae el rol cuando viene directamente en role", () => {
    expect(obtenerRolDesdeClaims({ role: "admin" })).toBe("admin");
  });

  it("extrae el rol anidado en app_metadata", () => {
    expect(obtenerRolDesdeClaims({ app_metadata: { role: "operadora" } })).toBe("operadora");
  });

  it("extrae el rol anidado en user_metadata como respaldo", () => {
    expect(obtenerRolDesdeClaims({ user_metadata: { role: "gestor_cama" } })).toBe("gestor_cama");
  });

  it("prioriza app_metadata.role sobre user_metadata.role por seguridad", () => {
    const claims = {
      app_metadata: { role: "admin" },
      user_metadata: { role: "tripulacion" },
    };
    expect(obtenerRolDesdeClaims(claims)).toBe("admin");
  });

  it("retorna null si claims es nulo, indefinido o vacío", () => {
    expect(obtenerRolDesdeClaims(null)).toBeNull();
    expect(obtenerRolDesdeClaims(undefined)).toBeNull();
    expect(obtenerRolDesdeClaims({})).toBeNull();
  });

  it("retorna null si el rol encontrado no pertenece a USER_ROLES", () => {
    expect(obtenerRolDesdeClaims({ user_role: "rol_invalido" })).toBeNull();
    expect(obtenerRolDesdeClaims({ app_metadata: { role: "hacker" } })).toBeNull();
  });
});

describe("obtenerRolDesdeUsuario", () => {
  const crearUsuarioMock = (
    appRole?: string,
    userRole?: string,
  ): User => ({
    id: "user-uuid-1234",
    app_metadata: appRole ? { role: appRole } : {},
    user_metadata: userRole ? { role: userRole } : {},
    aud: "authenticated",
    created_at: new Date().toISOString(),
  });

  it("retorna null si el usuario es null o undefined", () => {
    expect(obtenerRolDesdeUsuario(null)).toBeNull();
    expect(obtenerRolDesdeUsuario(undefined as unknown as User)).toBeNull();
  });

  it("extrae el rol desde app_metadata.role", () => {
    const user = crearUsuarioMock("jefatura");
    expect(obtenerRolDesdeUsuario(user)).toBe("jefatura");
  });

  it("extrae el rol desde user_metadata.role si no está en app_metadata", () => {
    const user = crearUsuarioMock(undefined, "auditor");
    expect(obtenerRolDesdeUsuario(user)).toBe("auditor");
  });

  it("prioriza app_metadata sobre user_metadata", () => {
    const user = crearUsuarioMock("admin", "operadora");
    expect(obtenerRolDesdeUsuario(user)).toBe("admin");
  });

  it("soporta propiedad app_metadata.user_role", () => {
    const user: User = {
      id: "u1",
      app_metadata: { user_role: "operadora" },
      user_metadata: {},
      aud: "authenticated",
      created_at: "",
    };
    expect(obtenerRolDesdeUsuario(user)).toBe("operadora");
  });

  it("retorna null si el rol en metadata es inválido", () => {
    const user = crearUsuarioMock("rol_desconocido");
    expect(obtenerRolDesdeUsuario(user)).toBeNull();
  });
});

describe("crearSesionUsuario y SesionUsuario", () => {
  it("construye un objeto SesionUsuario consistente", () => {
    const user: User = {
      id: "user-123",
      email: "operadora@kintumed.local",
      app_metadata: { role: "operadora" },
      user_metadata: {},
      aud: "authenticated",
      created_at: new Date().toISOString(),
    };

    const sesion = crearSesionUsuario(user, "operadora");
    expect(sesion).toEqual({
      id: "user-123",
      email: "operadora@kintumed.local",
      rol: "operadora",
      user,
    });
  });

  it("maneja usuario sin email asignando null", () => {
    const user: User = {
      id: "user-456",
      app_metadata: { role: "admin" },
      user_metadata: {},
      aud: "authenticated",
      created_at: new Date().toISOString(),
    };

    const sesion = crearSesionUsuario(user, "admin");
    expect(sesion.email).toBeNull();
    expect(sesion.rol).toBe("admin");
  });
});
