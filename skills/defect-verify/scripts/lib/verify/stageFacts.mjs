// Pure: the per-stage facts of one defect-verify run (SPEC-verify-metrics V1), for the record's flat
// `context`. Every fact is a string, a number or null, read from the artifact the stage writes: a fact
// whose file is absent, or whose file lacks the field, is null and never guessed. Booleans are 0/1.
//   inclusion.json        linked_prs (the PRs checked), inclusion_next_action, inclusion_checks, inclusion_build, install_app
//   inclusion-original.json  inclusion_fallback (beside inclusion.json: the fallback-env re-check ran), inclusion_original_next_action
//   cases.json            cases_planned, cases_approved, case_plan_revisions
//   results.json          cases_passed, cases_failed, cases_blocked, screenshots (the folder's images first), verdict_proposed,
//                         not_testable_category (V3.5), blocked_reason (blocked.reason, at most 80 characters),
//                         blocked_category (blocked.category when it is one of BLOCKED_CATEGORIES)
//   apply.json            verdict_corrected (vs results.json), label_applied, transition (closed, none or failed)
//   apply.json            awaiting_owner (V4.1: an applied pass left open for its owner)
//   notify.json           owner_notified (V4.5: notify-owners sent the Teams notice)
//   comment-receipt.json  comment_posted, comment_id
import { stepsFromTrace } from '../../../../../lib/run-trace/usage/traceSteps.mjs'
import { BLOCKED_CATEGORIES } from './blockedGuard.mjs'

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const stringOr = (v) => (typeof v === 'string' && v !== '' ? v : null)
const lengthOr = (v) => (Array.isArray(v) ? v.length : null)
const bit = (yes) => (yes ? 1 : 0)
const countWhere = (list, pick) => (Array.isArray(list) ? list.filter(pick).length : null)

// One check per build-inclusion step window (a re-check reopens the step); at least one when the file exists.
const inclusionChecks = (inclusion, trace) => {
  if (!isObject(inclusion)) return null
  return Math.max(1, stepsFromTrace(trace ?? []).filter((s) => s.name === 'build-inclusion').length)
}

const inclusionFacts = (inclusion, trace) => {
  const next = stringOr(inclusion?.nextAction)
  return {
    linked_prs: lengthOr(inclusion?.prs), inclusion_next_action: next, inclusion_checks: inclusionChecks(inclusion, trace),
    inclusion_build: stringOr(inclusion?.target?.container), install_app: next === null ? null : bit(next === 'INSTALL_APP'),
  }
}

// P3.4: a fallback re-check moved the first check to inclusion-original.json and wrote inclusion.json again.
const fallbackFacts = (inclusion, original) => {
  if (!isObject(inclusion)) return { inclusion_fallback: null, inclusion_original_next_action: null }
  const fellBack = isObject(original)
  return { inclusion_fallback: bit(fellBack), inclusion_original_next_action: fellBack ? stringOr(original.nextAction) : null }
}

const caseFacts = (cases) => {
  const list = Array.isArray(cases?.cases) ? cases.cases : null
  const approved = list && stringOr(cases.approvedBy) ? countWhere(list, (c) => (c?.action ?? 'run') === 'run') : null
  const revisions = typeof cases?.revisions === 'number' ? cases.revisions : lengthOr(cases?.revisions)
  return { cases_planned: lengthOr(list), cases_approved: approved, case_plan_revisions: revisions }
}

const verdictCount = (results, verdict) => countWhere(results?.cases, (c) => c?.verdict === verdict)

const screenshotsOf = (results, files) => (files > 0 ? files : lengthOr(results?.screenshots))

const resultFacts = (results, screenshotFiles) => ({
  cases_passed: verdictCount(results, 'pass'), cases_failed: verdictCount(results, 'failed'), cases_blocked: verdictCount(results, 'blocked'),
  screenshots: screenshotsOf(results, screenshotFiles ?? 0),
})

const notTestableFacts = (results) => ({ not_testable_category: stringOr(results?.not_testable?.category) })

// The scorecard's BLOCKED Next step reads "unblock: <reason>"; a long reason is cut to fit the column.
const BLOCKED_REASON_MAX = 80
const clip = (text) => (text && text.length > BLOCKED_REASON_MAX ? `${text.slice(0, BLOCKED_REASON_MAX - 1)}…` : text)
const trimmed = (v) => (typeof v === 'string' ? stringOr(v.trim()) : null)
const categoryOf = (v) => (BLOCKED_CATEGORIES.includes(v) ? v : null)
const blockedFacts = (results) => ({ blocked_reason: clip(trimmed(results?.blocked?.reason)), blocked_category: categoryOf(results?.blocked?.category) })

const verdictFacts = (results, apply) => {
  const proposed = stringOr(results?.verdict)
  const final = stringOr(apply?.verdict)
  return { verdict_proposed: proposed, verdict_corrected: proposed && final ? bit(proposed !== final) : null }
}

const transitionOf = (apply) => {
  const closeLookupFailed = apply.verdict === 'pass' && !Array.isArray(apply.plan)
  if (apply.outcome === 'failed' && (apply.transition || closeLookupFailed)) return 'failed'
  return apply.outcome === 'applied' && apply.transition ? 'closed' : 'none'
}

const applyFacts = (apply) => {
  if (!isObject(apply) || typeof apply.outcome !== 'string') return { label_applied: null, transition: null, awaiting_owner: null }
  const labelled = Array.isArray(apply.plan) && apply.plan.some((s) => s?.kind === 'label')
  return { label_applied: bit(apply.outcome === 'applied' && labelled), transition: transitionOf(apply), awaiting_owner: bit(apply.awaiting_owner === true) }
}

const notifyFacts = (notify) => ({ owner_notified: isObject(notify) && typeof notify.notified === 'boolean' ? bit(notify.notified) : null })

const commentFacts = (receipt) => {
  if (!isObject(receipt)) return { comment_posted: null, comment_id: null }
  const id = stringOr(receipt.commentId)
  return { comment_posted: bit(id !== null), comment_id: id }
}

/** { inclusion, inclusionOriginal, cases, results, apply, receipt, notify, trace, screenshotFiles } (any may be absent) → flat facts. */
export const stageFactsOf = ({ inclusion, inclusionOriginal, cases, results, apply, receipt, notify, trace, screenshotFiles } = {}) => ({
  ...inclusionFacts(inclusion, trace), ...fallbackFacts(inclusion, inclusionOriginal), ...caseFacts(cases), ...resultFacts(results, screenshotFiles),
  ...verdictFacts(results, apply), ...commentFacts(receipt), ...applyFacts(apply), ...notTestableFacts(results), ...blockedFacts(results), ...notifyFacts(notify),
})
