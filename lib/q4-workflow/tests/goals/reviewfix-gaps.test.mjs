import { expect, test } from 'vitest'
import { goalGaps } from '../../goals/gaps.mjs'
import { snapshot, unknown } from './fixtures/inventory.mjs'

function evaluate(input, goal, result, identities) {
  const before = structuredClone([input, goal, result, identities])
  const gaps = goalGaps(input, goal, result, identities)
  expect([input, goal, result, identities]).toEqual(before)
  return gaps
}

test('complete source and unrelated resource conflicts produce no gaps', () => {
  const input = snapshot(), goal = input.goals[0]
  const identities = { resources: [{ state: 'conflicting', identity: 'foreign', links: [{ goalId: 'other' }] }] }
  expect(evaluate(input, goal, { integrity: { valid: true, reviewable: true } }, identities)).toEqual([])
})

test('combined adverse source/population/protocol evidence keeps canonical order and first duplicate only', () => {
  const input = snapshot(), original = input.goals[0]
  const goal = { ...original, units: [{ ...original.units[0], membership: unknown('Unknown historical membership') }],
    population: { ...original.population, completeness: 'partial', omissions: ['Uncaptured work'], review: { state: 'pending' } },
    conflicts: [{ id: 'source-conflict' }], protocols: [
      { id: 'quality', state: 'pending', obligations: [], findings: [
        { id: 'critical', kind: 'quality', state: 'open' }, { id: 'closed', kind: 'quality', state: 'resolved' }] },
      { id: 'quality', state: 'reviewed', obligations: [{ state: 'pending' }], findings: [
        { id: 'critical', kind: 'quality', state: 'open' }, { id: 'access', kind: 'access', state: 'unknown' }] }] }
  const adverse = { ...input, sources: input.sources.map(item => ({ ...item, asOf: unknown('Missing as-of'),
    sha256: '0'.repeat(64), status: 'partial', coverage: { state: 'partial', omissions: ['Missing records'] } })),
    authorities: [{ ...input.authorities[0], sha256: '0'.repeat(64) }] }
  const identities = { resources: [
    { identity: 'shared-call', state: 'conflicting', links: [{ goalId: goal.id }] },
    { identity: 'shared-call', state: 'conflicting', links: [{ goalId: goal.id }] },
    { identity: 'unrelated', state: 'conflicting', links: [{ goalId: 'other' }] }] }
  expect(evaluate(adverse, goal, { integrity: { valid: false, reviewable: false } }, identities)).toEqual([
    'unknown-unit-membership-or-applicability', 'source-version-or-asof-unknown',
    'source-digest-not-bound-to-evidence', 'shared-resource-conflict:shared-call',
    'incomplete-population', 'population-review-pending', 'source-conflict', 'incomplete-source-coverage',
    'authority-version-conflict', 'evidence-not-currently-verified', 'protocol-incomplete:quality',
    'quality:open:critical', 'access:unknown:access'])
})
