# [KIN-006] Implementation Plan

> **Estado (15-oct-2026): Tasks 1 a 7 completas y verificadas; Task 8 en curso.**
>
> - **Arreglo de infraestructura aplicado con autorización del equipo.** `tests/integration/_procesos.ts` define
>   `opcionesSpawn(plataforma) → { shell: plataforma === "win32" }`, usado en las tres llamadas afectadas
>   (`_bootstrap.ts`: `resolveLocalStack` y `runCommand`; `esquema.test.ts`: `precheckLocalServices`).
>   `tests/integration/_procesos.test.ts` fija el contrato: `darwin` y `linux` devuelven `shell: false`, así que
>   macOS y Linux quedan idénticos a antes. Sin ese arreglo, `pnpm test:integration` no arrancaba en Windows.
>   `scripts/seed/entorno.ts` lleva su propio `opcionesPnpm()` por el mismo motivo del shim.
> - **Defecto de la semilla corregido:** el seed generaba `PAC-0001..0150` y chocaba con los fixtures de
>   `tests/integration/_bootstrap.ts`, que reservan `PAC-0001..0004` y no podían insertar (`codigo_sintetico` es
>   único). Los pacientes del seed arrancan en `PAC-1001` (`PACIENTE_BASE` en `scripts/seed/semilla.ts`) y hay un
>   test que lo impide volver a pasar.
> - **Verificado:** `pnpm check` 0 errores · `pnpm lint` exit 0 · `pnpm test` 181/181 · `pnpm build` OK ·
>   `pnpm test:integration` 126/126, tanto con la semilla cargada en la base local como sin ella ·
>   `pnpm db:seed` repetido con huella idéntica `da5a8a977b2cd6c817afbb445dd73f8c` (200 solicitudes).
> - **Sin commitear:** todo el trabajo está en el working tree.

