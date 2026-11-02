import { isCandidateSource } from '../rca/evidence.mjs'
import { prepareScriptSource } from '../script-outcomes/prepare.mjs'
import { admitSources } from '../index.mjs'
import { normalizeSourceCoverage } from '../calendar/coverage.mjs'
import { authoritativeInstant } from '../calendar/proof-time.mjs'
import { syncError } from './contract.mjs'
import { readIndependentSnapshot } from './independent-snapshot.mjs'

export async function readLocalSource({ root, captured, request }) {
  if (['item-snapshot', 'script-job-outcomes'].includes(captured.descriptor.type) && !isCandidateSource(root, captured.descriptor)) {
    const result = (captured.descriptor.type === 'script-job-outcomes' ? prepareScriptSource : readIndependentSnapshot)(root, captured.descriptor)
    return { source: result.source, partial: Boolean(result.partial), receipt: { ...sourceReceipt(result.source, request.window),
      rejectedItems: result.rejectedMembers.length, rejectedMembers: result.rejectedMembers,
      gaps: [...result.source.gaps, ...(result.rejectedMembers.length ? [{ code: 'members-quarantined',
        count: result.rejectedMembers.length, action: 'Inspect quarantined member ordinals in this receipt.' }] : [])] } }
  }
  const result = await admitSources(root, [captured.descriptor])
  if (result.rejected.length) throw syncError(result.rejected[0].code)
  const source = result.accepted[0]
  const skipped = source.featureEvidence?.skipped
  return { source, partial: Boolean(skipped?.length), receipt: { ...sourceReceipt(source, request.window),
    ...(skipped ? { skipped, reason: skipped.length ? 'FEATURE_RUNS_QUALIFIED' : null } : {}) } }
}

export function sourceReceipt(source, window) {
  const timed = source.items.map(item => ({ id: item.id, instant: authoritativeInstant(item.eventTime) }))
  const inRange = timed.filter(item => item.instant != null &&
    item.instant >= Date.parse(window.start) && item.instant < Date.parse(window.end))
  return { source: { id: source.id, path: source.path, sha256: source.sha256 },
    retainedItems: source.items.length, units: { executionRuns: source.items.filter(item => item.kind === 'feature-execution').length, candidates: source.items.filter(item => item.kind === 'feature-candidate').length }, recordIds: source.items.map(item => item.id),
    inRequestedRangeItems: inRange.length,
    untimedIds: timed.filter(item => item.instant == null).map(item => item.id),
    excludedIds: timed.filter(item => item.instant != null && !inRange.includes(item)).map(item => item.id),
    observedAt: source.updatedAt, observedDate: source.observedDate,
    knowledgeCutoff: source.capture?.knowledgeCutoff ?? null,
    observationPrecision: source.updatedAt ? 'instant' : source.observedDate ? 'date' : 'unknown',
    requestedWindow: window, actualWindow: source.window, coverage: normalizeSourceCoverage(source),
    gaps: source.gaps, inputs: source.inputs, downloads: source.downloads ?? [],
    adapter: 'Retained local evidence', rejectedItems: 0, rejectedMembers: [],
    action: 'Retained bytes do not establish exhaustive historical population coverage.' }
}
