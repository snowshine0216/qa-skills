import { join } from 'node:path'
import { optionValue } from '../cli-options.mjs'
import policy from '../../../config/comment-author-policy.json' with { type: 'json' }
import sourceDefaults from '../../../config/jira-source.json' with { type: 'json' }
import { researchOwnerHistory } from '../owner/research.mjs'
import { EXACT_SOURCE_PROJECTS } from '../source-scope.mjs'
import { flag, requireExactProjects, usage } from './options.mjs'
import { loadJson, writeJson } from './persist.mjs'
import { inventoryAsOf } from '../owner/inventoryBind.mjs'
import { sourceManifestIssueKeys } from './sourceKeys.mjs'

const COMMENT_LEDGER = 'customer-defect-triage/comment-processor-ledger/v1'

const resolveAsOf = (args, sourceManifest, inventory) =>
  inventoryAsOf(inventory)
    ?? optionValue(args, '--jira-as-of')
    ?? sourceManifest?.jiraAsOf
    ?? sourceManifest?.generatedAt
    ?? null

const liveAdapter = async (runtime) => {
  if (runtime.jiraAdapter) return runtime.jiraAdapter
  if (runtime.createReadOnlyJiraAdapter) return runtime.createReadOnlyJiraAdapter()
  const [{ createReadOnlyJiraAdapter }, { jiraRequest }] = await Promise.all([
    import('../owner/jiraAdapter.mjs'),
    import('../../../../../lib/jira/client.mjs'),
  ])
  return createReadOnlyJiraAdapter({ request: jiraRequest })
}

const liveConfig = async (runtime) => {
  if (runtime.jiraConfig) return runtime.jiraConfig
  const { getJiraConfig } = await import('../../../../../lib/env.mjs')
  return getJiraConfig()
}

const sourceConfigOf = () => ({ ...sourceDefaults, projects: EXACT_SOURCE_PROJECTS })

const researchInput = (runtime, sourceConfig, jiraAsOf, outputDir, options) => ({
  sourceConfig,
  policy,
  candidateCommit: runtime.currentCommit(),
  candidateTree: runtime.currentTree(),
  asOfCutoff: jiraAsOf,
  observedAt: jiraAsOf,
  outputDir,
  options,
})

const liveFetchOptions = (sourceManifest) => {
  const issueKeys = sourceManifestIssueKeys(sourceManifest)
  if (issueKeys.length === 0) {
    throw usage('research-owner-history --live requires Stage 1 candidate keys on --source-manifest')
  }
  return { issueKeys }
}

const persistCorpus = async (runtime, outputDir, researched, sourceConfig, jiraAsOf) => {
  const corpus = {
    schemaVersion: 'customer-defect-triage/owner-corpus-manifest/v1',
    candidateCommit: runtime.currentCommit(),
    candidateTree: runtime.currentTree(),
    projects: EXACT_SOURCE_PROJECTS,
    candidates: researched.candidateUniverse.candidates.map(({ candidateName, accountId }) => ({
      candidateName, accountId,
    })),
    jiraAsOf,
    sourcePolicyVersion: sourceConfig.sourcePolicyVersion,
    redactionProfileVersion: sourceConfig.redactionProfileVersion,
    generations: researched.ledger.filter((row) => row.schemaVersion === COMMENT_LEDGER),
  }
  return writeJson(join(outputDir, 'corpus', 'corpus-manifest.json'), corpus)
}

export const runResearch = async (args, runtime) => {
  const live = flag(args, '--live')
  const outputDir = optionValue(args, '--output-dir')
  requireExactProjects(args, 'research-owner-history')
  if (!outputDir) throw usage('research-owner-history requires --output-dir <dir>')
  if (live && !flag(args, '--read-only')) throw usage('research-owner-history --live requires --read-only')
  const fixture = optionValue(args, '--fixture')
  if (!live && !fixture) throw usage('research-owner-history requires --live --read-only or --fixture <path>')
  const sourcePath = optionValue(args, '--source-manifest')
  const inventoryPath = optionValue(args, '--comment-inventory')
  const sourceManifest = sourcePath ? await loadJson(runtime, sourcePath, 'Source manifest') : {}
  const commentInventory = inventoryPath
    ? await loadJson(runtime, inventoryPath, 'Comment inventory') : null
  const jiraAsOf = resolveAsOf(args, sourceManifest, commentInventory)
  if (!jiraAsOf) throw usage('research-owner-history requires --jira-as-of or a source manifest generatedAt')
  const sourceConfig = sourceConfigOf()
  const input = researchInput(
    runtime, sourceConfig, jiraAsOf, outputDir, live ? liveFetchOptions(sourceManifest) : {},
  )
  const researched = live
    ? await researchOwnerHistory({
      ...input, adapter: await liveAdapter(runtime), jiraConfig: await liveConfig(runtime),
      commentInventory,
    })
    : await researchOwnerHistory({
      ...input, history: await loadJson(runtime, fixture, 'History fixture'),
      commentInventory,
    })
  return persistCorpus(runtime, outputDir, researched, sourceConfig, jiraAsOf)
}