**Issue:** [#12](https://github.com/sebitabravo/kintumed/issues/12) · Carril A (datos) · Ola 2
**Goal:** Generador determinista de 200 casos de traslado sintéticos en `scripts/seed/`, con semilla fija, 0 PII, aplicación idempotente en una sola transacción y escenas de excepción.

**Scope:**
- Generador puro y determinista (sin `Math.random`, sin reloj real) que produce 200 `solicitud_traslado` y su historia.
- 0 PII: el paciente existe solo como `PAC-nnnn` con `es_sintetico = true`; texto de negocio desde listas sintéticas cerradas.
- Regeneración idéntica: ids, folios y marcas de tiempo derivados de la semilla; aplicación con `ON CONFLICT`, y `evento` con `DO NOTHING` porque es append-only.
- Escenarios felices y de excepción: los 9 estados de solicitud, 4 de atención, intentos de cama (aceptada/rechazada/sin respuesta), suspensión con motivo, incidente, entrega no conforme y reprogramaciones.
- Camino rechazado: la BD rechaza estado inválido, `es_sintetico = false` y código de paciente mal formado (23514).
- Rollback transaccional: una sola transacción; ante cualquier error, `ROLLBACK` y la base queda como estaba.
- Pruebas unitarias del generador (sin base) y de integración contra Postgres real.
**Out of scope:** identificadores reales, HIS, GPS, firma electrónica, decisiones clínicas. Tampoco: los catálogos reales
de la unidad (son de KIN-008), las cuentas de Supabase Auth (Task 8) y el resto de las tablas del modelo. El seed carga
solo la cadena mínima para que los 200 casos tengan historia coherente: catálogos `9001+`, `usuario`, `dispositivo`,
`paciente`, `solicitud_traslado`, `solicitud_requerimiento`, `atencion_traslado`, `tripulante_atencion`, `evento`,
`hito_atencion`, `intento_cama`, `incidente` y `entrega_paciente`. Se dejan fuera `control_signos` (valores clínicos que
no corresponden a este issue), `documento_atencion` y `auditoria_acceso` (se llenan con el uso real).

**Prechecks obligatorios (AGENTS.md):** Docker corriendo → `pnpm exec supabase status` con el stack arriba → `DATABASE_URL` desde `supabase status -o json` (campo `DB_URL`), nunca de un `.env` versionado. `scripts/seed/entorno.ts` hace esos tres chequeos y aborta sin rodeos.

---

### Task 1: PRNG determinista y constantes de la semilla

**Files:**
- Create: `scripts/seed/aleatorio.ts`
- Create: `scripts/seed/semilla.ts`
- Test: `scripts/seed/aleatorio.test.ts`

- [x] **Step 1: Escribir el test fallido**

```ts
// scripts/seed/aleatorio.test.ts
import { describe, expect, it } from "vitest";
import { crearRng, crearUuid, elegir, enteroEnRango, esUuidValido } from "./aleatorio";

const serie = (rng: () => number, n: number): number[] =>
  Array.from({ length: n }, () => rng());

describe("aleatorio determinista", () => {
  it("repite la secuencia con la misma semilla y la cambia con otra", () => {
    expect(serie(crearRng(20260302), 100)).toEqual(serie(crearRng(20260302), 100));
    expect(serie(crearRng(20260302), 100)).not.toEqual(serie(crearRng(7), 100));
  });

  it("devuelve valores en [0, 1)", () => {
    for (const valor of serie(crearRng(1), 1000)) {
      expect(valor).toBeGreaterThanOrEqual(0);
      expect(valor).toBeLessThan(1);
    }
  });

  it("enteroEnRango respeta los límites inclusivos", () => {
    const rng = crearRng(20260302);
    for (let i = 0; i < 1000; i += 1) {
      const valor = enteroEnRango(rng, 3, 7);
      expect(valor).toBeGreaterThanOrEqual(3);
      expect(valor).toBeLessThanOrEqual(7);
      expect(Number.isInteger(valor)).toBe(true);
    }
  });

  it("elegir toma valores de la lista y falla con lista vacía", () => {
    const rng = crearRng(20260302);
    expect(["a", "b", "c"]).toContain(elegir(rng, ["a", "b", "c"]));
    expect(() => elegir(rng, [])).toThrow(/al menos un valor/);
  });

  it("crearUuid devuelve UUID v4 únicos y bien formados", () => {
    const rng = crearRng(20260302);
    const uuids = serie(rng, 1000).map(() => crearUuid(rng));
    expect(new Set(uuids).size).toBe(1000);
    for (const uuid of uuids) expect(esUuidValido(uuid)).toBe(true);
  });
});
```

- [x] **Step 2: Correr el test y verificar que falla**

Run: `pnpm test -- scripts/seed/aleatorio.test.ts`
Expected: FAIL con "Failed to resolve import ./aleatorio".

- [x] **Step 3: Implementar `scripts/seed/aleatorio.ts`**

```ts
// PRNG determinista (mulberry32). Sin Math.random ni reloj: la misma semilla da la misma secuencia.
export type Rng = () => number;

export function crearRng(semilla: number): Rng {
  let estado = semilla >>> 0;
  return () => {
    estado = (estado + 0x6d2b79f5) >>> 0;
    let t = estado;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function enteroEnRango(rng: Rng, minimo: number, maximo: number): number {
  return minimo + Math.floor(rng() * (maximo - minimo + 1));
}

export function elegir<T>(rng: Rng, valores: readonly T[]): T {
  if (valores.length === 0) throw new Error("elegir() requiere al menos un valor.");
  return valores[enteroEnRango(rng, 0, valores.length - 1)] as T;
}

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

// Los UUID del seed los genera el propio generador (el dispositivo los genera en producción).
export function crearUuid(rng: Rng): string {
  let hex = "";
  for (let i = 0; i < 32; i += 1) hex += Math.floor(rng() * 16).toString(16);
  const variante = ((Number.parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${variante}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

export function esUuidValido(valor: string): boolean {
  return UUID_V4.test(valor);
}
```

- [x] **Step 4: Implementar `scripts/seed/semilla.ts`**

```ts
// Constantes fijas del piloto: la semilla no es configurable, para que dos corridas coincidan.
export const SEMILLA = 20260302;
export const FECHA_BASE = "2026-03-02T12:00:00.000Z";
export const DIAS_HISTORIA = 30;
export const TOTAL_SOLICITUDES = 200;
export const TOTAL_PACIENTES = 150;
export const FOLIO_BASE = 6001;
export const FAT_BASE = 7001;
// Rango propio de ids de catálogo: no choca con KIN-008 ni con los fixtures de integración (30001+).
export const ID_CATALOGO_BASE = 9001;
export const MARCA_SINTETICA = "KIN-006";
export const MARCA_USUARIO = "Usuario sintético KIN-006";
export const ORIGEN_EVENTO = "pwa";

const MINUTOS_DIA = 1440;

// Todas las marcas de tiempo salen de FECHA_BASE: nunca del reloj del sistema.
export function minutosDesdeBase(minutos: number): string {
  return new Date(Date.parse(FECHA_BASE) + minutos * 60000).toISOString();
}

export function minutosDeHistoria(indice: number): number {
  const paso = (DIAS_HISTORIA * MINUTOS_DIA) / (TOTAL_SOLICITUDES - 1);
  return -Math.round((indice * paso));
}
```

- [x] **Step 5: Correr el test y verificar que pasa**

Run: `pnpm test -- scripts/seed/aleatorio.test.ts`
Expected: PASS (5 tests).

- [x] **Step 6: Incluir `scripts/` en el proyecto unitario de Vitest**

`vitest.config.ts`, proyecto `unit`:

```ts
include: ["src/**/*.test.ts", "scripts/**/*.test.ts"],
```

`src/test-suite-contract.test.ts`, línea 20 (la guarda sigue exigiendo unitario sin base, ahora con scripts):

```ts
expect(vitestConfig).toMatch(
  /name:\s*["']unit["'][\s\S]*?include:\s*\[\s*["']src\/\*\*\/\*\.test\.ts["']\s*,\s*["']scripts\/\*\*\/\*\.test\.ts["']\s*\]/,
);
```

- [ ] **Step 7: Commit**

```bash
git add scripts/seed vitest.config.ts src/test-suite-contract.test.ts
git commit -m "feat(seed): add deterministic prng and constants"
```

---

### Task 2: Catálogos sintéticos mínimos del seed

**Files:**
- Create: `scripts/seed/catalogos.ts`

Los catálogos de la unidad son de KIN-008. El seed inserta solo lo mínimo para cumplir FK, en el rango de ids `9001+`, y cada fila queda marcada `KIN-006` para que KIN-008 la reemplace sin confusion. No se inventan las claves 8 y 11 (KIN-042): aquí hay cuatro claves sintéticas genéricas, no las de la unidad.

- [x] **Step 1: Implementar `scripts/seed/catalogos.ts`**

```ts
import { MILESTONE_TYPES, MOVIL_STATES, USER_ROLES, VEHICLE_TYPES } from "../../src/db/enums.ts";
import { ID_CATALOGO_BASE, MARCA_SINTETICA } from "./semilla.ts";

export const ID_ROLES: Record<(typeof USER_ROLES)[number], number> = {
  operadora: 1,
  gestor_cama: 2,
  tripulacion: 3,
  jefatura: 4,
  admin: 5,
  auditor: 6,
};

export const IDS_TIPO_MOVIL: Record<(typeof VEHICLE_TYPES)[number], number> = {
  ATS: ID_CATALOGO_BASE,
  BAS: ID_CATALOGO_BASE + 1,
  AVA: ID_CATALOGO_BASE + 2,
};

export const IDS_TIPO_HITO: Record<(typeof MILESTONE_TYPES)[number], number> = Object.fromEntries(
  MILESTONE_TYPES.map((codigo, indice) => [codigo, ID_CATALOGO_BASE + indice]),
) as Record<(typeof MILESTONE_TYPES)[number], number>;

export type CatalogosSeed = {
  roles: { id: number; codigo: string; nombre: string; descripcion: string }[];
  tipoMovil: { id: number; codigo: string; nombre: string; dotacionMinima: string }[];
  tipoHito: { id: number; codigo: string; orden: number }[];
  claveTraslado: { id: number; descripcion: string; tipo: "destino" | "resultado"; requiereCama: boolean; vigente: boolean }[];
  base: { id: number; codigo: string; nombre: string };
  recinto: { id: number; codigo: string; nombre: string; tipo: string; comuna: string | null }[];
  servicio: { id: number; recintoId: number; nombre: string; anexo: string | null }[];
  viaIngreso: { id: number; nombre: string }[];
  motivoSuspension: { id: number; nombre: string }[];
  requerimiento: { id: number; codigo: string; nombre: string; categoria: string }[];
  tipoIncidente: { id: number; nombre: string; impideContinuarDef: boolean }[];
  movil: { id: number; numero: string; tipoMovilId: number; baseId: number; estado: (typeof MOVIL_STATES)[number] }[];
};

const nombreCatalogo = (sufijo: string): string => `${sufijo} sintético ${MARCA_SINTETICA}`;

export function catalogosSinteticos(): CatalogosSeed {
  return {
    roles: USER_ROLES.map((codigo, indice) => ({
      id: indice + 1,
      codigo,
      nombre: `Rol ${codigo}`,
      descripcion: nombreCatalogo(codigo),
    })),
    tipoMovil: VEHICLE_TYPES.map((codigo) => ({
      id: IDS_TIPO_MOVIL[codigo],
      codigo,
      nombre: `Móvil ${codigo}`,
      dotacionMinima: "2",
    })),
    tipoHito: MILESTONE_TYPES.map((codigo, indice) => ({
      id: IDS_TIPO_HITO[codigo],
      codigo,
      orden: indice + 1,
    })),
    claveTraslado: [0, 1, 2, 3].map((indice) => ({
      id: ID_CATALOGO_BASE + indice,
      descripcion: nombreCatalogo(`Clave ${indice + 1}`),
      tipo: indice % 2 === 0 ? ("destino" as const) : ("resultado" as const),
      requiereCama: indice % 2 === 0,
      vigente: true,
    })),
    base: [{ id: ID_CATALOGO_BASE, codigo: "B-KIN006", nombre: nombreCatalogo("Base") }],
    recinto: [
      { id: ID_CATALOGO_BASE, codigo: "REC-KIN006-A", nombre: nombreCatalogo("Recinto A"), tipo: "hospital", comuna: null },
      { id: ID_CATALOGO_BASE + 1, codigo: "REC-KIN006-B", nombre: nombreCatalogo("Recinto B"), tipo: "hospital", comuna: null },
    ],
    servicio: [
      { id: ID_CATALOGO_BASE, recintoId: ID_CATALOGO_BASE, nombre: nombreCatalogo("Servicio A"), anexo: null },
      { id: ID_CATALOGO_BASE + 1, recintoId: ID_CATALOGO_BASE, nombre: nombreCatalogo("Servicio B"), anexo: null },
      { id: ID_CATALOGO_BASE + 2, recintoId: ID_CATALOGO_BASE + 1, nombre: nombreCatalogo("Servicio C"), anexo: null },
    ],
    viaIngreso: [
      { id: ID_CATALOGO_BASE, nombre: nombreCatalogo("Vía A") },
      { id: ID_CATALOGO_BASE + 1, nombre: nombreCatalogo("Vía B") },
    ],
    motivoSuspension: [
      { id: ID_CATALOGO_BASE, nombre: nombreCatalogo("Motivo A") },
      { id: ID_CATALOGO_BASE + 1, nombre: nombreCatalogo("Motivo B") },
    ],
    requerimiento: [
      { id: ID_CATALOGO_BASE, codigo: "KIN006-REQ-A", nombre: nombreCatalogo("Requerimiento A"), categoria: "sintetica" },
      { id: ID_CATALOGO_BASE + 1, codigo: "KIN006-REQ-B", nombre: nombreCatalogo("Requerimiento B"), categoria: "sintetica" },
      { id: ID_CATALOGO_BASE + 2, codigo: "KIN006-REQ-C", nombre: nombreCatalogo("Requerimiento C"), categoria: "sintetica" },
    ],
    tipoIncidente: [
      { id: ID_CATALOGO_BASE, nombre: nombreCatalogo("Incidente A"), impideContinuarDef: false },
      { id: ID_CATALOGO_BASE + 1, nombre: nombreCatalogo("Incidente B"), impideContinuarDef: true },
    ],
    movil: [0, 1, 2, 3, 4, 5].map((indice) => ({
      id: ID_CATALOGO_BASE + indice,
      numero: `KIN006-${String(indice + 1).padStart(2, "0")}`,
      tipoMovilId: IDS_TIPO_MOVIL[VEHICLE_TYPES[indice % VEHICLE_TYPES.length]],
      baseId: ID_CATALOGO_BASE,
      estado: (["despachado", "en_ruta", "disponible", "disponible", "fuera_servicio", "disponible"] as const)[indice],
    })),
  };
}
```

- [x] **Step 2: Verificar tipos y lint**

Run: `pnpm check && pnpm lint`
Expected: 0 errores. `scripts/` no es dominio, así que la regla de imports de `src/lib/` no aplica.

- [ ] **Step 3: Commit**

```bash
git add scripts/seed/catalogos.ts
git commit -m "feat(seed): add synthetic catalogs"
```

---

### Task 3: Generador de 200 casos con escenas felices y de excepción

**Files:**
- Create: `scripts/seed/generar-casos.ts`
- Test: `scripts/seed/generar-casos.test.ts`

- [x] **Step 1: Escribir el test fallido**

```ts
// scripts/seed/generar-casos.test.ts
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ATTEMPT_RESULTS, REQUEST_STATES } from "../../src/db/enums";
import { esUuidValido } from "./aleatorio";
import { DISTRIBUCION_ESTADOS, generarCasos } from "./generar-casos";

const CASOS = generarCasos();
const RUT_PUNTO = /\d{1,2}\.\d{3}\.\d{3}(-\d{1})?/;
const RUT_GUION = /\b\d{7,8}-[0-9Kk]\b/;
const TEXTO_PERMITIDO = [
  /^PAC-\d{4}$/,
  /^KIN006-[\w-]+$/,
  /^Usuario sintético KIN-006 [\w ]+$/,
  /^Receptor sintético \d+$/,
  /^Dispositivo sintético KIN-006 [\w ]+$/,
  /^Dx sintético [A-Z]$/,
  // Cualquier otro texto tiene que venir de una lista corta y sintética del generador.
  /^[A-Za-z0-9ÁÉÍÓÚÑáéíóúñ ,.\-()]{2,60}$/,
];

const recolectarTextos = (valor: unknown, ruta: string, salida: [string, string][]): void => {
  if (typeof valor === "string") return salida.push([ruta, valor]);
  if (Array.isArray(valor)) {
    valor.forEach((item, indice) => recolectarTextos(item, `${ruta}[${indice}]`, salida));
    return;
  }
  if (valor && typeof valor === "object") {
    for (const [clave, item] of Object.entries(valor)) recolectarTextos(item, `${ruta}.${clave}`, salida);
  }
};

describe("generarCasos", () => {
  it("genera 200 solicitudes con folios únicos y correlativos desde 6001", () => {
    expect(CASOS.solicitudes).toHaveLength(200);
    expect(CASOS.solicitudes.map((s) => s.folio)).toEqual(
      Array.from({ length: 200 }, (_, i) => 6001 + i),
    );
    expect(new Set(CASOS.solicitudes.map((s) => s.id)).size).toBe(200);
    for (const solicitud of CASOS.solicitudes) expect(esUuidValido(solicitud.id)).toBe(true);
  });

  it("reparte los 200 casos en los 9 estados y la suma cuadra", () => {
    const cuenta = new Map<string, number>();
    for (const solicitud of CASOS.solicitudes) {
      cuenta.set(solicitud.estado, (cuenta.get(solicitud.estado) ?? 0) + 1);
    }
    expect(Object.fromEntries(cuenta)).toEqual(DISTRIBUCION_ESTADOS);
    expect(Object.values(DISTRIBUCION_ESTADOS).reduce((a, b) => a + b, 0)).toBe(200);
    for (const estado of REQUEST_STATES) expect(cuenta.get(estado)).toBeGreaterThan(0);
  });

  it("crea 150 pacientes solo con código sintético", () => {
    expect(CASOS.pacientes).toHaveLength(150);
    for (const paciente of CASOS.pacientes) {
      expect(paciente.codigoSintetico).toMatch(/^PAC-\d{4}$/);
      expect(paciente.esSintetico).toBe(true);
    }
    expect(new Set(CASOS.pacientes.map((p) => p.codigoSintetico)).size).toBe(150);
  });

  it("no contiene PII: ni RUT ni textos fuera de la lista sintética", () => {
    const textos: [string, string][] = [];
    recolectarTextos(CASOS, "casos", textos);
    for (const [ruta, valor] of textos) {
      expect(valor, `RUT en ${ruta}`).not.toMatch(RUT_PUNTO);
      expect(valor, `RUT en ${ruta}`).not.toMatch(RUT_GUION);
      expect(TEXTO_PERMITIDO.some((patron) => patron.test(valor)), `texto no sintético en ${ruta}: ${valor}`).toBe(true);
    }
  });

  it("no inventa datos: cada referencia apunta a una fila generada", () => {
    const roles = new Set(CASOS.catalogos.roles.map((r) => r.id));
    const recintos = new Set(CASOS.catalogos.recinto.map((r) => r.id));
    const servicios = new Set(CASOS.catalogos.servicio.map((s) => s.id));
    const tiposMovil = new Set(CASOS.catalogos.tipoMovil.map((t) => t.id));
    const claves = new Set(CASOS.catalogos.claveTraslado.map((c) => c.id));
    const vias = new Set(CASOS.catalogos.viaIngreso.map((v) => v.id));
    const motivos = new Set(CASOS.catalogos.motivoSuspension.map((m) => m.id));
    const usuarios = new Set(CASOS.usuarios.map((u) => u.id));
    const pacientes = new Set(CASOS.pacientes.map((p) => p.id));

    for (const solicitud of CASOS.solicitudes) {
      expect(usuarios.has(solicitud.operadoraId)).toBe(true);
      expect(pacientes.has(solicitud.pacienteId)).toBe(true);
      expect(vias.has(solicitud.viaIngresoId)).toBe(true);
      expect(claves.has(solicitud.claveId)).toBe(true);
      expect(servicios.has(solicitud.servicioOrigenId)).toBe(true);
      expect(recintos.has(solicitud.destinoSolicitadoId)).toBe(true);
      expect(tiposMovil.has(solicitud.tipoMovilReqId)).toBe(true);
      expect(roles.has(CASOS.usuarios.find((u) => u.id === solicitud.operadoraId)!.rolId)).toBe(true);
      if (solicitud.motivoSuspensionId !== null) expect(motivos.has(solicitud.motivoSuspensionId)).toBe(true);
      if (solicitud.claveFinalId !== null) expect(claves.has(solicitud.claveFinalId)).toBe(true);
      if (solicitud.destinoFinalId !== null) expect(recintos.has(solicitud.destinoFinalId)).toBe(true);
      if (solicitud.solicitudOrigenId !== null) {
        expect(CASOS.solicitudes.some((otra) => otra.id === solicitud.solicitudOrigenId)).toBe(true);
      }
    }
    for (const atencion of CASOS.atenciones) {
      expect(CASOS.solicitudes.some((s) => s.id === atencion.solicitudId)).toBe(true);
      expect(CASOS.catalogos.movil.some((m) => m.id === atencion.movilId)).toBe(true);
      expect(usuarios.has(atencion.despachadorId)).toBe(true);
    }
    for (const hito of CASOS.hitos) {
      expect(CASOS.atenciones.some((a) => a.id === hito.atencionId)).toBe(true);
      expect(CASOS.eventos.some((e) => e.id === hito.eventoId)).toBe(true);
    }
    for (const tripulante of CASOS.tripulantes) {
      expect(usuarios.has(tripulante.usuarioId)).toBe(true);
    }
    for (const entrega of CASOS.entregas) {
      expect(usuarios.has(entrega.registradoPor)).toBe(true);
    }
  });

  it("cubre escenas de excepción: suspensión con motivo, rechazo sin atención, incidentes y cama no conforme", () => {
    for (const solicitud of CASOS.solicitudes.filter((s) => s.estado === "suspendida")) {
      expect(solicitud.motivoSuspensionId).not.toBeNull();
    }
    const rechazadas = CASOS.solicitudes.filter((s) => s.estado === "rechazada");
    expect(rechazadas).toHaveLength(10);
    for (const solicitud of rechazadas) {
      expect(CASOS.atenciones.some((a) => a.solicitudId === solicitud.id)).toBe(false);
    }
    expect(new Set(CASOS.intentos.map((i) => i.resultado))).toEqual(new Set(ATTEMPT_RESULTS));
    expect(CASOS.incidentes.filter((i) => i.impideContinuar).length).toBeGreaterThan(0);
    expect(CASOS.entregas.filter((e) => !e.conforme).length).toBeGreaterThan(0);
    expect(CASOS.catalogos.movil.some((m) => m.estado === "fuera_servicio")).toBe(true);
    expect(CASOS.solicitudes.filter((s) => s.solicitudOrigenId !== null)).toHaveLength(5);
  });

  it("respeta la máquina: atención y entrega solo donde el estado lo permite", () => {
    const estadosAtencion = ["despachada", "en_curso", "entregada", "cerrada"];
    for (const atencion of CASOS.atenciones) {
      const solicitud = CASOS.solicitudes.find((s) => s.id === atencion.solicitudId)!;
      expect(estadosAtencion).toContain(solicitud.estado);
      expect(atencion.estado).toBe(solicitud.estado);
      expect(CASOS.entregas.some((e) => e.atencionId === atencion.id)).toBe(
        solicitud.estado === "entregada" || solicitud.estado === "cerrada",
      );
    }
    expect(CASOS.atenciones).toHaveLength(80);
    expect(CASOS.hitos).toHaveLength(440);
    expect(CASOS.eventos).toHaveLength(640);
  });

  it("es determinista: dos corridas dan el mismo hash", () => {
    const hash = (casos: unknown): string =>
      createHash("sha256").update(JSON.stringify(casos)).digest("hex");
    expect(hash(generarCasos())).toBe(hash(generarCasos()));
    expect(hash(generarCasos(7))).not.toBe(hash(generarCasos()));
  });

  it("el código del seed no usa azar ni reloj real", () => {
    const archivos = readdirSync(new URL(".", import.meta.url)).filter((n) => n.endsWith(".ts") && !n.endsWith(".test.ts"));
    expect(archivos.length).toBeGreaterThan(0);
    for (const archivo of archivos) {
      const fuente = readFileSync(new URL(archivo, import.meta.url), "utf8");
      expect(fuente, archivo).not.toMatch(/Math\.random\(/);
      expect(fuente, archivo).not.toMatch(/Date\.now\(/);
      expect(fuente, archivo).not.toMatch(/new Date\(\s*\)/);
    }
  });
});
```

- [x] **Step 2: Correr el test y verificar que falla**

Run: `pnpm test -- scripts/seed/generar-casos.test.ts`
Expected: FAIL con "Failed to resolve import ./generar-casos".

- [x] **Step 3: Implementar `scripts/seed/generar-casos.ts`**

```ts
import {
  MILESTONE_TYPES,
  REQUEST_STATES,
  USER_ROLES,
  type AttemptResult,
  type CareState,
  type MilestoneType,
  type RequestState,
} from "../../src/db/enums.ts";
import { crearRng, crearUuid, elegir, enteroEnRango, type Rng } from "./aleatorio.ts";
import { catalogosSinteticos, ID_ROLES, IDS_TIPO_HITO, type CatalogosSeed } from "./catalogos.ts";
import {
  FAT_BASE,
  FOLIO_BASE,
  ID_CATALOGO_BASE,
  MARCA_SINTETICA,
  MARCA_USUARIO,
  ORIGEN_EVENTO,
  SEMILLA,
  TOTAL_PACIENTES,
  minutosDesdeBase,
  minutosDeHistoria,
} from "./semilla.ts";

export const DISTRIBUCION_ESTADOS: Record<RequestState, number> = {
  registrada: 40,
  en_gestion_cama: 30,
  programada: 30,
  despachada: 20,
  en_curso: 20,
  entregada: 20,
  cerrada: 20,
  rechazada: 10,
  suspendida: 10,
};

const ESTADOS_CON_ATENCION: readonly RequestState[] = ["despachada", "en_curso", "entregada", "cerrada"];

// Hitos por estado de atención: la cadena de 9 solo existe cuando el traslado terminó.
const HITOS_POR_ESTADO: Record<CareState, readonly MilestoneType[]> = {
  despachada: ["despacho"],
  en_curso: ["despacho", "salida", "recepcion"],
  entregada: MILESTONE_TYPES,
  cerrada: MILESTONE_TYPES,
};

// Listas cerradas de texto: nada-sale-de-aquí evita cualquier dato real (D-11).
const CARGOS = ["Enfermería", "Médico tratante", "Jefatura de turno", "Coordinación de traslado"] as const;
const DIAGNOSTICOS = ["Dx sintético A", "Dx sintético B", "Dx sintético C"] as const;
const OBSERVACIONES = ["Traslado sin observaciones", "Oxígeno sintético en ruta", "Sin incidencias"] as const;
const PREVISIONES = ["Sintética A", "Sintética B", "Sintética C"] as const;
const DESCRIPCIONES_INCIDENTE = ["Vía cortada sintética", "Móvil con falla sintética"] as const;

// Los cinco casos 70-74 son reprogramaciones de los casos 60-64 (solicitud_origen_id).
const REPROGRAMACIONES: Record<number, number> = { 70: 60, 71: 61, 72: 62, 73: 63, 74: 64 };
const CON_INTENTO_DE_CAMA: readonly RequestState[] = ["en_gestion_cama", "programada"];
const RESULTADOS_INTENTO: readonly AttemptResult[] = [
  ...Array<AttemptResult>(24).fill("aceptada"),
  ...Array<AttemptResult>(24).fill("rechazada"),
  ...Array<AttemptResult>(12).fill("sin_respuesta"),
];

export type UsuarioSeed = {
  id: string; rolId: number; nombreVisible: string; cargo: string; baseId: number; activo: boolean; creadoEn: string;
};
export type DispositivoSeed = { id: string; usuarioId: string; etiqueta: string; ultimoSyncEn: string };
export type PacienteSeed = { id: string; codigoSintetico: string; esSintetico: boolean; prevision: string; edad: number };
export type SolicitudSeed = {
  id: string; folio: number; recibidaEn: string; viaIngresoId: number; operadoraId: string; claveId: number;
  servicioOrigenId: number; salaCamaOrigen: string; solicitanteCargo: string; pacienteId: string;
  diagnosticoResumen: string | null; destinoSolicitadoId: number; destinoFinalId: number | null;
  servicioSalaCamaDestino: string | null; diasEspera: number; programadaPara: string | null; tipoMovilReqId: number;
  estado: RequestState; claveFinalId: number | null; motivoSuspensionId: number | null;
  solicitudOrigenId: string | null; observaciones: string | null; creadaEn: string;
};
export type AtencionSeed = {
  id: string; solicitudId: string; numeroFat: number; movilId: number; despachadorId: string;
  estado: CareState; observacionesTraslado: string | null; cerradaEn: string | null;
};
export type EventoSeed = {
  id: string; agregado: string; agregadoId: string; tipo: string; estadoAnterior: string | null; estadoNuevo: string | null;
  datos: Record<string, unknown>; actorId: string; dispositivoId: string; origen: string; ocurridoEn: string; recibidoEn: string;
};
export type HitoSeed = {
  id: string; atencionId: string; tipoHitoId: number; ocurridoEn: string; registradoPor: string; eventoId: string;
};
export type IntentoCamaSeed = {
  id: string; solicitudId: string; recintoId: number; consultadoEn: string; receptorCargo: string;
  resultado: AttemptResult; gestorId: string;
};
export type IncidenteSeed = {
  id: string; atencionId: string; tipoIncidenteId: number; ocurridoEn: string; descripcion: string; impideContinuar: boolean;
};
export type EntregaSeed = {
  id: string; atencionId: string; recintoId: number; receptorNombre: string; receptorCargo: string;
  entregadoEn: string; conforme: boolean; registradoPor: string;
};
export type RequerimientoSeed = { solicitudId: string; requerimientoId: number; detalle: string | null };
export type TripulanteSeed = { atencionId: string; usuarioId: string; funcion: "tango" | "charly" };

export type CasosSeed = {
  catalogos: CatalogosSeed;
  usuarios: UsuarioSeed[];
  dispositivos: DispositivoSeed[];
  pacientes: PacienteSeed[];
  solicitudes: SolicitudSeed[];
  atenciones: AtencionSeed[];
  eventos: EventoSeed[];
  hitos: HitoSeed[];
  intentos: IntentoCamaSeed[];
  incidentes: IncidenteSeed[];
  entregas: EntregaSeed[];
  requerimientos: RequerimientoSeed[];
  tripulantes: TripulanteSeed[];
};

type Contexto = {
  catalogos: CatalogosSeed;
  usuarios: UsuarioSeed[];
  operativa: UsuarioSeed;
  gestores: UsuarioSeed[];
  tripulaciones: UsuarioSeed[];
  dispositivos: DispositivoSeed[];
  dispositivoPorUsuario: Map<string, string>;
};

export function generarCasos(semilla: number = SEMILLA): CasosSeed {
  const rng = crearRng(semilla);
  const catalogos = catalogosSinteticos();
  const contexto = crearContexto(rng, catalogos);
  const pacientes = generarPacientes(rng);
  const solicitudes = generarSolicitudes(rng, contexto, pacientes);
  aplicarReprogramaciones(solicitudes);
  const atenciones = generarAtenciones(rng, contexto, solicitudes);
  const { eventos, hitos } = generarEventosYHitos(rng, contexto, solicitudes, atenciones);

  return {
    catalogos,
    usuarios: contexto.usuarios,
    dispositivos: contexto.dispositivos,
    pacientes,
    solicitudes,
    atenciones,
    eventos,
    hitos,
    intentos: generarIntentosCama(rng, contexto, solicitudes),
    incidentes: generarIncidentes(rng, contexto, atenciones),
    entregas: generarEntregas(rng, contexto, atenciones),
    requerimientos: generarRequerimientos(catalogos, solicitudes),
    tripulantes: generarTripulantes(contexto, atenciones),
  };
}
```

Contexto, pacientes y solicitudes:

```ts
function crearContexto(rng: Rng, catalogos: CatalogosSeed): Contexto {
  // Un usuario por rol y tres adicionales (dos tripulaciones, un gestor de cama) para las atenciones.
  const plantilla: { rol: (typeof USER_ROLES)[number]; extra: number }[] = [
    { rol: "operadora", extra: 0 },
    { rol: "gestor_cama", extra: 0 },
    { rol: "gestor_cama", extra: 1 },
    { rol: "tripulacion", extra: 0 },
    { rol: "tripulacion", extra: 1 },
    { rol: "tripulacion", extra: 2 },
    { rol: "jefatura", extra: 0 },
    { rol: "admin", extra: 0 },
    { rol: "auditor", extra: 0 },
  ];
  const usuarios: UsuarioSeed[] = plantilla.map(({ rol, extra }) => ({
    id: crearUuid(rng),
    rolId: ID_ROLES[rol],
    nombreVisible: `${MARCA_USUARIO} ${rol}${extra > 0 ? ` ${extra + 1}` : ""}`,
    cargo: "Personal sintético",
    baseId: ID_CATALOGO_BASE,
    activo: true,
    creadoEn: minutosDesdeBase(-60 * 1440),
  }));
  const dispositivos: DispositivoSeed[] = usuarios.map((usuario) => ({
    id: crearUuid(rng),
    usuarioId: usuario.id,
    etiqueta: `Dispositivo sintético ${MARCA_SINTETICA} ${usuario.nombreVisible.replace(MARCA_USUARIO, "").trim()}`,
    ultimoSyncEn: minutosDesdeBase(0),
  }));
  return {
    catalogos,
    usuarios,
    operativa: usuarios[0]!,
    gestores: usuarios.filter((usuario) => usuario.rolId === ID_ROLES.gestor_cama),
    tripulaciones: usuarios.filter((usuario) => usuario.rolId === ID_ROLES.tripulacion),
    dispositivos,
    dispositivoPorUsuario: new Map(dispositivos.map((dispositivo) => [dispositivo.usuarioId, dispositivo.id])),
  };
}

function generarPacientes(rng: Rng): PacienteSeed[] {
  return Array.from({ length: TOTAL_PACIENTES }, (_, indice) => ({
    id: crearUuid(rng),
    codigoSintetico: `PAC-${String(indice + 1).padStart(4, "0")}`,
    esSintetico: true,
    prevision: elegir(rng, PREVISIONES),
    edad: enteroEnRango(rng, 18, 94),
  }));
}

function generarSolicitudes(rng: Rng, contexto: Contexto, pacientes: PacienteSeed[]): SolicitudSeed[] {
  const { catalogos } = contexto;
  // El orden de REQUEST_STATES fija el bloque de cada estado: los índices son deterministas.
  const estados = REQUEST_STATES.flatMap((estado) =>
    Array.from({ length: DISTRIBUCION_ESTADOS[estado] }, () => estado),
  );

  return estados.map((estado, indice) => {
    const minutos = minutosDeHistoria(indice);
    const servicio = elegir(rng, catalogos.servicio);
    const destinoSolicitado = servicio.recintoId === ID_CATALOGO_BASE ? ID_CATALOGO_BASE + 1 : ID_CATALOGO_BASE;
    const conMovimiento = ESTADOS_CON_ATENCION.includes(estado);
    return {
      id: crearUuid(rng),
      folio: FOLIO_BASE + indice,
      recibidaEn: minutosDesdeBase(minutos),
      viaIngresoId: elegir(rng, catalogos.viaIngreso).id,
      operadoraId: contexto.operativa.id,
      claveId: elegir(rng, catalogos.claveTraslado).id,
      servicioOrigenId: servicio.id,
      salaCamaOrigen: `Sala ${enteroEnRango(rng, 1, 4)} Cama ${enteroEnRango(rng, 1, 12)}`,
      solicitanteCargo: elegir(rng, CARGOS),
      pacienteId: pacientes[indice % TOTAL_PACIENTES]!.id,
      diagnosticoResumen: rng() < 0.3 ? null : elegir(rng, DIAGNOSTICOS),
      destinoSolicitadoId: destinoSolicitado,
      destinoFinalId: conMovimiento ? destinoSolicitado : null,
      servicioSalaCamaDestino: conMovimiento ? `Cama ${enteroEnRango(rng, 1, 20)}` : null,
      diasEspera: enteroEnRango(rng, 0, 12),
      programadaPara: conMovimiento || estado === "programada" ? minutosDesdeBase(minutos + 240) : null,
      tipoMovilReqId: elegir(rng, catalogos.tipoMovil).id,
      estado,
      claveFinalId: conMovimiento ? elegir(rng, catalogos.claveTraslado).id : null,
      motivoSuspensionId: estado === "suspendida" ? elegir(rng, catalogos.motivoSuspension).id : null,
      solicitudOrigenId: null,
      observaciones: elegir(rng, OBSERVACIONES),
      creadaEn: minutosDesdeBase(minutos),
    };
  });
}

// Los casos 70-74 son reprogramaciones de los casos 60-64 (solicitud_origen_id), según REPROGRAMACIONES.
function aplicarReprogramaciones(solicitudes: SolicitudSeed[]): void {
  for (const [destino, origen] of Object.entries(REPROGRAMACIONES)) {
    const reprogramada = solicitudes[Number(destino)]!;
    reprogramada.solicitudOrigenId = solicitudes[origen]!.id;
    reprogramada.observaciones = "Reprogramación de caso sintético";
  }
}

function generarAtenciones(rng: Rng, contexto: Contexto, solicitudes: SolicitudSeed[]): AtencionSeed[] {
  const conAtencion = solicitudes.filter((solicitud) => ESTADOS_CON_ATENCION.includes(solicitud.estado));
  return conAtencion.map((solicitud, indice) => ({
    id: crearUuid(rng),
    solicitudId: solicitud.id,
    numeroFat: FAT_BASE + indice,
    movilId: contexto.catalogos.movil[indice % contexto.catalogos.movil.length]!.id,
    despachadorId: contexto.tripulaciones[indice % contexto.tripulaciones.length]!.id,
    estado: solicitud.estado as CareState,
    observacionesTraslado: elegir(rng, OBSERVACIONES),
    cerradaEn: solicitud.estado === "cerrada" ? minutosDesdeBase(720) : null,
  }));
}

function generarEventosYHitos(
  rng: Rng,
  contexto: Contexto,
  solicitudes: SolicitudSeed[],
  atenciones: AtencionSeed[],
): { eventos: EventoSeed[]; hitos: HitoSeed[] } {
  const eventos: EventoSeed[] = [];
  const hitos: HitoSeed[] = [];

  solicitudes.forEach((solicitud, indice) => {
    eventos.push({
      id: crearUuid(rng),
      agregado: "solicitud",
      agregadoId: solicitud.id,
      tipo: "solicitud_registrada",
      estadoAnterior: null,
      estadoNuevo: "registrada",
      datos: { folio: solicitud.folio },
      actorId: contexto.operativa.id,
      dispositivoId: contexto.dispositivoPorUsuario.get(contexto.operativa.id)!,
      origen: ORIGEN_EVENTO,
      ocurridoEn: solicitud.recibidaEn,
      recibidoEn: minutosDesdeBase(minutosDeHistoria(indice) + 1),
    });
  });

  for (const atencion of atenciones) {
    const hitosDelTurno = HITOS_POR_ESTADO[atencion.estado];
    hitosDelTurno.forEach((hito, posicion) => {
      const ocurrido = minutosDesdeBase(60 * (posicion + 1));
      const actor = contexto.tripulaciones[posicion % contexto.tripulaciones.length]!;
      const evento: EventoSeed = {
        id: crearUuid(rng),
        agregado: "atencion",
        agregadoId: atencion.id,
        tipo: `hito_${hito}`,
        estadoAnterior: posicion === 0 ? null : (hitosDelTurno[posicion - 1] ?? null),
        estadoNuevo: atencion.estado,
        datos: { hito },
        actorId: actor.id,
        dispositivoId: contexto.dispositivoPorUsuario.get(actor.id)!,
        origen: ORIGEN_EVENTO,
        ocurridoEn: ocurrido,
        recibidoEn: minutosDesdeBase(60 * (posicion + 1) + 1),
      };
      eventos.push(evento);
      hitos.push({
        id: crearUuid(rng),
        atencionId: atencion.id,
        tipoHitoId: IDS_TIPO_HITO[hito],
        ocurridoEn: ocurrido,
        registradoPor: actor.id,
        eventoId: evento.id,
      });
    });
  }

  return { eventos, hitos };
}

function generarIntentosCama(rng: Rng, contexto: Contexto, solicitudes: SolicitudSeed[]): IntentoCamaSeed[] {
  const candidatas = solicitudes.filter((solicitud) => CON_INTENTO_DE_CAMA.includes(solicitud.estado));
  return candidatas.map((solicitud, indice) => ({
    id: crearUuid(rng),
    solicitudId: solicitud.id,
    recintoId: solicitud.destinoSolicitadoId,
    consultadoEn: minutosDesdeBase(minutosDeHistoria(indice) + 120),
    receptorCargo: elegir(rng, CARGOS),
    resultado: RESULTADOS_INTENTO[indice]!,
    gestorId: contexto.gestores[indice % contexto.gestores.length]!.id,
  }));
}

function generarIncidentes(rng: Rng, contexto: Contexto, atenciones: AtencionSeed[]): IncidenteSeed[] {
  const candidatas = atenciones.filter((atencion) => atencion.estado !== "despachada").slice(0, 6);
  return candidatas.map((atencion, indice) => ({
    id: crearUuid(rng),
    atencionId: atencion.id,
    tipoIncidenteId: contexto.catalogos.tipoIncidente[indice % 2]!.id,
    ocurridoEn: minutosDesdeBase(300 + indice),
    descripcion: elegir(rng, DESCRIPCIONES_INCIDENTE),
    impideContinuar: indice % 3 === 0,
  }));
}

function generarEntregas(rng: Rng, contexto: Contexto, atenciones: AtencionSeed[]): EntregaSeed[] {
  const entregadas = atenciones.filter((atencion) => atencion.estado === "entregada" || atencion.estado === "cerrada");
  return entregadas.map((atencion, indice) => ({
    id: crearUuid(rng),
    atencionId: atencion.id,
    recintoId: contexto.catalogos.recinto[1]!.id,
    receptorNombre: `Receptor sintético ${indice + 1}`,
    receptorCargo: elegir(rng, CARGOS),
    entregadoEn: minutosDesdeBase(480),
    conforme: indice % 7 !== 0,
    registradoPor: contexto.operativa.id,
  }));
}

function generarRequerimientos(catalogos: CatalogosSeed, solicitudes: SolicitudSeed[]): RequerimientoSeed[] {
  const salida: RequerimientoSeed[] = [];
  solicitudes.forEach((solicitud, indice) => {
    if (indice % 3 === 0) {
      salida.push({
        solicitudId: solicitud.id,
        requerimientoId: catalogos.requerimiento[indice % catalogos.requerimiento.length]!.id,
        detalle: null,
      });
    }
    if (indice % 9 === 0) {
      salida.push({
        solicitudId: solicitud.id,
        requerimientoId: catalogos.requerimiento[(indice + 1) % catalogos.requerimiento.length]!.id,
        detalle: "Detalle sintético",
      });
    }
  });
  return salida;
}

function generarTripulantes(contexto: Contexto, atenciones: AtencionSeed[]): TripulanteSeed[] {
  const salida: TripulanteSeed[] = [];
  atenciones.forEach((atencion, indice) => {
    const tango = contexto.tripulaciones[indice % contexto.tripulaciones.length]!;
    const charly = contexto.tripulaciones[(indice + 1) % contexto.tripulaciones.length]!;
    salida.push({ atencionId: atencion.id, usuarioId: tango.id, funcion: "tango" });
    salida.push({ atencionId: atencion.id, usuarioId: charly.id, funcion: "charly" });
  });
  return salida;
}
```

- [x] **Step 4: Correr los tests y verificar que pasan**

Run: `pnpm test -- scripts/seed/generar-casos.test.ts`
Expected: PASS (8 tests). Si el conteo de hitos o eventos no da 440 y 640, el reparto de estados está mal: `DISTRIBUCION_ESTADOS` debe sumar 200 y `HITOS_POR_ESTADO` decide la cadena.

- [ ] **Step 5: Commit**

```bash
git add scripts/seed/generar-casos.ts scripts/seed/generar-casos.test.ts
git commit -m "feat(seed): generate 200 synthetic cases"
```

---

### Task 4: Persistencia idempotente en una sola transacción

**Files:**
- Create: `scripts/seed/persistencia.ts`
- Test: `scripts/seed/persistencia.test.ts`

- [x] **Step 1: Escribir el test fallido**

```ts
// scripts/seed/persistencia.test.ts
import { describe, expect, it } from "vitest";
import { aplicarEnTransaccion } from "./persistencia";
import { generarCasos } from "./generar-casos";

type ClienteFalso = {
  query: (sql: string, params?: unknown[]) => Promise<unknown>;
  statements: string[];
};

const clienteFalso = (fallarEn?: string): ClienteFalso => {
  const statements: string[] = [];
  return {
    statements,
    query: async (sql: string) => {
      statements.push(sql.replace(/\s+/g, " ").trim());
      if (sql === fallarEn) throw new Error("fallo simulado");
      return { rows: [] };
    },
  };
};

describe("aplicarEnTransaccion", () => {
  it("abre una transacción, inserta y confirma", async () => {
    const cliente = clienteFalso();
    const resumen = await aplicarEnTransaccion(cliente, generarCasos());

    expect(cliente.statements[0]).toBe("BEGIN");
    expect(cliente.statements.at(-1)).toBe("COMMIT");
    expect(cliente.statements).not.toContain("ROLLBACK");
    expect(resumen.solicitudes).toBe(200);
    expect(resumen.eventos).toBe(640);
  });

  it("revierte todo si una sentencia falla y vuelve a lanzar el error", async () => {
    const fallo = new Error("fallo simulado");
    const statements: string[] = [];
    const cliente = {
      statements,
      query: async (sql: string) => {
        statements.push(sql.replace(/\s+/g, " ").trim());
        if (sql.includes("INSERT INTO public.paciente")) throw fallo;
        return { rows: [] };
      },
    };

    await expect(aplicarEnTransaccion(cliente, generarCasos())).rejects.toThrow(fallo);
    expect(statements.at(-1)).toBe("ROLLBACK");
    expect(statements).not.toContain("COMMIT");
  });

  it("respeta el append-only de evento y el upsert del resto", async () => {
    const cliente = clienteFalso();
    await aplicarEnTransaccion(cliente, generarCasos());
    const eventos = cliente.statements.filter((sql) => sql.includes("INSERT INTO public.evento"));
    const solicitudes = cliente.statements.filter((sql) => sql.includes("INSERT INTO public.solicitud_traslado"));

    expect(eventos.length).toBeGreaterThan(0);
    for (const sql of eventos) expect(sql).toContain("ON CONFLICT (id) DO NOTHING");
    for (const sql of solicitudes) expect(sql).toContain("ON CONFLICT (id) DO UPDATE");
  });
});
```

- [x] **Step 2: Correr el test y verificar que falla**

Run: `pnpm test -- scripts/seed/persistencia.test.ts`
Expected: FAIL con "Failed to resolve import ./persistencia".

- [x] **Step 3: Implementar `scripts/seed/persistencia.ts`**

```ts
import type { PoolClient } from "pg";
import type { CasosSeed } from "./generar-casos.ts";

type ClienteSql = Pick<PoolClient, "query">;

type ResumenSeed = {
  catalogos: number;
  usuarios: number;
  pacientes: number;
  solicitudes: number;
  atenciones: number;
  eventos: number;
  hitos: number;
  intentos: number;
  incidentes: number;
  entregas: number;
  requerimientos: number;
  tripulantes: number;
};

const IDENTIFICADOR = /^[a-z_]+$/;
const MAXIMO_PARAMETROS = 3000;

const fila = (columnas: readonly [string, unknown][]): unknown[] => columnas.map(([, valor]) => valor);

const insertar = async (
  cliente: ClienteSql,
  tabla: string,
  columnas: readonly string[],
  filas: readonly (readonly unknown[])[],
  conflicto: string,
): Promise<void> => {
  // Los nombres de tabla y columna son literales de este archivo, nunca entrada externa.
  if (!IDENTIFICADOR.test(tabla)) throw new Error(`Nombre de tabla no permitido: ${tabla}`);
  for (const columna of columnas) {
    if (!IDENTIFICADOR.test(columna)) throw new Error(`Nombre de columna no permitido: ${columna}`);
  }
  if (filas.length === 0) return;

  const marcadores = columnas.map((_, indice) => `$${indice + 1}`).join(", ");
  const porFila = `(${marcadores})`;
  const ancho = Math.max(1, Math.floor(MAXIMO_PARAMETROS / columnas.length));

  for (let inicio = 0; inicio < filas.length; inicio += ancho) {
    const lote = filas.slice(inicio, inicio + ancho);
    const valores = lote.map(() => porFila).join(", ");
    const parametros = lote.flatMap((valoresFila) => [...valoresFila]);
    await cliente.query(
      `INSERT INTO public.${tabla} (${columnas.join(", ")}) VALUES ${valores} ${conflicto}`,
      parametros,
    );
  }
};

export async function aplicarCasos(cliente: ClienteSql, casos: CasosSeed): Promise<ResumenSeed> {
  const { catalogos } = casos;

  await insertar(cliente, "rol", ["id", "codigo", "nombre", "descripcion"],
    catalogos.roles.map((r) => fila([["id", r.id], ["codigo", r.codigo], ["nombre", r.nombre], ["descripcion", r.descripcion]])),
    "ON CONFLICT (id) DO UPDATE SET codigo = EXCLUDED.codigo, nombre = EXCLUDED.nombre, descripcion = EXCLUDED.descripcion");
  await insertar(cliente, "tipo_movil", ["id", "codigo", "nombre", "dotacion_minima"],
    catalogos.tipoMovil.map((t) => fila([["id", t.id], ["codigo", t.codigo], ["nombre", t.nombre], ["dotacion_minima", t.dotacionMinima]])),
    "ON CONFLICT (id) DO UPDATE SET codigo = EXCLUDED.codigo, nombre = EXCLUDED.nombre, dotacion_minima = EXCLUDED.dotacion_minima");
  await insertar(cliente, "base", ["id", "codigo", "nombre"],
    catalogos.base.map((b) => fila([["id", b.id], ["codigo", b.codigo], ["nombre", b.nombre]])),
    "ON CONFLICT (id) DO UPDATE SET codigo = EXCLUDED.codigo, nombre = EXCLUDED.nombre");
  await insertar(cliente, "recinto", ["id", "codigo", "nombre", "tipo", "comuna"],
    catalogos.recinto.map((r) => fila([["id", r.id], ["codigo", r.codigo], ["nombre", r.nombre], ["tipo", r.tipo], ["comuna", r.comuna]])),
    "ON CONFLICT (id) DO UPDATE SET codigo = EXCLUDED.codigo, nombre = EXCLUDED.nombre, tipo = EXCLUDED.tipo, comuna = EXCLUDED.comuna");
  await insertar(cliente, "servicio", ["id", "recinto_id", "nombre", "anexo"],
    catalogos.servicio.map((s) => fila([["id", s.id], ["recinto_id", s.recintoId], ["nombre", s.nombre], ["anexo", s.anexo]])),
    "ON CONFLICT (id) DO UPDATE SET recinto_id = EXCLUDED.recinto_id, nombre = EXCLUDED.nombre, anexo = EXCLUDED.anexo");
  await insertar(cliente, "via_ingreso", ["id", "nombre"],
    catalogos.viaIngreso.map((v) => fila([["id", v.id], ["nombre", v.nombre]])),
    "ON CONFLICT (id) DO UPDATE SET nombre = EXCLUDED.nombre");
  await insertar(cliente, "clave_traslado", ["id", "descripcion", "tipo", "requiere_cama", "vigente"],
    catalogos.claveTraslado.map((c) => fila([["id", c.id], ["descripcion", c.descripcion], ["tipo", c.tipo], ["requiere_cama", c.requiereCama], ["vigente", c.vigente]])),
    "ON CONFLICT (id) DO UPDATE SET descripcion = EXCLUDED.descripcion, tipo = EXCLUDED.tipo, requiere_cama = EXCLUDED.requiere_cama, vigente = EXCLUDED.vigente");
  await insertar(cliente, "motivo_suspension", ["id", "nombre"],
    catalogos.motivoSuspension.map((m) => fila([["id", m.id], ["nombre", m.nombre]])),
    "ON CONFLICT (id) DO UPDATE SET nombre = EXCLUDED.nombre");
  await insertar(cliente, "requerimiento", ["id", "codigo", "nombre", "categoria"],
    catalogos.requerimiento.map((r) => fila([["id", r.id], ["codigo", r.codigo], ["nombre", r.nombre], ["categoria", r.categoria]])),
    "ON CONFLICT (id) DO UPDATE SET codigo = EXCLUDED.codigo, nombre = EXCLUDED.nombre, categoria = EXCLUDED.categoria");
  await insertar(cliente, "tipo_incidente", ["id", "nombre", "impide_continuar_def"],
    catalogos.tipoIncidente.map((t) => fila([["id", t.id], ["nombre", t.nombre], ["impide_continuar_def", t.impideContinuarDef]])),
    "ON CONFLICT (id) DO UPDATE SET nombre = EXCLUDED.nombre, impide_continuar_def = EXCLUDED.impide_continuar_def");
  await insertar(cliente, "tipo_hito", ["id", "codigo", "orden"],
    catalogos.tipoHito.map((t) => fila([["id", t.id], ["codigo", t.codigo], ["orden", t.orden]])),
    "ON CONFLICT (id) DO UPDATE SET codigo = EXCLUDED.codigo, orden = EXCLUDED.orden");
  await insertar(cliente, "movil", ["id", "numero", "tipo_movil_id", "base_id", "estado"],
    catalogos.movil.map((m) => fila([["id", m.id], ["numero", m.numero], ["tipo_movil_id", m.tipoMovilId], ["base_id", m.baseId], ["estado", m.estado]])),
    "ON CONFLICT (id) DO UPDATE SET numero = EXCLUDED.numero, tipo_movil_id = EXCLUDED.tipo_movil_id, base_id = EXCLUDED.base_id, estado = EXCLUDED.estado");

  await insertar(cliente, "usuario", ["id", "rol_id", "nombre_visible", "cargo", "base_id", "activo", "creado_en"],
    casos.usuarios.map((u) => fila([["id", u.id], ["rol_id", u.rolId], ["nombre_visible", u.nombreVisible], ["cargo", u.cargo], ["base_id", u.baseId], ["activo", u.activo], ["creado_en", u.creadoEn]])),
    "ON CONFLICT (id) DO UPDATE SET rol_id = EXCLUDED.rol_id, nombre_visible = EXCLUDED.nombre_visible, cargo = EXCLUDED.cargo, base_id = EXCLUDED.base_id, activo = EXCLUDED.activo");
  await insertar(cliente, "dispositivo", ["id", "usuario_id", "etiqueta", "ultimo_sync_en"],
    casos.dispositivos.map((d) => fila([["id", d.id], ["usuario_id", d.usuarioId], ["etiqueta", d.etiqueta], ["ultimo_sync_en", d.ultimoSyncEn]])),
    "ON CONFLICT (id) DO UPDATE SET usuario_id = EXCLUDED.usuario_id, etiqueta = EXCLUDED.etiqueta, ultimo_sync_en = EXCLUDED.ultimo_sync_en");
  await insertar(cliente, "paciente", ["id", "codigo_sintetico", "es_sintetico", "prevision", "edad"],
    casos.pacientes.map((p) => fila([["id", p.id], ["codigo_sintetico", p.codigoSintetico], ["es_sintetico", p.esSintetico], ["prevision", p.prevision], ["edad", p.edad]])),
    "ON CONFLICT (id) DO UPDATE SET codigo_sintetico = EXCLUDED.codigo_sintetico, prevision = EXCLUDED.prevision, edad = EXCLUDED.edad");
  await insertar(cliente, "solicitud_traslado", [
    "id", "folio", "recibida_en", "via_ingreso_id", "operadora_id", "clave_id", "servicio_origen_id",
    "sala_cama_origen", "solicitante_cargo", "paciente_id", "diagnostico_resumen", "destino_solicitado_id",
    "destino_final_id", "servicio_sala_cama_destino", "dias_espera", "programada_para", "tipo_movil_req_id",
    "estado", "clave_final_id", "motivo_suspension_id", "solicitud_origen_id", "observaciones", "creada_en",
  ], casos.solicitudes.map((s) => fila([
    ["id", s.id], ["folio", s.folio], ["recibida_en", s.recibidaEn], ["via_ingreso_id", s.viaIngresoId],
    ["operadora_id", s.operadoraId], ["clave_id", s.claveId], ["servicio_origen_id", s.servicioOrigenId],
    ["sala_cama_origen", s.salaCamaOrigen], ["solicitante_cargo", s.solicitanteCargo], ["paciente_id", s.pacienteId],
    ["diagnostico_resumen", s.diagnosticoResumen], ["destino_solicitado_id", s.destinoSolicitadoId],
    ["destino_final_id", s.destinoFinalId], ["servicio_sala_cama_destino", s.servicioSalaCamaDestino],
    ["dias_espera", s.diasEspera], ["programada_para", s.programadaPara], ["tipo_movil_req_id", s.tipoMovilReqId],
    ["estado", s.estado], ["clave_final_id", s.claveFinalId], ["motivo_suspension_id", s.motivoSuspensionId],
    ["solicitud_origen_id", s.solicitudOrigenId], ["observaciones", s.observaciones], ["creada_en", s.creadaEn],
  ])), "ON CONFLICT (id) DO UPDATE SET estado = EXCLUDED.estado, destino_final_id = EXCLUDED.destino_final_id, clave_final_id = EXCLUDED.clave_final_id, motivo_suspension_id = EXCLUDED.motivo_suspension_id, programada_para = EXCLUDED.programada_para, observaciones = EXCLUDED.observaciones");
  await insertar(cliente, "solicitud_requerimiento", ["solicitud_id", "requerimiento_id", "detalle"],
    casos.requerimientos.map((r) => fila([["solicitud_id", r.solicitudId], ["requerimiento_id", r.requerimientoId], ["detalle", r.detalle]])),
    "ON CONFLICT (solicitud_id, requerimiento_id) DO UPDATE SET detalle = EXCLUDED.detalle");
  await insertar(cliente, "atencion_traslado", ["id", "solicitud_id", "numero_fat", "movil_id", "despachador_id", "estado", "observaciones_traslado", "cerrada_en"],
    casos.atenciones.map((a) => fila([["id", a.id], ["solicitud_id", a.solicitudId], ["numero_fat", a.numeroFat], ["movil_id", a.movilId], ["despachador_id", a.despachadorId], ["estado", a.estado], ["observaciones_traslado", a.observacionesTraslado], ["cerrada_en", a.cerradaEn]])),
    "ON CONFLICT (id) DO UPDATE SET estado = EXCLUDED.estado, observaciones_traslado = EXCLUDED.observaciones_traslado, cerrada_en = EXCLUDED.cerrada_en");
  await insertar(cliente, "tripulante_atencion", ["atencion_id", "usuario_id", "funcion"],
    casos.tripulantes.map((t) => fila([["atencion_id", t.atencionId], ["usuario_id", t.usuarioId], ["funcion", t.funcion]])),
    "ON CONFLICT (atencion_id, usuario_id) DO UPDATE SET funcion = EXCLUDED.funcion");
  // append-only (00005): el evento nunca se actualiza ni se borra, la segunda corrida no lo duplica.
  await insertar(cliente, "evento", ["id", "agregado", "agregado_id", "tipo", "estado_anterior", "estado_nuevo", "datos", "actor_id", "dispositivo_id", "origen", "ocurrido_en", "recibido_en"],
    casos.eventos.map((e) => fila([["id", e.id], ["agregado", e.agregado], ["agregado_id", e.agregadoId], ["tipo", e.tipo], ["estado_anterior", e.estadoAnterior], ["estado_nuevo", e.estadoNuevo], ["datos", JSON.stringify(e.datos)], ["actor_id", e.actorId], ["dispositivo_id", e.dispositivoId], ["origen", e.origen], ["ocurrido_en", e.ocurridoEn], ["recibido_en", e.recibidoEn]])),
    "ON CONFLICT (id) DO NOTHING");
  await insertar(cliente, "hito_atencion", ["id", "atencion_id", "tipo_hito_id", "ocurrido_en", "registrado_por", "evento_id"],
    casos.hitos.map((h) => fila([["id", h.id], ["atencion_id", h.atencionId], ["tipo_hito_id", h.tipoHitoId], ["ocurrido_en", h.ocurridoEn], ["registrado_por", h.registradoPor], ["evento_id", h.eventoId]])),
    "ON CONFLICT (id) DO NOTHING");
  await insertar(cliente, "incidente", ["id", "atencion_id", "tipo_incidente_id", "ocurrido_en", "descripcion", "impide_continuar"],
    casos.incidentes.map((i) => fila([["id", i.id], ["atencion_id", i.atencionId], ["tipo_incidente_id", i.tipoIncidenteId], ["ocurrido_en", i.ocurridoEn], ["descripcion", i.descripcion], ["impide_continuar", i.impideContinuar]])),
    "ON CONFLICT (id) DO UPDATE SET descripcion = EXCLUDED.descripcion, impide_continuar = EXCLUDED.impide_continuar");
  await insertar(cliente, "intento_cama", ["id", "solicitud_id", "recinto_id", "consultado_en", "receptor_cargo", "resultado", "gestor_id"],
    casos.intentos.map((i) => fila([["id", i.id], ["solicitud_id", i.solicitudId], ["recinto_id", i.recintoId], ["consultado_en", i.consultadoEn], ["receptor_cargo", i.receptorCargo], ["resultado", i.resultado], ["gestor_id", i.gestorId]])),
    "ON CONFLICT (id) DO UPDATE SET resultado = EXCLUDED.resultado, consultado_en = EXCLUDED.consultado_en");
  await insertar(cliente, "entrega_paciente", ["id", "atencion_id", "recinto_id", "receptor_nombre", "receptor_cargo", "entregado_en", "conforme"],
    casos.entregas.map((e) => fila([["id", e.id], ["atencion_id", e.atencionId], ["recinto_id", e.recintoId], ["receptor_nombre", e.receptorNombre], ["receptor_cargo", e.receptorCargo], ["entregado_en", e.entregadoEn], ["conforme", e.conforme]])),
    "ON CONFLICT (id) DO UPDATE SET receptor_nombre = EXCLUDED.receptor_nombre, receptor_cargo = EXCLUDED.receptor_cargo, conforme = EXCLUDED.conforme");

  return {
    catalogos: catalogos.roles.length + catalogos.tipoMovil.length + catalogos.tipoHito.length +
      catalogos.claveTraslado.length + catalogos.base.length + catalogos.recinto.length +
      catalogos.servicio.length + catalogos.viaIngreso.length + catalogos.motivoSuspension.length +
      catalogos.requerimiento.length + catalogos.tipoIncidente.length + catalogos.movil.length,
    usuarios: casos.usuarios.length,
    pacientes: casos.pacientes.length,
    solicitudes: casos.solicitudes.length,
    atenciones: casos.atenciones.length,
    eventos: casos.eventos.length,
    hitos: casos.hitos.length,
    intentos: casos.intentos.length,
    incidentes: casos.incidentes.length,
    entregas: casos.entregas.length,
    requerimientos: casos.requerimientos.length,
    tripulantes: casos.tripulantes.length,
  };
}

// Una sola transacción: o entran los 200 casos o no entra ninguno.
export async function aplicarEnTransaccion(cliente: ClienteSql, casos: CasosSeed): Promise<ResumenSeed> {
  await cliente.query("BEGIN");
  try {
    const resumen = await aplicarCasos(cliente, casos);
    await cliente.query("COMMIT");
    return resumen;
  } catch (error) {
    await cliente.query("ROLLBACK");
    throw error;
  }
}
```

- [x] **Step 4: Correr los tests y verificar que pasan**

Run: `pnpm test -- scripts/seed/persistencia.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add scripts/seed/persistencia.ts scripts/seed/persistencia.test.ts
git commit -m "feat(seed): apply cases in one transaction"
```

---

### Task 5: Entorno local y CLI `pnpm db:seed`

**Files:**
- Create: `scripts/seed/entorno.ts`
- Create: `scripts/seed/cli.ts`
- Modify: `package.json` (scripts)
- Test: `scripts/seed/entorno.test.ts`

- [x] **Step 1: Escribir el test fallido**

```ts
// scripts/seed/entorno.test.ts
import { describe, expect, it } from "vitest";
import { esUrlLocal, resolverDatabaseUrl } from "./entorno";

describe("entorno del seed", () => {
  it("acepta solo la base local", () => {
    expect(esUrlLocal("postgresql://postgres:postgres@127.0.0.1:54322/postgres")).toBe(true);
    expect(esUrlLocal("postgresql://postgres:postgres@localhost:54322/postgres")).toBe(true);
    expect(esUrlLocal("postgresql://postgres:secreto@db.abc.supabase.co:5432/postgres")).toBe(false);
    expect(esUrlLocal("no-es-una-url")).toBe(false);
  });

  it("se niega a seguir con una URL que no es local, sin imprimir credenciales", () => {
    expect(() => resolverDatabaseUrl({ DATABASE_URL: "postgresql://u:clave-secreta@db.abc.supabase.co:5432/postgres" }))
      .toThrow(/db\.abc\.supabase\.co/);
    try {
      resolverDatabaseUrl({ DATABASE_URL: "postgresql://u:clave-secreta@db.abc.supabase.co:5432/postgres" });
    } catch (error) {
      expect((error as Error).message).not.toContain("clave-secreta");
    }
  });

  it("usa la URL del entorno cuando es local", () => {
    expect(resolverDatabaseUrl({ DATABASE_URL: "postgresql://postgres:postgres@127.0.0.1:54322/postgres" }))
      .toBe("postgresql://postgres:postgres@127.0.0.1:54322/postgres");
  });

  it("falla claro cuando no hay URL en el entorno", () => {
    expect(() => resolverDatabaseUrl({})).toThrow(/DATABASE_URL/);
  });
});
```

- [x] **Step 2: Correr el test y verificar que falla**

Run: `pnpm test -- scripts/seed/entorno.test.ts`
Expected: FAIL con "Failed to resolve import ./entorno".

- [x] **Step 3: Implementar `scripts/seed/entorno.ts`**

```ts
import { spawnSync } from "node:child_process";

const HOSTS_LOCALES = new Set(["localhost", "127.0.0.1", "[::1]", "::1", "host.docker.internal"]);

export function esUrlLocal(url: string): boolean {
  try {
    return HOSTS_LOCALES.has(new URL(url).hostname);
  } catch {
    return false;
  }
}

function exigirDocker(): void {
  if (spawnSync("docker", ["info"], { stdio: "ignore" }).status !== 0) {
    throw new Error("Docker no está disponible. Inicia Docker u OrbStack antes de cargar la semilla.");
  }
}

function urlDeSupabaseStatus(): string {
  const estado = spawnSync("pnpm", ["exec", "supabase", "status", "-o", "json"], { encoding: "utf8" });
  if (estado.status !== 0) {
    throw new Error("Supabase local no está disponible. Ejecuta `pnpm db:start` antes de cargar la semilla.");
  }
  let datos: Record<string, unknown>;
  try {
    datos = JSON.parse(estado.stdout) as Record<string, unknown>;
  } catch {
    throw new Error("Supabase local no devolvió un estado JSON válido; no se imprimieron credenciales.");
  }
  const url = datos.DB_URL;
  if (typeof url !== "string" || url.length === 0) {
    throw new Error("El estado local de Supabase no incluye DB_URL; no se imprimieron credenciales.");
  }
  return url;
}

// Orden de AGENTS.md: Docker, stack local, y la URL desde `supabase status -o json` (nunca un .env versionado).
// El chequeo de Docker vive aparte para que los tests unitarios no dependan de él.
export function exigirEntornoLocal(env: NodeJS.ProcessEnv = process.env): string {
  exigirDocker();
  return resolverDatabaseUrl(env);
}

export function resolverDatabaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  const desdeEntorno = env.DATABASE_URL?.trim();
  const url = desdeEntorno && desdeEntorno.length > 0 ? desdeEntorno : urlDeSupabaseStatus();
  if (!esUrlLocal(url)) {
    throw new Error(
      "La semilla solo corre contra la base local de Supabase. " +
        `La URL apunta a ${hostDe(url)}: define DATABASE_URL con el DB_URL de \`pnpm exec supabase status\`.`,
    );
  }
  return url;
}

