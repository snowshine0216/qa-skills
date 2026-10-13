import { digestValue } from '../../../../../../lib/q4-workflow/evidence/codec.mjs'
import { FACT_FIELDS } from './contract.mjs'

export function prefill(input, snapshots) {
  const facts = snapshots.flatMap(snapshot => snapshot.facts.map(fact => ({ ...fact, sourceId: snapshot.receipt.sourceId })))
  const candidates = Object.fromEntries(FACT_FIELDS.map(field => [field, [
    ...(input[field] == null ? [] : [{ field, value: input[field], temporal: 'current', authority: 'explicit manual input', sourceId: input.sourceKey }]),
    ...facts.filter(fact => fact.field === field && fact.temporal === 'current')
  ].sort((a, b) => digestValue(a).localeCompare(digestValue(b)))]))
  const known = Object.fromEntries(FACT_FIELDS.map(field => [field, candidates[field].filter(fact =>
    fact.value != null && !['unknown', 'not-applicable'].includes(fact.value?.state))]))
  const conflicts = FACT_FIELDS.filter(field => new Set(known[field].map(fact => digestValue(fact.value))).size > 1)
  const supported = Object.fromEntries(FACT_FIELDS.filter(field => known[field].length && !conflicts.includes(field))
    .map(field => [field, known[field][0].value]))
  const safeInput = Object.fromEntries(Object.entries(input).filter(([field]) => !conflicts.includes(field)))
  return { input: { ...safeInput, ...supported, checks: supported.checks ?? safeInput.checks ?? [] }, candidates,
    materialConflicts: [...(input.materialConflicts ?? []), ...conflicts.map(field => 'Conflicting current ' + field)],
    history: facts.filter(fact => fact.temporal === 'historical'),
    historicalQualification: { state: 'unknown', reason: 'Contained facts do not establish complete historical qualification' } }
}
