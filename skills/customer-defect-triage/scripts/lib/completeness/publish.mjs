import { deepFreeze } from '../observation/schema.mjs'
import { validateCompleteness } from './validate.mjs'

const SCHEMA = 'customer-defect-triage/pre-publication-report/v1'

export const quarantineFindings = (findings = []) => findings.map((row) => ({
  category: row.category ?? row.type, path: row.path,
}))

export const buildPrePublicationReport = (input = {}) => deepFreeze({
  schemaVersion: SCHEMA,
  runId: input.runId ?? input.phaseManifest?.runId ?? null,
  highWaterMarks: Object.fromEntries(
    (input.journals ?? []).map((row) => [row.id, row.highWaterMark]),
  ),
  writtenAt: input.now ?? input.prePublicationReport?.writtenAt ?? null,
})

const freezeReport = (input) => (input.prePublicationReport
  ? deepFreeze({ ...input.prePublicationReport })
  : buildPrePublicationReport(input))

const blockedOutcome = ({ report, verdict, lastKnownGood, quarantine }) => deepFreeze({
  published: false,
  publishedProjection: undefined,
  lastKnownGood,
  replacedLastKnownGood: false,
  notified: false,
  releasedOutboxItems: [],
  headlineIncluded: false,
  completeness: verdict.status,
  quarantine,
  prePublicationReport: report,
  health: verdict.status === 'not_yet_evaluated' ? 'ok' : 'degraded',
})

const releasedOutcome = ({ report, candidate, due }) => deepFreeze({
  published: true,
  publishedProjection: candidate,
  lastKnownGood: candidate,
  replacedLastKnownGood: true,
  notified: true,
  releasedOutboxItems: due,
  headlineIncluded: true,
  completeness: 'green',
  quarantine: [],
  prePublicationReport: report,
  health: 'ok',
})

const hasCandidate = (candidate) => Boolean(candidate) && typeof candidate === 'object'

export const publishCompleteGeneration = async (input = {}) => {
  const report = freezeReport(input)
  if (input.writeJson && input.reportPath) await input.writeJson(input.reportPath, report)
  const verdict = input.completeness ?? validateCompleteness(input)
  const quarantine = quarantineFindings(input.residualFindings)
  const candidate = input.candidateProjection
  const blocked = verdict.status !== 'green' || quarantine.length > 0 || !hasCandidate(candidate)
  if (blocked) {
    return blockedOutcome({
      report, verdict, lastKnownGood: input.lastKnownGood, quarantine,
    })
  }
  return releasedOutcome({
    report,
    candidate,
    due: (input.outbox?.items ?? []).filter((item) => item.due === true),
  })
}
