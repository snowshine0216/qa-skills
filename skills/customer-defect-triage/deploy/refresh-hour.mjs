import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { getJiraConfig } from '/Users/xuyin/Documents/Repository/qa-skills/lib/env.mjs'
import { bindCompletenessRuntime } from '/Users/xuyin/Documents/Repository/qa-skills/skills/customer-defect-triage/scripts/lib/completeness/from-state.mjs'
import { fetchCompleteIssues, fetchStaleIssues } from '/Users/xuyin/Documents/Repository/qa-skills/skills/customer-defect-triage/scripts/lib/jira-source.mjs'
import { createDefaultIngest } from '/Users/xuyin/Documents/Repository/qa-skills/skills/customer-defect-triage/scripts/lib/operations/ingest.mjs'
import { runOnce } from '/Users/xuyin/Documents/Repository/qa-skills/skills/customer-defect-triage/scripts/lib/operations/run-once.mjs'
import { hourlyRunId } from '/Users/xuyin/Documents/Repository/qa-skills/skills/customer-defect-triage/scripts/lib/operations/schedule.mjs'
import { loadLiveEligibleRoster } from '/Users/xuyin/Documents/Repository/qa-skills/skills/customer-defect-triage/scripts/lib/owner/liveRoster.mjs'
import { applyOwnershipToProjection } from '/Users/xuyin/Documents/Repository/qa-skills/skills/customer-defect-triage/scripts/lib/proposal/apply-ownership.mjs'
import { EXACT_SOURCE_PROJECTS } from '/Users/xuyin/Documents/Repository/qa-skills/skills/customer-defect-triage/scripts/lib/source-scope.mjs'
import { createVersionBundle } from '/Users/xuyin/Documents/Repository/qa-skills/skills/customer-defect-triage/scripts/lib/version-bundle.mjs'
import { needsAttention } from '/Users/xuyin/Documents/Repository/qa-skills/skills/customer-defect-triage/scripts/lib/view/attention.mjs'
import { mentionDisplayNames, affectedCustomersText, latestStatusText } from '/Users/xuyin/Documents/Repository/qa-skills/skills/customer-defect-triage/scripts/lib/view/presentation.mjs'
import { writeTodaySummary } from '/Users/xuyin/Documents/Repository/qa-skills/skills/customer-defect-triage/scripts/lib/view/summaryArchive.mjs'
import { adfToText } from '/Users/xuyin/Documents/Repository/qa-skills/lib/jira/adf.mjs'
import liveRosterDoc from '/Users/xuyin/Documents/Repository/qa-skills/skills/customer-defect-triage/config/live-eligible-roster.json' with { type: 'json' }
import operatorDoc from '/Users/xuyin/Documents/Repository/qa-skills/skills/customer-defect-triage/config/operator-directory.json' with { type: 'json' }

const OUTPUT_DIR = '/Users/xuyin/Documents/Repository/qa-skills/output/customer-defect-triage'
const PRIOR_PROJECTION = join(OUTPUT_DIR, 'runtime/hours/run-2026-08-15T15/projection.json')
const WORKTREE = '/Users/xuyin/Documents/Repository/qa-skills'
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
    inTriage: ingested.membership?.inTriage === true,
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
    lastMeaningfulProgressAt: ingested.sourceRevision ?? fields.updated ?? null,
    now,
    command: null,
    receipts: [],
    sourceRevision: ingested.sourceRevision ?? fields.updated ?? null,
    eligible: ingested.eligible === true,
    alreadyProcessed: ingested.alreadyProcessed === true,
    noProgress14Days: ingested.noProgress14Days === true,
    stale14d: ingested.stale14d === true,
    issueFingerprint: ingested.fingerprint,
    needsAttention: needsAttention({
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

const priorArchive = async () => {
  try {
    const prior = JSON.parse(await readFile(PRIOR_PROJECTION, 'utf8'))
    return prior.summaryArchive ?? {}
  } catch {
    return {}
  }
}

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
  return ranked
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
    projects: [...EXACT_SOURCE_PROJECTS],
    proposalNeeded: false,
  }
  process.stdout.write(`refresh start ${runId} ${now}\n`)
  const result = await runOnce(input, runtime)
  const state = JSON.parse(await readFile(join(OUTPUT_DIR, 'runs', runId, 'state.json'), 'utf8'))
  const ingested = state.ingestedIssues ?? []
  const projection = await buildProjection({ runId, now, ingested, captured })
  const hourDir = join(OUTPUT_DIR, 'runtime/hours', runId)
  await mkdir(hourDir, { recursive: true })
  const projectionPath = join(hourDir, 'projection.json')
  await writeFile(projectionPath, `${JSON.stringify(projection)}\n`)
  await writeFile(join(hourDir, 'ranking-summary.json'), `${JSON.stringify(rankingSummary(projection), null, 2)}\n`)
  await writeFile(join(hourDir, 'rebuild-summary.json'), `${JSON.stringify(rebuildSummary({
    runId, now, ingested, projection,
  }), null, 2)}\n`)
  process.stdout.write(JSON.stringify({
    status: result.status,
    runId,
    runReportPath: result.runReportPath ?? null,
    completeness: state.completeness ?? null,
    captured: captured.size,
    ingested: ingested.length,
    rows: projection.rows.length,
    live: projection.rows.filter((row) => row.stale14d !== true || row.escalated === true).length,
    stale14d: projection.rows.filter((row) => row.stale14d === true).length,
    attention: projection.rows.filter((row) => row.needsAttention === true).length,
    projectionPath,
  }, null, 2))
  process.stdout.write('\n')
}

await main()
