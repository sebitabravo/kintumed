import type { APIContext } from "astro";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MAXIMO_CUERPO_DEFECTO } from "@/lib/cuerpo";

const mocks = vi.hoisted(() => ({ crearClienteAdmin: vi.fn(() => ({})) }));
vi.mock("@/lib/supabase/admin", () => ({ crearClienteAdmin: mocks.crearClienteAdmin }));

import { POST as solicitudes } from "@/pages/api/solicitudes";
import { POST as checklistPost, DELETE as checklistDelete } from "@/pages/api/atenciones/[id]/checklist";
import { POST as hitos } from "@/pages/api/atenciones/[id]/hitos";
import { POST as suspensionesCama } from "@/pages/api/suspensiones-cama";
import { POST as intentosCama } from "@/pages/api/intentos-cama";
import { POST as suspensionSolicitud } from "@/pages/api/solicitudes/suspension";
import { POST as evaluacion } from "@/pages/api/solicitudes/evaluacion";
import { POST as reprogramacion } from "@/pages/api/solicitudes/reprogramacion";
import { POST as programacion } from "@/pages/api/solicitudes/programacion";
import { POST as despacho } from "@/pages/api/solicitudes/despacho";
import { POST as exportacion } from "@/pages/api/exportacion";
import { POST as logout } from "@/pages/api/auth/logout";
import { procesarAltaCuenta } from "@/lib/admin/clave-http";
import { POST as cambioCuenta } from "@/pages/api/admin/usuarios/[id]/cambiar";
import { POST as altaCatalogo } from "@/pages/api/admin/catalogos/index";
import { POST as vigenciaCatalogo } from "@/pages/api/admin/catalogos/[catalogo]/[id]/vigencia";

const ORIGEN = "http://localhost:4321";
const USUARIO = "550e8400-e29b-41d4-a716-44665544000a";
const ATENCION = "00000000-0015-4000-8000-000000000701";
const CUENTA = "550e8400-e29b-41d4-a716-44665544000b";
const EXCESO = MAXIMO_CUERPO_DEFECTO;
const CLAVE_OPERACION = "6f1c9a2e-3b4d-4c8e-9a1f-2b3c4d5e6f70";

type Modo = "longitud" | "trozos";
type Manejador = (contexto: APIContext) => Response | Promise<Response>;

interface FilaBase {
  nombre: string;
  manejador: Manejador;
  metodo: "POST" | "DELETE";
  ruta: string;
  rol?: string;
  params?: Record<string, string>;
  cabeceras?: Record<string, string>;
}

// Espacios de relleno: el cuerpo supera el tope aunque el JSON o el formulario sean válidos.
const cuerpoJson = () => `{}${" ".repeat(EXCESO)}`;
const cuerpoFormulario = () => `campo=${"x".repeat(EXCESO)}`;

// Mismo flujo que src/pages/admin/usuarios/nueva.astro: el formulario se lee antes de crear el cliente admin.
const altaCuenta: Manejador = async (contexto) => {
  const resultado = await procesarAltaCuenta({
    request: contexto.request,
    actorId: USUARIO,
    // Si el cuerpo ya fue rechazado, la fábrica no debe ejecutarse: lanzar aquí rompe la prueba.
    obtenerPuerto: () => {
      throw new Error("cliente admin construido antes de validar el cuerpo");
    },
  });
  if (resultado.tipo === "aviso") {
    return new Response(null, { status: 303, headers: { Location: `/admin/usuarios?aviso=${resultado.codigo}` } });
  }
  return new Response(null, { status: 500 });
};

