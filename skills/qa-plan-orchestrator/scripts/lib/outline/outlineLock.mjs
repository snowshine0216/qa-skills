// The outline lock (ADR 0037, issue #964). The approved outline is locked from
// drafting through publishing: a draft's layer -> subcategory tree must equal
// the approved outline tree (same layers, same subcategories, same order).
// v5-refactor, phase 5b and phase 7 may change scenarios but never the tree.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { compareTreeToOutline, parsePlanTree } from '../layeringContracts/planTreeCheck.mjs'
import { PLAN_OUTLINE_FILE } from './outlineContext.mjs'

export const PLAN_TREE_LOCKED = 'PLAN_TREE_LOCKED'

// Code-injected notices (capability pending-review, 5b residuals) sit under
// Out of Scope / Assumptions as list items; they are not outline subcategories.
const INJECTED_NOTICE_RE = /^ {4}[-*]\s+(?:<P\d+>\s+)?(?:Capability article \S+ is an UNREVIEWED draft|Residual review findings \(phase 5b\):)/i
const withoutInjectedNotices = (content) => String(content ?? '').split('\n').filter((line) => !INJECTED_NOTICE_RE.test(line)).join('\n')

/** Pure: outline-mismatch problems of `content` against `outlineMarkdown`. */
export function outlineLockProblems(content, outlineMarkdown) {
  return compareTreeToOutline(parsePlanTree(withoutInjectedNotices(content)), parsePlanTree(outlineMarkdown))
}

/** Pure: stable IDs of lock problems, for the stall fingerprint. */
export const lockProblemIds = (problems) => problems.map((p) => [p.code, p.layer ?? '', p.subcategory ?? ''].join(':'))

/** I/O: the approved outline Markdown for this run, or null when it has none. */
export async function readLockedOutline(runDir, task = {}) {
  if (!task.plan_outline?.sha256) return null
  return readFile(task.plan_outline.path || join(runDir, PLAN_OUTLINE_FILE), 'utf8')
}

export function lockError({ phaseId, outlinePath, problems, detail }) {
  const error = new Error([
    `${PLAN_TREE_LOCKED}: ${phaseId} changed the plan's layer tree; the approved outline is locked (${outlinePath}).`,
    ...(detail ? [detail] : []),
    ...problems.map((p) => `  - ${p.code}: ${p.message}`),
  ].join('\n'))
  error.code = 12
  error.lockProblems = problems
  return error
}

/** I/O: throw PLAN_TREE_LOCKED when `content`'s tree differs from the approved outline. */
export async function assertOutlineLock({ runDir, task, content, phaseId, detail }) {
  const outline = await readLockedOutline(runDir, task)
  if (outline === null) return
  const problems = outlineLockProblems(content, outline)
  if (problems.length) throw lockError({ phaseId, outlinePath: task.plan_outline.path || join(runDir, PLAN_OUTLINE_FILE), problems, detail })
}
