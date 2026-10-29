import { isAbsolute } from 'node:path'
import { assertNoLinks } from '../../../../../lib/q4-workflow/evidence/safety.mjs'
import { instant } from '../daily/window.mjs'
import { retainedCapture } from './manifest.mjs'
import { verifyReceipt } from './verify.mjs'
import { projectFacts } from './project-facts.mjs'
import { projectCoverage } from './project-coverage.mjs'
function verifiedEntries(captures, knowledgeCutoff) {
  const results = captures.map(root => {
    if (typeof root !== 'string' || !isAbsolute(root) || root.split('/').includes('..')) throw new Error('INVALID_REQUEST')
    const capture = retainedCapture(assertNoLinks(root))
    return { root, capture }
  })
  const entries = results.flatMap(({ root, capture }) => capture.receipts.map(reference => ({
    receipt: verifyReceipt(root, reference), reference: { ...reference, captureId: capture.captureId,
      requestDigest: capture.requestDigest, capturePath: root },
  }))).filter(entry => Date.parse(entry.receipt.observedAt) <= Date.parse(knowledgeCutoff))
    .map(entry => ({ ...entry, reference: { ...entry.reference, sourceId: entry.receipt.sourceId } }))
  return { entries, sourceIds: [...new Set(results.flatMap(({ capture }) => capture.sources.map(source => source.sourceId)))] }
}
export function readHistoryWindow({ captures, window, knowledgeCutoff }) {
  if (!Array.isArray(captures) || !captures.length || !instant(window?.start) || !instant(window?.end) ||
    Date.parse(window.start) >= Date.parse(window.end) || !instant(knowledgeCutoff)) throw new Error('INVALID_REQUEST')
  const normalized = { start: new Date(window.start).toISOString(), end: new Date(window.end).toISOString(),
    bounds: '[start,end)', timeZone: 'Asia/Shanghai' }
  const { entries, sourceIds } = verifiedEntries([...new Set(captures)], knowledgeCutoff)
  const observations = projectFacts(entries, normalized)
  const coverage = projectCoverage(sourceIds, entries, normalized)
  return { schema: 'qa-progress-history-window/v1', window: normalized, knowledgeCutoff: new Date(knowledgeCutoff).toISOString(),
    observations, coverage, sources: coverage.map(source => ({ id: source.sourceId, state: source.state,
      gaps: source.gaps, reason: source.gaps.map(gap => gap.code).join('; ') })),
    receipts: entries.map(entry => ({ ...entry.reference, read: entry.receipt.read,
      historicalCoverage: entry.receipt.historicalCoverage,
      observedAt: entry.receipt.observedAt, window: entry.receipt.window,
      gaps: entry.receipt.gaps, temporalCapability: entry.receipt.temporalCapability,
      parameterVersion: entry.receipt.parameterVersion, query: entry.receipt.query,
      fieldsRequested: entry.receipt.fieldsRequested })),
    gaps: coverage.flatMap(source => source.gaps), provenance: observations.flatMap(fact => fact.provenance) }
}
export function historyDailyCollection(projected) {
  return { ...projected, schema: 'qa-progress-daily-collection/v1', candidateEvents: [],
    observations: projected.observations.map(fact => ({ ...fact.payload,
      sourceId: fact.provenance[0].sourceId, kind: fact.factType, time: fact.eventAt })) }
}
