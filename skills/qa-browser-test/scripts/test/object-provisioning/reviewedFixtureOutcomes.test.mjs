import { expect, it } from 'vitest'
import { assertReviewedFixtureCompatibility } from '../../lib/object-provisioning/reviewedFixtureCompatibility.mjs'
import { findNamedEntry } from '../../lib/object-provisioning/cloneRecipe.mjs'
import { buildObjectEntryLookup, findUnmetObjectRequirement } from '../../lib/coverage-contract/objectRequirements.mjs'
import { evaluateUnitEligibility } from '../../lib/coverage-contract/eligibility.mjs'
import { cloneFixture, projectedCloneOutcome, patchClone } from './reviewedCloneOutcome.fixtures.mjs'

const check = (baseline, live) => assertReviewedFixtureCompatibility({ reviewedBaseline: baseline, liveObjects: live })
const cases = [ ['complete', ['title', 'object_id']], ['title_only', ['title']], ['identity_only', ['object_id']] ]

it.each(cases)('replays the actual %s clone commit including completeness without mutating inputs', (_name, ids) => {
  const baseline = cloneFixture()
  const { updated, patch, live } = projectedCloneOutcome(baseline, ids)
  const saved = structuredClone({ baseline, live })
  expect(findNamedEntry(updated, 'Scratch')).toMatchObject({ created: true, status: 'created' })
  expect(findNamedEntry(live, 'Scratch')).toMatchObject({ created: true, status: ids.length === 2 ? 'created' : 'partial' })
  if (ids.length === 1) expect(patch.errors).toEqual([{ code: 'CLONE_COMPONENT_MISSING', component_id: ids[0] === 'title' ? 'object_id' : 'title' }])
  expect(() => check(baseline, live)).not.toThrow()
  expect({ baseline, live }).toEqual(saved)
  const lookup = buildObjectEntryLookup(live)
  for (const id of ['title', 'object_id']) {
    const unmet = findUnmetObjectRequirement([{ object: 'Scratch', component_id: id }], lookup)
    expect(unmet === null).toBe(ids.includes(id))
  }
  const eligibility = evaluateUnitEligibility({ scenario: { id: 'consumer' }, dependencyView: { id: 'consumer', dependencies: [] },
    statusById: new Map([['consumer', 'pending']]), events: [], maxSpawnAttempts: 3, attemptCount: 0,
    requiresObjectComponents: ['title', 'object_id'].map((component_id) => ({ object: 'Scratch', component_id })), objectEntries: lookup })
  expect(eligibility.eligible).toBe(ids.length === 2)
  if (ids.length === 1) expect(eligibility.reason.code).toBe('OBJECT_COMPONENT_NOT_READY')
})

it.each(cases.slice(1))('replays retry from %s to complete with the reviewed definition unchanged', (_name, ids) => {
  const baseline = cloneFixture()
  const partial = projectedCloneOutcome(baseline, ids).live
  expect(() => check(baseline, partial)).not.toThrow()
  const completed = projectedCloneOutcome(partial, ['title', 'object_id'], 2).live
  expect(findNamedEntry(completed, 'Scratch')).toMatchObject({ created: true, status: 'created', errors: [], attempts: 2 })
  expect(() => check(baseline, completed)).not.toThrow()
})

it.each(cases.slice(1))('preserves retained ready components when a %s retry only supplies the other component', (_name, ids) => {
  const baseline = cloneFixture(), partial = projectedCloneOutcome(baseline, ids).live
  const other = ids[0] === 'title' ? 'object_id' : 'title'
  const retried = projectedCloneOutcome(partial, [other], 2).live
  const entry = findNamedEntry(retried, 'Scratch')
  expect(entry.components.map((c) => c.component_id)).toEqual([...ids, other])
  expect(entry).toMatchObject({ status: 'partial', created: true, errors: [{ code: 'CLONE_COMPONENT_MISSING', component_id: ids[0] }] })
  expect(() => check(baseline, retried)).not.toThrow()
  expect(() => check(baseline, projectedCloneOutcome(retried, ['title', 'object_id'], 3).live)).not.toThrow()
})

it.each(cases.slice(1))('requires the actual retained-before-incoming merge order after a %s missing-only retry', (_name, ids) => {
  const baseline = cloneFixture(), partial = projectedCloneOutcome(baseline, ids).live
  const other = ids[0] === 'title' ? 'object_id' : 'title'
  const retried = projectedCloneOutcome(partial, [other], 2).live
  expect(() => check(baseline, retried)).not.toThrow()
  const components = [...findNamedEntry(retried, 'Scratch').components].reverse()
  expect(() => check(baseline, patchClone(retried, { components }))).toThrow('CHECKPOINT_REVIEW_REQUIRED')
})

it.each([
  [{ code: 'UNKNOWN', component_id: 'title' }],
  [{ code: 'CLONE_COMPONENT_MISSING', component_id: 'unknown' }],
  [{ code: 'CLONE_COMPONENT_MISSING', component_id: 'title', unknown: true }],
  [{ code: 'CLONE_COMPONENT_MISSING' }], [null],
  [{ code: 'CLONE_COMPONENT_MISSING', component_id: 'title' }, { code: 'CLONE_COMPONENT_MISSING', component_id: 'title' }],
  [{ code: 'CLONE_COMPONENT_MISSING', component_id: 'object_id' }, { code: 'CLONE_COMPONENT_MISSING', component_id: 'title' }],
].map((errors) => ({ errors })))('requires an exact legal completeness witness after a missing-only retry: $errors', ({ errors }) => {
  const baseline = cloneFixture(), partial = projectedCloneOutcome(baseline, ['title']).live
  const retried = projectedCloneOutcome(partial, ['object_id'], 2).live
  expect(() => check(baseline, retried)).not.toThrow()
  expect(() => check(baseline, patchClone(retried, { errors }))).toThrow('CHECKPOINT_REVIEW_REQUIRED')
})

it.each([
  { created: false }, { status: 'created' }, { errors: [] },
  { errors: [{ code: 'CLONE_COMPONENT_MISSING', component_id: 'title' }] },
  { errors: [{ code: 'CLONE_COMPONENT_MISSING', component_id: 'object_id', unknown: true }] },
  { errors: [{ code: 'CLONE_COMPONENT_MISSING', component_id: 'object_id' }, { code: 'CLONE_COMPONENT_MISSING', component_id: 'title' }] },
  { result_path: 'unowned/result.json' }, { attempts: 0 }, { created: 'true' },
  { creation_steps: 'Different recipe' }, { creation_definition: { different: true } },
  { typed_payload: { different: true } }, { creation_invariants: ['Different'] },
  { source: 'inventory' }, { reused_from_inventory: true }, { target_location: '\\Other' },
  { clone_route: 'independent' }, { source_object_id: 'c'.repeat(32) }, { unknown: 'new intent' },
  { object_id: 'c'.repeat(32) },
])('rejects forged outcome or declaration after a legitimate partial first passes: %j', (fields) => {
  const baseline = cloneFixture(), live = projectedCloneOutcome(baseline, ['title']).live
  expect(() => check(baseline, live)).not.toThrow()
  expect(() => check(baseline, patchClone(live, fields))).toThrow('CHECKPOINT_REVIEW_REQUIRED')
})
