// Defines production scope for the size ratchet, for whichever scope is
// passed: which .mjs files count toward "no module over 200 lines, no
// function over 50 lines". isProductionModule is a pure predicate over a
// POSIX-relative path. listProductionModules is the only function in this
// module — and in the whole ratchet core — that touches the filesystem.

import { readdir } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'
import { QPO_SCOPE } from './scopes.mjs'

const PRUNED_DIR_NAMES = new Set(['node_modules', 'fixtures'])

const toPosix = (relPath) => relPath.split(sep).join('/')

/**
 * True if relPath (POSIX-style, relative to the repository root) is an
 * in-scope production module. Pure — no filesystem access.
 */
export function isProductionModule(relPath, scope = QPO_SCOPE) {
  const root = scope.productionRoot
  const posixPath = toPosix(relPath)
  if (!posixPath.startsWith(`${root}/`)) return false
  if (!posixPath.endsWith('.mjs')) return false

  const segments = posixPath.split('/')
  const basename = segments[segments.length - 1]
  if (basename.endsWith('.test.mjs')) return false

  const afterRoot = segments.slice(root.split('/').length)
  if (afterRoot[0] === 'test') return false
  if (afterRoot.some((segment) => PRUNED_DIR_NAMES.has(segment))) return false

  return true
}

/**
 * Recursively lists every in-scope production module under repoRoot, as a
 * sorted array of POSIX-relative paths. The only I/O in the ratchet core.
 */
export async function listProductionModules(repoRoot, scope = QPO_SCOPE) {
  const rootDir = join(repoRoot, scope.productionRoot)
  const candidates = await walk(rootDir, repoRoot, scope)
  return candidates.filter((p) => isProductionModule(p, scope)).sort()
}

async function walk(dir, repoRoot, scope) {
  const entries = await readdir(dir, { withFileTypes: true })
  const nested = await Promise.all(
    entries.map(async (entry) => {
      const fullPath = join(dir, entry.name)
      if (entry.isDirectory()) {
        if (shouldPruneDir(entry.name, fullPath, repoRoot, scope)) return []
        return walk(fullPath, repoRoot, scope)
      }
      return [toPosix(relative(repoRoot, fullPath))]
    })
  )
  return nested.flat()
}

// Pruning is a pure performance optimization over the exclusion rules already
// enforced by isProductionModule — it must never prune a directory that could
// contain an in-scope file. node_modules/fixtures are excluded at any depth,
// so pruning them anywhere is always safe. scripts/test/ is excluded as a
// whole subtree, so pruning exactly that one path is also always safe.
function shouldPruneDir(name, fullPath, repoRoot, scope) {
  if (PRUNED_DIR_NAMES.has(name)) return true
  const relPath = toPosix(relative(repoRoot, fullPath))
  return relPath === `${scope.productionRoot}/test`
}