export function hostDe(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return "una URL inválida";
  }
}
```

El mensaje de rechazo nombra el host, nunca la contraseña: el test comprueba que `clave-secreta` no aparece. La CLI llama
`exigirEntornoLocal()`, que sí exige Docker antes de tocar nada.

- [x] **Step 4: Implementar `scripts/seed/cli.ts`**

```ts
#!/usr/bin/env node
import { Pool } from "pg";
import { AVISO_NO_CLINICO } from "../../src/lib/aviso.ts";
import { exigirEntornoLocal } from "./entorno.ts";
import { generarCasos } from "./generar-casos.ts";
import { aplicarEnTransaccion } from "./persistencia.ts";

const url = exigirEntornoLocal();
const casos = generarCasos();
const pool = new Pool({ connectionString: url });

try {
  const cliente = await pool.connect();
  try {
    const resumen = await aplicarEnTransaccion(cliente, casos);
    console.log(`Semilla KIN-006 aplicada sobre la base local (${resumen.solicitudes} solicitudes).`);
    for (const [tabla, cantidad] of Object.entries(resumen)) {
      console.log(`  ${tabla}: ${cantidad}`);
    }
  } finally {
    cliente.release();
  }
} catch (error) {
  console.error(`No se pudo aplicar la semilla: ${(error as Error).message}`);
  process.exitCode = 1;
} finally {
  await pool.end();
}

