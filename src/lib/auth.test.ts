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
  it("extrae el rol anidado en app_metadata.role", () => {
    expect(obtenerRolDesdeClaims({ app_metadata: { role: "operadora" } })).toBe("operadora");
  });

  it("ignora app_metadata.user_role: la única clave sincronizada desde usuario es role", () => {
    expect(obtenerRolDesdeClaims({ app_metadata: { user_role: "tripulacion" } })).toBeNull();
  });

  it("REGRESIÓN DE SEGURIDAD: rechaza y retorna null si un usuario intenta escalar privilegios con user_metadata.role = 'admin'", () => {
    const claimsAtaque = {
      user_metadata: { role: "admin" },
    };
    expect(obtenerRolDesdeClaims(claimsAtaque)).toBeNull();
  });

  it("REGRESIÓN DE SEGURIDAD: rechaza y retorna null si un usuario intenta escalar privilegios con user_metadata.user_role = 'admin'", () => {
    const claimsAtaque = {
      user_metadata: { user_role: "admin" },
    };
    expect(obtenerRolDesdeClaims(claimsAtaque)).toBeNull();
  });

  it("ignora user_metadata y utiliza exclusivamente app_metadata si ambos están presentes", () => {
    const claims = {
      app_metadata: { role: "tripulacion" },
      user_metadata: { role: "admin" },
    };
    expect(obtenerRolDesdeClaims(claims)).toBe("tripulacion");
  });

  it("ignora claims directos fuera de app_metadata para garantizar control exclusivo del servidor", () => {
    expect(obtenerRolDesdeClaims({ role: "admin" })).toBeNull();
    expect(obtenerRolDesdeClaims({ user_role: "tripulacion" })).toBeNull();
  });

  it("retorna null si claims es nulo, indefinido o vacío", () => {
    expect(obtenerRolDesdeClaims(null)).toBeNull();
    expect(obtenerRolDesdeClaims(undefined)).toBeNull();
    expect(obtenerRolDesdeClaims({})).toBeNull();
  });

  it("retorna null si app_metadata no contiene un rol válido en USER_ROLES", () => {
    expect(obtenerRolDesdeClaims({ app_metadata: { role: "hacker" } })).toBeNull();
    expect(obtenerRolDesdeClaims({ app_metadata: { role: "" } })).toBeNull();
    expect(obtenerRolDesdeClaims({ app_metadata: {} })).toBeNull();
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

  it("ignora app_metadata.user_role para que una cuenta desactivada no conserve acceso", () => {
    const user: User = {
      id: "u1",
      app_metadata: { user_role: "operadora" },
      user_metadata: {},
      aud: "authenticated",
      created_at: "",
    };
    expect(obtenerRolDesdeUsuario(user)).toBeNull();
  });

  it("REGRESIÓN DE SEGURIDAD: rechaza y retorna null si un usuario intenta escalar privilegios con user_metadata.role = 'admin'", () => {
    const user = crearUsuarioMock(undefined, "admin");
    expect(obtenerRolDesdeUsuario(user)).toBeNull();
  });

  it("REGRESIÓN DE SEGURIDAD: rechaza y retorna null si un usuario intenta user_metadata.user_role = 'admin'", () => {
    const user: User = {
      id: "u-hack",
      app_metadata: {},
      user_metadata: { user_role: "admin" },
      aud: "authenticated",
      created_at: "",
    };
    expect(obtenerRolDesdeUsuario(user)).toBeNull();
  });

  it("ignora user_metadata y respeta únicamente app_metadata cuando ambos están presentes", () => {
    const user = crearUsuarioMock("tripulacion", "admin");
    expect(obtenerRolDesdeUsuario(user)).toBe("tripulacion");
  });

  it("retorna null si el rol en app_metadata es inválido", () => {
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
