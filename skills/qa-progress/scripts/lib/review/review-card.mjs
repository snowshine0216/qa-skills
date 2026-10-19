import { cleanRunCount, latestBatchFor } from '../metrics/verification.mjs'
import { FIX_QUALITIES, HUMAN_REVIEW, ROOT_CAUSES, VERDICTS } from '../recorder/contract.mjs'

// The 1-minute review card and queue (spec R-T11-06), in checklist order: flags,
// diff summary, 3/3 and siblings, then the questions. Read-only and pure. It shows
// recorded facts only (no error excerpt or other source content) and never a verdict.
const ofKind = (events, kind) => events.filter(event => event.kind === kind)
const options = values => values.join(' | ')
const PENDING = 'pending'

const byTime = (left, right) => Date.parse(left.eventTime) - Date.parse(right.eventTime)

export const currentCandidateOf = events => ofKind(events, 'candidate').sort(byTime).at(-1) ?? null

// A review binds to one candidate; a newer candidate starts a new chain.
export const reviewsOf = (events, candidateRevision) => ofKind(events, HUMAN_REVIEW)
  .filter(review => review.candidateRevision === candidateRevision).sort((left, right) => left.revision - right.revision)

export const reviewHeadOf = (events, candidateRevision) => reviewsOf(events, candidateRevision).at(-1) ?? null

export function reviewQueueView(recordedTasks) {
  const entries = recordedTasks.map(queueEntry).filter(Boolean)
  const pending = entries.filter(entry => entry.verdict === PENDING)
  const reviewed = entries.filter(entry => entry.verdict !== PENDING)
  return { pending, reviewed, counts: { pending: pending.length, reviewed: reviewed.length } }
}

function queueEntry({ task, events }) {
  const candidate = currentCandidateOf(events)
  if (!candidate) return null
  const identity = { owner: task.owner, taskKey: task.taskKey, candidateRevision: candidate.candidateRevision }
  const reviews = reviewsOf(events, candidate.candidateRevision)
  if (reviews.length === 0) return { ...identity, verdict: PENDING, expectedRevision: null, card: reviewCard(task, events, candidate) }
  return { ...identity, ...headSummary(reviews.at(-1)), revisions: reviews.map(revisionSummary) }
}

const headSummary = ({ revision, verdict, rootCause, fixQuality, reviewer, reviewSeconds, reviewSecondsSource, sourceRef, note,
  eventTime }) => ({ revision, verdict, rootCause, fixQuality, reviewer, reviewSeconds, reviewSecondsSource, sourceRef,
  ...(note === undefined ? {} : { note }), reviewedAt: eventTime })

const revisionSummary = ({ revision, verdict, fixQuality, eventTime }) => ({ revision, verdict, fixQuality, eventTime })

export function reviewCard(task, events, candidate) {
  const revision = candidate.candidateRevision
  return [`## Fix review: ${task.taskKey} @ ${revision}`, flagsLine(events, revision), diffLine(candidate),
    rerunsLine(events, revision), QUESTIONS].join('\n')
}

function flagsLine(events, revision) {
  const scan = ofKind(events, 'safety-scan').filter(item => item.candidateRevision === revision).at(-1)
  if (!scan) return '1. Flags: not scanned'
  if (scan.flags === 'none') return '1. Flags: none'
  return `1. Flags: ${scan.flags.join(', ')} (reject by default unless justified)`
}

function diffLine({ filesTouched, linesAdded, linesRemoved }) {
  if ([filesTouched, linesAdded, linesRemoved].includes(undefined)) return '2. Diff: not recorded'
  return `2. Diff: ${filesTouched} file${filesTouched === 1 ? '' : 's'}, +${linesAdded}/-${linesRemoved}`
}

function rerunsLine(events, revision) {
  const batch = latestBatchFor(events, revision)
  if (!batch) return '3. Reruns: no rerun batch'
  const clean = cleanRunCount(batch)
  const flaky = clean === batch.runs.length - 1 ? ' (flaky)' : ''
  return `3. Reruns: ${clean}/${batch.runs.length} clean${flaky}; siblings ${batch.siblingResult}`
}

const QUESTIONS = `4. Verdict: ${options(VERDICTS)}; root cause: ${options(ROOT_CAUSES)}; ` +
  `fix quality: ${options(FIX_QUALITIES)} (product_bug: a test change counts as wrong)`