const FILAS_JSON: FilaBase[] = [
  {
    nombre: "POST /api/solicitudes",
    manejador: solicitudes,
    metodo: "POST",
    ruta: "/api/solicitudes",
    rol: "operadora",
    cabeceras: { "Idempotency-Key": CLAVE_OPERACION },
  },
  {
    nombre: "POST /api/atenciones/[id]/checklist",
    manejador: checklistPost as Manejador,
    metodo: "POST",
    ruta: `/api/atenciones/${ATENCION}/checklist`,
    rol: "tripulacion",
    params: { id: ATENCION },
  },
  {
    nombre: "DELETE /api/atenciones/[id]/checklist",
    manejador: checklistDelete as Manejador,
    metodo: "DELETE",
    ruta: `/api/atenciones/${ATENCION}/checklist`,
    rol: "tripulacion",
    params: { id: ATENCION },
  },
  {
    nombre: "POST /api/atenciones/[id]/hitos",
    manejador: hitos as Manejador,
    metodo: "POST",
    ruta: `/api/atenciones/${ATENCION}/hitos`,
    rol: "tripulacion",
    params: { id: ATENCION },
  },
  {
    nombre: "POST /api/suspensiones-cama",
    manejador: suspensionesCama,
    metodo: "POST",
    ruta: "/api/suspensiones-cama",
    rol: "gestor_cama",
  },
  {
    nombre: "POST /api/intentos-cama",
    manejador: intentosCama,
    metodo: "POST",
    ruta: "/api/intentos-cama",
    rol: "gestor_cama",
  },
  {
    nombre: "POST /api/solicitudes/suspension",
    manejador: suspensionSolicitud,
    metodo: "POST",
    ruta: "/api/solicitudes/suspension",
    rol: "operadora",
  },
  {
    nombre: "POST /api/solicitudes/evaluacion",
    manejador: evaluacion,
    metodo: "POST",
    ruta: "/api/solicitudes/evaluacion",
    rol: "operadora",
  },
  {
    nombre: "POST /api/solicitudes/reprogramacion",
    manejador: reprogramacion,
    metodo: "POST",
    ruta: "/api/solicitudes/reprogramacion",
    rol: "operadora",
  },
  {
    nombre: "POST /api/solicitudes/programacion",
    manejador: programacion,
    metodo: "POST",
    ruta: "/api/solicitudes/programacion",
    rol: "operadora",
  },
  {
    nombre: "POST /api/solicitudes/despacho",
    manejador: despacho,
    metodo: "POST",
    ruta: "/api/solicitudes/despacho",
    rol: "operadora",
  },
];

const FILAS_FORMULARIO_ADMIN: FilaBase[] = [
  {
    nombre: "POST /admin/usuarios/nueva",
    manejador: altaCuenta,
    metodo: "POST",
    ruta: "/admin/usuarios/nueva",
    rol: "admin",
  },
  {
    nombre: "POST /api/admin/usuarios/[id]/cambiar",
    manejador: cambioCuenta,
    metodo: "POST",
    ruta: `/api/admin/usuarios/${CUENTA}/cambiar`,
    rol: "admin",
    params: { id: CUENTA },
  },
  {
    nombre: "POST /api/admin/catalogos",
    manejador: altaCatalogo,
    metodo: "POST",
    ruta: "/api/admin/catalogos",
    rol: "admin",
  },
  {
    nombre: "POST /api/admin/catalogos/[catalogo]/[id]/vigencia",
    manejador: vigenciaCatalogo,
    metodo: "POST",
    ruta: "/api/admin/catalogos/clave_traslado/1/vigencia",
    rol: "admin",
    params: { catalogo: "clave_traslado", id: "1" },
  },
];

function supabaseProhibido() {
  const tocado = { valor: false };
  const cliente = new Proxy({}, {
    get(_, propiedad) {
      tocado.valor = true;
      throw new Error(`supabase tocado antes del tope: ${String(propiedad)}`);
    },
  });
  return { cliente, tocado };
}

function peticion(url: URL, fila: FilaBase, modo: Modo, tipo: string, cuerpo: string): Request {
  const cabeceras = { Origin: url.origin, "Content-Type": tipo, ...fila.cabeceras };
  if (modo === "longitud") {
    return new Request(url, { method: fila.metodo, headers: cabeceras, body: cuerpo });
  }
  const bytes = new TextEncoder().encode(cuerpo);
  const mitad = Math.floor(bytes.byteLength / 2);
  const flujo = new ReadableStream<Uint8Array>({
    start(controlador) {
      controlador.enqueue(bytes.slice(0, mitad));
      controlador.enqueue(bytes.slice(mitad));
      controlador.close();
    },
  });
  return new Request(url, { method: fila.metodo, headers: cabeceras, body: flujo, duplex: "half" } as RequestInit);
}