console.log(AVISO_NO_CLINICO);
```

- [x] **Step 5: Agregar el comando a `package.json`**

En `scripts`, después de `db:stop`:

```json
"db:seed": "node scripts/seed/cli.ts"
```

- [x] **Step 6: Correr los tests y verificar que pasan**

Run: `pnpm test -- scripts/seed/entorno.test.ts`
Expected: PASS (4 tests). Corre sin Docker: el módulo solo valida el host; el chequeo de Docker vive en
`exigirEntornoLocal()`, que usa la CLI.

- [x] **Step 7: Probar el comando de verdad**

Prechecks: `docker info` responde y `pnpm exec supabase status` muestra el stack arriba; si no, `pnpm db:start`.

```bash
export DATABASE_URL="<DB_URL de pnpm exec supabase status -o json>"
pnpm db:migrate
pnpm db:test:prepare
pnpm db:seed
pnpm db:seed
```

Expected: dos corridas idénticas en el resumen (`solicitudes: 200`, `atenciones: 80`, `eventos: 640`) y ningún error de clave duplicada.

- [ ] **Step 8: Commit**

```bash
git add scripts/seed/entorno.ts scripts/seed/entorno.test.ts scripts/seed/cli.ts package.json
git commit -m "feat(seed): add db:seed command with local guard"
```

---

### Task 6: Integración contra Postgres real

**Files:**
- Create: `tests/integration/seed.test.ts`

Usa `aplicarMigraciones()` de `tests/integration/_bootstrap.ts` y trabaja dentro de una transacción que termina en `ROLLBACK`: `evento` es append-only (00005) y no se puede borrar, así que la prueba no deja basura en la base local.

- [x] **Step 1: Escribir el test**

```ts
// tests/integration/seed.test.ts
import type { PoolClient } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { REQUEST_STATES } from "../../src/db/enums";
import { generarCasos, DISTRIBUCION_ESTADOS, type CasosSeed } from "../../scripts/seed/generar-casos";
import { aplicarEnTransaccion } from "../../scripts/seed/persistencia";
import { aplicarMigraciones, pool } from "./_bootstrap";

