import { expect, it } from 'vitest'
import { assertReviewedFixtureCompatibility } from '../../lib/object-provisioning/reviewedFixtureCompatibility.mjs'
import { findNamedEntry } from '../../lib/object-provisioning/cloneRecipe.mjs'
import { cloneFixture, patchClone } from './reviewedCloneOutcome.fixtures.mjs'
import { observation, productionOutcome, resultOf, orderedSubsets, STATIC_NEGATIVES } from './reviewedCloneWitness.fixtures.mjs'
import { checkComponentAwareResult } from '../../lib/unit-commit/commitResultValidation.mjs'

const check = (baseline, live) => assertReviewedFixtureCompatibility({ reviewedBaseline: baseline, liveObjects: live })
const signatures = orderedSubsets(['qualification', 'title', 'object_id']).slice(1)
const assignments = (ids) => ids.length ? assignments(ids.slice(1)).flatMap((rest) =>
  ['ready', 'failed'].map((status) => [observation(ids[0], status), ...rest])) : [[]]
const results = signatures.flatMap((ids) => assignments(ids).map(resultOf))
const scalar = [...['pending', 'in_progress', 'created', 'partial', 'failed', 'out_of_scope'].map((status) => ({ status })),
  { status: 'blocked', status_reason: { code: 'RETRY_EXHAUSTED' } }]

it('accepts every forward two-operation ready/failed/absent production outcome and preserves inputs', () => {
  const baseline = cloneFixture(), saved = structuredClone(baseline)
  let count = 0
  for (const first of [...results, ...scalar]) {
    const partial = productionOutcome(baseline, first)
    for (const second of [...results, ...scalar]) {
      const live = productionOutcome(partial, second, 2), before = structuredClone(live)
      expect(() => check(baseline, live), JSON.stringify({ first, second })).not.toThrow()
      expect(live).toEqual(before)
      count += 1
    }
  }
  expect(count).toBe(7225)
  expect(baseline).toEqual(saved)
})

it('preserves arbitrary optional rows, wrapper metadata and validator-accepted duplicate IDs', () => {
  const baseline = cloneFixture()
  for (const ids of orderedSubsets(['before', 'title', 'between', 'object_id', 'after']).slice(1)) {
    const first = productionOutcome(baseline, resultOf(ids.map((id) => observation(id, 'ready', { annotation: ['opaque', id] }))))
    for (const second of [resultOf([observation('title')]), resultOf([observation('object_id')]), resultOf([observation('title'), observation('title')])]) {
      expect(() => check(baseline, productionOutcome(first, second, 2))).not.toThrow()
    }
  }
})

it('accepts the actual creator schema without introducing a wrapper/record identity whitelist', () => {
  const baseline = cloneFixture()
  const row = observation('object_id', 'ready', { extra_wrapper: { opaque: [1, 2] },
    verification: { component_id: 'different-record-key', extra_record: { opaque: true } } })
  const result = { components: [row, row] }
  expect(checkComponentAwareResult(result)).toMatchObject({ ok: true })
  expect(() => check(baseline, productionOutcome(baseline, result))).not.toThrow()
})

it('carries reviewed legacy records verbatim without inventing fresh unverified creator evidence', () => {
  const legacy = observation('legacy', 'unverified', { note: 'reviewed' })
  const baseline = patchClone(cloneFixture(), { components: [legacy, observation('qualification')], created: false, status: 'partial' })
  const live = productionOutcome(baseline, resultOf([observation('title'), observation('object_id')]))
  expect(() => check(baseline, live)).not.toThrow()
  expect(findNamedEntry(live, 'Scratch').components.slice(0, 2)).toEqual(findNamedEntry(baseline, 'Scratch').components)
  expect(checkComponentAwareResult({ components: [legacy] })).toMatchObject({ ok: false, code: 'OBJECT_COMPONENT_STATUS_CONFLICT' })
  expect(checkComponentAwareResult({ components: [] })).toMatchObject({ ok: false, code: 'OBJECT_RESULT_COMPONENTS_EMPTY' })
  expect(() => check(cloneFixture(), productionOutcome(cloneFixture(), { status: 'failed' }))).not.toThrow()
  expect(() => check(cloneFixture(), patchClone(live, { components: [legacy] }))).toThrow('CHECKPOINT_REVIEW_REQUIRED')
})

it('pins a reviewed partial identity before replay even when the new ID comes from a valid partial commit', () => {
  const baseline = productionOutcome(cloneFixture(), resultOf([observation('object_id')]))
  const same = productionOutcome(baseline, resultOf([observation('object_id')]), 2)
  const changed = productionOutcome(baseline, resultOf([observation('object_id', 'ready', { verification: { observed_value: 'c'.repeat(32) } })]), 2)
  expect(findNamedEntry(changed, 'Scratch')).toMatchObject({ status: 'partial', object_id: 'c'.repeat(32) })
  expect(() => check(baseline, same)).not.toThrow()
  expect(() => check(baseline, changed)).toThrow('CHECKPOINT_REVIEW_REQUIRED')
})

it('proves generated scalar identity carry-forward after a failed replacement and latest ready identity wins', () => {
  const baseline = cloneFixture()
  const first = productionOutcome(baseline, resultOf([observation('object_id')]))
  const failed = productionOutcome(first, resultOf([observation('object_id', 'failed')]), 2)
  expect(findNamedEntry(failed, 'Scratch')).toMatchObject({ object_id: 'b'.repeat(32), created: false, status: 'partial' })
  expect(() => check(baseline, failed)).not.toThrow()
  const latest = productionOutcome(first, resultOf([observation('object_id', 'ready', { verification: { observed_value: 'c'.repeat(32) } })]), 2)
  expect(() => check(baseline, latest)).not.toThrow()
  const complete = productionOutcome(first, resultOf([observation('object_id'), observation('title')]), 2)
  expect(() => check(baseline, patchClone(complete, { object_id: 'c'.repeat(32) }))).toThrow('CHECKPOINT_REVIEW_REQUIRED')
})

