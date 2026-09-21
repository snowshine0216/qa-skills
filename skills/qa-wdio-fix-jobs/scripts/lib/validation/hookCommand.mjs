#!/usr/bin/env node
import { realpathSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  checkRepositoryHook,
  installRepositoryHook,
} from "../../../../../lib/wdio/repositoryHook.mjs";

export function runHookCommand({ command, worktreePath } = {}) {
  if (command === "status") return checkRepositoryHook({ worktreePath });
  if (command === "install") return installRepositoryHook({ worktreePath });
  return {
    ok: false,
    status: "usage",
    errors: [`Unknown hook command: ${command}`],
  };
}

function parseArgs(argv) {
  const [command, flag, worktreePath, ...rest] = argv;
  if (
    !["install", "status"].includes(command) ||
    flag !== "--worktree" ||
    !worktreePath ||
    rest.length
  ) {
    throw new Error("Usage: hook status|install --worktree <path>");
  }
  return { command, worktreePath };
}

const invokedPath = () => {
  try {
    return realpathSync(resolve(process.argv[1]));
  } catch {
    return resolve(process.argv[1]);
  }
};

if (process.argv[1] && fileURLToPath(import.meta.url) === invokedPath()) {
  try {
    const result = runHookCommand(parseArgs(process.argv.slice(2)));
    process.stdout.write(`${JSON.stringify(result)}\n`);
    process.exitCode = result.ok ? 0 : 3;
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}
