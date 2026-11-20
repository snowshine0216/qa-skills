// The approved-draft gate's I/O edge (ADR 0055): one evaluation of the candidate that `validate`, `candidate` and
// `publish` share, every input derived from the case context (approved/context.mjs):
//   binding     the plan's approval names this case and its run; its source_revision is the one the worktree verb
//               recorded (work/worktree.json, script-written) and the scan's merge base with origin/<branch>
//   validation  validateSpecs in approved-draft mode (scope, reuse, hook, checker)
//   scan        the committed HEAD against the context's base; the assertion lines and credentials of that patch
// Nothing here commits, pushes or calls a service.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { tokenFindings } from '../../../../../lib/tokenFindings.mjs'
import { candidatePatch, scanWorktree } from '../scan/scanCommand.mjs'
import { validateSpecs } from '../validation/validateSpecs.mjs'
import { assertionLineFindings } from './draftGate.mjs'
import { APPROVED_DRAFT, approvalBindingErrors } from './planMode.mjs'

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

const bindingErrors = (c, plan, record) => [
  ...approvalBindingErrors(plan?.approval, { caseId: c.caseId, runDir: c.runDir }),
  ...(record?.sourceRevision && plan?.authorization?.source_revision === record.sourceRevision
    ? [] : [`authorization.source_revision must be the worktree's recorded sourceRevision (${record?.sourceRevision ?? 'no work/worktree.json'})`]),
]

/** validateSpecs in approved-draft mode for the context, with the plan's binding to the case. */
export const validateCandidate = async (c, plan) => {
  const record = await readJsonOrNull(c.files.worktreeRecord)
  const binding = bindingErrors(c, plan, record)
  const specPaths = Array.isArray(plan?.authorization?.spec_paths) ? plan.authorization.spec_paths : []
  const report = await validateSpecs({ worktreePath: c.worktree, specPaths, reuseEvidencePath: c.files.reuse, planPath: c.files.plan, mode: APPROVED_DRAFT })
  const errors = [...binding, ...report.errors]
  return { report: { ...report, ok: errors.length === 0, errors }, record }
}

const addedLines = (patch) => patch.split('\n').filter((l) => l.startsWith('+') && !l.startsWith('+++')).join('\n')

const mergeBaseErrors = (scan, record) => (scan.ok && record?.sourceRevision && scan.base !== record.sourceRevision
  ? [`the candidate's merge base ${scan.base} is not the recorded sourceRevision ${record.sourceRevision}`] : [])

/** @returns {Promise<{ plan, validation, scan, assertionFindings, secretFindings, proposals }>} the inputs of the gate */
export const evaluateCandidate = async (c, env) => {
  const plan = await readJsonOrNull(c.files.plan)
  const { report, record } = await validateCandidate(c, plan)
  const scan = await scanWorktree({ worktreePath: c.worktree, baseRef: c.base })
  const patch = scan.ok ? await candidatePatch(c.worktree, scan.base, scan.safetyScan.candidateRevision) : ''
  const extra = mergeBaseErrors(scan, record)
  const validation = extra.length > 0 ? { ...report, ok: false, errors: [...report.errors, ...extra] } : report
  const proposals = Array.isArray(plan?.proposals) ? plan.proposals : []
  return { plan, validation, scan, assertionFindings: assertionLineFindings(patch), secretFindings: tokenFindings(addedLines(patch), env), proposals }
}
