// The approved-draft gate's I/O edge (ADR 0055): the run-local files, and one evaluation of the candidate
// that `candidate` and `publish` share (validate in the mode, scan the committed HEAD, assertion lines of
// the same patch). Nothing here commits, pushes or calls a service.
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { validateSpecs } from '../validation/validateSpecs.mjs'
import { candidatePatch, scanWorktree } from '../scan/scanCommand.mjs'
import { assertionLineFindings } from './draftGate.mjs'
import { APPROVED_DRAFT } from './planMode.mjs'

export const runFiles = (runDir) => ({
  plan: join(runDir, 'work', 'fix_plan.json'),
  reuse: join(runDir, 'context', 'page_object_reuse.json'),
  scan: join(runDir, 'work', 'safety_scan.json'),
  candidate: join(runDir, 'work', 'candidate.json'),
  localRuns: join(runDir, 'work', 'local_runs.json'),
  gate: join(runDir, 'work', 'draft_gate.json'),
  prose: join(runDir, 'work', 'PR.md'),
})

export const readJsonOrNull = async (path) => {
  try {
    return JSON.parse(await readFile(path, 'utf8'))
  } catch {
    return null
  }
}

export const writeJson = async (path, value) => {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, `${JSON.stringify(value, null, 2)}\n`)
}

/** validateSpecs in approved-draft mode, the spec paths taken from the plan itself. */
export const validateCandidate = ({ runDir, worktree, plan }) => {
  const files = runFiles(runDir)
  const specPaths = Array.isArray(plan?.authorization?.spec_paths) ? plan.authorization.spec_paths : []
  return validateSpecs({ worktreePath: worktree, specPaths, reuseEvidencePath: files.reuse, planPath: files.plan, mode: APPROVED_DRAFT })
}

/** @returns {Promise<{ plan, validation, scan, assertionFindings, proposals }>} the inputs of the gate */
export const evaluateCandidate = async ({ runDir, worktree, base }) => {
  const plan = await readJsonOrNull(runFiles(runDir).plan)
  const validation = await validateCandidate({ runDir, worktree, plan })
  const scan = await scanWorktree({ worktreePath: worktree, baseRef: base })
  const patch = scan.ok ? await candidatePatch(worktree, scan.base, scan.safetyScan.candidateRevision) : ''
  const proposals = Array.isArray(plan?.proposals) ? plan.proposals : []
  return { plan, validation, scan, assertionFindings: assertionLineFindings(patch), proposals }
}
