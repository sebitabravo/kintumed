// Arranca scripts/db/start.ts con un pnpm falso en el PATH: prueba el spawn real, el argv y
// la variable que el hijo recibe, sin levantar el stack de Supabase.
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const isWindows = process.platform === "win32";
const scriptPath = fileURLToPath(new URL("../scripts/db/start.ts", import.meta.url));
const expectedArgv =
  "exec supabase start -x storage-api,imgproxy,studio,edge-runtime,logflare,vector,postgres-meta,supavisor,realtime";

// En Windows el doble es un .cmd: cmd.exe no lanza un shim sin extension.
const stubSource = isWindows
  ? [
      "@echo off",
      "echo stub pnpm argv: %*",
      "echo stub pnpm env SUPABASE_DB_MIGRATIONS_ENABLED=%SUPABASE_DB_MIGRATIONS_ENABLED%",
      "exit /b 0",
      "",
    ].join("\r\n")
  : [
      "#!/bin/sh",
      'echo "stub pnpm argv: $*"',
      'echo "stub pnpm env SUPABASE_DB_MIGRATIONS_ENABLED=$SUPABASE_DB_MIGRATIONS_ENABLED"',
      "exit 0",
      "",
    ].join("\n");

let stubDir: string;

beforeAll(() => {
  stubDir = mkdtempSync(join(tmpdir(), "kintumed-pnpm-stub-"));
  writeFileSync(join(stubDir, isWindows ? "pnpm.cmd" : "pnpm"), stubSource, { mode: 0o755 });
});

afterAll(() => {
  rmSync(stubDir, { recursive: true, force: true });
});

describe("db:start", () => {
  it("runs pnpm through the platform shell with the migration override in the child env", () => {
    const pathKey = Object.keys(process.env).find((key) => key.toLowerCase() === "path") ?? "PATH";
    const result = spawnSync(process.execPath, [scriptPath], {
      encoding: "utf8",
      env: {
        ...process.env,
        [pathKey]: `${stubDir}${delimiter}${process.env[pathKey] ?? ""}`,
        SUPABASE_DB_MIGRATIONS_ENABLED: "true",
      },
    });

    expect(result.status).toBe(0);
    expect(result.stdout).toContain(`stub pnpm argv: ${expectedArgv}`);
    expect(result.stdout).toContain("stub pnpm env SUPABASE_DB_MIGRATIONS_ENABLED=false");
    // DEP0190: pasar args con shell queda deprecado porque Node solo los concatena.
    expect(result.stderr).not.toContain("DEP0190");
  });
});
