import { readFile } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { getJiraConfig, loadDotenv, mergeConfig } from '../../../lib/env.mjs'
import { isMainModule } from '../../../lib/isMainModule.mjs'
import { bindCompletenessRuntime } from '../scripts/lib/completeness/from-state.mjs'
import { fetchLiveCandidateUnion } from '../scripts/lib/source/noProgressCandidates.mjs'
import { createDefaultIngest } from '../scripts/lib/operations/ingest.mjs'
import { runOnce } from '../scripts/lib/operations/run-once.mjs'
import { hourlyRunId } from '../scripts/lib/operations/schedule.mjs'
import { approveLiveEligibleRoster, loadLiveEligibleRoster } from '../scripts/lib/owner/liveRoster.mjs'
import { rankingSummary, rebuildSummary } from '../scripts/lib/deploy/hourSummaries.mjs'
import { hourRow } from '../scripts/lib/deploy/hourRow.mjs'
import { applyOperationalOwnership } from '../scripts/lib/source/operationalProjection.mjs'
import { LIVE_SOURCE_PROJECTS } from '../scripts/lib/source-scope.mjs'
import { attachNoProgressEvidence } from '../scripts/lib/lifecycle/noProgressEvidence.mjs'
import { createVersionBundle } from '../scripts/lib/version-bundle.mjs'
import { writeTodaySummary } from '../scripts/lib/view/summaryArchive.mjs'
import {
  captureFetch,
  persistResolvedHour,
  readLatestSummaryArchive,
  refreshResultPayload,
  resolveHourProjection,
} from '../scripts/lib/deploy/hourProjection.mjs'
import {
  loadMentionApproval,
  notifyAttentionHour,
  readPreviousHourProjection,
} from '../scripts/lib/notification/attention-hour.mjs'
import liveRosterDoc from '../config/live-eligible-roster.json' with { type: 'json' }
import operatorDoc from '../config/operator-directory.json' with { type: 'json' }
import mentionDoc from '../config/teams-mention-directory.json' with { type: 'json' }

export { notifyAttentionHour, readPreviousHourProjection }

const OUTPUT_DIR = '/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage'
const WORKTREE = fileURLToPath(new URL('../../..', import.meta.url))

export const attachLiveSourceProjects = (projection) => ({
  ...projection,
  sourceProjects: [...LIVE_SOURCE_PROJECTS],
})

const currentCommit = () => {
  const result = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: WORKTREE, encoding: 'utf8' })
  const commit = result.stdout.trim()
  if (result.status !== 0 || !/^[0-9a-f]{40}$/i.test(commit)) {
    throw new Error(`git rev-parse failed: ${result.stderr || result.status}`)
  }
  return commit
}

const priorArchive = () => readLatestSummaryArchive(join(OUTPUT_DIR, 'runtime/hours'))

const buildProjection = async ({ runId, now, ingested, captured }) => {
  const missing = ingested.filter((row) => !captured.has(row.issueKey)).map((row) => row.issueKey)
  if (missing.length) throw new Error(`overlay missing live bundles: ${missing.join(',')}`)
  const rows = ingested.map((row) => hourRow(row, captured.get(row.issueKey), now))
  const ranked = applyOperationalOwnership({
    schemaVersion: 'customer-defect-triage/hour-projection/v1',
    runId,
    generatedAt: now,
    jiraBaseUrl: 'https://strategyagile.atlassian.net',
    health: { status: 'ok', freshness: now, revision: runId },
    revision: runId,
    operators: operatorDoc,
    roster: [],
    summaryArchive: writeTodaySummary(await priorArchive(), now, {
      view: 'End-of-day summary',
      freshness: now,
    }),
    rows,
  }, { roster: loadLiveEligibleRoster(liveRosterDoc) })
  return attachNoProgressEvidence(attachLiveSourceProjects(ranked))
}

const shanghaiMinute = (iso) => new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Shanghai', minute: '2-digit',
}).format(new Date(iso)).padStart(2, '0')

const unusedRunId = async (now) => {
  const hourId = hourlyRunId(now)
  try {
    const existing = JSON.parse(await readFile(join(OUTPUT_DIR, 'runs', hourId, 'state.json'), 'utf8'))
    if (existing.status === 'complete') return `${hourId}-${shanghaiMinute(now)}`
  } catch { /* first run this hour */ }
  return hourId
}

const main = async () => {
  const now = new Date().toISOString()
  const runId = await unusedRunId(now)
  const captured = new Map()
  const ingestReceipt = { ingestCompleted: false }
  const ingest = createDefaultIngest({
    fetchCompleteIssues: captureFetch(fetchLiveCandidateUnion, captured, ingestReceipt),
    jiraConfig: getJiraConfig(),
    rosterPolicy: approveLiveEligibleRoster(liveRosterDoc),
  })
  const runtime = bindCompletenessRuntime({
    ingestJira: ingest,
    now: () => now,
    currentCommit,
  })
  const input = {
    outputDir: OUTPUT_DIR,
    runId,
    ownerId: 'run-once',
    pid: process.pid,
    now,
    versionBundle: createVersionBundle({
      codeRevision: currentCommit(),
      reducerVersion: 'proposal-reducer-v1',
      contractVersion: 'proposal-contract-v1',
      requestedProvider: 'codex',
      requestedModel: 'gpt-5.6-terra',
      requestedReasoning: 'medium',
    }),
    projects: [...LIVE_SOURCE_PROJECTS],
    proposalNeeded: false,
  }
  process.stdout.write(`refresh start ${runId} ${now}\n`)
  const result = await runOnce(input, runtime)
  const state = JSON.parse(await readFile(join(OUTPUT_DIR, 'runs', runId, 'state.json'), 'utf8'))
  const ingested = state.ingestedIssues ?? []
  const hoursRoot = join(OUTPUT_DIR, 'runtime/hours')
  const previousProjection = await readPreviousHourProjection(hoursRoot)
  const resolved = await resolveHourProjection({
    hoursRoot,
    captured,
    ingested,
    ingestCompleted: ingestReceipt.ingestCompleted,
    buildProjection: () => buildProjection({ runId, now, ingested, captured }),
  })
  const projection = resolved.projection
  const projectionPath = resolved.reused
    ? resolved.projectionPath
    : await persistResolvedHour({
      hoursRoot,
      runId,
      resolved,
      ranking: rankingSummary(projection),
      rebuild: rebuildSummary({ runId, now, ingested, projection }),
    })
  await notifyAttentionHour({
    previousProjection,
    nextProjection: projection,
    now,
    mentionDirectory: mentionDoc,
    mentionApproval: await loadMentionApproval(
      join(OUTPUT_DIR, 'runtime/approvals/teams-mention-directory.json'),
    ),
    env: mergeConfig(process.env, loadDotenv()),
  })
  process.stdout.write(`${JSON.stringify(refreshResultPayload({
    result, runId, state, captured, ingested, projection, projectionPath,
  }), null, 2)}\n`)
}

if (isMainModule(import.meta.url)) {
  await main()
}
