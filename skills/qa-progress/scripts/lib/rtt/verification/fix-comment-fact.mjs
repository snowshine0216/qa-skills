import { commentText } from './comment-facts.mjs'
import { verificationInstant } from './instant.mjs'
import { LEGACY_PASS, latestAdd, legacyEligible } from './legacy-label-fact.mjs'

// D5 (owner, 2026-11-04): a legacy `ai-fix-confirmation` pass with no `ai-verify:` line is timed by the `created`
// instant of its "Verified fixed…" comment: one with any text line that starts "Verified fixed", optionally after a
// "Result:" label (owner, 2026-11-04, "Yes, widen matcher"; e.g. BCIN-10526's panel line "Result: [Pass] Verified
// fixed on …", whose status lozenge carries no text). Any other prefix or a mid-sentence mention does not count. The label-add changelog entry is corroborating trace only; it is the
// clock (`legacyLabelFact`) only when no fix comment exists.
const FIX_LINE = /^\s*(?:result:\s*)?verified\s+fixed\b/i
const gap = code => ({ code, action: 'Retain competing evidence; obtain unambiguous original verification proof.' })

const fixLine = comment => commentText(comment.body).split('\n').some(line => FIX_LINE.test(line))
const fixComments = entries => entries.filter(fixLine)
  .map(comment => ({ comment, at: verificationInstant(comment.created, comment.createdPrecision) }))
const newest = candidates => candidates.toSorted((left, right) => (right.at ?? Infinity) - (left.at ?? Infinity))[0] ?? null
const edited = ({ comment }) => comment.updated != null &&
  verificationInstant(comment.updated) !== verificationInstant(comment.created, comment.createdPrecision)

function chosenComment(candidates, added) {
  if (!added) return newest(candidates)
  return newest(candidates.filter(candidate => candidate.at != null && candidate.at <= added.at))
}

function fixGaps(candidates, chosen) {
  const tied = candidates.filter(candidate => candidate !== chosen && candidate.at === chosen.at)
  return [...(chosen.at == null ? [gap('verification-event-time-missing')] : []),
    ...(tied.length ? [gap('verification-latest-tie')] : []),
    ...(edited(chosen) ? [gap('verification-comment-edited')] : [])]
}

// Pure: the fix-comment verification fact, or null when D5 does not apply or no fix comment can be chosen.
export function fixCommentFact(observation, labels, facts) {
  if (!legacyEligible(observation, labels, facts)) return null
  const candidates = fixComments(observation.comments.entries)
  const added = latestAdd(observation)
  const chosen = chosenComment(candidates, added)
  if (!chosen) return null
  return { comment: chosen.comment, at: chosen.at, parsed: LEGACY_PASS, gaps: fixGaps(candidates, chosen),
    trace: { kind: 'fix-comment', commentId: chosen.comment.id == null ? null : String(chosen.comment.id),
      labelAdd: added ? { historyId: String(added.id), at: new Date(added.at).toISOString() } : null } }
}
