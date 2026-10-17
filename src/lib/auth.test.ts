import { describe, expect, it } from "vitest";
import type { User } from "@supabase/supabase-js";
import { USER_ROLES } from "@/db/enums";
import {
  validarRolUsuario,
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

describe("obtenerRolDesdeUsuario", () => {
  const crearUsuarioMock = (
    appRole?: string,
    userRole?: string,
  ): User => ({
    id: "user-uuid-1234",
    app_metadata: appRole ? { role: appRole } : {},
    user_metadata: userRole ? { role: userRole } : {},
    aud: "authenticated",
    created_at: "2026-01-01T12:00:00.000Z",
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
      created_at: "2026-01-01T12:00:00.000Z",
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
      created_at: "2026-01-01T12:00:00.000Z",
    };

    const sesion = crearSesionUsuario(user, "admin");
    expect(sesion.email).toBeNull();
    expect(sesion.rol).toBe("admin");
  });
});
