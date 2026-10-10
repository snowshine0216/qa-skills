import { join } from 'node:path'
import { loadLiveEligibleRoster } from '../owner/liveRoster.mjs'
import { hourRow } from './hourRow.mjs'
import { applyOperationalOwnership } from '../source/operationalProjection.mjs'
import { LIVE_SOURCE_PROJECTS } from '../source-scope.mjs'
import { attachNoProgressEvidence } from '../lifecycle/noProgressEvidence.mjs'
import { writeTodaySummary } from '../view/summaryArchive.mjs'
import { readLatestSummaryArchive } from './hourProjection.mjs'
import liveRosterDoc from '../../../config/live-eligible-roster.json' with { type: 'json' }
import operatorDoc from '../../../config/operator-directory.json' with { type: 'json' }

export const attachLiveSourceProjects = (projection) => ({
  ...projection,
  sourceProjects: [...LIVE_SOURCE_PROJECTS],
})

const priorArchive = (outputDir) => readLatestSummaryArchive(join(outputDir, 'runtime/hours'))

export const buildProjection = async ({ runId, now, ingested, captured, outputDir }) => {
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
    summaryArchive: writeTodaySummary(await priorArchive(outputDir), now, {
      view: 'End-of-day summary',
      freshness: now,
    }),
    rows,
  }, { roster: loadLiveEligibleRoster(liveRosterDoc) })
  return attachNoProgressEvidence(attachLiveSourceProjects(ranked))
}
