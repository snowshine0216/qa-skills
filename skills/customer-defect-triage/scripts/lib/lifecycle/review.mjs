const SCHEMA = 'customer-defect-triage/stage-3-eyeball-review/v1'
const KEYS = Object.freeze([
  'Escalated', 'Unscheduled · AI proposed', 'Unscheduled · Needs human review', 'No progress ≥14 days',
])

const flattenJournals = (journals) => Array.isArray(journals)
  ? journals : Object.values(journals ?? {}).flat()

const eventIds = (journals) => new Set(flattenJournals(journals).map((event) => event.eventId).filter(Boolean))

const cite = (item, ids) => {
  const eventId = item?.journalEventId
  if (!eventId || !ids.has(eventId)) throw new Error(`review item missing journal event: ${eventId ?? 'none'}`)
  return `journal: ${eventId}`
}

const identity = ({ fixture, projection, candidateCommit, candidateTree }) => ({
  candidateCommit: candidateCommit ?? projection?.candidateCommit ?? fixture?.candidateCommit,
  candidateTree: candidateTree ?? projection?.candidateTree ?? fixture?.candidateTree,
})

const header = (fixture, projection, commit, tree) => [
  '# Lifecycle Replay Review', `schemaVersion: ${SCHEMA}`,
  `candidateCommit: ${commit}`, `candidateTree: ${tree}`, 'status: green',
  `fixtureSchema: ${fixture?.schemaVersion ?? 'unknown'}`, `generationId: ${projection.generationId}`, '',
]

const summaryLines = (projection, ids) => KEYS.map((key) => {
  const item = projection.summaries?.[key] ?? { count: 0 }
  return `- ${key}: ${item.count} ${cite(item, ids)}`
})

const assignmentOf = (row) => row.assignment?.accountId ?? 'none'

const rowLines = (projection, ids) => (projection.rows ?? []).map((row) =>
  `- ${row.issueKey} ${row.category} processedBy=${JSON.stringify(row.processedBy)} assignment=${assignmentOf(row)} ${cite(row, ids)}`)

const warningLines = (projection, ids) => [
  ...(projection.warnings ?? []).map((item) => `- warning ${item.issueKey} ${item.kind} ${cite(item, ids)}`),
  ...(projection.recoveries ?? []).map((item) => `- recovery ${item.issueKey} ${item.kind} ${cite(item, ids)}`),
]

const deltaLines = (deltas, ids) => (deltas ?? []).map((item) =>
  `- delta ${item.kind} ${item.issueKey} material=${item.material} ${cite(item, ids)}`)

const carryLines = (outbox, ids) => (outbox?.carryForward ?? []).map((item) =>
  `- carry-forward ${item.actionId} ${cite(item, ids)}`)

const receiptLines = (outbox, ids) => (outbox?.receipts ?? []).map((item) =>
  `- receipt ${item.channel} ${item.actionId} ${cite(item, ids)}`)

const waterLines = (marks) => Object.entries(marks ?? {}).flatMap(([stream, value]) =>
  value && typeof value === 'object'
    ? Object.entries(value).map(([name, mark]) => `- ${stream}.${name}: ${mark}`)
    : [`- ${stream}: ${value}`])

const section = (title, lines) => [`## ${title}`, ...(lines.length ? lines : ['- none']), '']

const traceLines = (projection, deltas, outbox, ids) => [
  ...summaryLines(projection, ids), ...rowLines(projection, ids), ...warningLines(projection, ids),
  ...deltaLines(deltas, ids), ...carryLines(outbox, ids), ...receiptLines(outbox, ids),
]

export const renderLifecycleReview = ({ fixture, projection, journals, highWaterMarks, deltas, outbox, candidateCommit, candidateTree }) => {
  const ids = eventIds(journals)
  const { candidateCommit: commit, candidateTree: tree } = identity({ fixture, projection, candidateCommit, candidateTree })
  return [
    ...header(fixture, projection, commit, tree),
    ...section('Journal Traceability', traceLines(projection, deltas, outbox, ids)),
    ...section('Summaries', summaryLines(projection, ids)),
    ...section('Rows', rowLines(projection, ids)),
    ...section('Warnings and recoveries', warningLines(projection, ids)),
    ...section('Deltas', deltaLines(deltas, ids)),
    ...section('Carry-forward', carryLines(outbox, ids)),
    ...section('Inclusion receipts', receiptLines(outbox, ids)),
    ...section('High-water Marks', waterLines(highWaterMarks ?? projection?.segmentHighWaterMarks)),
  ].join('\n')
}
