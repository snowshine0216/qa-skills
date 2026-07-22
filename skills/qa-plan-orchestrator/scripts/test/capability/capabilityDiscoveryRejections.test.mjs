// Batch 2B split of capabilityDiscovery.mjs: the operator-rejection /
// already-bound exclusion set now lives in capabilityDiscoveryRejections.mjs.
// Focused pin of its direct import surface; the full end-to-end livelock
// escape (reject -> propose-runner-up -> terminate) stays in
// capabilityDiscovery.test.mjs via the facade.
import { describe, it, expect } from 'vitest'
import { rejectedSlugsFor, excludedSlugsFor } from '../../lib/capability/capabilityDiscoveryRejections.mjs'
import { hashCapabilityReference } from '../../lib/featureRouting/referenceHashing.mjs'

const REFERENCE = 'Report Editor sorting'
const SLUG = 'capability-matrix-advanced-sort'

describe('rejectedSlugsFor — direct import from the new leaf', () => {
  it('returns the slugs rejected for THIS reference', () => {
    const mapEntry = { capability_discovery_rejections: [{ slug: SLUG, reference_hash: hashCapabilityReference(REFERENCE) }] }
    expect(rejectedSlugsFor(mapEntry, REFERENCE)).toEqual(new Set([SLUG]))
  })

  it('is reference-hash-bound: a rejection for reference A does not suppress reference B', () => {
    const mapEntry = { capability_discovery_rejections: [{ slug: SLUG, reference_hash: hashCapabilityReference('Some Other Surface') }] }
    expect(rejectedSlugsFor(mapEntry, REFERENCE)).toEqual(new Set())
  })

  it.each([
    ['no map entry', null],
    ['no rejections field', { feature_type: 'parity-port' }],
    ['rejections is not an array', { capability_discovery_rejections: 'nope' }],
    ['a malformed row', { capability_discovery_rejections: [null, { slug: 42 }, {}] }],
  ])('degrades to an empty set for %s', (_label, mapEntry) => {
    expect(rejectedSlugsFor(mapEntry, REFERENCE)).toEqual(new Set())
  })
})

describe('excludedSlugsFor — union of rejections and the already-bound slug', () => {
  it('is just the rejection set when there is no binding', () => {
    const mapEntry = { capability_discovery_rejections: [{ slug: SLUG, reference_hash: hashCapabilityReference(REFERENCE) }] }
    expect(excludedSlugsFor(mapEntry, REFERENCE)).toEqual(new Set([SLUG]))
  })

  it('includes the bound slug even with no explicit rejection recorded', () => {
    const mapEntry = { capability_matrix: SLUG }
    expect(excludedSlugsFor(mapEntry, REFERENCE)).toEqual(new Set([SLUG]))
  })

  it('unions a rejection and a DIFFERENT binding', () => {
    const mapEntry = {
      capability_matrix: 'capability-matrix-some-other-slug',
      capability_discovery_rejections: [{ slug: SLUG, reference_hash: hashCapabilityReference(REFERENCE) }],
    }
    expect(excludedSlugsFor(mapEntry, REFERENCE)).toEqual(new Set([SLUG, 'capability-matrix-some-other-slug']))
  })

  it('ignores an unsafe/malformed binding value', () => {
    const mapEntry = { capability_matrix: '../not-a-safe-slug' }
    expect(excludedSlugsFor(mapEntry, REFERENCE)).toEqual(new Set())
  })

  it('degrades to an empty set with no map entry at all', () => {
    expect(excludedSlugsFor(null, REFERENCE)).toEqual(new Set())
  })
})
