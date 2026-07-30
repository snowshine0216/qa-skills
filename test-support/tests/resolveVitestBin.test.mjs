// Where the isolation gate finds the vitest it spawns.
//
// This exists because the gate was UNRUNNABLE in a linked worktree and said so
// in a way that read like a code failure. It joined
// `<repoRoot>/node_modules/vitest/vitest.mjs` literally, and a worktree under
// `.claude/worktrees/` has its own (empty) `node_modules`. Node's own
// resolution walks UP the directory tree and therefore finds the main
// checkout's install — which is exactly why `npx vitest` and `npm run` worked
// in that same worktree while this one hardcoded path did not. The gate then
// exited 1 with MODULE_NOT_FOUND, failing `npm test` for a reason that had
// nothing to do with any test.
//
// So the rule under test is: ASK NODE, don't guess. The fallback is kept for
// the case where even Node cannot resolve it, because a gate that throws while
// working out how to run is strictly worse than one that tries the conventional
// path and reports honestly that it is not there.
import { describe, it, expect } from 'vitest'
import { existsSync } from 'node:fs'
import { join, sep } from 'node:path'
import { resolveVitestBin, VITEST_PACKAGE_MANIFEST } from '../resolveVitestBin.mjs'

describe('resolveVitestBin', () => {
  it('derives the binary from wherever Node actually resolves vitest', () => {
    const resolve = (spec) => {
      expect(spec).toBe(VITEST_PACKAGE_MANIFEST)
      return join(sep, 'main', 'node_modules', 'vitest', 'package.json')
    }
    expect(resolveVitestBin({ resolve, repoRoot: join(sep, 'main', '.claude', 'worktrees', 'wt') }))
      .toBe(join(sep, 'main', 'node_modules', 'vitest', 'vitest.mjs'))
  })

  // THE WORKTREE CASE, stated as its own assertion because it is the whole
  // reason this module exists: the answer is allowed to live outside repoRoot,
  // and any implementation that re-anchors on repoRoot reintroduces the bug.
  it('accepts an install that lives OUTSIDE the repo root', () => {
    const repoRoot = join(sep, 'main', '.claude', 'worktrees', 'wt')
    const resolved = resolveVitestBin({
      resolve: () => join(sep, 'main', 'node_modules', 'vitest', 'package.json'),
      repoRoot,
    })
    expect(resolved.startsWith(repoRoot)).toBe(false)
  })

  it('falls back to the conventional path when Node cannot resolve it at all', () => {
    const repoRoot = join(sep, 'somewhere')
    const resolve = () => { throw Object.assign(new Error('nope'), { code: 'MODULE_NOT_FOUND' }) }
    expect(resolveVitestBin({ resolve, repoRoot }))
      .toBe(join(repoRoot, 'node_modules', 'vitest', 'vitest.mjs'))
  })

  // `vitest/vitest.mjs` is NOT in vitest's exports map — resolving it directly
  // throws ERR_PACKAGE_PATH_NOT_EXPORTED. `package.json` is exported, so the
  // manifest is the handle and the binary is derived from its directory. If a
  // future vitest stops exporting package.json this test fails here rather than
  // silently falling back to a path that may not exist.
  it('resolves, for real, to a vitest.mjs that is on disk', () => {
    const binary = resolveVitestBin()
    expect(binary.endsWith(join('vitest', 'vitest.mjs'))).toBe(true)
    expect(existsSync(binary)).toBe(true)
  })
})
