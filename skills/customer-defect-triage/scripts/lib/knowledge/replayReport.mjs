import { chmod, mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

export const DESIGN_CONTRACT_SHA256 = '63d5aa41a19556ab0d88f61f1c225607c636b5957f7bf9a4d74b1bbb67cd589b'

const header = (title, commit, tree) => [
  title,
  `candidateCommit: ${commit}`,
  `candidateTree: ${tree}`,
  'status: green',
  '',
]

const latest = (records, predicate) => [...records].reverse().find(predicate) ?? null

const writeProtected = async (path, content) => {
  await mkdir(dirname(path), { recursive: true })
  const body = content.endsWith('\n') ? content : `${content}\n`
  await writeFile(path, body)
  await chmod(path, 0o400)
}

export const buildReplayReport = ({ result, commit, tree, entrySeal }) => ({
  schemaVersion: 'customer-defect-triage/stage-5-replay/v1',
  status: result.residualFindingCount === 0 ? 'green' : 'red',
  candidateCommit: commit,
  candidateTree: tree,
  residualFindingCount: result.residualFindingCount,
  metrics: result.metrics,
  replayMismatchCount: result.replayMismatchCount,
  operationalRawDraftMismatchCount: result.operationalRawDraftMismatchCount,
  designContractSha256: DESIGN_CONTRACT_SHA256,
  entrySealSha256: entrySeal.sha256,
  entryAnchorCommit: entrySeal.anchorCommit,
  entryAnchorTree: entrySeal.anchorTree,
})

export const renderReplayMarkdown = (report) => [
  '# Knowledge Sync Report',
  `candidateCommit: ${report.candidateCommit}`,
  `candidateTree: ${report.candidateTree}`,
  `status: ${report.status}`,
  `operationalCount: ${report.metrics.operationalCount}`,
  `rawCount: ${report.metrics.rawCount}`,
  `draftCount: ${report.metrics.draftCount}`,
  `rejectedCount: ${report.metrics.rejectedCount}`,
  `supersededCount: ${report.metrics.supersededCount}`,
  `replayMismatchCount: ${report.replayMismatchCount}`,
  `operationalRawDraftMismatchCount: ${report.operationalRawDraftMismatchCount}`,
  '',
].join('\n')

export const renderReadySummary = ({ record, commit, tree }) => {
  const causes = record.lessons.rootCause
  return [
    ...header('# Ready Knowledge Summary', commit, tree),
    `issueKey: ${record.issueKey}`,
    `closureRevision: ${record.closureRevision}`,
    `readiness: ${record.knowledgeReadiness.status}`,
    'rootCause:',
    ...(causes.length ? causes.map((item) => `- [${item.evidenceId}] ${item.excerpt}`) : ['- none']),
    'evidence:',
    ...(record.provenance.length ? record.provenance.map((item) => `- ${item.evidenceId}`) : ['- none']),
    '',
  ].join('\n')
}

export const renderReadyDraft = ({ record, commit, tree }) => [
  ...header('# Ready Knowledge Draft', commit, tree),
  'status: draft-only',
  `issueKey: ${record.issueKey}`,
  `closureRevision: ${record.closureRevision}`,
  `readiness: ${record.knowledgeReadiness.status}`,
  'rootCause:',
  ...(record.lessons.rootCause.map((item) => `- [${item.evidenceId}] ${item.excerpt}`)),
  '',
].join('\n')

export const renderIncompleteReopened = ({ incomplete, reopened, commit, tree }) => [
  ...header('# Incomplete and Reopened Knowledge Summary', commit, tree),
  `incompleteIssueKey: ${incomplete.issueKey}`,
  `incompleteRevision: ${incomplete.closureRevision}`,
  `incompleteReasons: ${incomplete.knowledgeReadiness.reasons.join(', ') || 'none'}`,
  `reopened: ${Boolean(reopened)}`,
  `superseded: ${Boolean(reopened?.supersededByReopen)}`,
  `reopenedIssueKey: ${reopened?.issueKey ?? 'none'}`,
  `supersededByReopen: ${reopened?.supersededByReopen ?? 'none'}`,
  '',
].join('\n')

const exampleRecords = (closures) => ({
  ready: latest(closures, (record) => record.knowledgeReadiness?.status === 'ready' && !record.supersededByReopen)
    ?? latest(closures, (record) => record.knowledgeReadiness?.status === 'ready'),
  incomplete: latest(closures, (record) => record.knowledgeReadiness?.status === 'incomplete'),
  reopened: latest(closures, (record) => Boolean(record.supersededByReopen)),
})

export const writeReplayArtifacts = async ({ result, outputDir, commit, tree, entrySeal }) => {
  const report = buildReplayReport({ result, commit, tree, entrySeal })
  const examples = exampleRecords(result.closures)
  await writeProtected(join(outputDir, 'knowledge-sync-report.json'), `${JSON.stringify(report, null, 2)}\n`)
  await writeProtected(join(outputDir, 'knowledge-sync-report.md'), renderReplayMarkdown(report))
  await writeProtected(join(outputDir, 'examples/ready/summary.md'), renderReadySummary({
    record: examples.ready, commit, tree,
  }))
  await writeProtected(join(outputDir, 'examples/ready/draft.md'), renderReadyDraft({
    record: examples.ready, commit, tree,
  }))
  await writeProtected(join(outputDir, 'examples/incomplete-and-reopened/summary.md'), renderIncompleteReopened({
    incomplete: examples.incomplete, reopened: examples.reopened, commit, tree,
  }))
  return report
}
