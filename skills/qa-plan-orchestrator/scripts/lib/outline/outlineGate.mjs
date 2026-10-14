// Pure: the outline gate (ADR 0037, issue #962). The shared layer-tree check
// (#957) plus the outline rules:
//   - every evidence item is assigned to exactly one subcategory;
//   - operator-requested cross-functional checks sit under X-Func;
//   - no subcategory is marked low-confidence.
import { checkPlanTree } from '../layeringContracts/planTreeCheck.mjs'
import { parseOutlineEvidenceItems, parseOutlineSubcategories } from './outlineMarkdown.mjs'

export const OPERATOR_CHECK_KIND = 'operator_check'
const XFUNC = 'X-Func'
const problem = (code, message, extra = {}) => ({ code, ...extra, message })

function assignmentProblems(items, subs) {
  const owners = new Map(items.map((item) => [item.id, []]))
  for (const sub of subs) for (const id of sub.evidence) {
    if (owners.has(id)) owners.get(id).push(sub)
    else owners.set(id, [sub])
  }
  const known = new Set(items.map((item) => item.id))
  const problems = []
  for (const [id, subsForId] of owners) {
    if (!known.has(id)) problems.push(problem('unknown_evidence_item', `Evidence "${id}" is assigned but is not listed under Evidence items.`, { item: id }))
    else if (subsForId.length === 0) problems.push(problem('unassigned_evidence_item', `Evidence item "${id}" is assigned to no subcategory.`, { item: id }))
    else if (subsForId.length > 1) problems.push(problem('evidence_assigned_twice', `Evidence item "${id}" is assigned to ${subsForId.length} subcategories (${subsForId.map((s) => `${s.layer} > ${s.title}`).join('; ')}).`, { item: id }))
  }
  return problems
}

function operatorCheckProblems(items, subs) {
  const operatorIds = new Set(items.filter((item) => item.kind === OPERATOR_CHECK_KIND).map((item) => item.id))
  return subs.flatMap((sub) => sub.evidence
    .filter((id) => operatorIds.has(id) && sub.layer !== XFUNC)
    .map((id) => problem('operator_check_outside_xfunc', `Operator check "${id}" sits under "${sub.layer} > ${sub.title}", not under X-Func.`, { item: id })))
}

const lowConfidenceProblems = (subs) => subs
  .filter((sub) => sub.confidence === 'low')
  .map((sub) => problem('low_confidence_subcategory', `Subcategory "${sub.layer} > ${sub.title}" is marked low-confidence; confirm or rewrite it.`))

/** Check an outline. Returns { ok, problems, tree }. */
export function checkOutline(markdown, { hasUi = false, optionalLayers = [] } = {}) {
  const treeResult = checkPlanTree(markdown, { hasUi, optionalLayers })
  const items = parseOutlineEvidenceItems(markdown)
  const subs = parseOutlineSubcategories(markdown)
  const problems = [
    ...treeResult.problems,
    ...assignmentProblems(items, subs),
    ...operatorCheckProblems(items, subs),
    ...lowConfidenceProblems(subs),
  ]
  return { ok: problems.length === 0, problems, tree: treeResult.tree }
}

/** Pure: the operator-ask halt text for a failed outline gate. */
export function renderOutlineHalt({ outlinePath, problems }) {
  return [
    'HALT_OUTLINE_GATE',
    'HALT_REASON: outline-gate',
    'PHASE: phase_v5_outline',
    `OUTLINE: ${outlinePath}`,
    'PROBLEMS:',
    ...problems.map((p) => `  - ${p.code}: ${p.message}`),
    `NEXT_ACTION: edit ${outlinePath} to fix every problem above, then --resume. The edited file is re-checked, not regenerated.`,
    '',
  ].join('\n')
}