function ejecutar(fila: FilaBase, modo: Modo, tipo: string, cuerpo: string) {
  const url = new URL(fila.ruta, ORIGEN);
  const { cliente, tocado } = supabaseProhibido();
  const contexto = {
    request: peticion(url, fila, modo, tipo, cuerpo),
    url,
    params: fila.params ?? {},
    locals: {
      user: fila.rol ? { id: USUARIO, rol: fila.rol } : undefined,
      mfa: fila.rol === "admin" ? { aal: "aal2", factorVerificado: true } : undefined,
      supabase: cliente,
    },
    redirect: (ruta: string, estado = 302) => new Response(null, { status: estado, headers: { Location: ruta } }),
  } as unknown as APIContext;
  return { contexto, tocado: () => tocado.valor };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("cuerpo JSON sobre el tope responde 413 antes de la base", () => {
  describe.each(FILAS_JSON)("$nombre", (fila) => {
    it.each<Modo>(["longitud", "trozos"])("modo %s", async (modo) => {
      const { contexto, tocado } = ejecutar(fila, modo, "application/json", cuerpoJson());

      const respuesta = await fila.manejador(contexto);

      expect(respuesta.status).toBe(413);
      expect(await respuesta.json()).toEqual({ error: "cuerpo_demasiado_grande" });
      expect(tocado()).toBe(false);
    });
  });
});

describe("exportación con formulario sobre el tope responde 413 antes de la base", () => {
  it.each<Modo>(["longitud", "trozos"])("modo %s", async (modo) => {
    const fila: FilaBase = {
      nombre: "POST /api/exportacion",
      manejador: exportacion as Manejador,
      metodo: "POST",
      ruta: "/api/exportacion",
      rol: "jefatura",
    };
    const { contexto, tocado } = ejecutar(fila, modo, "application/x-www-form-urlencoded", cuerpoFormulario());

    const respuesta = await fila.manejador(contexto);

    expect(respuesta.status).toBe(413);
    expect(await respuesta.json()).toEqual({ error: "cuerpo_demasiado_grande" });
    expect(tocado()).toBe(false);
  });
});

describe("formularios de administración sobre el tope redirigen con aviso antes de la base", () => {
  describe.each(FILAS_FORMULARIO_ADMIN)("$nombre", (fila) => {
    it.each<Modo>(["longitud", "trozos"])("modo %s", async (modo) => {
      const { contexto, tocado } = ejecutar(fila, modo, "application/x-www-form-urlencoded", cuerpoFormulario());

      const respuesta = await fila.manejador(contexto);

      expect(respuesta.status).toBe(303);
      const destino = new URL(respuesta.headers.get("Location") ?? "", ORIGEN);
      expect(destino.searchParams.get("aviso")).toBe("cuerpo_demasiado_grande");
      expect(mocks.crearClienteAdmin).not.toHaveBeenCalled();
      expect(tocado()).toBe(false);
    });
  });
});

describe("cierre de sesión con formulario sobre el tope no cierra la sesión", () => {
  it.each<Modo>(["longitud", "trozos"])("modo %s", async (modo) => {
    const fila: FilaBase = {
      nombre: "POST /api/auth/logout",
      manejador: logout as Manejador,
      metodo: "POST",
      ruta: "/api/auth/logout",
    };
    const { contexto, tocado } = ejecutar(fila, modo, "application/x-www-form-urlencoded", cuerpoFormulario());

    const respuesta = await fila.manejador(contexto);

    expect(respuesta.status).toBe(302);
    expect(respuesta.headers.get("Location")).toBe("/login?error=cuerpo_demasiado_grande");
    expect(tocado()).toBe(false);
  });
});
