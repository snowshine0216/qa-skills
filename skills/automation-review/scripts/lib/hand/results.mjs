// Hand-check results (SPEC-hand-check "Validation"), pure: one result per check from its manifest
// request, the agent output and its validation, after the scope audit. No repair round for hand
// checks: an invalid output is INCONCLUSIVE (invalid output: <first error>), a scope violation
// INCONCLUSIVE (scope violation) (class and jira dropped), a missing output under --finalize
// INCONCLUSIVE (no output). A selection entry BLOCKED for an unresolved field keeps its verdict.
// Result: { caseId, tcId, slug, origin, siblings: [{ caseId, tcId }], status, verdict, class,
//   when, jira, agentVerdict, errors, violations, notes, unresolved? (the field names a check was
//   dispatched without, owner decision B), retryOf? + firstVerdict? (the one re-dispatch, F1) }.
import { parseCaseKey, runIdOfCaseId } from '../../../../../lib/qa-review/index.mjs'
import { TIMES_FROM, attemptsWithTimes } from './attemptTimes.mjs'
import { auditActions } from './audit.mjs'

export const MAX_REASON = 120

/** The TC id of a caseId (`<runId>:<adapter>:<job>:<tcId>`). */
export const tcIdOf = (caseId) => parseCaseKey(caseId.slice((runIdOfCaseId(caseId) ?? '').length + 1))?.tcId ?? caseId

const plain = (text) => String(text).replace(/[<>{}]/g, '').replace(/[|\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_REASON)

const base = (entry, today) => ({
  caseId: entry.caseId, tcId: entry.tcId, slug: entry.slug, origin: entry.origin,
  siblings: entry.siblings.map((caseId) => ({ caseId, tcId: tcIdOf(caseId) })),
  class: null, when: today, jira: null, agentVerdict: null, errors: [], violations: [], notes: '',
  ...(entry.unresolved?.length > 0 ? { unresolved: [...entry.unresolved] } : {}),
})

const voided = (b, status, verdict, extra) => ({ ...b, status, verdict, ...extra })

/**
 * @param {{ request, output: object|null, validation: { ok, errors }|null, today: 'YYYY-MM-DD' }} input
 */
export const handResult = ({ request, output, validation, today }) => {
  const b = base(request, today)
  if (output === null) return voided(b, 'no-output', 'INCONCLUSIVE (no output)', {})
  if (!validation.ok) return voided(b, 'invalid-output', `INCONCLUSIVE (invalid output: ${plain(validation.errors[0])})`, { errors: validation.errors })
  const agent = { when: output.when, agentVerdict: output.verdict, notes: output.notes }
  const audit = auditActions(output.actionsPerformed, request.audit)
  if (!audit.ok) return voided(b, 'scope-violation', 'INCONCLUSIVE (scope violation)', { ...agent, violations: audit.violations })
  return { ...b, ...agent, status: 'checked', verdict: output.verdict, class: output.class, jira: output.jira }
}

/** The result of a selection entry BLOCKED at once (unresolved account). */
export const blockedResult = (entry, today) => ({ ...base(entry, today), status: 'unresolved', verdict: entry.verdict })

/**
 * hand/<slug>.json after resume: the final verdict (what history and R-HAND read) and the agent's fields.
 * The attempt times are the CLI's (#1267, attemptTimes.mjs; timesFrom 'evidence-mtime'), never the agent's.
 * @param {Record<number, { startedAt, endedAt }>} [times] the attempt times derived at hand-resume
 */
export const finalRecord = (result, output, times = {}) => ({
  apiVersion: 'automation-review/v1', kind: 'HandResult',
  caseId: result.caseId, verdict: result.verdict, class: result.class, when: result.when, jira: result.jira,
  status: result.status, agentVerdict: result.agentVerdict, errors: result.errors, violations: result.violations,
  siblings: result.siblings.map((s) => s.caseId),
  attempts: Array.isArray(output?.attempts) ? attemptsWithTimes(output.attempts, times) : [],
  ...(Object.keys(times).length > 0 ? { timesFrom: TIMES_FROM } : {}),
  actionsPerformed: Array.isArray(output?.actionsPerformed) ? output.actionsPerformed : [],
  notes: typeof output?.notes === 'string' ? output.notes : '',
  ...(result.retryOf ? { retryOf: result.retryOf, firstVerdict: result.firstVerdict } : {}),
})
