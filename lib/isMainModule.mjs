/**
 * Decide whether a module is the one node was asked to execute.
 *
 * The obvious spelling is wrong in a way that looks like success:
 *
 *     if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1])
 *
 * Node resolves `import.meta.url` to the file's REAL path, while
 * `process.argv[1]` keeps the path exactly as the caller typed it. Whenever a
 * script is reached through a symlink the two differ, the guard never fires,
 * and the process exits 0 having printed nothing and done nothing -- which is
 * indistinguishable from a successful no-op. This repo ships such a symlink:
 * `.claude/skills/<name>` -> `skills/<name>`.
 *
 * Comparing REAL paths fixes it exactly, with none of the guesswork of
 * substring or basename matching -- two skills may both own an `entry.mjs`,
 * and `argv[1].includes('entry.mjs')` would fire the wrong one.
 */

import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

/** Resolve symlinks, falling back to the input when the path does not exist. */
function safeRealpath(path) {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
}

/**
 * @param {string} moduleUrl the module's own `import.meta.url`
 * @param {string} [entryPath] defaults to `process.argv[1]`
 * @returns {boolean} true when this module is the process entry point
 */
export function isMainModule(moduleUrl, entryPath = process.argv[1]) {
  if (!entryPath) return false;

  let modulePath;
  try {
    modulePath = fileURLToPath(moduleUrl);
  } catch {
    return false;
  }

  return safeRealpath(modulePath) === safeRealpath(resolve(entryPath));
}
