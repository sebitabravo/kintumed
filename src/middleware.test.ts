import { beforeEach, describe, expect, it, vi } from "vitest";
import type { APIContext, MiddlewareNext } from "astro";
import type { User } from "@supabase/supabase-js";
import {
  onRequest,
  esRutaPublica,
  obtenerRutaInicioPorRol,
  tienePermisoRuta,
  obtenerRolesPermitidos,
} from "./middleware";
import * as serverSupabase from "./lib/supabase/server";
import * as adminSupabase from "./lib/supabase/admin";
import { createSecurityHeaders } from "../astro.config.mjs";

function expectSecurityHeaders(headers: Headers): void {
  expect(headers.get("X-Content-Type-Options")).toBe("nosniff");
  expect(headers.get("Permissions-Policy")).toBe(
    "camera=(), microphone=(), geolocation=(), payment=(), usb=(), " +
    "accelerometer=(), gyroscope=(), magnetometer=(), browsing-topics=()",
  );
  expect(headers.get("Cross-Origin-Opener-Policy")).toBe("same-origin");
  expect(headers.get("Cross-Origin-Resource-Policy")).toBe("same-origin");
  expect(headers.get("X-Frame-Options")).toBe("DENY");
  expect(headers.get("X-Robots-Tag")).toBe("noindex, nofollow, noarchive");
  expect(headers.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
  const csp = headers.get("Content-Security-Policy");
  expect(csp?.split("; ")).toEqual(expect.arrayContaining([
    "default-src 'self'", "img-src 'self' data:", "font-src 'self'", "worker-src 'self'",
    "manifest-src 'self'", "frame-ancestors 'none'",
    "base-uri 'self'", "object-src 'none'", "form-action 'self'",
    "script-src 'self' 'unsafe-inline'", "script-src-attr 'none'", "style-src 'self' 'unsafe-inline'",
  ]));
  expect(csp).not.toContain("unsafe-eval");
}

it.each([
  ["https", "wss"],
  ["http", "ws"],
])("limita connect-src a la propia app y al origen de Supabase (%s)", (http, ws) => {
  const host = "supabase.example.test:8443";
  const headers = new Headers(createSecurityHeaders(`${http}://${host}/ruta`));
  expectSecurityHeaders(headers);
  const connect = headers.get("Content-Security-Policy")?.split("; ")
    .find((directive) => directive.startsWith("connect-src "));
  expect(connect).toBe(`connect-src 'self' ${http}://${host} ${ws}://${host}`);
});

describe("middleware helpers", () => {
  describe("esRutaPublica", () => {
    it("reconoce rutas públicas exactas", () => {
      expect(esRutaPublica("/")).toBe(true);
      expect(esRutaPublica("/login")).toBe(true);
      expect(esRutaPublica("/login/")).toBe(true);
      expect(esRutaPublica("/api/auth/login")).toBe(true);
      expect(esRutaPublica("/recuperar-clave")).toBe(true);
      expect(esRutaPublica("/api/auth/recuperar-clave")).toBe(true);
      expect(esRutaPublica("/auth/recuperacion")).toBe(true);
      // Sin endpoint /api/auth/callback en src/pages/api/auth (solo login/logout):
      // no debe quedar como ruta pública muerta.
      expect(esRutaPublica("/api/auth/callback")).toBe(false);
      expect(esRutaPublica("/api/auth/logout")).toBe(true);
    });

    it("reconoce solo las variantes exactas de la ruta pública de salud", () => {
      expect(esRutaPublica("/api/health")).toBe(true);
      expect(esRutaPublica("/api/health/")).toBe(true);
      expect(esRutaPublica("/api/health/extra")).toBe(false);
      expect(esRutaPublica("/api/healthcheck")).toBe(false);
    });

    it("abre /manual sin sesión, con y sin barra final, sin abrir rutas protegidas", () => {
      expect(esRutaPublica("/manual")).toBe(true);
      expect(esRutaPublica("/manual/")).toBe(true);
      expect(esRutaPublica("/consola")).toBe(false);
      expect(esRutaPublica("/pwa")).toBe(false);
      expect(esRutaPublica("/admin")).toBe(false);
    });

    it("reconoce activos estáticos y rutas internas de Astro", () => {
      expect(esRutaPublica("/favicon.ico")).toBe(true);
      expect(esRutaPublica("/robots.txt")).toBe(true);
      expect(esRutaPublica("/.well-known/security.txt")).toBe(true);
      expect(esRutaPublica("/manifest.webmanifest")).toBe(true);
      expect(esRutaPublica("/pwa/sin-conexion")).toBe(true);
      expect(esRutaPublica("/pwa/sin-conexion/")).toBe(true);
      expect(esRutaPublica("/_astro/main.css")).toBe(true);
      expect(esRutaPublica("/_astro/hoisted.js")).toBe(true);
      expect(esRutaPublica("/_image?href=foo")).toBe(true);
      expect(esRutaPublica("/logo.png")).toBe(true);
      expect(esRutaPublica("/icon.svg")).toBe(true);
    });

    it("identifica rutas privadas que requieren protección", () => {
      expect(esRutaPublica("/consola")).toBe(false);
      expect(esRutaPublica("/consola/solicitudes")).toBe(false);
      expect(esRutaPublica("/pwa")).toBe(false);
      expect(esRutaPublica("/pwa/traslado")).toBe(false);
      expect(esRutaPublica("/admin")).toBe(false);
      expect(esRutaPublica("/admin/usuarios")).toBe(false);
      expect(esRutaPublica("/api/solicitudes")).toBe(false);
      expect(esRutaPublica("/api/auth/token")).toBe(false);
      expect(esRutaPublica("/api/bandeja")).toBe(false);
    });

    it("nunca considera públicos los endpoints /api aunque terminen en una extensión estática", () => {
      expect(esRutaPublica("/api/sync.js")).toBe(false);
      expect(esRutaPublica("/api/export/reporte.svg")).toBe(false);
      expect(esRutaPublica("/api/auth/login")).toBe(true);
    });

    it("nunca considera públicas las rutas protegidas con extensiones estáticas (prevención de bypass)", () => {
      expect(esRutaPublica("/admin/test.js")).toBe(false);
      expect(esRutaPublica("/admin/secret.png")).toBe(false);
      expect(esRutaPublica("/consola/asset.png")).toBe(false);
      expect(esRutaPublica("/consola/estilo.css")).toBe(false);
      expect(esRutaPublica("/pwa/style.css")).toBe(false);
      expect(esRutaPublica("/pwa/script.js")).toBe(false);
    });
  });

  describe("obtenerRutaInicioPorRol", () => {
    it("devuelve la ruta de inicio adecuada para cada rol", () => {
      expect(obtenerRutaInicioPorRol("tripulacion")).toBe("/pwa");
      expect(obtenerRutaInicioPorRol("operadora")).toBe("/consola");
      expect(obtenerRutaInicioPorRol("gestor_cama")).toBe("/consola");
      expect(obtenerRutaInicioPorRol("jefatura")).toBe("/consola");
      expect(obtenerRutaInicioPorRol("auditor")).toBe("/consola");
      expect(obtenerRutaInicioPorRol("admin")).toBe("/admin");
    });
  });

  describe("obtenerRolesPermitidos y tienePermisoRuta", () => {
    it("aplica restricciones correctas por módulo", () => {
      expect(obtenerRolesPermitidos("/admin")).toEqual(["admin"]);
      expect(obtenerRolesPermitidos("/admin/usuarios")).toEqual(["admin"]);
      expect(obtenerRolesPermitidos("/pwa")).toEqual(["tripulacion", "admin"]);
      expect(obtenerRolesPermitidos("/pwa/traslados")).toEqual(["tripulacion", "admin"]);
      expect(obtenerRolesPermitidos("/consola")).toEqual([
        "operadora",
        "gestor_cama",
        "jefatura",
        "admin",
        "auditor",
      ]);
      expect(obtenerRolesPermitidos("/api/bandeja")).toEqual([
        "operadora",
        "gestor_cama",
        "jefatura",
        "admin",
        "auditor",
      ]);
    });

    it("evalúa correctamente tienePermisoRuta para roles autorizados", () => {
      expect(tienePermisoRuta("/consola", "operadora")).toBe(true);
      expect(tienePermisoRuta("/consola/123", "gestor_cama")).toBe(true);
      expect(tienePermisoRuta("/consola", "jefatura")).toBe(true);
      expect(tienePermisoRuta("/consola", "auditor")).toBe(true);
      expect(tienePermisoRuta("/consola", "admin")).toBe(true);
      expect(tienePermisoRuta("/pwa", "tripulacion")).toBe(true);
      expect(tienePermisoRuta("/pwa", "admin")).toBe(true);
      expect(tienePermisoRuta("/admin", "admin")).toBe(true);
    });

    it("rechaza roles no autorizados para rutas restringidas", () => {
      expect(tienePermisoRuta("/admin", "operadora")).toBe(false);
      expect(tienePermisoRuta("/admin", "tripulacion")).toBe(false);
      expect(tienePermisoRuta("/consola", "tripulacion")).toBe(false);
      expect(tienePermisoRuta("/pwa", "operadora")).toBe(false);
      expect(tienePermisoRuta("/pwa", "gestor_cama")).toBe(false);
    });

    it("abre la auditoría a Jefatura y Administrador sin tocar el resto de /admin", () => {
      expect(obtenerRolesPermitidos("/admin/auditoria")).toEqual(["jefatura", "admin"]);
      expect(obtenerRolesPermitidos("/api/admin/auditoria")).toEqual(["jefatura", "admin"]);
      expect(tienePermisoRuta("/admin/auditoria", "jefatura")).toBe(true);
      expect(tienePermisoRuta("/admin/auditoria", "admin")).toBe(true);
      expect(tienePermisoRuta("/api/admin/auditoria", "jefatura")).toBe(true);
      expect(tienePermisoRuta("/admin/auditoria", "operadora")).toBe(false);
      expect(tienePermisoRuta("/admin/auditoria", "tripulacion")).toBe(false);
      expect(tienePermisoRuta("/admin/auditoria", "auditor")).toBe(false);
      expect(tienePermisoRuta("/api/admin/auditoria", "auditor")).toBe(false);
      expect(obtenerRolesPermitidos("/admin/usuarios")).toEqual(["admin"]);
      expect(tienePermisoRuta("/admin", "jefatura")).toBe(false);
    });

    it("deniega acceso a rutas protegidas no listadas", () => {
      expect(tienePermisoRuta("/otra-ruta-protegida", "operadora")).toBe(false);
    });

    it("permite /logout a cualquier rol autenticado", () => {
      expect(tienePermisoRuta("/logout", "tripulacion")).toBe(true);
      expect(tienePermisoRuta("/logout", "operadora")).toBe(true);
      expect(tienePermisoRuta("/logout", "gestor_cama")).toBe(true);
      expect(tienePermisoRuta("/logout", "jefatura")).toBe(true);
      expect(tienePermisoRuta("/logout", "auditor")).toBe(true);
      expect(tienePermisoRuta("/logout", "admin")).toBe(true);
    });

    it("permite /api/solicitudes solo a operadora", () => {
      expect(tienePermisoRuta("/api/solicitudes", "operadora")).toBe(true);
      expect(tienePermisoRuta("/api/solicitudes", "gestor_cama")).toBe(false);
      expect(tienePermisoRuta("/api/solicitudes", "tripulacion")).toBe(false);
      expect(tienePermisoRuta("/api/solicitudes", "jefatura")).toBe(false);
      expect(tienePermisoRuta("/api/solicitudes", "auditor")).toBe(false);
      expect(tienePermisoRuta("/api/solicitudes", "admin")).toBe(false);
    });

    it("mantiene /api/solicitudes/evaluacion solo para operadora por el prefijo", () => {
      expect(tienePermisoRuta("/api/solicitudes/evaluacion", "operadora")).toBe(true);
      expect(tienePermisoRuta("/api/solicitudes/evaluacion", "gestor_cama")).toBe(false);
      expect(tienePermisoRuta("/api/solicitudes/evaluacion", "jefatura")).toBe(false);
      expect(tienePermisoRuta("/api/solicitudes/evaluacion", "auditor")).toBe(false);
    });

    it("permite /api/intentos-cama solo a gestor_cama", () => {
      expect(tienePermisoRuta("/api/intentos-cama", "gestor_cama")).toBe(true);
      expect(tienePermisoRuta("/api/intentos-cama", "operadora")).toBe(false);
      expect(tienePermisoRuta("/api/intentos-cama", "tripulacion")).toBe(false);
    });

    it("permite /api/suspensiones-cama solo a gestor_cama", () => {
      expect(tienePermisoRuta("/api/suspensiones-cama", "gestor_cama")).toBe(true);
      expect(tienePermisoRuta("/api/suspensiones-cama", "operadora")).toBe(false);
      expect(tienePermisoRuta("/api/suspensiones-cama", "tripulacion")).toBe(false);
    });

    it("permite /api/bandeja a los cinco roles de consola, nunca a tripulación", () => {
      for (const rol of ["operadora", "gestor_cama", "jefatura", "admin", "auditor"] as const) {
        expect(tienePermisoRuta("/api/bandeja", rol)).toBe(true);
      }
      expect(tienePermisoRuta("/api/bandeja", "tripulacion")).toBe(false);
    });

    it("permite /api/exportacion a jefatura, admin y auditor", () => {
      for (const rol of ["jefatura", "admin", "auditor"] as const) {
        expect(tienePermisoRuta("/api/exportacion", rol)).toBe(true);
      }
      expect(tienePermisoRuta("/api/exportacion", "operadora")).toBe(false);
      expect(tienePermisoRuta("/api/exportacion", "tripulacion")).toBe(false);
    });

    it("limita la generación POST de exportaciones a jefatura y conserva la lectura", () => {
      expect(obtenerRolesPermitidos("/api/exportacion/", "POST")).toEqual(["jefatura"]);
      expect(tienePermisoRuta("/api/exportacion", "jefatura", "POST")).toBe(true);
      expect(tienePermisoRuta("/api/exportacion", "admin", "POST")).toBe(false);
      expect(tienePermisoRuta("/api/exportacion", "auditor", "POST")).toBe(false);
      expect(tienePermisoRuta("/api/exportacion", "auditor", "GET")).toBe(true);
    });

    it("permite el token efímero a cualquier rol autenticado, incluida tripulación", () => {
      for (const rol of [
        "operadora",
        "gestor_cama",
        "jefatura",
        "admin",
        "auditor",
        "tripulacion",
      ] as const) {
        expect(tienePermisoRuta("/api/auth/token", rol)).toBe(true);
      }
    });

    it("permite /api/sync solo a tripulacion (KIN-018)", () => {
      expect(obtenerRolesPermitidos("/api/sync")).toEqual(["tripulacion"]);
      expect(tienePermisoRuta("/api/sync", "tripulacion")).toBe(true);
      for (const rol of ["operadora", "gestor_cama", "jefatura", "admin", "auditor"] as const) {
        expect(tienePermisoRuta("/api/sync", rol)).toBe(false);
      }
    });

    it("restringe /consola/indicadores y /api/indicadores solo a jefatura", () => {
      expect(obtenerRolesPermitidos("/consola/indicadores")).toEqual(["jefatura"]);
      expect(obtenerRolesPermitidos("/api/indicadores")).toEqual(["jefatura"]);
      expect(tienePermisoRuta("/consola/indicadores", "jefatura")).toBe(true);
      expect(tienePermisoRuta("/consola/indicadores", "auditor")).toBe(false);
      expect(tienePermisoRuta("/consola/indicadores", "operadora")).toBe(false);
      expect(tienePermisoRuta("/api/indicadores", "admin")).toBe(false);
    });
  });
});

describe("onRequest middleware", () => {
  // Admin con factor TOTP verificado y sesión aal2 (ASVS V4.3.1): único estado que llega a /admin.
  const crearUsuarioAdminConSegundoFactor = (id: string): User => ({
    ...crearUsuario(id, "admin"),
    factors: [{ id: "factor-totp", status: "verified", factor_type: "totp" }],
  } as unknown as User);
  const sesionAal2 = (id: string) => ({
    user: { id },
    expires_at: 1_900_000_000,
    access_token: `x.${Buffer.from(JSON.stringify({ sub: id, aal: "aal2" })).toString("base64url")}.y`,
  });

  let mockNext: MiddlewareNext;
  let mockRedirect: ReturnType<typeof vi.fn>;
  let mockGetUser: ReturnType<typeof vi.fn>;
  let mockGetSession: ReturnType<typeof vi.fn>;
  let insertarAuditoria: ReturnType<typeof vi.fn>;

  const crearUsuario = (id: string, rol?: string): User => ({
    id,
    app_metadata: rol ? { role: rol } : {},
    user_metadata: {},
    aud: "authenticated",
    created_at: new Date().toISOString(),
    email: `${rol ?? "test"}@kintumed.local`,
  });

  const crearContexto = (pathname: string, method = "GET"): APIContext => {
    const url = new URL(`http://localhost:4321${pathname}`);
    mockRedirect = vi.fn((destino: string, status = 302) => {
      return new Response(null, {
        status,
        headers: { Location: destino },
      });
    });

    const context = {
      url,
      request: new Request(url, { method }),
      cookies: {
        get: vi.fn(),
        set: vi.fn(),
        delete: vi.fn(),
      },
      locals: {} as App.Locals,
      redirect: mockRedirect,
    } as unknown as APIContext;

    return context;
  };

  beforeEach(() => {
    vi.restoreAllMocks();
    mockNext = vi.fn(async () => new Response("OK", { status: 200 }));
    mockGetUser = vi.fn().mockResolvedValue({ data: { user: null }, error: null });
    mockGetSession = vi.fn().mockResolvedValue({ data: { session: null }, error: null });

    vi.spyOn(serverSupabase, "crearClienteServidor").mockReturnValue({
      auth: {
        getUser: mockGetUser,
        getSession: mockGetSession,
      },
    } as unknown as ReturnType<typeof serverSupabase.crearClienteServidor>);

    insertarAuditoria = vi.fn().mockResolvedValue({ error: null });
    vi.spyOn(adminSupabase, "crearClienteAdmin").mockReturnValue({
      from: vi.fn(() => ({ insert: insertarAuditoria })),
    } as unknown as ReturnType<typeof adminSupabase.crearClienteAdmin>);
  });

  it("expone el vencimiento solo tras validar al mismo usuario", async () => {
    mockGetUser.mockResolvedValueOnce({ data: { user: crearUsuario("u", "tripulacion") }, error: null });
    mockGetSession.mockResolvedValueOnce({
      data: { session: { user: { id: "u" }, expires_at: 1_900_000_000 } }, error: null,
    });
    const context = crearContexto("/pwa");
    await onRequest(context, mockNext);
    expect(context.locals.sesionExpiraEn).toBe(1_900_000_000);
    expect(mockGetSession).toHaveBeenCalledTimes(1);
    expect(mockGetUser.mock.invocationCallOrder[0]).toBeLessThan(mockGetSession.mock.invocationCallOrder[0]!);
  });

  it("no publica el vencimiento de otra sesión distinta del usuario validado", async () => {
    mockGetUser.mockResolvedValueOnce({ data: { user: crearUsuario("u", "tripulacion") }, error: null });
    mockGetSession.mockResolvedValueOnce({
      data: { session: { user: { id: "otro" }, expires_at: 1_900_000_000 } }, error: null,
    });
    const context = crearContexto("/pwa");
    await onRequest(context, mockNext);
    expect(context.locals.sesionExpiraEn).toBeUndefined();
  });

  it("limpia el vencimiento sin usuario validado", async () => {
    const context = crearContexto("/");
    Object.assign(context.locals, { sesionExpiraEn: 1_900_000_000 });
    await onRequest(context, mockNext);
    expect(context.locals.sesionExpiraEn).toBeUndefined();
    expect(mockGetSession).not.toHaveBeenCalled();
  });

  it("deja ver la página 404 sin sesión en vez de redirigir", async () => {
    const context = Object.assign(crearContexto("/no-existe"), { routePattern: "/404" });
    await onRequest(context, mockNext);

    expect(mockNext).toHaveBeenCalled();
    expect(mockRedirect).not.toHaveBeenCalled();
  });

  it("una API inexistente sin sesión sigue respondiendo 401", async () => {
    const context = Object.assign(crearContexto("/api/no-existe"), { routePattern: "/404" });
    const respuesta = (await onRequest(context, mockNext)) as Response;

    expect(respuesta.status).toBe(401);
    expect(mockNext).not.toHaveBeenCalled();
  });

  it("permite acceso a ruta pública sin autenticación e inyecta supabase y user: null", async () => {
    const context = crearContexto("/");
    const res = await onRequest(context, mockNext);

    expect(res).toBeInstanceOf(Response);
    expect((res as Response).status).toBe(200);
    expect(mockNext).toHaveBeenCalledTimes(1);
    expect(mockRedirect).not.toHaveBeenCalled();
    expect(context.locals.supabase).toBeDefined();
    expect(context.locals.user).toBeNull();
  });

  it("permite acceso a activos estáticos sin autenticación", async () => {
    const context = crearContexto("/_astro/bundle.js");
    const res = await onRequest(context, mockNext);

    expect(res).toBeInstanceOf(Response);
    expect((res as Response).status).toBe(200);
    expect(mockNext).toHaveBeenCalledTimes(1);
    expect(mockRedirect).not.toHaveBeenCalled();
  });

  it.each(["/", "/consola", "/_astro/bundle.js"])("añade cabeceras de seguridad a %s", async (ruta) => {
    const res = (await onRequest(crearContexto(ruta), mockNext)) as Response;
    expectSecurityHeaders(res.headers);
  });

  it.each(["/api/health", "/api/health/", "/estado", "/estado/", "/manual", "/manual/"])(
    "deja pasar a un anónimo en %s sin consultar Auth", async (ruta) => {
      const res = (await onRequest(crearContexto(ruta), mockNext)) as Response;

      expect(res.status).toBe(200);
      expect(mockNext).toHaveBeenCalledTimes(1);
      expect(mockRedirect).not.toHaveBeenCalled();
      expect(serverSupabase.crearClienteServidor).not.toHaveBeenCalled();
      expect(mockGetUser).not.toHaveBeenCalled();
      expectSecurityHeaders(res.headers);
    },
  );

  it.each(["/api/bandeja", "/api/health/extra", "/api/estado/sondas"])(
    "mantiene el 401 sin sesión para %s", async (ruta) => {
      const res = (await onRequest(crearContexto(ruta), mockNext)) as Response;

      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: "sesion_requerida" });
      expect(mockGetUser).toHaveBeenCalledTimes(1);
      expect(mockNext).not.toHaveBeenCalled();
    },
  );

  it("no consulta Supabase Auth para activos estáticos", async () => {
    await onRequest(crearContexto("/_astro/bundle.js"), mockNext);

    expect(serverSupabase.crearClienteServidor).not.toHaveBeenCalled();
    expect(mockGetUser).not.toHaveBeenCalled();
  });

  it("crea el cliente con la petición y las cookies del contexto", async () => {
    const context = crearContexto("/");
    await onRequest(context, mockNext);

    expect(serverSupabase.crearClienteServidor).toHaveBeenCalledWith(
      expect.objectContaining({ request: context.request, cookies: context.cookies }),
    );
  });

  it("impide la caché HTTP de una vista PWA autenticada aunque no refresque la sesión", async () => {
    mockGetUser.mockResolvedValueOnce({ data: { user: crearUsuario("u", "tripulacion") }, error: null });
    const respuesta = await onRequest(crearContexto("/pwa/atenciones"), mockNext) as Response;
    expect(respuesta.status).toBe(200);
    expect(respuesta.headers.get("Cache-Control")).toBe("private, no-store");
  });

  it.each([
    ["/consola", "operadora", 200],
    ["/consola", undefined, 302],
  ] as const)(
    "aplica a la respuesta de %s las cabeceras anticaché que @supabase/ssr entrega al refrescar la sesión",
    async (ruta, rol, status) => {
      mockGetUser.mockResolvedValueOnce({ data: { user: rol ? crearUsuario("u", rol) : null }, error: null });
      vi.mocked(serverSupabase.crearClienteServidor).mockImplementationOnce(({ cabeceras }) => {
        cabeceras.set("Cache-Control", "private, no-cache, no-store, must-revalidate, max-age=0");
        return { auth: { getUser: mockGetUser, getSession: mockGetSession } } as unknown as ReturnType<typeof serverSupabase.crearClienteServidor>;
      });

      const res = (await onRequest(crearContexto(ruta), mockNext)) as Response;

      expect(res.status).toBe(status);
      expect(res.headers.get("cache-control")).toBe("private, no-cache, no-store, must-revalidate, max-age=0");
    },
  );

  it("redirige a /login cuando se accede a ruta protegida sin sesión", async () => {
    const context = crearContexto("/consola");
    const res = await onRequest(context, mockNext);

    expect(res).toBeInstanceOf(Response);
    expect((res as Response).status).toBe(302);
    expect(mockRedirect).toHaveBeenCalledWith("/login");
    expect(mockNext).not.toHaveBeenCalled();
  });

  it("sirve /manual sin sesión y mantiene /consola protegida", async () => {
    for (const ruta of ["/manual", "/manual/"]) {
      const contextoManual = crearContexto(ruta);
      const resManual = (await onRequest(contextoManual, mockNext)) as Response;
      expect(resManual.status).toBe(200);
      expect(mockNext).toHaveBeenCalled();
      expect(contextoManual.redirect).not.toHaveBeenCalled();
      vi.mocked(mockNext).mockClear();
    }

    const contextoConsola = crearContexto("/consola");
    const resConsola = (await onRequest(contextoConsola, mockNext)) as Response;
    expect(resConsola.status).toBe(302);
    expect(contextoConsola.redirect).toHaveBeenCalledWith("/login");
    expect(mockNext).not.toHaveBeenCalled();
  });

  it("conserva no-referrer y no-store en la confirmación del enlace de recuperación", async () => {
    const contexto = crearContexto("/recuperar-clave?token_hash=token-opaco&type=recovery");
    mockNext = vi.fn(async () => new Response("confirmación", {
      status: 200,
      headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" },
    }));

    const respuesta = await onRequest(contexto, mockNext) as Response;

    expect(respuesta.headers.get("Cache-Control")).toBe("no-store");
    expect(respuesta.headers.get("Referrer-Policy")).toBe("no-referrer");
  });

  it("redirige a /login cuando se accede a /pwa sin sesión", async () => {
    const context = crearContexto("/pwa");
    const res = await onRequest(context, mockNext);

    expect(res).toBeInstanceOf(Response);
    expect((res as Response).status).toBe(302);
    expect(mockRedirect).toHaveBeenCalledWith("/login");
    expect(mockNext).not.toHaveBeenCalled();
  });

  it("exige autenticación y redirige a /login para rutas protegidas con extensiones de archivo", async () => {
    const contextAdmin = crearContexto("/admin/test.js");
    const resAdmin = await onRequest(contextAdmin, mockNext);
    expect(resAdmin).toBeInstanceOf(Response);
    expect((resAdmin as Response).status).toBe(302);
    expect(mockRedirect).toHaveBeenCalledWith("/login");

    const contextConsola = crearContexto("/consola/asset.png");
    const resConsola = await onRequest(contextConsola, mockNext);
    expect(resConsola).toBeInstanceOf(Response);
    expect((resConsola as Response).status).toBe(302);
    expect(mockRedirect).toHaveBeenCalledWith("/login");

    const contextPwa = crearContexto("/pwa/style.css");
    const resPwa = await onRequest(contextPwa, mockNext);
    expect(resPwa).toBeInstanceOf(Response);
    expect((resPwa as Response).status).toBe(302);
    expect(mockRedirect).toHaveBeenCalledWith("/login");

    expect(mockNext).not.toHaveBeenCalled();
  });

  it("permite acceso a ruta protegida y pobla locals.user con sesión válida", async () => {
    const user = crearUsuario("user-1", "operadora");
    mockGetUser.mockResolvedValueOnce({ data: { user }, error: null });

    const context = crearContexto("/consola");
    const res = await onRequest(context, mockNext);

    expect(res).toBeInstanceOf(Response);
    expect((res as Response).status).toBe(200);
    expect(mockNext).toHaveBeenCalledTimes(1);
    expect(mockRedirect).not.toHaveBeenCalled();
    expect(context.locals.user).not.toBeNull();
    expect(context.locals.user?.id).toBe("user-1");
    expect(context.locals.user?.rol).toBe("operadora");
    expect(context.locals.user?.email).toBe("operadora@kintumed.local");
  });

  it("redirige a la vista inicial del rol para una ruta protegida no listada", async () => {
    const user = crearUsuario("user-op", "operadora");
    mockGetUser.mockResolvedValueOnce({ data: { user }, error: null });

    const context = crearContexto("/ruta-no-listada");
    const res = await onRequest(context, mockNext);

    expect(res).toBeInstanceOf(Response);
    expect((res as Response).status).toBe(302);
    expect(mockRedirect).toHaveBeenCalledWith("/consola");
    expect(mockNext).not.toHaveBeenCalled();
  });

  it.each(["tripulacion", "operadora", "gestor_cama", "jefatura", "auditor", "admin"] as const)(
    "permite /logout al rol autenticado %s",
    async (rol) => {
      const user = crearUsuario(`user-${rol}`, rol);
      mockGetUser.mockResolvedValueOnce({ data: { user }, error: null });

      const context = crearContexto("/logout");
      const res = await onRequest(context, mockNext);

      expect(res).toBeInstanceOf(Response);
      expect((res as Response).status).toBe(200);
      expect(mockNext).toHaveBeenCalledTimes(1);
      expect(mockRedirect).not.toHaveBeenCalled();
    },
  );

  it("responde JSON 401 y 403 en POST /api/solicitudes y deja pasar a operadora", async () => {
    const contextoSinSesion = crearContexto("/api/solicitudes");
    contextoSinSesion.request = new Request(contextoSinSesion.url, { method: "POST" });
    const resSinSesion = await onRequest(contextoSinSesion, mockNext);

    expect((resSinSesion as Response).status).toBe(401);
    expect((resSinSesion as Response).headers.get("content-type")).toContain("application/json");
    expect(await (resSinSesion as Response).json()).toEqual({ error: "sesion_requerida" });
    expect(mockRedirect).not.toHaveBeenCalled();
    expect(mockNext).not.toHaveBeenCalled();

    const tripulacion = crearUsuario("user-trip", "tripulacion");
    mockGetUser.mockResolvedValueOnce({ data: { user: tripulacion }, error: null });
    const contextoTripulacion = crearContexto("/api/solicitudes");
    contextoTripulacion.request = new Request(contextoTripulacion.url, { method: "POST" });
    const resTripulacion = await onRequest(contextoTripulacion, mockNext);

    expect((resTripulacion as Response).status).toBe(403);
    expect((resTripulacion as Response).headers.get("content-type")).toContain("application/json");
    expect(await (resTripulacion as Response).json()).toEqual({ error: "rol_no_autorizado" });
    expect(mockRedirect).not.toHaveBeenCalled();
    expect(mockNext).not.toHaveBeenCalled();

    const user = crearUsuario("user-op", "operadora");
    mockGetUser.mockResolvedValueOnce({ data: { user }, error: null });
    const context = crearContexto("/api/solicitudes");
    context.request = new Request(context.url, { method: "POST" });
    const res = await onRequest(context, mockNext);

    expect((res as Response).status).toBe(200);
    expect(mockNext).toHaveBeenCalledTimes(1);
  });

  it("responde JSON 401/403 en POST /api/intentos-cama y deja pasar a gestor_cama", async () => {
    const contextoSinSesion = crearContexto("/api/intentos-cama");
    contextoSinSesion.request = new Request(contextoSinSesion.url, { method: "POST" });
    const resSinSesion = (await onRequest(contextoSinSesion, mockNext)) as Response;
    expect(resSinSesion.status).toBe(401);
    expect(resSinSesion.headers.get("content-type")).toContain("application/json");
    expect(await resSinSesion.json()).toEqual({ error: "sesion_requerida" });

    for (const rol of ["tripulacion", "operadora"] as const) {
      mockGetUser.mockResolvedValueOnce({ data: { user: crearUsuario(`user-${rol}`, rol) }, error: null });
      const contexto = crearContexto("/api/intentos-cama");
      contexto.request = new Request(contexto.url, { method: "POST" });
      const respuesta = (await onRequest(contexto, mockNext)) as Response;
      expect(respuesta.status).toBe(403);
      expect(respuesta.headers.get("content-type")).toContain("application/json");
      expect(await respuesta.json()).toEqual({ error: "rol_no_autorizado" });
    }

    mockGetUser.mockResolvedValueOnce({ data: { user: crearUsuario("user-gc", "gestor_cama") }, error: null });
    const contextoGestor = crearContexto("/api/intentos-cama");
    contextoGestor.request = new Request(contextoGestor.url, { method: "POST" });
    const resGestor = (await onRequest(contextoGestor, mockNext)) as Response;
    expect(resGestor.status).toBe(200);
    expect(mockNext).toHaveBeenCalledTimes(1);
    expect(mockRedirect).not.toHaveBeenCalled();
  });

  it("responde JSON 401/403 en POST /api/suspensiones-cama y deja pasar a gestor_cama", async () => {
    const contextoSinSesion = crearContexto("/api/suspensiones-cama");
    contextoSinSesion.request = new Request(contextoSinSesion.url, { method: "POST" });
    const resSinSesion = (await onRequest(contextoSinSesion, mockNext)) as Response;
    expect(resSinSesion.status).toBe(401);
    expect(await resSinSesion.json()).toEqual({ error: "sesion_requerida" });

    for (const rol of ["tripulacion", "operadora"] as const) {
      mockGetUser.mockResolvedValueOnce({ data: { user: crearUsuario(`user-${rol}`, rol) }, error: null });
      const contexto = crearContexto("/api/suspensiones-cama");
      contexto.request = new Request(contexto.url, { method: "POST" });
      const respuesta = (await onRequest(contexto, mockNext)) as Response;
      expect(respuesta.status).toBe(403);
      expect(await respuesta.json()).toEqual({ error: "rol_no_autorizado" });
    }

    mockGetUser.mockResolvedValueOnce({ data: { user: crearUsuario("user-gc", "gestor_cama") }, error: null });
    const contextoGestor = crearContexto("/api/suspensiones-cama");
    contextoGestor.request = new Request(contextoGestor.url, { method: "POST" });
    const resGestor = (await onRequest(contextoGestor, mockNext)) as Response;
    expect(resGestor.status).toBe(200);
    expect(mockNext).toHaveBeenCalledTimes(1);
    expect(mockRedirect).not.toHaveBeenCalled();
  });

  it("redirige a vista inicial del rol cuando usuario autenticado visita /login", async () => {
    const user = crearUsuario("user-trip", "tripulacion");
    mockGetUser.mockResolvedValueOnce({ data: { user }, error: null });

    const context = crearContexto("/login");
    const res = await onRequest(context, mockNext);

    expect(res).toBeInstanceOf(Response);
    expect((res as Response).status).toBe(302);
    expect(mockRedirect).toHaveBeenCalledWith("/pwa");
    expect(mockNext).not.toHaveBeenCalled();
  });

  it("redirige a vista inicial del rol cuando usuario intenta acceder a módulo no autorizado", async () => {
    // tripulacion intentando entrar a /consola
    const userTripulacion = crearUsuario("user-trip", "tripulacion");
    mockGetUser.mockResolvedValueOnce({ data: { user: userTripulacion }, error: null });

    const context = crearContexto("/consola");
    const res = await onRequest(context, mockNext);

    expect(res).toBeInstanceOf(Response);
    expect((res as Response).status).toBe(302);
    expect(mockRedirect).toHaveBeenCalledWith("/pwa");
    expect(mockNext).not.toHaveBeenCalled();
  });

  it("redirige a /consola cuando operadora intenta acceder a /admin", async () => {
    const userOperadora = crearUsuario("user-op", "operadora");
    mockGetUser.mockResolvedValueOnce({ data: { user: userOperadora }, error: null });

    const context = crearContexto("/admin");
    const res = await onRequest(context, mockNext);

    expect(res).toBeInstanceOf(Response);
    expect((res as Response).status).toBe(302);
    expect(mockRedirect).toHaveBeenCalledWith("/consola");
    expect(mockNext).not.toHaveBeenCalled();
  });

  it("permite acceso a /admin únicamente a rol admin", async () => {
    const userAdmin = crearUsuarioAdminConSegundoFactor("user-adm");
    mockGetUser.mockResolvedValueOnce({ data: { user: userAdmin }, error: null });
    mockGetSession.mockResolvedValueOnce({ data: { session: sesionAal2("user-adm") }, error: null });

    const context = crearContexto("/admin");
    const res = await onRequest(context, mockNext);

    expect(res).toBeInstanceOf(Response);
    expect((res as Response).status).toBe(200);
    expect(mockNext).toHaveBeenCalledTimes(1);
    expect(mockRedirect).not.toHaveBeenCalled();
  });

  it("trata usuario con rol inválido o no reconocido como no autenticado y redirige", async () => {
    const userInvalido = crearUsuario("user-fake", "rol_inexistente");
    mockGetUser.mockResolvedValueOnce({ data: { user: userInvalido }, error: null });

    const context = crearContexto("/consola");
    const res = await onRequest(context, mockNext);

    expect(res).toBeInstanceOf(Response);
    expect((res as Response).status).toBe(302);
    expect(mockRedirect).toHaveBeenCalledWith("/login");
    expect(context.locals.user).toBeNull();
  });

  it("maneja fallo o excepción en getUser manteniendo locals.user en null", async () => {
    mockGetUser.mockRejectedValueOnce(new Error("Supabase network error"));

    const context = crearContexto("/consola");
    const res = await onRequest(context, mockNext);

    expect(res).toBeInstanceOf(Response);
    expect((res as Response).status).toBe(302);
    expect(mockRedirect).toHaveBeenCalledWith("/login");
    expect(context.locals.user).toBeNull();
  });

  it("registra en auditoría la denegación de tripulación a /admin y redirige a su vista (CP-16)", async () => {
    mockGetUser.mockResolvedValueOnce({ data: { user: crearUsuario("user-trip", "tripulacion") }, error: null });
    const context = Object.assign(crearContexto("/admin"), {
      clientAddress: "203.0.113.7",
      request: new Request("http://localhost:4321/admin", { headers: { "user-agent": "navegador-sintetico" } }),
    });

    const res = (await onRequest(context, mockNext)) as Response;

    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toBe("/pwa");
    expect(mockNext).not.toHaveBeenCalled();
    expect(insertarAuditoria).toHaveBeenCalledWith({
      usuario_id: "user-trip",
      accion: "acceso_denegado",
      recurso: "/admin",
      resultado: "rechazo",
      ip: "203.0.113.7",
      user_agent: "navegador-sintetico",
      ocurrido_en: expect.any(String),
    });
  });

  it("registra en auditoría la denegación de tripulación al historial de consola", async () => {
    mockGetUser.mockResolvedValueOnce({ data: { user: crearUsuario("user-trip", "tripulacion") }, error: null });
    const context = Object.assign(crearContexto("/consola/historial/solicitud-sintetica"), {
      clientAddress: "203.0.113.7",
      request: new Request("http://localhost:4321/consola/historial/solicitud-sintetica", {
        headers: { "user-agent": "navegador-sintetico" },
      }),
    });

    const res = (await onRequest(context, mockNext)) as Response;

    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toBe("/pwa");
    expect(mockNext).not.toHaveBeenCalled();
    expect(insertarAuditoria).toHaveBeenCalledWith(
      expect.objectContaining({
        usuario_id: "user-trip",
        accion: "acceso_denegado",
        recurso: "/consola/historial/solicitud-sintetica",
        resultado: "rechazo",
      }),
    );
  });

  it("responde 403 JSON y registra la denegación de tripulación en la API de otro rol", async () => {
    mockGetUser.mockResolvedValueOnce({ data: { user: crearUsuario("user-trip", "tripulacion") }, error: null });

    const res = (await onRequest(crearContexto("/api/solicitudes"), mockNext)) as Response;

    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: "rol_no_autorizado" });
    expect(insertarAuditoria).toHaveBeenCalledWith(
      expect.objectContaining({ usuario_id: "user-trip", accion: "acceso_denegado", recurso: "/api/solicitudes" }),
    );
  });

  it.each(["admin", "auditor"] as const)(
    "registra la denegación de %s al generar una exportación",
    async (rol) => {
      mockGetUser.mockResolvedValueOnce({ data: { user: crearUsuario(`user-${rol}`, rol) }, error: null });
      const context = Object.assign(crearContexto("/api/exportacion", "POST"), {
        clientAddress: "203.0.113.7",
      });

      const res = (await onRequest(context, mockNext)) as Response;

      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: "rol_no_autorizado" });
      expect(mockNext).not.toHaveBeenCalled();
      expect(insertarAuditoria).toHaveBeenCalledWith(
        expect.objectContaining({
          usuario_id: `user-${rol}`,
          accion: "acceso_denegado",
          recurso: "/api/exportacion",
          resultado: "rechazo",
        }),
      );
    },
  );

  it("mantiene la redirección si la auditoría falla y deja el error en consola", async () => {
    const errorConsola = vi.spyOn(console, "error").mockImplementation(() => {});
    insertarAuditoria.mockResolvedValueOnce({ error: { message: "sin conexión" } });
    mockGetUser.mockResolvedValueOnce({ data: { user: crearUsuario("user-trip", "tripulacion") }, error: null });

    const res = (await onRequest(crearContexto("/admin"), mockNext)) as Response;

    expect(res.status).toBe(302);
    expect(res.headers.get("Location")).toBe("/pwa");
    expect(errorConsola).toHaveBeenCalledWith("[middleware] auditoria_acceso no disponible", expect.any(Error));
  });

  it("no registra auditoría para visitas sin sesión ni para accesos permitidos", async () => {
    await onRequest(crearContexto("/admin"), mockNext);
    mockGetUser.mockResolvedValueOnce({ data: { user: crearUsuarioAdminConSegundoFactor("user-adm") }, error: null });
    mockGetSession.mockResolvedValueOnce({ data: { session: sesionAal2("user-adm") }, error: null });
    await onRequest(crearContexto("/admin"), mockNext);

    expect(mockNext).toHaveBeenCalledTimes(1);
    expect(insertarAuditoria).not.toHaveBeenCalled();
  });

  it("agrega Content-Disposition en JSON de /api sin sobrescribir descargas CSV/XLSX", async () => {
    mockGetUser.mockResolvedValue({
      data: { user: crearUsuario("u1", "jefatura") },
      error: null,
    });
    mockGetSession.mockResolvedValue({ data: { session: null }, error: null });

    const jsonRes = (await onRequest(
      crearContexto("/api/indicadores"),
      vi.fn(async () => new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } })),
    )) as Response;
    expect(jsonRes.headers.get("Content-Disposition")).toBe('attachment; filename="api.json"');

    const csvRes = (await onRequest(
      crearContexto("/api/admin/auditoria?formato=csv"),
      vi.fn(async () => new Response("csv", {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": 'attachment; filename="auditoria-accesos.csv"',
        },
      })),
    )) as Response;
    expect(csvRes.headers.get("Content-Disposition")).toBe('attachment; filename="auditoria-accesos.csv"');
  });
});

describe("RBAC de /api/admin (KIN-028, CU-13 y CU-14)", () => {
  it("permite solo al rol admin en usuarios y catálogos", () => {
    expect(obtenerRolesPermitidos("/api/admin/usuarios")).toEqual(["admin"]);
    expect(obtenerRolesPermitidos("/api/admin/catalogos/recinto/3/vigencia")).toEqual(["admin"]);
    expect(tienePermisoRuta("/api/admin/usuarios", "admin")).toBe(true);
  });

  it.each(["operadora", "gestor_cama", "tripulacion", "jefatura", "auditor"] as const)(
    "rechaza a %s en /api/admin",
    (rol) => {
      expect(tienePermisoRuta("/api/admin/usuarios", rol)).toBe(false);
    },
  );

  it("no confunde un prefijo parecido con la ruta administrativa", () => {
    expect(obtenerRolesPermitidos("/api/administracion")).toBeNull();
  });
});
