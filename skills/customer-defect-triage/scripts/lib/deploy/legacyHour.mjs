import { readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { bindCompletenessRuntime } from '../completeness/from-state.mjs'
import { fetchLiveCandidateUnion } from '../source/noProgressCandidates.mjs'
import { createDefaultIngest } from '../operations/ingest.mjs'
import { runOnce } from '../operations/run-once.mjs'
import { LIVE_SOURCE_PROJECTS } from '../source-scope.mjs'
import { approveLiveEligibleRoster } from '../owner/liveRoster.mjs'
import { createVersionBundle } from '../version-bundle.mjs'
import { captureFetch } from './hourProjection.mjs'
import liveRosterDoc from '../../../config/live-eligible-roster.json' with { type: 'json' }

function legacyInput({ outputDir, runId, now, currentCommit, includeEscalatedAndStories }) {
  return {
    outputDir, runId, ownerId: 'run-once', pid: process.pid, now,
    includeEscalatedAndStories: includeEscalatedAndStories === true,
    versionBundle: createVersionBundle({ codeRevision: currentCommit(),
      reducerVersion: 'proposal-reducer-v1', contractVersion: 'proposal-contract-v1',
      requestedProvider: 'codex', requestedModel: 'gpt-5.6-terra', requestedReasoning: 'medium',
    }),
    projects: [...LIVE_SOURCE_PROJECTS], proposalNeeded: false,
  }
}

export async function legacyHour({
  outputDir, runId, now, currentCommit, jiraConfig, jiraReads, includeEscalatedAndStories,
}) {
  const captured = new Map()
  const receipt = { ingestCompleted: false }
  const ingest = createDefaultIngest({
    fetchCompleteIssues: captureFetch((config, source, options) =>
      fetchLiveCandidateUnion(config, source, options, jiraReads), captured, receipt),
    jiraConfig, rosterPolicy: approveLiveEligibleRoster(liveRosterDoc),
  })
  const runtime = bindCompletenessRuntime({
    ingestJira: async (args) => {
      const result = await ingest(args)
      receipt.ingestCompleted = result.sourceWrite?.durable === true
        && result.issues.every((row) => row.path != null)
      return result
    }, now: () => now, currentCommit,
  })
  const priorPath = join(outputDir, 'runs', runId)
  try {
    const prior = JSON.parse(await readFile(join(priorPath, 'state.json'), 'utf8'))
    if (prior.hourPublicationFailed) await rm(priorPath, { recursive: true })
  } catch (error) { if (error.code !== 'ENOENT') throw error }
  const result = await runOnce(legacyInput({
    outputDir, runId, now, currentCommit, includeEscalatedAndStories,
  }), runtime)
  const state = JSON.parse(await readFile(join(outputDir, 'runs', runId, 'state.json'), 'utf8'))
  if ((state.ingestedIssues ?? []).some((row) => row.path == null)) {
    throw new Error('Legacy source snapshot is incomplete or quarantined')
  }
  return { result, state, captured, ingestCompleted: receipt.ingestCompleted,
    ingested: state.ingestedIssues ?? [] }
}
