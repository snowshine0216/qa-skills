import { digestValue } from '../../../../../lib/q4-workflow/evidence/codec.mjs'
import { appendAccepted, verifiedReadback } from '../ledger/append.mjs'
import { addToIndex, readIndexed } from '../ledger/index.mjs'
import { uniqueByKey } from '../inventory/ai-close.mjs'

// T13-10 (addendum A1 §4, amendment R13.2-R13.5): collect keeps one qa-progress-ai-label-issue per issue key across
// the `ai-labels` (signal `label`) and `ai-label-candidates` (signal `miss-scan`) reads, appending a revision only when
// its facts digest changes. Nothing here writes Jira.
export const AI_LABEL_ISSUE_INDEX = 'ai-label-issues'
const AI_LABEL_SOURCE_IDS = ['ai-labels', 'ai-label-candidates']
export const aiLabelIssueRecordId = issueKey => `qp-ailabel-${digestValue(issueKey).slice(0, 40)}`

// R13.3: the facts a revision, and later a D-item answer, binds to.
export const factsDigestOf = ({ aiLabels, issuetype, createdAt, presence, reporterIsOwner, q4Tracked }) =>
  digestValue({ aiLabels, issuetype, createdAt, presence, reporterIsOwner, q4Tracked })

const issueFacts = ({ issueKey, project, issuetype, createdAt, aiLabels, signal, reporterIsOwner, q4Tracked }, presence) =>
  ({ issueKey, project, issuetype, createdAt, aiLabels, signal, reporterIsOwner, q4Tracked, presence })

// R13.5: a key both queries return in one run keeps the label signal.
const labelFirst = members => [...members.filter(member => member.signal === 'label'), ...members.filter(member => member.signal !== 'label')]
const listedFacts = reads => uniqueByKey(labelFirst(reads.flatMap(read => read.observed)))
  .map(member => issueFacts({ ...member, issueKey: member.key }, 'listed'))

// R13.2: only a run that read both sources completely can tell an issue left both queries.
const readBothCompletely = sources => AI_LABEL_SOURCE_IDS
  .every(sourceId => sources.some(({ definition, read }) => definition.sourceId === sourceId && read.status === 'complete'))

// A gone revision keeps the last labels and signal.
async function goneFacts(store, listed) {
  const listedKeys = new Set(listed.map(facts => facts.issueKey))
  return (await readAiLabelIssues(store))
    .filter(issue => issue.presence === 'listed' && !listedKeys.has(issue.issueKey))
    .map(issue => issueFacts(issue, 'gone'))
}

export async function saveAiLabelIssues({ sources, store, envelope, now }) {
  const aiLabelSources = sources.filter(({ definition }) => definition.kind === 'ai-label')
  if (aiLabelSources.length === 0) return
  const listed = listedFacts(aiLabelSources.map(({ read }) => read))
  const gone = readBothCompletely(aiLabelSources) ? await goneFacts(store, listed) : []
  for (const facts of [...listed, ...gone]) await saveIssue({ store, envelope, now }, facts)
  await addToIndex(store, AI_LABEL_ISSUE_INDEX, listed.map(facts => aiLabelIssueRecordId(facts.issueKey)), envelope)
}

// R13.4: fetchedAt is the run that wrote the revision; firstSeenAt stays the first one.
async function saveIssue({ store, envelope, now }, facts) {
  const id = aiLabelIssueRecordId(facts.issueKey)
  const record = await store.read(id)
  const factsDigest = factsDigestOf(facts)
  if (record?.snapshot.factsDigest === factsDigest) return
  const revision = (record?.history.length ?? 0) + 1
  const receipt = await appendAccepted(store, { id, kind: 'qa-progress-ai-label-issue',
    sourceKey: `ai-label-issue:${facts.issueKey}:r${revision}:${factsDigest}`,
    payload: { schema: 'qa-progress/v1', type: 'ai-label-issue', ...facts, factsDigest,
      firstSeenAt: record?.snapshot.firstSeenAt ?? now, fetchedAt: now } }, envelope)
  await verifiedReadback(store, receipt)
}

export const readAiLabelIssues = async store => (await readIndexed(store, AI_LABEL_ISSUE_INDEX)).map(record => record.snapshot)
