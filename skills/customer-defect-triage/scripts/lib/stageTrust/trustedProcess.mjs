import { execFileSync } from "node:child_process";
import { lstatSync, realpathSync } from "node:fs";
import { dirname } from "node:path";
import { trustedGitEnvironment } from "./authority.mjs";
import { fail } from "./registry.mjs";

const SYSTEM_GIT = "/usr/bin/git";

export const trustedBinary = (path) => {
  const info = lstatSync(path);
  const invalid = realpathSync(path) !== path || !info.isFile() || info.isSymbolicLink()
    || info.uid !== 0 || !(info.mode & 0o111) || info.mode & 0o022;
  for (let parent = dirname(path); !invalid; parent = dirname(parent)) {
    const ancestor = lstatSync(parent);
    if (!ancestor.isDirectory() || ancestor.isSymbolicLink() || ancestor.uid !== 0 || ancestor.mode & 0o022) fail("UNTRUSTED_SYSTEM_BINARY");
    if (parent === dirname(parent)) break;
  }
  if (invalid) fail("UNTRUSTED_SYSTEM_BINARY");
  return path;
};

export const runTrustedGit = (root, args, trim = true) => {
  const output = execFileSync(trustedBinary(SYSTEM_GIT), ["--no-replace-objects", ...args], {
    cwd: root, env: trustedGitEnvironment(), encoding: "utf8", timeout: 10_000,
  });
  return trim ? output.trim() : output;
};

export const changedRangePaths = (repositoryRoot, baseline, successor) => {
  const commits = runTrustedGit(repositoryRoot, ["rev-list", "--first-parent", "--reverse", `${baseline}..${successor}`])
    .split("\n").filter(Boolean);
  return [...new Set(commits.flatMap((commit) => runTrustedGit(repositoryRoot,
    ["diff-tree", "--no-commit-id", "--name-only", "--no-renames", "-r", `${commit}^1`, commit])
    .split("\n").filter(Boolean)))].sort();
};
