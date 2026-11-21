// The action gate of `approve` (SPEC-actions F3 "Fix approval"):
//   --for fix   refused unless the case's fix.state is awaiting-approval, failed or proposal-only (a held,
//               ENV or unresolved case cannot be approved for an unattended fix; a proposal-only ending is
//               approved again, Checkpoint F R1);
//   --for jira  refused unless its ticket.state is awaiting-approval or failed (hand FAIL PRODUCT is the gate).
// An unreadable approvals.jsonl / outcomes.jsonl refuses (INVALID_APPROVALS / INVALID_OUTCOMES): read as
// empty it could hide an approval, a filed ticket or a draft PR and let a second one through.
// With --cluster the siblings in another state are skipped (listed), not approved. diagnose and
// hand-action keep their own rules (approve.mjs, approveScope.mjs).
import { readActionInputs } from '../actions/inputsIo.mjs'
import { withIndicators } from '../actions/indicators.mjs'
import { withHandChecks } from '../render/handCheck.mjs'

export const ACTION_GATES = Object.freeze({ jira: 'ticket', fix: 'fix' })
export const APPROVABLE = Object.freeze({
  jira: Object.freeze(['awaiting-approval', 'failed']),
  fix: Object.freeze(['awaiting-approval', 'failed', 'proposal-only']),
})

const actionOf = (kase, kind) => kase.indicators[ACTION_GATES[kind]]
const approvable = (kind) => (kase) => APPROVABLE[kind].includes(actionOf(kase, kind).state)
const listed = (states) => (states.length < 2 ? states.join('') : `${states.slice(0, -1).join(', ')} or ${states.at(-1)}`)

const refusal = (kase, kind) => {
  const { state, reason } = actionOf(kase, kind)
  const label = ACTION_GATES[kind]
  return {
    exitCode: 1, error: 'NOT_APPROVABLE', for: kind, actionState: state,
    message: `--for ${kind} needs ${label} state ${listed(APPROVABLE[kind])}; ${kase.caseId} ${label} state is ${state}${reason ? ` (${reason})` : ''}`,
  }
}

/**
 * Pure. indicated = the run's cases with `indicators`; returns { error } for the named case, or the
 * cases the approval may cover and the skipped cluster siblings [{ caseId, state }].
 */
export const gateDecision = (indicated, caseId, kind, cluster) => {
  if (!ACTION_GATES[kind]) return { cases: indicated, skipped: [] }
  const named = indicated.find((c) => c.caseId === caseId)
  if (!approvable(kind)(named)) return { error: refusal(named, kind) }
  const covered = cluster ? indicated.filter((c) => c.cluster === named.cluster) : [named]
  const skipped = covered.filter((c) => !approvable(kind)(c)).map((c) => ({ caseId: c.caseId, state: actionOf(c, kind).state }))
  return { cases: covered.filter(approvable(kind)), skipped: skipped.toSorted((a, b) => a.caseId.localeCompare(b.caseId)) }
}

/** The I/O around gateDecision: this run's hand checks and the action inputs, as the report reads them. */
export const gateApproval = async ({ runDir, run, cases, args, profile, dataRoot }) => {
  if (!ACTION_GATES[args.for]) return { cases, skipped: [] }
  const inputs = await readActionInputs({ runDir, run, cases, dataRoot })
  const [bad] = inputs.invalid
  if (bad) return { error: { exitCode: 1, error: `INVALID_${bad.registry.toUpperCase()}`, path: bad.path, errors: bad.errors } }
  const indicated = withIndicators(withHandChecks(cases, run.hand?.results ?? []), inputs, profile)
  return gateDecision(indicated, args.case, args.for, args.cluster)
}
