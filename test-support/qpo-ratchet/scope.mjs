// Defines production scope for the qa-plan-orchestrator size ratchet (WS0-1):
// which .mjs files count toward "no module over 200 lines, no function over
// 50 lines". isProductionModule is a pure predicate over a POSIX-relative
// path. listProductionModules is the only function in this module — and in
// the whole ratchet core — that touches the filesystem.

import { readdir } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'

const PRODUCTION_ROOT = 'skills/qa-plan-orchestrator/scripts'
const PRODUCTION_ROOT_SEGMENT_COUNT = PRODUCTION_ROOT.split('/').length
const PRUNED_DIR_NAMES = new Set(['node_modules', 'fixtures'])

const toPosix = (relPath) => relPath.split(sep).join('/')

/**
 * True if relPath (POSIX-style, relative to the repository root) is an
 * in-scope production module. Pure — no filesystem access.
 */
export function isProductionModule(relPath) {
  const posixPath = toPosix(relPath)
  if (!posixPath.startsWith(`${PRODUCTION_ROOT}/`)) return false
  if (!posixPath.endsWith('.mjs')) return false

  const segments = posixPath.split('/')
  const basename = segments[segments.length - 1]
  if (basename.endsWith('.test.mjs')) return false

  const afterRoot = segments.slice(PRODUCTION_ROOT_SEGMENT_COUNT)
  if (afterRoot[0] === 'test') return false
  if (afterRoot.some((segment) => PRUNED_DIR_NAMES.has(segment))) return false

  return true
}

/**
 * Recursively lists every in-scope production module under repoRoot, as a
 * sorted array of POSIX-relative paths. The only I/O in the ratchet core.
 */
export async function listProductionModules(repoRoot) {
  const rootDir = join(repoRoot, PRODUCTION_ROOT)
  const candidates = await walk(rootDir, repoRoot)
  return candidates.filter(isProductionModule).sort()
}

async function walk(dir, repoRoot) {
  const entries = await readdir(dir, { withFileTypes: true })
  const nested = await Promise.all(
    entries.map(async (entry) => {
      const fullPath = join(dir, entry.name)
      if (entry.isDirectory()) {
        if (shouldPruneDir(entry.name, fullPath, repoRoot)) return []
        return walk(fullPath, repoRoot)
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
function shouldPruneDir(name, fullPath, repoRoot) {
  if (PRUNED_DIR_NAMES.has(name)) return true
  const relPath = toPosix(relative(repoRoot, fullPath))
  return relPath === `${PRODUCTION_ROOT}/test`
}
