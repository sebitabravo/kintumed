---
name: writing-plans
description: Use when you have a KIN issue for a multi-step task, before touching code
---

# Writing Plans (Kintumed)

## Overview

Write implementation plans assuming the reader has zero context: Sebastián,
Luis (junior front-end) or an AI worker picking up one KIN issue. Document
everything needed: which files to touch per task, the test-first steps, how to
verify, and where it lands (branch, commit, PR). DRY. YAGNI. TDD. Un issue a
la vez. Commits frecuentes.

**Spec = el issue KIN** (resultado observable + criterios de aceptación +
fuera de alcance + banner). El plan nunca expande el alcance del issue: si
falta algo, se anota, no se inventa.

**Save plans to:** `odd/tasks/<feature-name>.md` (+ espejo Engram según el
flujo ODD vigente). Nada de `docs/superpowers/`.

## Scope Check

Un issue KIN = un plan. Si el issue cubre subsistemas independientes, no lo
partas por tu cuenta: anótalo en el issue y pregunta. Cada plan produce
software funcional y verificable por sí solo.

## File Structure

Before defining tasks, map out which files will be created or modified and
what each one is responsible for. This is where decomposition decisions get
locked in.

- Respect hexagonal layout: reglas en `src/lib/` (sin framework), entradas en
  `src/actions/` y `src/pages/api/`, schema en `src/db/schema.ts`.
- In existing codebases, follow established patterns. Diff mínimo: sin
  refactors de paso.
- Each task produces self-contained changes that make sense independently.

## Bite-Sized Task Granularity

**Each step is one action (2-5 minutes):**
- "Write the failing test" - step
- "Run it to make sure it fails" - step
- "Implement the minimal code to make the test pass" - step
- "Run the tests and make sure they pass" - step
- "Commit" - step

## Plan Document Header

**Every plan MUST start with this header:**

```markdown
# [KIN-XXX] Implementation Plan

**Issue:** [#N](https://github.com/sebitabravo/kintumed/issues/N) · Carril [A/B] · Ola [M]
**Goal:** [One sentence describing what this builds]

**Scope:** [criterios de aceptación del issue, resumidos]
**Out of scope:** [fuera de alcance del issue, textual]

---
```

## Task Structure

````markdown
### Task N: [Component Name]

**Files:**
- Create: `src/lib/exact/path/file.ts`
- Modify: `src/pages/api/exact/route.ts:123-145`
- Test: `src/lib/exact/path/file.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "vitest";
import { myRule } from "./file.js";

describe("myRule", () => {
  it("rejects invalid transition", () => {
    expect(() => myRule("bad")).toThrow();
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm test -- file.test.ts`
Expected: FAIL with "myRule is not defined"

- [ ] **Step 3: Write minimal implementation**

```ts
export function myRule(input: string): void {
  if (input === "bad") throw new Error("invalid transition");
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm test -- file.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/lib/exact/path/file.ts src/lib/exact/path/file.test.ts
git commit -m "feat: add specific rule"
```
````

Conventional Commits en inglés, ≤ 50 caracteres, un commit por cambio lógico,
sin atribución de IA. Rama `feat/<nombre>` o `fix/<nombre>` desde `develop`.

## No Placeholders

Every step must contain the actual content an engineer needs. These are **plan failures** — never write them:
- "TBD", "TODO", "implement later", "fill in details"
- "Add appropriate error handling" / "add validation" / "handle edge cases"
- "Write tests for the above" (without actual test code)
- "Similar to Task N" (repeat the code — the engineer may be reading tasks out of order)
- Steps that describe what to do without showing how (code blocks required for code steps)
- References to types, functions, or methods not defined in any task
- RF/RNF/CU/CP/HU o fechas no citados en el issue (no se inventan)

## Remember

- Exact file paths always
- Complete code in every step — if a step changes code, show the code
- Exact commands with expected output (`pnpm test`, `pnpm check`, `pnpm lint`, `pnpm build`)
- DRY, YAGNI, TDD, frequent commits
- Solo datos sintéticos en fixtures (`PAC-0001`, nunca RUT real)

## Self-Review

After writing the complete plan, check it against the issue with fresh eyes:

**1. Spec coverage:** each acceptance criterion has a task. List gaps.
**2. Placeholder scan:** search for the red flags above. Fix them.
**3. Type consistency:** names/signatures match across tasks.
**4. Scope check:** nothing outside "Fuera de alcance" slipped in.

If you find issues, fix them inline. If the issue itself is missing something, note it in the issue — do not silently expand scope.
