import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const styles = readFileSync(new URL("./global.css", import.meta.url), "utf8");

describe("puntero en controles interactivos", () => {
  it("define cursor pointer en @layer base para controles nativos y not-allowed al deshabilitar", () => {
    const baseBlock = styles.match(/@layer\s+base\s*\{([\s\S]*?)\n\}/)?.[1];

    expect(baseBlock).toBeDefined();
    expect(baseBlock).toContain("button");
    expect(baseBlock).toContain("select");
    expect(baseBlock).toContain("cursor: pointer;");
    expect(baseBlock).toContain(":disabled");
    expect(baseBlock).toContain("cursor: not-allowed;");
  });
});
