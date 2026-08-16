import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import universe from '../../../config/qe-candidate-universe.json' with { type: 'json' }
import { requireExactSourceScope } from '../source-scope.mjs'
import { requireBodyFree } from './bodyFree.mjs'
import { loadCandidateUniverse } from './candidateUniverse.mjs'
import { buildRawProcessorLedger } from './rawLedger.mjs'
import { sanitizeFetchedHistory } from './sanitize.mjs'
import { bindInventoryFacts } from './inventoryBind.mjs'

const COMMENT_LEDGER = 'customer-defect-triage/comment-processor-ledger/v1'

const persistLedger = async (outputDir, ledger) => {
  const directory = join(outputDir, 'processor')
  await mkdir(directory, { recursive: true })
  const comments = requireBodyFree(ledger.filter((row) => row.schemaVersion === COMMENT_LEDGER))
  const lines = comments.map((row) => JSON.stringify(row)).join('\n')
  await writeFile(join(directory, 'raw-pre-roster-processor-evidence.jsonl'), `${lines}\n`)
}

const bindRequestedKeys = (issues, issueKeys) => {
  if (!Array.isArray(issueKeys) || issueKeys.length === 0) return issues
  return issues.map((record, index) => ({
    ...record,
    requestedIssueKey: issueKeys[index] ?? record.requestedIssueKey,
    observedIssueKey: record.observedIssueKey ?? record.issue?.key,
  }))
}

const historyFrom = async (input) => input.history ?? sanitizeFetchedHistory({
  issues: bindRequestedKeys((await input.adapter.fetchCompleteIssues(
    input.jiraConfig,
    input.sourceConfig,
    input.options,
  )).issues, input.options?.issueKeys),
  context: {
    candidateCommit: input.candidateCommit,
    candidateTree: input.candidateTree,
    asOfCutoff: input.asOfCutoff,
    observedAt: input.observedAt,
  },
  policy: input.policy,
  sourceConfig: input.sourceConfig,
})

export const researchOwnerHistory = async (input) => {
  requireExactSourceScope(input.sourceConfig?.projects)
  const candidateUniverse = loadCandidateUniverse(universe)
  const ledger = bindInventoryFacts(buildRawProcessorLedger(await historyFrom(input)), input.commentInventory)
  if (input.outputDir) await persistLedger(input.outputDir, ledger)
  return requireBodyFree({ candidateUniverse, ledger })
}
