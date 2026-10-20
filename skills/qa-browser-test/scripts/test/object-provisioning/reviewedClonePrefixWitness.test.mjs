import { expect, it } from 'vitest'
import { assertReviewedFixtureCompatibility } from '../../lib/object-provisioning/reviewedFixtureCompatibility.mjs'
import { findNamedEntry } from '../../lib/object-provisioning/cloneRecipe.mjs'
import { patchClone } from './reviewedCloneOutcome.fixtures.mjs'
import { observation, productionOutcome, STATIC_NEGATIVES } from './reviewedCloneWitness.fixtures.mjs'
import { prefixBaselines, prefixRetries } from './reviewedClonePrefix.fixtures.mjs'

const check = (baseline, live) => assertReviewedFixtureCompatibility({ reviewedBaseline: baseline, liveObjects: live })
it.each(prefixBaselines())('retains exact reviewed baseline order $index through identity-only and repeated fresh updates', ({ baseline, components }) => {
  const saved = structuredClone(baseline)
  let live = baseline
  for (const [index, result] of prefixRetries(components).entries()) {
    live = productionOutcome(live, result, index + 1)
    const before = structuredClone(live)
    expect(() => check(baseline, live)).not.toThrow()
    expect(live).toEqual(before)
    if (index === 0) expect(findNamedEntry(live, 'Scratch').components.slice(0, components.length)).toEqual(components)
  }
  expect(baseline).toEqual(saved)
})

it.each(prefixBaselines())('accepts byte-identical fresh re-reports and metadata refresh but rejects changed legacy/static bytes $index', ({ baseline, components }) => {
  const qualification = components.find((row) => row.component_id === 'qualification')
  const repeated = productionOutcome(productionOutcome(baseline, { components: [qualification] }), { components: [observation('object_id')] }, 2)
  expect(() => check(baseline, repeated)).not.toThrow()
  const refreshed = productionOutcome(repeated, { components: [observation('title', 'ready', { notes: { fresh: true } })] }, 3)
  expect(() => check(baseline, refreshed)).not.toThrow()
  const entry = findNamedEntry(repeated, 'Scratch')
  const altered = entry.components.map((row) => row.status === 'unverified' ? { ...row, notes: 'changed' } : row)
  expect(() => check(baseline, patchClone(repeated, { components: altered }))).toThrow('CHECKPOINT_REVIEW_REQUIRED')
  for (const fields of STATIC_NEGATIVES) expect(() => check(baseline, patchClone(refreshed, fields))).toThrow('CHECKPOINT_REVIEW_REQUIRED')
})
