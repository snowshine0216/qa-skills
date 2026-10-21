import { atomicJson } from '../biIntake/store.mjs'
import { join } from 'node:path'
import { getJiraConfig } from '../../../../../lib/env.mjs'
import { resolveJiraAccountZone } from '../jiraSource/accountZone.mjs'
import { approveLiveEligibleRoster } from '../owner/liveRoster.mjs'
import { rankingSummary, rebuildSummary } from './hourSummaries.mjs'
import { LIVE_SOURCE_PROJECTS } from '../source-scope.mjs'
import { attachNoProgressEvidence } from '../lifecycle/noProgressEvidence.mjs'
import { persistResolvedHour, resolveHourProjection } from './hourProjection.mjs'
import { loadMentionApproval, prepareAttentionHour, deliverAttentionHour,
  readPreviousHourProjection } from '../notification/attention-hour.mjs'
import { processNoProgressReminder } from '../notification/reminder/service.mjs'
import { prepareScopeHour, deliverScopeHour } from '../scopeNotices/hour.mjs'
import { ingestBi } from '../biIntake/intake.mjs'
import { buildProjection } from './buildHour.mjs'
import { legacyHour } from './legacyHour.mjs'
import { fallbackHour } from './fallbackHour.mjs'
import { withHourPublication } from './publication.mjs'
import { partialFailure, partialHealth, recordIssueHealth } from './issueHealth.mjs'
import liveRosterDoc from '../../../config/live-eligible-roster.json' with { type: 'json' }
import mentionDoc from '../../../config/teams-mention-directory.json' with { type: 'json' }
import notificationPolicy from '../../../config/notification.json' with { type: 'json' }

async function joinedProjection({ legacy, bi, outputDir, runId, now }) {
  const projection = await buildProjection({ ...legacy, outputDir, runId, now })
  return attachNoProgressEvidence({ ...projection, health: partialHealth(projection.health, bi?.issueFailures, bi?.records),
    sourceProjects: [...LIVE_SOURCE_PROJECTS, 'BI'],
    biSnapshot: { schemaVersion: bi.schemaVersion, runId: bi.runId, cursor: bi.cursor },
    rows: [...projection.rows, ...bi.records.map((record) => record.row)],
  })
}

async function prepareHour(options, publicationId) {
  const { outputDir, runId, now, currentCommit, jiraConfig, jiraReads, biIO, hourIO } = options
  const includeEscalatedAndStories = options.includeEscalatedAndStories
    ?? notificationPolicy.includeEscalatedAndStories === true
  const hoursRoot = join(outputDir, 'runtime/hours')
  const previousProjection = await readPreviousHourProjection(hoursRoot)
  const legacy = await legacyHour({
    outputDir, runId, now, currentCommit, jiraConfig, jiraReads, includeEscalatedAndStories,
  })
  const bi = legacy.ingestCompleted ? await ingestBi({
    outputDir, runId, now, jiraConfig, jiraReads, biIO,
    rosterPolicy: approveLiveEligibleRoster(liveRosterDoc),
  }) : null
  const resolved = await resolveHourProjection({ hoursRoot, ...legacy,
    buildProjection: async () => ({ ...await joinedProjection({ legacy, bi, outputDir, runId, now }), publicationId }),
  })
  const noticeInput = {
    ...options, hoursRoot, previousProjection, nextProjection: resolved.projection,
    includeEscalatedAndStories,
  }
  const attention = await prepareAttentionHour(noticeInput)
  const scope = await prepareScopeHour(noticeInput)
  const projectionPath = await persistResolvedHour({ hoursRoot, runId, resolved, io: hourIO,
    ranking: rankingSummary(resolved.projection),
    rebuild: rebuildSummary({ runId, now, ingested: legacy.ingested, projection: resolved.projection }),
  })
  if (resolved.reused) await atomicJson(projectionPath,
    { ...resolved.projection, publicationId }, hourIO)
  return { legacy, bi, resolved, projectionPath, attention, scope }
}

async function finishHour(options, prepared) {
  const { outputDir, mentionApproval } = options
  const { legacy, bi, resolved, projectionPath, attention, scope } = prepared
  const notification = await deliverAttentionHour({ ...options, prepared: attention,
    nextProjection: resolved.projection,
    mentionApproval: mentionApproval ?? await loadMentionApproval(
      join(outputDir, 'runtime/approvals/teams-mention-directory.json')),
  })
  const scopeNotification = await deliverScopeHour({ ...options, prepared: scope })
  const reminder = await processNoProgressReminder({ ...options,
    projection: resolved.projection, reused: resolved.reused })
  const { healthAlert } = await recordIssueHealth({ outputDir, issueFailures: bi?.issueFailures ?? [], now: options.now, clients: options.clients, env: options.env })
  const result = bi?.issueFailures?.length ? { ...legacy.result, status: 'partial' } : legacy.result
  return { result, state: legacy.state, projection: resolved.projection, projectionPath,
    notification: { ...notification, receipts: [...notification.receipts, ...scopeNotification.receipts],
      scope: scopeNotification, reminder, healthAlert }, bi, reused: resolved.reused,
    ...partialFailure(bi?.issueFailures) }
}

export { resolveJiraAccountZone }

async function publishZonedHour(options, publicationId) {
  const zonedConfig = await resolveJiraAccountZone({
    jiraConfig: options.jiraConfig, request: options.jiraReads.request,
  })
  const zoned = { ...options, jiraConfig: zonedConfig }
  const prepared = await prepareHour(zoned, publicationId)
  return finishHour(zoned, prepared)
}

export async function runHourRefresh({ jiraConfig = getJiraConfig(), jiraReads = {},
  clients = {}, mentionDirectory = mentionDoc, env = process.env, ...input } = {}) {
  const options = { ...input, jiraConfig, jiraReads, clients, mentionDirectory, env }
  return withHourPublication(options, (publicationId) => publishZonedHour(options, publicationId),
    (error) => fallbackHour({ ...options, error }))
}
