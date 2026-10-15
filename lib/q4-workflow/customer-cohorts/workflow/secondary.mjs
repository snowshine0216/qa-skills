import { readReviewedEvidence } from '../../review/workflow.mjs'
import { hasConfirmedProof } from '../../../../skills/fix-confirmation/scripts/lib/domains/review/correction.mjs'
import { quarters } from '../qualification/cohorts.mjs'

export async function readSecondaryWorks(snapshot, { store, cutoffs = {}, evidenceReader } = {}) {
  const ids = [...new Set(snapshot.issues.flatMap(issue => (issue.works ?? []).map(work => work.id)).filter(Boolean))]
  return Object.fromEntries(await Promise.all(Object.entries(quarters()).map(async ([key, period]) => {
    const rows = await Promise.all(ids.map(async id => [id, await readReviewedEvidence(id, {
      store, cutoff: cutoffs[key] ?? period.mature, evidenceReader, confirmationPolicy: hasConfirmedProof })]))
    return [key, Object.fromEntries(rows)]
  })))
}
