import { digestValue } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
import { appendAccepted, verifiedReadback } from '../ledger/append.mjs'
import { addToIndex, readIndexed } from '../ledger/index.mjs'
import { readBatches } from '../confirm/records.mjs'

// T13-03 (spec (b)/(d), amendment R10): AI-close candidate and confirmation records. collect stores one
// qa-progress-ai-close-candidate per issue key from the `ai-closes` (signal `label`) and `ai-close-candidates`
// (signal `miss-scan`) reads, appending a revision only when its candidate facts change. Nothing here writes Jira.
export const CANDIDATE_INDEX = 'ai-close-candidates'
export const AI_CLOSE_CONFIRMATION_INDEX = 'ai-close-confirmations'
const issueDigest = issueKey => digestValue(issueKey).slice(0, 40)
export const candidateRecordId = issueKey => `qp-aiclose-${issueDigest(issueKey)}`
export const aiCloseConfirmationRecordId = issueKey => `qp-aiclconf-${issueDigest(issueKey)}`

// R10 Q6: the revision a batch item and a confirmation bind to.
export const candidateRevisionOf = ({ signal, hasLabel, status, resolution, resolvedAt }) =>
  digestValue({ signal, hasLabel, status, resolution, resolvedAt })

const candidateFacts = member => ({ schema: 'qa-progress/v1', type: 'ai-close-candidate', issueKey: member.key, signal: member.signal,
  hasLabel: member.hasLabel, resolution: member.resolution, resolvedAt: member.resolvedAt, status: member.status,
  candidateRevision: candidateRevisionOf(member) })

export async function saveAiCloseCandidates({ members, store, envelope, now }) {
  for (const member of members) await saveCandidate(store, candidateFacts(member), envelope, now)
  await addToIndex(store, CANDIDATE_INDEX, members.map(member => candidateRecordId(member.key)), envelope)
}

async function saveCandidate(store, facts, envelope, now) {
  const record = await store.read(candidateRecordId(facts.issueKey))
  if (record?.snapshot.candidateRevision === facts.candidateRevision) return
  const revision = (record?.history.length ?? 0) + 1
  const receipt = await appendAccepted(store, { id: candidateRecordId(facts.issueKey), kind: 'qa-progress-ai-close-candidate',
    sourceKey: `ai-close-candidate:${facts.issueKey}:r${revision}:${facts.candidateRevision}`,
    payload: { ...facts, firstSeenAt: record?.snapshot.firstSeenAt ?? now } }, envelope)
  await verifiedReadback(store, receipt)
}

export const readCandidates = async store => (await readIndexed(store, CANDIDATE_INDEX)).map(record => record.snapshot)
export const readCandidate = async (store, issueKey) => (await store.read(candidateRecordId(issueKey)))?.snapshot ?? null
export const readAiCloseConfirmation = (store, issueKey) => store.read(aiCloseConfirmationRecordId(issueKey))

// Newest resolution first, then by key (R10 Q5).
export const byResolvedDesc = (left, right) =>
  (right.resolvedAt ?? '').localeCompare(left.resolvedAt ?? '') || left.issueKey.localeCompare(right.issueKey, 'en', { numeric: true })

// R10 Q8: the latest answer wins; a label counts unless the owner answered `no`.
export function aiCloseStateOf(candidate, confirmation) {
  const answer = confirmation?.snapshot.aiClose
  if (answer === false) return 'no'
  if (candidate.signal === 'label') return 'counted-by-label'
  return answer === true ? 'yes' : 'unanswered'
}

// `status --views ai-closes` (R10 Q8): one row per issue, newest resolution first, with the batch item that last showed it.
export async function aiClosesView(store) {
  const batches = await readBatches(store)
  let rows = []
  for (const candidate of (await readCandidates(store)).sort(byResolvedDesc)) {
    rows = [...rows, rowOf(candidate, await readAiCloseConfirmation(store, candidate.issueKey), batches)]
  }
  return { rows, lines: rows.map(rowLine) }
}

const rowOf = (candidate, confirmation, batches) => ({ issueKey: candidate.issueKey, signal: candidate.signal, status: candidate.status,
  resolution: candidate.resolution, resolvedAt: candidate.resolvedAt, state: aiCloseStateOf(candidate, confirmation),
  ...lastShownIn(batches, candidate.issueKey) })

const lastShownIn = (batches, issueKey) => batches
  .flatMap(batch => batch.items.filter(item => item.issueKey === issueKey).map(item => ({ batchId: batch.batchId, itemNo: item.itemNo })))
  .at(-1) ?? { batchId: null, itemNo: null }

const rowLine = row => `${row.issueKey} · ${row.signal} · ${statusText(row)} · ${row.resolvedAt ?? '–'} · ${row.state}` +
  (row.batchId ? ` · ${row.batchId} ${row.itemNo}` : '')

// The status with its resolution in parentheses, e.g. `Done (Fixed)` (R10 Q5).
export const statusText = ({ status, resolution }) => `${status ?? '–'} (${resolution ?? '–'})`
