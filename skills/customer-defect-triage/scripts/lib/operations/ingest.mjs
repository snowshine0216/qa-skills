import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { getJiraConfig } from '../../../../../lib/env.mjs'
import commentAuthorPolicy from '../../../config/comment-author-policy.json' with { type: 'json' }
import sourceDefaults from '../../../config/jira-source.json' with { type: 'json' }
import { fetchCompleteIssues, fetchStaleIssues } from '../jira-source.mjs'
import { isNoProgress14Days } from '../lifecycle/identity.mjs'
import { buildIngestSummarySnapshot } from '../view/summary.mjs'
import { buildCommentRows } from '../owner/commentRows.mjs'
import { deriveProcessedBy } from '../owner/processedBy.mjs'
import { decideProposal } from '../proposal/decision.mjs'
import { processorsOf } from '../proposal/generations.mjs'
import { CUSTOMER_DEFECT_TRIAGE_OUTPUT_ROOT } from '../runtime/canonicalRoot.mjs'
import { sha256 } from '../sha256.mjs'
import { evaluateSourceMembership } from '../source-policy.mjs'
import { normalizeSourceRecordV2 } from '../source-record.mjs'
import { EXACT_SOURCE_PROJECTS, requireAllowedSourceScope } from '../source-scope.mjs'
import { writeSourceRecord } from '../source-store.mjs'
import { rosterPolicyFrom } from '../stage4/roster.mjs'

export const DEFAULT_ROSTER_APPROVAL_PATH = join(
  CUSTOMER_DEFECT_TRIAGE_OUTPUT_ROOT, 'gates', 'stage-4', 'approvals', 'final-eligible-roster.json',
)

const IDENTITY = Object.freeze({
  requestedProvider: 'codex', observedProvider: 'codex',
  requestedModel: 'gpt-5.6-terra', observedModel: 'gpt-5.6-terra',
  requestedReasoning: 'medium', observedReasoning: 'medium',
})

const parseableSince = (watermark, fallback) =>
  typeof watermark === 'string' && Number.isFinite(Date.parse(watermark)) ? watermark : fallback

const fingerprintFor = (issueKey, sourceRevision) => sha256(`${issueKey}:${sourceRevision}`)

const membershipPolicyFrom = (sourceConfig) => ({
  issueType: sourceConfig.issueType,
  projects: sourceConfig.projects,
  affectedCustomersField: sourceConfig.requiredFields.affectedCustomers.fieldId,
  executiveEscalationField: sourceConfig.requiredFields.executiveEscalation?.fieldId,
  releaseField: sourceConfig.requiredFields.release.fieldId,
})

const processedByOf = ({ record, rosterPolicy, now, derive, buildRows }) => {
  if (!rosterPolicy?.approved) return []
  const rows = (buildRows ?? buildCommentRows)({
    issueKey: record.issueKey,
    sourceRevision: record.sourceRevision,
    sourcePolicyVersion: record.sourcePolicyVersion,
    redactionProfileVersion: record.redactionProfileVersion,
    comments: record.comments,
    lifecycleGeneration: 1,
  }, { candidateCommit: 'unbound', candidateTree: 'unbound', asOfCutoff: now, observedAt: now }, commentAuthorPolicy)
  return (derive ?? deriveProcessedBy)({
    evidence: rows,
    rosterPolicy,
    issueContext: {
      issueKey: record.issueKey,
      project: record.fields.project?.key,
      lifecycleGeneration: 1,
      sourceRevision: record.sourceRevision,
      evidenceComplete: true,
    },
    asOf: now,
  }).processedBy
}

export const decideIngestEligibility = ({ membership, processedBy }) => {
  const alreadyProcessed = processorsOf({ processedBy }).length > 0
  const eligible = membership.unscheduled === true && membership.escalated !== true && alreadyProcessed !== true
  return {
    alreadyProcessed,
    eligible,
    decision: decideProposal({
      policy: { ...IDENTITY, escalated: membership.escalated, alreadyProcessed, unscheduled: membership.unscheduled },
    }),
  }
}

const latestWatermark = (revisions, now) => {
  const valid = revisions.filter((value) => Number.isFinite(Date.parse(value)))
  return valid.length === 0 ? now : valid.reduce((latest, revision) =>
    Date.parse(revision) >= Date.parse(latest) ? revision : latest)
}

const sourceWriteOf = (rows, now) => rows.some((row) => row.path == null)
  ? { durable: false }
  : { durable: true, cursor: { watermark: latestWatermark(rows.map((row) => row.sourceRevision), now) } }

const persistOne = async (sourceDir, bundle, sourceConfig, writeRecord) => {
  const record = normalizeSourceRecordV2({
    ...bundle, catalog: sourceConfig.requiredFields, policy: sourceConfig,
  })
  return { record, write: await writeRecord(sourceDir, record) }
}

