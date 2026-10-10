import { notifyScopeHour } from '../scopeNotices/hour.mjs'
import { join } from 'node:path'
import { getJiraConfig } from '../../../../../lib/env.mjs'
import { approveLiveEligibleRoster } from '../owner/liveRoster.mjs'
import { rankingSummary, rebuildSummary } from './hourSummaries.mjs'
import { LIVE_SOURCE_PROJECTS } from '../source-scope.mjs'
import { attachNoProgressEvidence } from '../lifecycle/noProgressEvidence.mjs'
import { persistResolvedHour, resolveHourProjection } from './hourProjection.mjs'
import { loadMentionApproval, notifyAttentionHour, readPreviousHourProjection } from '../notification/attention-hour.mjs'
import { ingestBi } from '../biIntake/intake.mjs'
import { buildProjection } from './buildHour.mjs'
import { legacyHour } from './legacyHour.mjs'
import liveRosterDoc from '../../../config/live-eligible-roster.json' with { type: 'json' }
import mentionDoc from '../../../config/teams-mention-directory.json' with { type: 'json' }

async function joinedProjection({ legacy, bi, outputDir, runId, now }) {
  const projection = await buildProjection({ ...legacy, outputDir, runId, now })
  return attachNoProgressEvidence({ ...projection,
    sourceProjects: [...LIVE_SOURCE_PROJECTS, 'BI'],
    biSnapshot: { schemaVersion: bi.schemaVersion, runId: bi.runId, cursor: bi.cursor },
    rows: [...projection.rows, ...bi.records.map((record) => record.row)],
  })
}

export async function runHourRefresh({ outputDir, now, runId, currentCommit,
  jiraConfig = getJiraConfig(), jiraReads = {}, biIO, clients = {},
  mentionDirectory = mentionDoc, mentionApproval, env = process.env } = {}) {
  const hoursRoot = join(outputDir, 'runtime/hours')
  const previousProjection = await readPreviousHourProjection(hoursRoot)
  const legacy = await legacyHour({ outputDir, runId, now, currentCommit, jiraConfig, jiraReads })
  const bi = legacy.ingestCompleted ? await ingestBi({
    outputDir, runId, now, jiraConfig, jiraReads, biIO,
    rosterPolicy: approveLiveEligibleRoster(liveRosterDoc),
  }) : null
  const resolved = await resolveHourProjection({ hoursRoot, ...legacy,
    buildProjection: () => joinedProjection({ legacy, bi, outputDir, runId, now }),
  })
  const projectionPath = await persistResolvedHour({ hoursRoot, runId, resolved,
    ranking: rankingSummary(resolved.projection),
    rebuild: rebuildSummary({ runId, now, ingested: legacy.ingested, projection: resolved.projection }),
  })
  const projection = resolved.projection
  const notification = resolved.reused ? { receipts: [], skipped: 'reused_projection' }
    : await notifyAttentionHour({ previousProjection, nextProjection: projection, now,
      mentionDirectory, clients, env,
      mentionApproval: mentionApproval ?? await loadMentionApproval(
        join(outputDir, 'runtime/approvals/teams-mention-directory.json')),
    })
  const scopeNotification = resolved.reused ? { receipts: [], skipped: 'reused_projection' }
    : await notifyScopeHour({ hoursRoot, previousProjection, nextProjection: projection, now, clients, env })
  return { result: legacy.result, state: legacy.state, projection, projectionPath,
    notification: { ...notification, receipts: [...notification.receipts, ...scopeNotification.receipts],
      scope: scopeNotification }, bi, reused: resolved.reused }
}