it('rejects static drift after every representative production outcome', () => {
  const baseline = cloneFixture()
  for (const first of results) {
    const live = productionOutcome(productionOutcome(baseline, first), resultOf([observation('object_id', 'failed')]), 2)
    expect(() => check(baseline, live)).not.toThrow()
    for (const fields of STATIC_NEGATIVES) expect(() => check(baseline, patchClone(live, fields))).toThrow('CHECKPOINT_REVIEW_REQUIRED')
  }
})

it('proves previously rejected both-missing errors and generated title-only identity with forward operations', () => {
  const baseline = cloneFixture()
  const first = productionOutcome(baseline, resultOf([observation('title'), observation('object_id')]))
  const absent = productionOutcome(first, { status: 'failed' }, 2)
  expect(findNamedEntry(absent, 'Scratch')).toMatchObject({ status: 'partial', created: true, errors: [
    { code: 'CLONE_COMPONENT_MISSING', component_id: 'object_id' }, { code: 'CLONE_COMPONENT_MISSING', component_id: 'title' },
  ] })
  expect(() => check(baseline, absent)).not.toThrow()
  // This scalar creation is the existing accepted typed lifecycle transition.
  const scalarCreated = patchClone(baseline, { object_id: 'c'.repeat(32), status: 'created', created: true })
  expect(() => check(baseline, scalarCreated)).not.toThrow()
  const title = productionOutcome(scalarCreated, resultOf([observation('title')]))
  expect(findNamedEntry(title, 'Scratch')).toMatchObject({ object_id: 'c'.repeat(32), status: 'partial', created: true })
  expect(() => check(baseline, title)).not.toThrow()
})

it('rejects fresh unverified or conflicting wrappers, malformed evidence and impossible outcome tuples', () => {
  const baseline = cloneFixture(), live = productionOutcome(baseline, resultOf([observation('title')]))
  for (const row of [null, { ...observation('title'), status: 'failed' }, observation('title', 'unverified'),
    observation('title', 'ready', { verification: { verified_at: 'yesterday' } })]) {
    expect(() => check(baseline, patchClone(live, { components: [row] }))).toThrow('CHECKPOINT_REVIEW_REQUIRED')
  }
  for (const fields of [{ status: 'failed' }, { created: false }, { result_path: 'foreign/result.json' },
    { errors: [{ code: 'CLONE_COMPONENT_MISSING', component_id: 'unknown' }] }, { components: [] }]) {
    expect(() => check(baseline, patchClone(live, fields))).toThrow('CHECKPOINT_REVIEW_REQUIRED')
  }
})

it('keeps the reviewed identity pinned for created:false legacy and matrix controls', () => {
  const baseline = patchClone(cloneFixture(), { object_id: 'b'.repeat(32), created: false })
  const failed = productionOutcome(baseline, resultOf([observation('object_id', 'failed')]))
  expect(findNamedEntry(failed, 'Scratch')).toMatchObject({ created: false, object_id: 'b'.repeat(32) })
  expect(() => check(baseline, failed)).not.toThrow()
  expect(() => check(baseline, patchClone(failed, { object_id: 'c'.repeat(32) }))).toThrow('CHECKPOINT_REVIEW_REQUIRED')
  const matrix = { schema_version: 'sub-object-v1', objects: [{ id: 'V1', name: 'Grid', object_id: 'b'.repeat(32), created: false }], chapters: [] }
  const live = { ...matrix, objects: [{ ...matrix.objects[0], status: 'failed', created: false }] }
  expect(() => check(matrix, live)).not.toThrow()
  expect(() => check(matrix, { ...live, objects: [{ ...live.objects[0], object_id: 'c'.repeat(32) }] })).toThrow('CHECKPOINT_REVIEW_REQUIRED')
})

it('replays reviewed prior components with their metadata and rejects impossible baseline removal or order', () => {
  const legacy = observation('legacy', 'unverified', { note: 'reviewed legacy' })
  const baseline = patchClone(cloneFixture(), { components: [legacy, observation('qualification', 'failed')], status: 'failed', created: false })
  for (const result of [...results, ...scalar]) {
    const first = productionOutcome(baseline, result)
    const live = productionOutcome(first, resultOf([observation('object_id')]), 2)
    expect(() => check(baseline, live)).not.toThrow()
    const entry = findNamedEntry(live, 'Scratch')
    expect(entry.components[0]).toEqual(legacy)
    expect(() => check(baseline, patchClone(live, { components: entry.components.slice(1) }))).toThrow('CHECKPOINT_REVIEW_REQUIRED')
    expect(() => check(baseline, patchClone(live, { components: [...entry.components.slice(1), legacy] }))).toThrow('CHECKPOINT_REVIEW_REQUIRED')
  }
})

it('applies opaque observations before the final clone overlay without erasing partial status', () => {
  const baseline = cloneFixture()
  const live = patchClone(productionOutcome(baseline, resultOf([observation('title')])), {
    env_info: { observed: true }, created_at: '2026-10-20T06:30:00.000Z',
    updated_at: '2026-10-20T06:30:00.000Z', findings_synced_files: ['knowledge/example.md'],
  })
  expect(() => check(baseline, live)).not.toThrow()
  expect(findNamedEntry(live, 'Scratch')).toMatchObject({ created: true, status: 'partial' })
})
