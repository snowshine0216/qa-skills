import { readFile } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { getJiraConfig, loadDotenv, mergeConfig } from '../../../lib/env.mjs'
import { isMainModule } from '../../../lib/isMainModule.mjs'
import { bindCompletenessRuntime } from '../scripts/lib/completeness/from-state.mjs'
import { fetchCompleteIssues, fetchStaleIssues } from '../scripts/lib/jira-source.mjs'
import { createDefaultIngest } from '../scripts/lib/operations/ingest.mjs'
import { runOnce } from '../scripts/lib/operations/run-once.mjs'
import { hourlyRunId } from '../scripts/lib/operations/schedule.mjs'
import { approveLiveEligibleRoster, loadLiveEligibleRoster } from '../scripts/lib/owner/liveRoster.mjs'
import { applyOwnershipToProjection } from '../scripts/lib/proposal/apply-ownership.mjs'
import { LIVE_SOURCE_PROJECTS } from '../scripts/lib/source-scope.mjs'
import { createVersionBundle } from '../scripts/lib/version-bundle.mjs'
import { needsAttention } from '../scripts/lib/view/attention.mjs'
import { mentionDisplayNames, affectedCustomersText, latestStatusText } from '../scripts/lib/view/presentation.mjs'
import { writeTodaySummary } from '../scripts/lib/view/summaryArchive.mjs'
import {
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
import { adfToText } from '../../../lib/jira/adf.mjs'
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

const FIELD = {
  affectedCustomers: 'customfield_10355',
  latestStatus: 'customfield_10050',
}

const currentCommit = () => {
  const result = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: WORKTREE, encoding: 'utf8' })
  const commit = result.stdout.trim()
  if (result.status !== 0 || !/^[0-9a-f]{40}$/i.test(commit)) {
    throw new Error(`git rev-parse failed: ${result.stderr || result.status}`)
  }
  return commit
}

const captureFetch = (fn, captured) => async (...args) => {
  const out = await fn(...args)
  for (const bundle of out.issues ?? []) {
    const key = bundle.issue?.key
    if (key) captured.set(key, bundle)
  }
  return out
}

const slimAuthor = (user) => user ? {
  accountId: user.accountId ?? null,
  displayName: user.displayName ?? null,
  accountType: user.accountType ?? null,
} : null

const excerptOf = (body) => {
  const text = adfToText(body).replace(/\s+/g, ' ').trim()
  if (!text) return null
  return text.length > 240 ? `${text.slice(0, 240)}` : text
}

const latestCommentOf = (comments = []) => {
  const ordered = [...comments].filter((row) => row?.created).toSorted(
    (left, right) => Date.parse(left.created) - Date.parse(right.created),
  )
  const last = ordered.at(-1)
  if (!last) return null
  return {
    excerpt: excerptOf(last.body),
    authorDisplayName: last.author?.displayName ?? null,
    taggedDisplayNames: mentionDisplayNames(last.body),
    at: last.created ?? last.updated ?? null,
  }
}

const identityNamesOf = ({ issue, comments = [], changelog = [] }) => {
  const names = {}
  const remember = (user) => {
    if (user?.accountId && user.displayName) names[user.accountId] = user.displayName
  }
  remember(issue.fields?.assignee)
  remember(issue.fields?.reporter)
  for (const comment of comments) remember(comment.author)
  for (const history of changelog) remember(history.author)
  return names
}

