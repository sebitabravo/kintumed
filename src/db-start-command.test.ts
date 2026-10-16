// Vive en src/: el proyecto unit solo incluye src/** (fijado por src/test-suite-contract.test.ts).
// Mover a scripts/db cuando ese contrato cambie.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildDbStartCommand } from "../scripts/db/start-command.ts";

const excludedArg =
  "storage-api,imgproxy,studio,edge-runtime,logflare,vector,postgres-meta,supavisor,realtime";
const argv = ["exec", "supabase", "start", "-x", excludedArg];
// Con shell, Node une `command` y `args` con espacios y los pasa a cmd.exe entre comillas;
// como windowsVerbatimArguments queda activo, la línea entera viaja sin escapar.
const win32CommandLine = `pnpm ${argv.join(" ")}`;

describe("buildDbStartCommand", () => {
  it.each(["darwin", "linux"] as const)("does not use a shell on %s", (platform) => {
    expect(buildDbStartCommand(platform, {}).shell).toBe(false);
  });

  it("uses a shell for the Windows pnpm shim", () => {
    expect(buildDbStartCommand("win32", {}).shell).toBe(true);
  });

  it.each(["darwin", "linux"] as const)("passes argv as an array on %s", (platform) => {
    const result = buildDbStartCommand(platform, {});

    expect(result.command).toBe("pnpm");
    expect(result.args).toEqual(argv);
  });

  it("passes the whole command line as a single string on win32", () => {
    const result = buildDbStartCommand("win32", {});

    expect(result.command).toBe(win32CommandLine);
    expect(result.args).toEqual([]);
  });

  it.each(["darwin", "linux", "win32"] as const)(
    "never sends argv through a shell, which Node deprecates (DEP0190) on %s",
    (platform) => {
      const result = buildDbStartCommand(platform, {});

      expect(result.shell && result.args.length > 0).toBe(false);
    },
  );

  it("keeps the Windows command line free of characters cmd.exe would reinterpret", () => {
    const { command } = buildDbStartCommand("win32", {});

    expect(command).not.toMatch(/["&|<>^%]/);
  });

  it("sets the migration override only in the child environment", () => {
    const inputEnv = { PATH: "/bin", SUPABASE_DB_MIGRATIONS_ENABLED: "true" };

    const result = buildDbStartCommand("linux", inputEnv);

    expect(result.env.SUPABASE_DB_MIGRATIONS_ENABLED).toBe("false");
    expect(result.env.PATH).toBe("/bin");
    expect(inputEnv.SUPABASE_DB_MIGRATIONS_ENABLED).toBe("true");
    expect(inputEnv).toEqual({ PATH: "/bin", SUPABASE_DB_MIGRATIONS_ENABLED: "true" });
  });
});

describe("db:start package script", () => {
  it("uses the cross-platform entry point and avoids shell assignments", () => {
    const packagePath = new URL("../package.json", import.meta.url);
    const packageJson = JSON.parse(readFileSync(packagePath, "utf8")) as {
      scripts: Record<string, string>;
    };
    const scripts = Object.values(packageJson.scripts);

    expect(packageJson.scripts["db:start"]).toBe("node scripts/db/start.ts");
    expect(scripts.some((script) => /^[A-Z_][A-Z0-9_]*=/.test(script))).toBe(false);
    expect(scripts.some((script) => script.includes("'"))).toBe(false);
  });
});
