// The data root of every write (F4/F5 security audit): ONLY QA_SKILLS_MAIN_ROOT or the primary checkout
// (resolveMainRepoRoot), never derived from a run folder's path, so a run folder copied elsewhere cannot bring
// its own approvals / outcomes registry. I/O edge (git / filesystem lookups of the primary checkout).
import { lstat } from 'node:fs/promises'
import { dirname, isAbsolute, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveMainRepoRoot } from '../../../../../lib/run-trace/paths.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))

export const dataRootOf = (env) => resolveMainRepoRoot({ cwd: HERE, env: env ?? process.env })

const statOrNull = (path) => lstat(path).catch((error) => (error.code === 'ENOENT' ? null : Promise.reject(error)))

/** True when target is below root and no existing path segment below root is a symbolic link. */
export const isDirectDescendant = async (root, target) => {
  const rel = relative(root, target)
  if (isAbsolute(rel) || rel === '..' || rel.startsWith(`..${sep}`)) return false
  const segments = rel.split(sep).filter(Boolean)
  const paths = segments.map((_, index) => join(root, ...segments.slice(0, index + 1)))
  const stats = await Promise.all(paths.map(statOrNull))
  return stats.every((stat) => stat === null || !stat.isSymbolicLink())
}