const decideOne = ({ bundle, record, write, sourceConfig, rosterPolicy, now, derive, buildRows }) => {
  const membership = evaluateSourceMembership({
    issue: bundle.issue, comments: bundle.comments, policy: membershipPolicyFrom(sourceConfig),
  })
  const processedBy = processedByOf({ record, rosterPolicy, now, derive, buildRows })
  const verdict = decideIngestEligibility({ membership, processedBy })
  return {
    issueKey: record.issueKey,
    sourceRevision: record.sourceRevision,
    fingerprint: fingerprintFor(record.issueKey, record.sourceRevision),
    path: write.path ?? null,
    membership,
    processedBy,
    ...verdict,
  }
}

const decisionRow = (row) => ({
  issueKey: row.issueKey,
  issueFingerprint: row.fingerprint,
  disposition: row.decision.disposition,
})

const issueKeyOf = (bundle) => bundle?.issue?.key ?? null

const unionIssuesByKey = (openIssues, staleIssues) => {
  const merged = new Map()
  for (const bundle of [...(openIssues ?? []), ...(staleIssues ?? [])]) {
    const key = issueKeyOf(bundle)
    if (key && !merged.has(key)) merged.set(key, bundle)
  }
  return [...merged.values()]
}

const tagIngestRow = (row, { sourceRevision, staleKeys, now }) => ({
  ...row,
  noProgress14Days: isNoProgress14Days({ lastMeaningfulProgressAt: sourceRevision, now }),
  stale14d: staleKeys.has(row.issueKey),
})

export async function ingestJira({
  state, input = {}, fetchCompleteIssues: fetchIssues, fetchStaleIssues: fetchStale,
  writeSourceRecord: writeRecord = writeSourceRecord,
  sourceConfig, jiraConfig = {}, rosterPolicy, deriveProcessedBy: derive, buildCommentRows: buildRows,
  now, outputDir,
} = {}) {
  const projects = requireAllowedSourceScope(input.projects ?? sourceConfig?.projects)
  const activeConfig = { ...sourceConfig, projects }
  const at = now ?? input.now ?? new Date().toISOString()
  const fetched = await fetchIssues(jiraConfig, activeConfig, {
    since: parseableSince(state?.sourceCursor?.watermark, at),
  })
  const staleFetched = typeof fetchStale === 'function'
    ? await fetchStale(jiraConfig, activeConfig, { days: 14 })
    : { issues: [] }
  const staleKeys = new Set((staleFetched.issues ?? []).map(issueKeyOf).filter(Boolean))
  const sourceDir = join(outputDir ?? state.outputDir, 'runtime', 'source')
  const rows = await Promise.all(unionIssuesByKey(fetched.issues, staleFetched.issues).map(async (bundle) => {
    const persisted = await persistOne(sourceDir, bundle, activeConfig, writeRecord)
    return tagIngestRow(
      decideOne({ bundle, ...persisted, sourceConfig: activeConfig, rosterPolicy, now: at, derive, buildRows }),
      { sourceRevision: persisted.record.sourceRevision ?? bundle.issue?.fields?.updated, staleKeys, now: at },
    )
  }))
  return {
    sourceWrite: sourceWriteOf(rows, at),
    issues: rows,
    eligibleFingerprints: rows.filter((row) => row.eligible).map((row) => row.fingerprint),
    decisions: rows.filter((row) => !row.eligible).map(decisionRow),
    summarySnapshot: buildIngestSummarySnapshot({ issues: rows, now: at }),
  }
}

const loadRosterPolicy = async (runtime) => {
  if (runtime.rosterPolicy) return runtime.rosterPolicy
  try {
    const path = runtime.rosterApprovalPath ?? DEFAULT_ROSTER_APPROVAL_PATH
    return rosterPolicyFrom(JSON.parse(await readFile(path, 'utf8')))
  } catch {
    return undefined
  }
}

const defaultProjectsOf = (projects) =>
  projects === undefined ? EXACT_SOURCE_PROJECTS : requireAllowedSourceScope(projects)

export const createDefaultIngest = (runtime = {}) => async ({ state, input }) => {
  const projects = [...defaultProjectsOf(input.projects)]
  return ingestJira({
    state,
    input: { ...input, projects },
    fetchCompleteIssues: runtime.fetchCompleteIssues ?? fetchCompleteIssues,
    fetchStaleIssues: runtime.fetchStaleIssues ?? (runtime.fetchCompleteIssues ? undefined : fetchStaleIssues),
    writeSourceRecord: runtime.writeSourceRecord ?? writeSourceRecord,
    sourceConfig: runtime.sourceConfig ?? { ...sourceDefaults, projects },
    jiraConfig: runtime.jiraConfig ?? (runtime.fetchCompleteIssues ? {} : getJiraConfig()),
    rosterPolicy: await loadRosterPolicy(runtime),
    deriveProcessedBy: runtime.deriveProcessedBy,
    now: input.now ?? runtime.now?.(),
    outputDir: state.outputDir,
  })
}
