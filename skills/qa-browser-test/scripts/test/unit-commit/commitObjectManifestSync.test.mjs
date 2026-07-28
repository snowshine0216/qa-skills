// Pure seam of commitObjectManifestSync.mjs — the manifest-entry patch an OBJECT commit
// writes. Extracted from commitUnitLocked, where the flat/matrix and components/no-components
// branches were two conditional spreads inside a call argument.
import { describe, it, expect } from 'vitest'
import { buildObjectEntryFields } from '../../lib/unit-commit/commitObjectManifestSync.mjs'

const READY = { component_id: 'c1', status: 'ready', verification: { status: 'ready' } }

const build = (overrides = {}) => buildObjectEntryFields({
  unitId: 'QA-Report',
  result: { status: 'created' },
  objectStatus: 'created',
  canonicalErrors: [],
  attempt: 1,
  hasComponents: false,
  lastAttemptAt: '2026-05-04T00:01:00Z',
  ...overrides,
})

describe('buildObjectEntryFields — the always-present scalars', () => {
  it('carries status, errors, attempts and last_attempt_at', () => {
    const fields = build({ objectStatus: 'partial', canonicalErrors: [{ code: 'OTHER' }], attempt: 3 })
    expect(fields.status).toBe('partial')
    expect(fields.errors).toEqual([{ code: 'OTHER' }])
    expect(fields.attempts).toBe(3)
    expect(fields.last_attempt_at).toBe('2026-05-04T00:01:00Z')
  })

  it('derives result_path as the RUN-relative objects/<id>/result.json', () => {
    expect(build().result_path).toBe('objects/QA-Report/result.json')
  })
})

describe('buildObjectEntryFields — components pass-through', () => {
  it('omits the components key entirely for a legacy (no-components) result', () => {
    expect('components' in build()).toBe(false)
  })

  it('carries components[] through when the result is component-aware', () => {
    const fields = build({ result: { status: 'created', components: [READY] }, hasComponents: true })
    expect(fields.components).toEqual([READY])
  })
})

describe('buildObjectEntryFields — matrix (sub-object-v1) page pass-through', () => {
  it('omits the objects key for a flat single-object commit', () => {
    // updateEntryStatus branches on the presence of `objects`; a flat commit must land on
    // the scalar path exactly as before.
    expect('objects' in build()).toBe(false)
  })

  it('carries objects[] through when the committed result is page-shaped', () => {
    const objects = [{ id: 'o1', status: 'created' }, { id: 'o2', status: 'failed' }]
    expect(build({ unitId: '1.2', result: { status: 'partial', objects } }).objects).toEqual(objects)
  })

  it('treats an EMPTY objects[] as page-shaped — an all-skipped page is still a page', () => {
    expect(build({ result: { status: 'created', objects: [] } }).objects).toEqual([])
  })

  it('can carry both components[] and objects[] on a component-aware page', () => {
    const result = { status: 'created', components: [READY], objects: [{ id: 'o1', status: 'created' }] }
    const fields = build({ result, hasComponents: true })
    expect(fields.components).toEqual([READY])
    expect(fields.objects).toEqual([{ id: 'o1', status: 'created' }])
  })
})