const FOLIO_MINIMO = 6001;
let cliente: PoolClient;

const contar = async (sql: string): Promise<number> => {
  const resultado = await cliente.query<{ total: string }>(sql);
  return Number(resultado.rows[0]?.total ?? "0");
};

beforeAll(async () => {
  aplicarMigraciones();
  cliente = await pool.connect();
  await cliente.query("BEGIN");
});

afterAll(async () => {
  if (cliente) {
    await cliente.query("ROLLBACK");
    cliente.release();
  }
  await pool.end();
});

describe("semilla sintética contra Postgres real", () => {
  it("carga los conteos esperados", async () => {
    await aplicarEnTransaccion(cliente, generarCasos());

    expect(await contar("SELECT count(*) AS total FROM public.solicitud_traslado WHERE folio >= 6001")).toBe(200);
    expect(await contar("SELECT count(*) AS total FROM public.paciente WHERE es_sintetico")).toBe(150);
    expect(await contar(`SELECT count(*) AS total FROM public.atencion_traslado a JOIN public.solicitud_traslado s ON s.id = a.solicitud_id WHERE s.folio >= ${FOLIO_MINIMO}`)).toBe(80);
    expect(await contar(`SELECT count(*) AS total FROM public.hito_atencion h JOIN public.atencion_traslado a ON a.id = h.atencion_id JOIN public.solicitud_traslado s ON s.id = a.solicitud_id WHERE s.folio >= ${FOLIO_MINIMO}`)).toBe(440);
    expect(await contar(`SELECT count(*) AS total FROM public.evento e WHERE e.agregado = 'solicitud' AND EXISTS (SELECT 1 FROM public.solicitud_traslado s WHERE s.id = e.agregado_id AND s.folio >= ${FOLIO_MINIMO})`)).toBe(200);
    expect(await contar(`SELECT count(*) AS total FROM public.intento_cama i JOIN public.solicitud_traslado s ON s.id = i.solicitud_id WHERE s.folio >= ${FOLIO_MINIMO}`)).toBe(60);
    expect(await contar(`SELECT count(*) AS total FROM public.entrega_paciente e JOIN public.atencion_traslado a ON a.id = e.atencion_id JOIN public.solicitud_traslado s ON s.id = a.solicitud_id WHERE s.folio >= ${FOLIO_MINIMO}`)).toBe(40);
    expect(await contar(`SELECT count(*) AS total FROM public.solicitud_requerimiento r JOIN public.solicitud_traslado s ON s.id = r.solicitud_id WHERE s.folio >= ${FOLIO_MINIMO}`)).toBe(90);
    expect(await contar(`SELECT count(*) AS total FROM public.tripulante_atencion t JOIN public.atencion_traslado a ON a.id = t.atencion_id JOIN public.solicitud_traslado s ON s.id = a.solicitud_id WHERE s.folio >= ${FOLIO_MINIMO}`)).toBe(160);
  });

  it("reparte los estados como declara el generador y cubre los 9", async () => {
    const resultado = await cliente.query<{ estado: string; total: string }>(
      "SELECT estado, count(*) AS total FROM public.solicitud_traslado WHERE folio >= 6001 GROUP BY estado",
    );
    const cuenta = Object.fromEntries(resultado.rows.map((fila) => [fila.estado, Number(fila.total)]));

    expect(cuenta).toEqual(DISTRIBUCION_ESTADOS);
    for (const estado of REQUEST_STATES) expect(cuenta[estado]).toBeGreaterThan(0);
    expect(await contar("SELECT count(*) AS total FROM public.solicitud_traslado WHERE folio >= 6001 AND estado = 'suspendida' AND motivo_suspension_id IS NULL")).toBe(0);
    expect(await contar("SELECT count(*) AS total FROM public.intento_cama WHERE resultado NOT IN ('aceptada','rechazada','sin_respuesta')")).toBe(0);
    expect(await contar("SELECT count(*) AS total FROM public.incidente WHERE impide_continuar")).toBeGreaterThan(0);
    expect(await contar("SELECT count(*) AS total FROM public.entrega_paciente WHERE NOT conforme")).toBeGreaterThan(0);
  });

  it("no deja PII: solo códigos sintéticos y sin columnas de identidad", async () => {
    expect(await contar("SELECT count(*) AS total FROM public.paciente WHERE codigo_sintetico !~ '^PAC-[0-9]+$'")).toBe(0);
    expect(await contar("SELECT count(*) AS total FROM public.entrega_paciente WHERE receptor_nombre !~ '^Receptor sintético [0-9]+$'")).toBe(0);
    expect(await contar("SELECT count(*) AS total FROM public.usuario WHERE nombre_visible NOT LIKE 'Usuario sintético KIN-006%' AND nombre_visible LIKE 'Usuario sintético%'")).toBe(0);
    const columnas = await cliente.query<{ column_name: string }>(
      "SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'paciente'",
    );
    expect(columnas.rows.map((c) => c.column_name).sort()).toEqual(["codigo_sintetico", "edad", "es_sintetico", "id", "prevision"]);
  });

  it("es idempotente: dos cargas dejan el mismo contenido", async () => {
    const casos = generarCasos();
    const digest = async (): Promise<string> => {
      const solicitudes = await cliente.query<{ total: string }>(
        "SELECT md5(string_agg(folio || estado || coalesce(motivo_suspension_id::text, '-'), ',' ORDER BY folio)) AS total FROM public.solicitud_traslado WHERE folio >= 6001",
      );
      const eventos = await cliente.query<{ total: string }>(
        "SELECT md5(string_agg(e.id::text, ',' ORDER BY e.id)) AS total FROM public.evento e WHERE e.agregado = 'solicitud' AND EXISTS (SELECT 1 FROM public.solicitud_traslado s WHERE s.id = e.agregado_id AND s.folio >= 6001)",
      );
      return `${solicitudes.rows[0]?.total}:${eventos.rows[0]?.total}`;
    };

    await aplicarEnTransaccion(cliente, casos);
    const primera = await digest();
    await aplicarEnTransaccion(cliente, casos);
    const segunda = await digest();

    expect(segunda).toBe(primera);
    expect(await contar("SELECT count(*) AS total FROM public.solicitud_traslado WHERE folio >= 6001")).toBe(200);
  });

  it("la base rechaza estado inválido y paciente no sintético", async () => {
    await expect(cliente.query(
      `INSERT INTO public.solicitud_traslado (folio, recibida_en, via_ingreso_id, operadora_id, clave_id, servicio_origen_id, paciente_id, destino_solicitado_id, tipo_movil_req_id, estado, creada_en)
       SELECT 6999, now(), via_ingreso_id, operadora_id, clave_id, servicio_origen_id, paciente_id, destino_solicitado_id, tipo_movil_req_id, 'estado_inexistente', now()
       FROM public.solicitud_traslado WHERE folio >= 6001 LIMIT 1`,
    )).rejects.toMatchObject({ code: "23514" });

    await expect(cliente.query(
      "INSERT INTO public.paciente (codigo_sintetico, es_sintetico) VALUES ('PAC-9999', FALSE)",
    )).rejects.toMatchObject({ code: "23514" });

    expect(await contar("SELECT count(*) AS total FROM public.solicitud_traslado WHERE folio = 6999")).toBe(0);
    expect(await contar("SELECT count(*) AS total FROM public.paciente WHERE codigo_sintetico = 'PAC-9999'")).toBe(0);
  });

  // Último a propósito: este test borra la carga de los anteriores al revertir la transacción.
  it("revierte todo cuando un caso es inválido", async () => {
    const casos: CasosSeed = generarCasos();
    casos.pacientes[0]!.codigoSintetico = "12.345.678-9";

    await expect(aplicarEnTransaccion(cliente, casos)).rejects.toThrow();
    await cliente.query("ROLLBACK");
    await cliente.query("BEGIN");
    expect(await contar("SELECT count(*) AS total FROM public.solicitud_traslado WHERE folio >= 6001")).toBe(0);
  });
});
```

Los tests corren en orden dentro del archivo: los de conteo y de distribución cargan primero, el de rechazos usa esos
datos y el de rollback va al final porque deshace la carga.

- [ ] **Step 2: Correr la prueba y verificar el resultado**

Prechecks de AGENTS.md: `docker info` y `pnpm exec supabase status` con el stack arriba.

Run: `pnpm test:integration -- tests/integration/seed.test.ts`
Expected: PASS (6 tests). Si el conteo de hitos o eventos no coincide, el error dice cuál: revisar `HITOS_POR_ESTADO` y la lista de atenciones.

- [ ] **Step 3: Commit**

```bash
git add tests/integration/seed.test.ts
git commit -m "test(seed): cover seed against postgres"
```

---

### Task 7: Documentación del comando

Un comando nuevo se documenta donde alguien lo va a buscar: el bloque de puesta en marcha del README y los pasos de
desarrollo local. Nada más.

**Files:**
- Modify: `README.md` (bloque de entorno local)
- Modify: `docs/configuracion-supabase.md` (desarrollo local)
- Modify: `docs/TODO-de-la-IA.md` (pendientes que el issue no puede resolver)

- [ ] **Step 1: README, bloque "Entorno local"**

Después de `pnpm exec supabase migration up --db-url "$DATABASE_URL"`:

```bash
pnpm db:seed       # 200 casos sintéticos deterministas, opcional
```

Y una línea nueva bajo ese bloque:

```
`pnpm db:seed` carga 200 casos de traslado sintéticos con semilla fija: la segunda corrida produce
exactamente los mismos datos. No contiene datos reales (D-11) y solo acepta la base local.
```

- [ ] **Step 2: `docs/configuracion-supabase.md`, desarrollo local**

Renumerar el paso 5 (`pnpm db:stop`) a 6 e insertar antes:

```
5. `pnpm db:seed`: carga opcional de 200 casos sintéticos. El generador vive en `scripts/seed/` con semilla fija
   (`SEMILLA` en `scripts/seed/semilla.ts`), sin `Math.random` ni reloj: dos corridas dan los mismos ids, folios y
   marcas de tiempo. Es idempotente (`ON CONFLICT`) y `evento` se inserta con `DO NOTHING` porque es append-only.
   Rechaza cualquier `DATABASE_URL` que no sea la base local y nunca imprime la URL. Requiere los pasos 2 y 3.
