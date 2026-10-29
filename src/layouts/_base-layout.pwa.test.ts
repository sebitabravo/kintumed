import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const design = readFileSync(new URL("../../DESIGN.md", import.meta.url), "utf8");
const layout = readFileSync(new URL("./BaseLayout.astro", import.meta.url), "utf8");

describe("color de tema de la PWA", () => {
  it("mantiene el color del layout sincronizado con el token brand de DESIGN.md", () => {
    const colorLayout = layout.match(/const themeColor = "(#[0-9a-f]{6})";/i)?.[1];
    const colorDesign = design.match(/^\s*brand:\s*"(#[0-9a-f]{6})"/im)?.[1];

    expect(colorLayout).toBe(colorDesign);
  });
});
