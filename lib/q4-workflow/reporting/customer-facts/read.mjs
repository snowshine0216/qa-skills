import { readCustomerCohorts } from '../../customer-cohorts/workflow/read.mjs'
import { requireReport } from '../shared/contract.mjs'
import { digestValue } from '../../evidence/codec.mjs'
import { qualifyDeclaredMetrics } from './measures.mjs'

function verifyRead(record, ref, read) {
  requireReport(read.exitCode === 0 && read.snapshot.contract === 'customer-cohorts/v1', 'INVALID_CUSTOMER_SOURCE')
  requireReport(read.id === ref.id && read.headRevisionId === ref.revisionId && read.save.digest === ref.digest &&
    read.resultRevisionId === ref.resultRevisionId && read.digest === ref.resultDigest &&
    read.digest === record.digest && digestValue(read.review) === digestValue(ref.review) &&
    read.integrity.reviewable && digestValue(read.integrity.bindings) === digestValue(ref.evidenceBindings), 'STALE_EVIDENCE')
}
export async function readCustomerFacts(snapshot, { store, evidenceReader } = {}) {
  const records = snapshot.projection.records.filter(record => record.kind === 'customer-cohorts')
  return Promise.all(records.map(async record => {
    const ref = snapshot.projection.bindings.find(binding => binding.id === record.id && binding.kind === 'customer-cohorts')
    requireReport(ref && record.snapshot.contract === 'customer-cohorts/v1', 'INVALID_CUSTOMER_SOURCE')
    const read = await readCustomerCohorts(ref.id, { store, evidenceReader, revision: ref.revisionId,
      cutoffs: { Q3: snapshot.asOf, Q4: snapshot.asOf } })
    verifyRead(record, ref, read)
    const declarations = qualifyDeclaredMetrics(snapshot, read)
    return { ref, resultRevisionId: read.resultRevisionId, resultDigest: read.digest, review: read.review,
      asOf: snapshot.asOf, projection: read.projection, metrics: declarations.metrics, declarationScopes: declarations.scopes }
  }))
}
