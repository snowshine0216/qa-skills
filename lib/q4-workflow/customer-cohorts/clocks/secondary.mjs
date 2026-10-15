import { digestBytes, digestValue } from '../../evidence/codec.mjs'
import { actualInstant } from '../../review/contract.mjs'
import { sourceUsable } from '../history/mapping.mjs'

const missing = (reason, extra = {}) => ({ state: 'missing', reason, ...extra })
const byCutoff = (at, cutoff) => actualInstant(at) && Date.parse(at) <= Date.parse(cutoff)
const elapsed = (start, end) => (Date.parse(end) - Date.parse(start)) / 86400000

function investigationClock(issue, snapshot, cutoff) {
  const events = (issue.investigations ?? []).filter(event => byCutoff(event.at, cutoff) &&
    ['reproducible-finding', 'usable-workaround', 'engineering-next-action'].includes(event.kind) && event.owner &&
    sourceUsable(snapshot, event.sourceId) && event.evidence?.length && event.evidence.every(reference =>
      reference.sanitized === true && typeof reference.content === 'string' && digestBytes(reference.content) === reference.sha256) &&
    event.review?.action === 'accept' && byCutoff(event.review.at, cutoff) &&
    snapshot.sources?.some(source => source.sourceId === event.review.sourceId && source.kind === 'user-review' && sourceUsable(snapshot, source.sourceId)))
    .slice().sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
  const first = events[0]
  if (!first) return missing('Actual actionable result and acceptance/usefulness review not established')
  const days = elapsed(issue.created, first.at)
  return Number.isFinite(days) && days >= 0 ? { state: 'measured', days, eventAt: first.at,
    reviewAt: first.review.at, sourceId: first.sourceId, unit: 'Jira issue' } : { state: 'invalid', reason: 'Invalid actual investigation clock' }
}

function confirmedClock(work, issue, snapshot, cutoff, reviewed) {
  const ready = work.buildReady, source = snapshot.sources?.find(item => item.sourceId === ready?.sourceId)
  const current = reviewed?.[work.id]
  if (!ready || !byCutoff(ready.at, cutoff) || source?.kind !== 'artifact-availability' || !sourceUsable(snapshot, source.sourceId) ||
    current?.verifiedConfirmation !== true || current.resultRevisionId !== work.resultRevisionId || current.snapshot?.jiraKey !== issue.key ||
    !byCutoff(current.review?.reviewedAt, cutoff) || digestValue(ready.target) !== digestValue(current.snapshot?.target)) {
    return missing('Exact build availability and current accepted confirmed revision not established', { workId: work.id })
  }
  const days = elapsed(ready.at, current.review.reviewedAt)
  return days >= 0 ? { state: 'measured', days, workId: work.id, resultRevisionId: current.resultRevisionId,
    readyAt: ready.at, reviewAt: current.review.reviewedAt, target: structuredClone(ready.target),
    checkCompletedAt: current.snapshot.endedAt ?? null,
    checkEvents: (current.snapshot.observations ?? []).map(observation => ({ checkId: observation.checkId,
      endedAt: observation.endedAt ?? null, result: observation.status })), unit: 'Exact-target FC work' } :
    { state: 'invalid', workId: work.id, reason: 'Negative build-ready/review clock' }
}

export function projectSecondary(issue, snapshot, cutoff, reviewedWorks = {}) {
  return { investigation: investigationClock(issue, snapshot, cutoff),
    confirmedWork: (issue.works ?? []).map(work => confirmedClock(work, issue, snapshot, cutoff, reviewedWorks)),
    unitLimit: 'FC work diagnostics do not multiply Jira issue census; elapsed includes waiting, never human effort' }
}