const hourRow = (ingested, bundle, now) => {
  const issue = bundle.issue
  const fields = issue.fields ?? {}
  const comments = (bundle.comments ?? []).map((comment) => ({ author: slimAuthor(comment.author) }))
  const latestComment = latestCommentOf(bundle.comments ?? [])
  const assignee = fields.assignee
  return {
    issueKey: ingested.issueKey,
    originIssueKey: ingested.issueKey,
    currentIssueKey: ingested.issueKey,
    movedOutOfScope: false,
    project: {
      key: fields.project?.key ?? null,
      name: fields.project?.name ?? null,
    },
    projectName: fields.project?.name ?? null,
    company: null,
    summary: fields.summary ?? null,
    inTriage: ingested.eligible === true || ingested.membership?.escalated === true,
    escalated: ingested.membership?.escalated === true,
    unscheduled: ingested.membership?.unscheduled === true,
    supportOnly: ingested.membership?.supportOnly === true,
    membershipReason: ingested.membership?.reason ?? null,
    disposition: ingested.decision?.disposition ?? null,
    proposedQePOC: ingested.decision?.proposedQePOC ?? null,
    proposalConfidence: ingested.decision?.proposalConfidence ?? null,
    abstentionReason: ingested.decision?.abstentionReason ?? null,
    priority: fields.priority ?? null,
    status: fields.status ?? null,
    currentAssignee: assignee?.accountId
      ? { accountId: assignee.accountId, displayName: assignee.displayName ?? null }
      : null,
    assignmentCommand: null,
    processedBy: ingested.processedBy ?? [],
    processingEvidenceStatus: 'complete',
    identityNames: identityNamesOf(bundle),
    affectedCustomers: affectedCustomersText(fields[FIELD.affectedCustomers]),
    latestStatus: latestStatusText(fields[FIELD.latestStatus]),
    latestComment,
    comments,
    createdAt: fields.created ?? null,
    updatedAt: fields.updated ?? null,
    lastMeaningfulProgressAt: ingested.lastMeaningfulProgressAt ?? ingested.sourceRevision ?? fields.updated ?? null,
    labels: fields.labels ?? [],
    unscheduledOverlayExcluded: ingested.membership?.unscheduledOverlayExcluded === true,
    now,
    command: null,
    receipts: [],
    sourceRevision: ingested.sourceRevision ?? fields.updated ?? null,
    eligible: ingested.eligible === true,
    alreadyProcessed: ingested.alreadyProcessed === true,
    noProgress14Days: ingested.noProgress14Days === true,
    stale14d: ingested.stale14d === true,
    issueFingerprint: ingested.fingerprint,
    needsAttention: ingested.membership?.unscheduledOverlayExcluded === true
      ? false
      : needsAttention({
        escalated: ingested.membership?.escalated === true,
        processedBy: ingested.processedBy ?? [],
        comments,
        latestComment,
      }),
  }
}

const rankingSummary = (projection) => {
  const ranked = projection.rows.filter((row) => row.ranking)
  return {
    runId: projection.runId,
    ranker: 'meeting-note-ownership',
    ranked: ranked.length,
    roster: projection.roster.map((row) => row.displayName),
    tops: ranked.map((row) => ({
      issueKey: row.issueKey,
      qe: row.proposedQePOC?.displayName ?? null,
      score: row.proposalConfidence,
      reason: row.abstentionReason ?? row.fallbackReason ?? null,
      assignee: row.currentAssignee?.displayName ?? null,
      inTriage: row.inTriage === true,
    })),
  }
}

const rebuildSummary = ({ runId, now, ingested, projection }) => ({
  runId,
  now,
  fetched: ingested.length,
  liveOpen: ingested.filter((row) => row.stale14d !== true || row.membership?.escalated === true).length,
  stale14d: ingested.filter((row) => row.stale14d === true).length,
  noProgress14Days: ingested.filter((row) => row.noProgress14Days === true).length,
  eligible: ingested.filter((row) => row.eligible === true).length,
  escalated: ingested.filter((row) => row.membership?.escalated === true).length,
  alreadyProcessed: ingested.filter((row) => row.alreadyProcessed === true).length,
  inTriage: ingested.filter((row) => row.membership?.inTriage === true).length,
  needsAttention: projection.rows.filter((row) => row.needsAttention === true).map((row) => row.issueKey),
  dispositions: Object.fromEntries(
    Object.entries(ingested.reduce((counts, row) => {
      const key = row.decision?.disposition ?? 'unknown'
      counts[key] = (counts[key] ?? 0) + 1
      return counts
    }, {})).toSorted(([left], [right]) => left.localeCompare(right)),
  ),
})

const priorArchive = () => readLatestSummaryArchive(join(OUTPUT_DIR, 'runtime/hours'))

const buildProjection = async ({ runId, now, ingested, captured }) => {
  const missing = ingested.filter((row) => !captured.has(row.issueKey)).map((row) => row.issueKey)
  if (missing.length) throw new Error(`overlay missing live bundles: ${missing.join(',')}`)
  const rows = ingested.map((row) => hourRow(row, captured.get(row.issueKey), now))
  const ranked = applyOwnershipToProjection({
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
  return attachLiveSourceProjects(ranked)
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
  const ingest = createDefaultIngest({
    fetchCompleteIssues: captureFetch(fetchCompleteIssues, captured),
    fetchStaleIssues: captureFetch(fetchStaleIssues, captured),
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
