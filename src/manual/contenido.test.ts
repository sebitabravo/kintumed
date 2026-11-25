import { describe, expect, it } from "vitest";
import { USER_ROLES } from "@/db/enums";
import { SECCIONES_MANUAL, seccionesParaRol } from "./contenido";

describe("contenido del manual", () => {
  it("usa identificadores únicos con formato de ancla", () => {
    const ids = SECCIONES_MANUAL.map((seccion) => seccion.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) {
      expect(id).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    }
  });

  it("toda sección trae título, párrafo, pasos y errores", () => {
    expect(SECCIONES_MANUAL.length).toBeGreaterThan(0);
    for (const seccion of SECCIONES_MANUAL) {
      expect(seccion.titulo.trim(), seccion.id).not.toBe("");
      expect(seccion.parrafo.trim(), seccion.id).not.toBe("");
      expect(seccion.pasos.length, seccion.id).toBeGreaterThan(0);
      for (const paso of seccion.pasos) {
        expect(paso.trim(), seccion.id).not.toBe("");
      }
      expect(seccion.errores.length, seccion.id).toBeGreaterThan(0);
      for (const error of seccion.errores) {
        expect(error.situacion.trim(), seccion.id).not.toBe("");
        expect(error.salida.trim(), seccion.id).not.toBe("");
      }
    }
  });

  it("los roles de cada sección son códigos válidos y no vacíos", () => {
    for (const seccion of SECCIONES_MANUAL) {
      expect(seccion.roles.length, seccion.id).toBeGreaterThan(0);
      for (const rol of seccion.roles) {
        expect(USER_ROLES as readonly string[], seccion.id).toContain(rol);
      }
    }
  });

  it("la sección de conexión cita los textos reales de la cola", () => {
    const conexion = SECCIONES_MANUAL.find((seccion) => seccion.id === "conexion-sin-internet");
    expect(conexion).toBeDefined();
    const texto = [
      conexion!.parrafo,
      ...conexion!.pasos,
      conexion!.offline ?? "",
      ...conexion!.errores.flatMap((error) => [error.situacion, error.salida]),
    ].join("\n");
    expect(texto).toContain("eventos pendientes de sincronizar");
    expect(texto).toContain("Sin conexión: se reintentará al recuperar la red.");
    expect(texto).toContain("Reintentar ahora");
    expect(texto).toContain("Sin conexión");
    expect(texto).toContain("cerrar sesión puede impedir enviarlos");
    expect(texto).toContain("Si no puede acceder, contacte al administrador");
  });

  it("la sección de hitos explica qué hacer si se marca mal la llegada", () => {
    const hitos = SECCIONES_MANUAL.find((seccion) => seccion.id === "pwa-hitos");
    expect(hitos).toBeDefined();
    const texto = hitos!.errores.map((error) => `${error.situacion} ${error.salida}`).join("\n");
    expect(texto).toMatch(/llegada/i);
  });

  it("filtra secciones por rol sin mezclar otros roles", () => {
    const operadora = seccionesParaRol("operadora");
    expect(operadora.length).toBeGreaterThan(0);
    for (const seccion of operadora) {
      expect(seccion.roles).toContain("operadora");
    }
    const tripulacion = seccionesParaRol("tripulacion");
    expect(tripulacion.length).toBeGreaterThan(0);
    for (const seccion of tripulacion) {
      expect(seccion.roles).toContain("tripulacion");
    }
    expect(operadora.map((seccion) => seccion.id)).not.toContain("pwa-hitos");
  });
});
