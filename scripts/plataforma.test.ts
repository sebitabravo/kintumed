import { describe, expect, it } from "vitest";
import { comandoSpawn } from "./plataforma";

describe("comandoSpawn", () => {
  it("returns a single Windows shell command with no arguments", () => {
    expect(comandoSpawn("pnpm", ["exec", "supabase", "status"], "win32")).toEqual({
      command: "pnpm exec supabase status",
      args: [],
      shell: true,
    });
  });

  it("quotes only Windows arguments containing whitespace or double quotes", () => {
    expect(comandoSpawn("tool", ["plain", "two words", 'say"hi', "two words\"here"], "win32")).toEqual({
      command: 'tool plain "two words" "say\\"hi" "two words\\"here"',
      args: [],
      shell: true,
    });
  });

  it("preserves POSIX command arguments and disables the shell", () => {
    const args = ["plain", "two words", 'say"hi'];

    expect(comandoSpawn("tool", args, "darwin")).toEqual({ command: "tool", args, shell: false });
    expect(comandoSpawn("tool", args, "linux")).toEqual({ command: "tool", args, shell: false });
  });
});
