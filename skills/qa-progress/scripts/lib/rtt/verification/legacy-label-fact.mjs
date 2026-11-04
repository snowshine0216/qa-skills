import { transitionsOf } from './label-transitions.mjs'
import { commentText, providerCommentId } from './comment-facts.mjs'
import { verificationInstant } from './instant.mjs'

// D1 (owner, 2026-11-04), superseded as the primary clock by D5 (`fix-comment-fact.mjs`): a legacy
// `ai-fix-confirmation` pass that carries no `ai-verify:` line and no "Verified fixed…" comment is timed by the Jira
// changelog instant at which that label was added.
const LEGACY = 'ai-fix-confirmation'
const VERDICTS = ['ai-verify-pass', 'ai-verify-failed', 'ai-verify-blocked']
const complete = part => part?.status === 'complete' && part.terminalReached === true
export const LEGACY_PASS = Object.freeze({ ok: true, outcome: 'pass', code: null, note: '' })

export const legacyEligible = (observation, labels, facts) => !facts.length && labels.includes(LEGACY) &&
  !labels.some(label => VERDICTS.includes(label)) && complete(observation.history) && complete(observation.comments)

// Pure: the newest label change touching the legacy label, when it is a provable add; otherwise null.
export function latestAdd(observation) {
  const touching = transitionsOf(observation)?.find(item => item.from.includes(LEGACY) !== item.to.includes(LEGACY))
  return touching?.to.includes(LEGACY) && providerCommentId(touching.id) != null ? touching : null
}

function supportingComment(entries, at) {
  const candidates = entries.map(comment => ({ comment, at: verificationInstant(comment.created, comment.createdPrecision) }))
    .filter(item => item.at != null && item.at <= at && /verified\s+fixed/i.test(commentText(item.comment.body)))
  const latest = candidates.toSorted((left, right) => right.at - left.at)[0]
  return latest ? { id: latest.comment.id ?? null, created: latest.comment.created } : null
}

// Pure: the label-add verification fact, or null when D1 does not apply or the history cannot prove it.
export function legacyLabelFact(observation, labels, facts) {
  if (!legacyEligible(observation, labels, facts)) return null
  const added = latestAdd(observation)
  if (!added) return null
  return { at: added.at, parsed: LEGACY_PASS, history: { id: String(added.id), created: added.created },
    trace: { kind: 'label-history', label: LEGACY, historyId: String(added.id),
      supportingComment: supportingComment(observation.comments.entries, added.at) } }
}
