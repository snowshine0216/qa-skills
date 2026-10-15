import { quarters } from '../qualification/cohorts.mjs'
import { projectQuarter } from './census.mjs'
import { deduplicate } from '../history/deduplicate.mjs'
import { actualInstant } from '../../review/contract.mjs'
import { validateSnapshot } from '../workflow/contract.mjs'
import { projectComparison } from './comparison.mjs'

export function projectCustomerCohorts(snapshot, cutoffs = {}, reviewed = {}, secondaryWorks = {}) {
  validateSnapshot(snapshot)
  const periods = quarters()
  if (!cutoffs || Object.entries(cutoffs).some(([key, at]) => !['Q3', 'Q4'].includes(key) || !actualInstant(at) ||
    Date.parse(at) < Date.parse(periods[key].start))) throw new Error('INVALID_CONTRACT')
  const unique = deduplicate(snapshot)
  const census = Object.fromEntries(Object.entries(periods).map(([key, period]) =>
    [key, projectQuarter(unique, period, cutoffs[key] ?? period.mature, secondaryWorks[key])]))
  return { metric: 'Jira Fixed closure time (customer-resolution proxy)', version: 'customer-cohorts/v1',
    sourceRules: structuredClone(snapshot.sourceRules), mapping: { id: snapshot.mapping.id, version: snapshot.mapping.version },
    quarters: census, comparison: projectComparison(snapshot, census, reviewed),
    claim: 'Observational Jira proxy; actual customer recovery and causality require separate evidence' }
}
