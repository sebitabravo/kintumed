import { execFileSync } from "node:child_process";

function validateBuildId(value) {
  const buildId = value.trim().slice(0, 12);
  if (!/^[a-f0-9]{12}$/i.test(buildId)) {
    throw new Error("PWA build identifier must contain at least 12 hexadecimal characters");
  }
  return buildId.toLowerCase();
}

export function getPwaBuildId(env = process.env, getGitCommit = readGitCommit) {
  const commitId = env.VERCEL_GIT_COMMIT_SHA || env.GITHUB_SHA || getGitCommit();
  return validateBuildId(commitId);
}

function readGitCommit() {
  return execFileSync("git", ["rev-parse", "HEAD"], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }).trim();
}
