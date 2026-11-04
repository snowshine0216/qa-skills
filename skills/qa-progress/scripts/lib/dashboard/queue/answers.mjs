import { candidateCategory } from '../quality/measure.mjs'
import { currentFactsDigest } from '../pr-measures/local-confirmation.mjs'

// M4 queue: answers only the owner can give — PR confirmations, candidate verdicts and AI-label answers.
const prDetail = state => state === 'stale' ? 'Confirmed earlier, but the PR facts changed; confirm again.' :
  state === 'unavailable' ? 'The owner-answer ledger could not be read; confirm here.' : 'Not counted until you confirm the kind of change.'

function prItem(entry, state) {
  const key = `${entry.repository}#${entry.number}`
  const factsDigest = currentFactsDigest(entry)
  const url = `https://github.com/${entry.repository}/pull/${entry.number}`
  const action = factsDigest ? { type: 'confirm', recordId: entry.recordId, repository: entry.repository, number: entry.number,
    factsDigest, suggested: entry.suggested ?? entry.facts?.suggested ?? null,
    expectedRevision: entry.confirmation?.source === 'dashboard' ? entry.confirmation.revision : 0 } :
    { type: 'trace', trace: { kind: 'pr', recordId: entry.recordId, url, suggested: entry.suggested?.kind, confirmation: state, gaps: [] } }
  return { id: entry.recordId, key, area: 'PR', title: entry.facts?.title ?? null, at: entry.mergedAt, url,
    detail: factsDigest ? prDetail(state) : 'The PR detail was never read, so there is nothing to confirm yet.', action }
}

export function prItems(body) {
  const details = new Map((body.pr?.details ?? []).map(entry => [entry.recordId, entry]))
  return (body.pr?.span?.exclusions ?? []).filter(exclusion => details.has(exclusion.recordId))
    .map(exclusion => prItem(details.get(exclusion.recordId), exclusion.state))
}

export function candidateItems(body) {
  return (body.quality?.span?.rows ?? []).filter(row => row.recordId && candidateCategory(row.value) === 'awaiting')
    .map(row => ({ id: row.recordId, key: `${row.run} / ${row.id}`, area: 'Candidate', at: row.firstRecordedAt ?? null,
      detail: 'No verdict recorded yet (real, duplicate or false alarm).', action: { type: 'correct', recordId: row.recordId } }))
}

const issueUrl = row => row?.provider ? `https://${row.provider}/browse/${row.key}` : null

export function attributionItems(body) {
  const span = body.attribution?.span ?? {}
  const rows = new Map((span.rows ?? []).map(row => [row.key, row]))
  const pending = (span.missCheck?.pending ?? []).map(key => ({ key, row: rows.get(key), detail: 'Listed by the AI-label miss check; no owner answer yet.', gaps: [] }))
  const unjoined = (span.unjoinedAnswers ?? []).map(gap => ({ key: gap.key, row: rows.get(gap.key) ?? { key: gap.key, provider: gap.provider },
    detail: 'An owner answer exists but cannot be joined to a proven issue.', gaps: [{ code: gap.code }] }))
  return [...pending, ...unjoined].map(({ key, row, detail, gaps }) => ({ id: `attribution:${key}`, key, area: 'Attribution', detail,
    action: { type: 'trace', trace: { kind: 'attribution', url: issueUrl(row), labels: row?.rawLabels ?? row?.labels ?? [], gaps } } }))
}

export function prNote(body) {
  const coverage = body.pr?.span?.confirmationCoverage
  return coverage ? `Confirmation coverage: ${coverage.k} of ${coverage.n} in-range merged PRs confirmed.` : null
}

export const attributionNote = body => (body.attribution?.span?.ledgers ?? []).find(ledger => ledger.action)?.action ??
  'Answer these with `qa-progress confirm-batch`, then `qa-progress confirm`; the next Sync reads the answers.'