```

- [ ] **Step 3: `docs/TODO-de-la-IA.md`, pendientes**

Agregar una sección al final:

```markdown
## Semilla sintética (KIN-006)

- El seed usa `evento.origen = 'pwa'`. El repositorio no tiene catálogo de valores para `origen` (solo el CHECK de
  largo ≤ 10): si el Informe 2 define otros valores, se ajustan en `scripts/seed/semilla.ts` (`ORIGEN_EVENTO`).
- El seed crea 9 filas en `usuario` con UUID deterministas, pero **no** crea las cuentas de Supabase Auth: la API
  admin no permite fijar el id con certeza. Para poder entrar a la consola con esos usuarios hace falta un paso
  propio; queda anotado en el issue #12 y no se decide aquí.
- Los catálogos del seed usan el rango de ids `9001+` y están marcados `KIN-006`. KIN-008 carga los catálogos de la
  unidad y los reemplaza: no se mezclan ni se versiona dato real (D-11).
```

- [ ] **Step 4: Commit**

```bash
git add README.md docs/configuracion-supabase.md docs/TODO-de-la-IA.md
git commit -m "docs(seed): document db:seed command"
```

---

### Task 8: Verificación final y cierre del issue

**Files:**
- Modify: `odd/tasks/kin-006-seed.md` (marcar pasos)

- [ ] **Step 1: Correr los cuatro checks de `develop` (D-08)**

```bash
pnpm check
pnpm lint
pnpm test
pnpm build
```

Expected: 0 errores de tipos, lint limpio, todas las pruebas verdes (incluidas las de `scripts/seed/`) y build OK.

- [ ] **Step 2: Correr la suite de integración completa**

```bash
pnpm test:integration
```

Expected: PASS, incluidas las de RLS y append-only de KIN-004 y KIN-005, más las 6 nuevas de `seed.test.ts`.

- [ ] **Step 3: Verificar el criterio de regeneración idéntica en la base real**

```bash
$consulta = "SELECT md5(string_agg(folio || estado, ',' ORDER BY folio)) AS huella, count(*) AS total FROM public.solicitud_traslado WHERE folio >= 6001"
pnpm db:seed
docker exec supabase_db_kintumed psql -U postgres -d postgres -c $consulta
pnpm db:seed
docker exec supabase_db_kintumed psql -U postgres -d postgres -c $consulta
```

Expected: los dos `md5` son iguales y el conteo sigue en 200.

- [ ] **Step 4: Evidencia para el issue #12**

El issue pide llenar **Verificación** y **Riesgos / reversión** al ejecutar. Se editan **solo esas dos secciones** y
las casillas de criterios de aceptación; no se tocan Carril, Ola ni el banner.

Marcar los criterios cumplidos y llenar **Verificación** con: comando `pnpm db:seed`, salida del resumen, conteos en la
base local, `pnpm test` y `pnpm test:integration` en verde, versión de Node 22.22.2 y Supabase CLI 2.120.0, y la fecha.
Llenar **Riesgos / reversión** con: compatibilidad (ids `9001+` y `ON CONFLICT`, sin cambios de esquema), PII (0
identificadores; `paciente` sin columnas de nombre ni RUT), límite de operación (una transacción, 200 solicitudes), y
reversión (`ROLLBACK` automático; para borrar la semilla, borrar el volumen local, que es destructivo y pide
confirmación). Añadir también los dos huecos que este issue no puede cerrar: cuentas de Supabase Auth y valor de
`evento.origen`.

- [ ] **Step 5: Revisar el diff**

```bash
git diff origin/develop --stat
git diff origin/develop
```

Comprobar que no hay secretos, ni datos reales, ni código de depuración.

- [ ] **Step 6: Abrir el PR**

```bash
git push -u origin feat/kin-006-seed-sintetico
gh pr create --base develop --title "feat(seed): seed determinista de 200 casos" --body-file ...
```

Cerrar #12 con el squash y registrar el PR en el hilo.

---

## Self-review

- **Cobertura del issue:** generador con semilla fija (Tasks 1-3) · 0 PII (Task 3, guard de textos y de código, Task 6
  en base real) · regeneración idéntica (Task 3 hash, Task 4 idempotencia, Task 6 digest, Task 8 en la base real) ·
  escenarios felices y de excepción (Task 3, verificado en Task 6) · camino rechazado (Task 6: 23514 por estado
  inválido y por `es_sintetico = false`; el rol ajeno ya está cubierto por `tests/integration/rls.test.ts` de
  KIN-004 y no se duplica) · rollback transaccional y evento inmutable (Task 4 con `ROLLBACK` y `DO NOTHING` en
  `evento`, Task 6 revirtiendo).
- **Fuera de alcance respetado:** no se tocan `src/db/schema.ts`, ni RLS, ni la consola, ni el resto de las tablas del
  modelo. Se quitaron del borrador `control_signos` (valores clínicos que no son de este issue), `documento_atencion` y
  `auditoria_acceso`. No se crean cuentas de Auth, no se inventan las claves 8 y 11 y no se carga ningún dato real.
- **Placeholders:** ninguno. Cada paso trae el código completo de lo que se escribe; las versiones finales de
  `generar-casos.ts`, `entorno.ts` y `persistencia.test.ts` son las únicas, sin versiones intermedias.
- **YAGNI:** se carga lo mínimo para que los 200 casos tengan historia coherente (Task 7 documenta solo el comando nuevo).
- **Riesgos asumidos:** `pnpm test` ahora corre también `scripts/` (cambio declarado en la guarda de
  `test-suite-contract.test.ts`); el seed escribe como dueño de la tabla, por eso RLS no aplica en la carga local.
  `evento.origen = 'pwa'` es un valor sintético: el repo no tiene catálogo para esa columna y queda anotado en Task 7.
