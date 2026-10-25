import { saveSuggestionFacts, suggestionRecordId } from '../pr/suggest.mjs'
import { saveAiCloseCandidates, candidateRecordId } from '../rtt/ai-closes.mjs'
import { saveAiLabelIssues, aiLabelIssueRecordId } from '../ai-labels/sources.mjs'
export async function saveDailyCandidates(collection, input, store) {
  const envelope = { actor: input.actor, recordedAt: input.now }
  const items = collection.observations
  const prs = items.filter(item => item.kind === 'pull-request')
  for (const item of prs) await saveSuggestionFacts({ store, envelope, now: input.now, facts: item.suggestion })
  const closes = items.filter(item => item.kind === 'ai-close')
  await saveAiCloseCandidates({ members: closes, store, envelope, now: input.now })
  // A bounded read cannot establish that a historical issue left the broad query.
  const labels = items.filter(item => item.kind === 'ai-label')
  const sources = ['ai-labels', 'ai-label-candidates'].map(sourceId => ({ definition: { kind: 'ai-label', sourceId },
    read: { status: 'partial', observed: labels.filter(item => item.sourceId === sourceId) } }))
  await saveAiLabelIssues({ sources, store, envelope, now: input.now })
  const ids = [...prs.map(item => suggestionRecordId(item.number)), ...closes.map(item => candidateRecordId(item.key)),
    ...labels.map(item => aiLabelIssueRecordId(item.key))]
  const records = await Promise.all([...new Set(ids)].map(id => store.read(id)))
  return records.map(record => ({ id: record.receipt.id, revisionId: record.revisionId, hash: record.digest }))
}

export function dailyCandidateIds(collection) {
  const ids = collection.observations.flatMap(item => {
    if (item.kind === 'pull-request') return [suggestionRecordId(item.number)]
    if (item.kind === 'ai-close') return [candidateRecordId(item.key)]
    return item.kind === 'ai-label' ? [aiLabelIssueRecordId(item.key)] : []
  })
  return [...new Set(ids)].sort()
}
