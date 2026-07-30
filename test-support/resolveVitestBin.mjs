// Where the isolation gate finds the vitest binary it spawns.
//
// Its own module, and not three lines inside isolationGate.mjs, because that
// file executes the whole gate on import — there is no main guard — so the one
// piece of logic worth testing could not be reached by a test at all.
//
// THE BUG THIS REPLACES. The gate joined `<repoRoot>/node_modules/vitest/
// vitest.mjs` literally. A linked worktree under `.claude/worktrees/` has its
// own `node_modules`, and on a fresh worktree that directory is EMPTY — nobody
// runs `npm install` per worktree. Node's resolution walks up the directory
// tree and finds the main checkout's install, which is why `npx vitest` and
// `npm run test:vitest` both worked in that worktree while this single
// hardcoded join did not. The gate exited 1 with MODULE_NOT_FOUND and failed
// `npm test` for a reason that had nothing to do with any test in the suite —
// the most expensive kind of red, because it looks exactly like a real one.
//
// So: ASK NODE. `createRequire` is anchored on THIS FILE, so the walk starts
// where the gate actually lives and ends wherever the install actually is,
// inside the repo root or above it.
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * The specifier we ask Node for. NOT `vitest/vitest.mjs`: that path is absent
 * from vitest's `exports` map and resolving it throws
 * ERR_PACKAGE_PATH_NOT_EXPORTED. `package.json` is exported, so the manifest is
 * the handle and the binary is derived from the directory holding it.
 */
export const VITEST_PACKAGE_MANIFEST = 'vitest/package.json'

const defaultResolve = createRequire(fileURLToPath(import.meta.url)).resolve

/**
 * Pure given its resolver: the absolute path of `vitest.mjs`.
 *
 * The answer MAY lie outside `repoRoot`, and that is the point — re-anchoring
 * it on the repo root is the bug this module exists to remove.
 *
 * `repoRoot` is only the fallback's base. It is used when Node cannot resolve
 * vitest at all, where the conventional path is the best remaining guess: the
 * caller then fails on a missing file with a path a reader can act on, rather
 * than on a resolution error thrown while working out how to start.
 */
export function resolveVitestBin({ resolve = defaultResolve, repoRoot = '' } = {}) {
  try {
    return join(dirname(resolve(VITEST_PACKAGE_MANIFEST)), 'vitest.mjs')
  } catch {
    return join(repoRoot, 'node_modules', 'vitest', 'vitest.mjs')
  }
}
