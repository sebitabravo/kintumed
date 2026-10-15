import { describe, expect, it } from "vitest";
import { formatProcessFailure } from "./process-error.js";

describe("formatProcessFailure", () => {
  it("preserves stderr after the operation context", () => {
    const stderr = "ERROR: relation does not exist\nDETAIL: query uses a missing table\n";

    expect(formatProcessFailure("Falló la aplicación de migraciones", stderr)).toBe(
      `Falló la aplicación de migraciones: ${stderr}`,
    );
  });
});
