# [KIN-003] Implementation Plan

**Issue:** [#9](https://github.com/sebitabravo/kintumed/issues/9) · Carril B · Ola 2
**Goal:** Implementar autenticación con Supabase, manejo de sesión con cookies seguras vía `@supabase/ssr`, rol de usuario extraído del JWT y middleware de protección y RBAC en Astro.

**Scope:**
- Login con cookie segura vía `@supabase/ssr`.
- Rol cargado del JWT validado contra `USER_ROLES`.
- Middleware de sesión en Astro con protección de rutas y RBAC.
- Sesiones y middleware probados con Vitest.
- Cero secretos en el repositorio y solo datos sintéticos.
**Out of scope:** identificadores reales (RUT/nombres reales), integración con HIS hospitalario, GPS, firma electrónica.

---

### Task 1: Dependencias y Clientes de Infraestructura Supabase

**Files:**
- Modify: `package.json`
- Create: `src/lib/supabase/client.ts`
- Create: `src/lib/supabase/server.ts`
- Test: `src/lib/supabase/client.test.ts`

- [ ] **Step 1: Instalar dependencias `@supabase/supabase-js` y `@supabase/ssr`**
```bash
pnpm add @supabase/supabase-js @supabase/ssr
```

- [ ] **Step 2: Escribir test fallido para cliente browser y SSR**
```ts
// src/lib/supabase/client.test.ts
import { describe, expect, it } from "vitest";
import { crearClienteBrowser } from "./client";

describe("crearClienteBrowser", () => {
  it("crea una instancia de cliente Supabase con la configuración pública", () => {
    const cliente = crearClienteBrowser();
    expect(cliente).toBeDefined();
    expect(cliente.auth).toBeDefined();
  });
});
```

- [ ] **Step 3: Implementar adaptadores en `src/lib/supabase/`**
- [ ] **Step 4: Ejecutar tests y verificar que pasen**
```bash
pnpm test src/lib/supabase/client.test.ts
```

---

### Task 2: Módulo de Autenticación, JWT y Validación de Roles (TDD)

**Files:**
- Create: `src/lib/auth.ts`
- Test: `src/lib/auth.test.ts`

- [ ] **Step 1: Escribir tests para validación de roles y extracción de sesión**
```ts
// src/lib/auth.test.ts
import { describe, expect, it } from "vitest";
import { validarRolUsuario, obtenerRolDesdeClaims } from "./auth";

describe("auth: roles y sesión", () => {
  it("valida roles reconocidos en el sistema", () => {
    expect(validarRolUsuario("operadora")).toBe(true);
    expect(validarRolUsuario("admin")).toBe(true);
    expect(validarRolUsuario("rol_falso")).toBe(false);
  });

  it("extrae el rol desde los claims del token JWT", () => {
    const rol = obtenerRolDesdeClaims({ user_role: "tripulacion" });
    expect(rol).toBe("tripulacion");
  });
});
```

- [ ] **Step 2: Verificar fallo inicial de los tests (RED)**
- [ ] **Step 3: Implementar funciones en `src/lib/auth.ts` (GREEN)**
- [ ] **Step 4: Verificar que pasen todos los tests**
```bash
pnpm test src/lib/auth.test.ts
```

---

### Task 3: Middleware de Sesión y Protección de Rutas (RBAC)

**Files:**
- Create: `src/env.d.ts`
- Create: `src/middleware.ts`
- Test: `src/middleware.test.ts`

- [ ] **Step 1: Extender tipos en `src/env.d.ts` para `Astro.locals`**
- [ ] **Step 2: Escribir tests para middleware de rutas públicas y privadas**
- [ ] **Step 3: Implementar `src/middleware.ts` usando `defineMiddleware`**
- [ ] **Step 4: Verificar tests**
```bash
pnpm test src/middleware.test.ts
```

---

### Task 4: Formulario de Login Accesible y Endpoints de API

**Files:**
- Create: `src/pages/api/auth/login.ts`
- Create: `src/pages/api/auth/logout.ts`
- Create: `src/pages/login.astro`
- Test: `src/pages/login.test.ts`

- [ ] **Step 1: Escribir tests para endpoints de login y logout**
- [ ] **Step 2: Implementar endpoints con manejo de cookies seguras**
- [ ] **Step 3: Crear página de login accesible con Tailwind v4 y BannerNoClinico**
- [ ] **Step 4: Verificar tests**
```bash
pnpm test src/pages/login.test.ts
```

---

### Task 5: Documentación y Verificación Integral de Calidad

**Files:**
- Modify: `docs/configuracion-supabase.md`

- [ ] **Step 1: Documentar configuración de Auth en `docs/configuracion-supabase.md`**
- [ ] **Step 2: Ejecutar los 4 guardianes de calidad**
```bash
pnpm check
pnpm lint
pnpm test
pnpm build
```
- [ ] **Step 3: Inspeccionar diff para asegurar cero secretos y datos sintéticos**
