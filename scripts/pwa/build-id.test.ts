import { describe, expect, it, vi } from "vitest";
import { getPwaBuildId } from "./build-id.mjs";

describe("identificador del build PWA", () => {
  it("usa VERCEL_GIT_COMMIT_SHA sin exponerlo al código cliente completo", () => {
    const obtenerGitCommit = vi.fn(() => "local-build");

    expect(
      getPwaBuildId(
        { VERCEL_GIT_COMMIT_SHA: "abcdef1234567890", GITHUB_SHA: "9876543210abcdef" },
        obtenerGitCommit,
      ),
    ).toBe("abcdef123456");
    expect(obtenerGitCommit).not.toHaveBeenCalled();
  });

  it("usa GITHUB_SHA en CI si no existe VERCEL_GIT_COMMIT_SHA", () => {
    expect(
      getPwaBuildId({ GITHUB_SHA: "0123456789abcdef" }, () => "localfedcba9876543210"),
    ).toBe("0123456789ab");
  });

  it("usa el commit local cuando no existen variables de build", () => {
    expect(getPwaBuildId({}, () => "fedcba9876543210")).toBe("fedcba987654");
  });
});
