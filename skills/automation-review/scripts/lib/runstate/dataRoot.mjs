// The data root of every write (F4/F5 security audit): ONLY QA_SKILLS_MAIN_ROOT or the primary checkout
// (resolveMainRepoRoot), never derived from a run folder's path, so a run folder copied elsewhere cannot bring
// its own approvals / outcomes registry. I/O edge (git / filesystem lookups of the primary checkout).
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveMainRepoRoot } from '../../../../../lib/run-trace/paths.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))

export const dataRootOf = (env) => resolveMainRepoRoot({ cwd: HERE, env: env ?? process.env })
