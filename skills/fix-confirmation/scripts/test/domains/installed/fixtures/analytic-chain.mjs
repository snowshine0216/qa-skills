import { dispatch } from './processes.mjs'
import { sha } from './installation.mjs'
import { legacySeries } from './analytic-facts.mjs'

export const asOf = '2026-10-16T16:00:00+08:00'
export async function analyticChain(f) {
  const { snapshot } = await f.module('lib/q4-workflow/tests/customer-cohorts/fixtures/history.mjs')
  const { exportEvidence } = await f.module('lib/q4-workflow/recovery/export.mjs')
  const suppliedSnapshot = snapshot()
  const payload = { ...suppliedSnapshot, issues: suppliedSnapshot.issues.map(issue => ({ ...issue,
    history: { ...issue.history, observedThrough: asOf } })), sources: suppliedSnapshot.sources.map(source => ({ ...source,
      coverage: 'Supplied synthetic history scope through '+asOf+'; completeness remains as declared by retained source and history statuses' })) }
  const supplied = { apiVersion: 'q4-workflow/v1', permitted: true, bundle: exportEvidence({
    apiVersion: 'q4-workflow/v1', permitted: true, append: { id: 'cohort-installed', kind: 'customer-cohorts',
      expectedRevision: null, sourceKey: 'installed:cohort', actor: 'fixture-steward', recordedAt: '2026-10-16T15:00:00+08:00', payload }
  }).export }
  dispatch(f, 'customer-cohorts', ['import'], supplied)
  const flags = ['--id', 'cohort-installed', '--q3-cutoff', asOf, '--q4-cutoff', asOf]
  const first = dispatch(f, 'customer-cohorts', ['project', ...flags])
  dispatch(f, 'customer-cohorts', ['review'], { id: first.id, expectedRevision: first.headRevisionId,
    revisionId: first.resultRevisionId, digest: first.digest, sourceKey: 'installed:cohort:review', action: 'accept',
    reviewer: 'synthetic-reviewer', reviewedAt: '2026-10-16T15:05:00+08:00' })
  const result = dispatch(f, 'customer-cohorts', ['project', ...flags])
  const producerRef = { id: result.id, revisionId: result.headRevisionId, digest: result.save.digest }
  const legacy = await legacySeries(f, payload, result.projection.quarters.Q3.cutoff)
  return { result, producerRef, payload, supplied, legacy }
}
export async function declareSeries(f, chain, fcWorkId = 'shared-work') {
  const { snapshot, known, unknown } = await f.module('lib/q4-workflow/tests/goals/fixtures/inventory.mjs')
  const base = snapshot(), content = JSON.stringify({ producerRef: chain.producerRef, analyticSeries: chain.result.projection, legacy: chain.legacy })
  const producerSource = { ...base.sources[0], sourceId: 'cohort-producer', kind: 'customer-cohorts',
    version: chain.result.resultRevisionId, asOf, extractedAt: asOf, sha256: sha(content),
    fieldAuthority: { customer: 'frozen supplied Jira histories, actual producer projection' },
    evidence: [{ content, sanitized: true, sha256: sha(content) }] }
  const dispositions = ['passed', 'failed', 'blocked', 'pending', 'rejected', 'interrupted', 'uncaptured', 'no-output', 'unknown']
  const customer = base.goals[0], quarter = chain.result.projection.quarters.Q3
  const goals = base.goals.map(goal => ({ ...goal, population: { ...goal.population, asOf, completeness: 'partial',
    omissions: ['Operational completeness unverified'] }, units: goal.id === 'customer' ? dispositions.map((disposition, i) => ({
      ...customer.units[0], id: 'eligible-'+i, underlyingWorkId: i === 0 ? fcWorkId : 'eligible-work-'+i,
      disposition, membership: i === 8 ? unknown('Historical membership not supplied') : known(true),
      surface: i > 5 ? 'outside-Library' : 'Library' })) : goal.units, records: goal.id === 'customer' ? [{
        id: 'analytic-series', type: 'customer', version: 'customer-cohorts/v1', state: 'reviewed', asOf,
        sourceIds: ['cohort-producer'], evidence: producerSource.evidence,
        metadata: { producerRef: chain.producerRef, analyticSeries: chain.result.projection,
          legacyFirstDoneDays: chain.legacy.summary.medianDays, legacy: chain.legacy, actualCustomerRecovery: unknown('No actual customer source') }, limitations: ['Synthetic software protocol only']
      }] : goal.records, metrics: goal.id === 'customer' ? [{ id: 'fixed-proportion', name: 'Fixed closure proportion',
        definition: 'Fixed-at-cutoff / known eligible Jira issues', version: '1', unitRule: 'Distinct Jira issue keys',
        populationId: customer.population.id, cutoff: asOf, timezone: 'Asia/Shanghai', sourceIds: ['cohort-producer'],
        numerator: known(quarter.fixed), denominator: known(quarter.eligible), sample: known(quarter.sample),
        declaredRatio: quarter.fixedProportion === null ? unknown('Owning Fixed proportion unavailable') : known(quarter.fixedProportion), maturity: chain.result.projection.comparison ?? {},
        comparability: { state: 'withheld' }, review: chain.result.review, limitations: ['No mature/comparable actual-source claim'],
        evidence: producerSource.evidence, claims: [] }] : goal.metrics }))
  const payload = { ...base, inventoryId: 'installed-inventory', asOf, sources: [...base.sources, producerSource], goals }
  const request = { apiVersion: 'q4-workflow/v1', permitted: true, append: { id: payload.inventoryId,
    kind: 'goal-inventory', expectedRevision: null, sourceKey: 'installed:inventory', actor: 'fixture-steward',
    recordedAt: '2026-10-16T15:10:00+08:00', payload } }
  dispatch(f, 'goal-evidence', ['import'], request)
  const first = dispatch(f, 'goal-evidence', ['detail'], { id: payload.inventoryId })
  dispatch(f, 'goal-evidence', ['review'], { id: first.id, expectedRevision: first.headRevisionId,
    revisionId: first.resultRevisionId, digest: first.digest, sourceKey: 'installed:inventory:review', action: 'accept',
    reviewer: 'synthetic-reviewer', reviewedAt: '2026-10-16T15:15:00+08:00' })
  const result = dispatch(f, 'goal-evidence', ['detail'], { id: payload.inventoryId })
  return { result, payload, request, inventoryRef: { id: result.id, revisionId: result.headRevisionId, digest: result.save.digest } }
}
