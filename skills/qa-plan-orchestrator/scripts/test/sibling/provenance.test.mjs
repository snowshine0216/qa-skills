import { describe, it, expect } from 'vitest'
import {
  extractSiblingProvenance,
  validateSiblingProvenance,
  deriveSiblingSourceAccounting,
  decideSpineSiblingRefresh,
} from '../../lib/sibling/provenance.mjs'

function manifestFixture(overrides = {}) {
  return {
    schema_version: 2,
    outcome: 'used',
    selected: [
      { page_id: '111', title: 'Sibling A', artifact_ids: ['111#page'] },
      { page_id: '222', title: 'Sibling B', artifact_ids: ['222#attachment:att1@v1:markdown'] },
    ],
    rejected: [{ page_id: '333', title: 'Not pertinent', stage: 'stage1', reason_code: 'below-threshold', reason: 'too low' }],
    artifacts: [
      { artifact_id: '111#page', kind: 'page-md', page_id: '111', status: 'usable', path: 'x', byte_size: 1, sha256: 'a' },
      { artifact_id: '222#attachment:att1@v1:markdown', kind: 'xmind-md', page_id: '222', attachment_id: 'att1', attachment_version: 1, status: 'usable', path: 'y', byte_size: 1, sha256: 'b' },
      { artifact_id: '222#attachment:att1@v1:binary', kind: 'xmind-binary', page_id: '222', attachment_id: 'att1', attachment_version: 1, status: 'retained-binary', path: 'z', byte_size: 1, sha256: 'c' },
      { artifact_id: '444#attachment:att2@v1:binary', kind: 'xmind-binary', page_id: '444', attachment_id: 'att2', attachment_version: 1, status: 'retained-binary', path: 'w', byte_size: 1, sha256: 'd' },
    ],
    failures: [{ stage: 'hydration', code: 'conversion-error', message: 'bad', page_id: '444', attachment_id: 'att2', retryable: false }],
    count: 2,
    usable_artifact_count: 2,
    ...overrides,
  }
}

describe('extractSiblingProvenance', () => {
  it('collects tokens from dimensions.source, interactions.source, and platform_matrix.provenance', () => {
    const spine = {
      dimensions: [
        { id: 'd1', values: ['a'], source: 'workflow:design_contracts.md#CT5 + sibling:111#page (BCIN-7289 sibling plan)' },
        { id: 'd2', values: ['b'], source: 'workflow:design_contracts.md#CT6' },
      ],
      interactions: [
        { id: 'i1', dimensions: ['d1', 'd2'], source: 'sibling:222#attachment:att1@v1 cross-checked against workflow' },
      ],
      platform_matrix: [
        { token: 'Library-Report', modes: ['authoring'], provenance: 'confluence:design.md + sibling:111#page' },
      ],
    }

    const tokens = extractSiblingProvenance(spine)
    expect(tokens).toEqual(['sibling:111#page', 'sibling:222#attachment:att1@v1', 'sibling:111#page'].filter((v, i, arr) => arr.indexOf(v) === i))
    expect(tokens).toContain('sibling:111#page')
    expect(tokens).toContain('sibling:222#attachment:att1@v1')
    expect(tokens).toHaveLength(2)
  })

  it('returns an empty array when no source/provenance field carries a sibling token', () => {
    const spine = {
      dimensions: [{ id: 'd1', values: ['a'], source: 'workflow:design_contracts.md#CT5' }],
      interactions: [],
      platform_matrix: [{ token: 'Library-Report', provenance: 'confluence:design.md' }],
    }
    expect(extractSiblingProvenance(spine)).toEqual([])
  })

  it('handles a spine with no dimensions/interactions/platform_matrix arrays', () => {
    expect(extractSiblingProvenance({})).toEqual([])
    expect(extractSiblingProvenance(null)).toEqual([])
  })
})

describe('validateSiblingProvenance', () => {
  it('passes for a token that resolves to a selected usable artifact', () => {
    const manifest = manifestFixture()
    const result = validateSiblingProvenance({ tokens: ['sibling:111#page'], manifest })
    expect(result.ok).toBe(true)
    expect(result.consumedArtifactIds).toEqual(['111#page'])
    expect(result.errors).toEqual([])
  })

  it('passes for an attachment token and maps it to the :markdown artifact, never :binary', () => {
    const manifest = manifestFixture()
    const result = validateSiblingProvenance({ tokens: ['sibling:222#attachment:att1@v1'], manifest })
    expect(result.ok).toBe(true)
    expect(result.consumedArtifactIds).toEqual(['222#attachment:att1@v1:markdown'])
  })

  it('fails for a token referencing an unknown page not present in the manifest at all (stale-generation-shaped)', () => {
    const manifest = manifestFixture()
    const result = validateSiblingProvenance({ tokens: ['sibling:999999#page'], manifest })
    expect(result.ok).toBe(false)
    expect(result.consumedArtifactIds).toEqual([])
    expect(result.errors[0]).toMatchObject({ token: 'sibling:999999#page' })
  })

  it('fails for a token referencing a rejected (never-selected) page', () => {
    const manifest = manifestFixture()
    const result = validateSiblingProvenance({ tokens: ['sibling:333#page'], manifest })
    expect(result.ok).toBe(false)
    expect(result.errors[0].reason).toBe('rejected')
  })

  it('fails for a token referencing a page whose only artifact is a failed conversion (binary retained, no markdown)', () => {
    const manifest = manifestFixture()
    const result = validateSiblingProvenance({ tokens: ['sibling:444#attachment:att2@v1'], manifest })
    expect(result.ok).toBe(false)
    expect(result.errors[0].reason).toBe('failed')
  })

  it('fails for a malformed token string', () => {
    const manifest = manifestFixture()
    const result = validateSiblingProvenance({ tokens: ['sibling:not-a-real-token'], manifest })
    expect(result.ok).toBe(false)
    expect(result.errors[0].reason).toBe('malformed')
  })

  it('validates multiple tokens independently, consuming only the valid ones', () => {
    const manifest = manifestFixture()
    const result = validateSiblingProvenance({ tokens: ['sibling:111#page', 'sibling:333#page'], manifest })
    expect(result.ok).toBe(false)
    expect(result.consumedArtifactIds).toEqual(['111#page'])
    expect(result.errors).toHaveLength(1)
  })
})

describe('deriveSiblingSourceAccounting', () => {
  it('is "used" when at least one consumed artifact id is present', () => {
    const manifest = manifestFixture()
    const row = deriveSiblingSourceAccounting({ manifest, consumedArtifactIds: ['111#page'] })
    expect(row).toEqual({ source: 'sibling_plans', outcome: 'used' })
  })

  it('is "empty" when manifest.outcome is "used" but zero tokens were cited (acceptance criterion 9)', () => {
    const manifest = manifestFixture({ outcome: 'used' })
    const row = deriveSiblingSourceAccounting({ manifest, consumedArtifactIds: [] })
    expect(row.outcome).toBe('empty')
    expect(typeof row.reason).toBe('string')
  })

  it('is "unreachable" when the manifest itself reports outcome unreachable', () => {
    const manifest = manifestFixture({ outcome: 'unreachable', reason: 'both discovery sources failed' })
    const row = deriveSiblingSourceAccounting({ manifest, consumedArtifactIds: [] })
    expect(row.outcome).toBe('unreachable')
    expect(row.reason).toBe('both discovery sources failed')
  })

  it('is "not-applicable" when there is no manifest at all (grandfathered/pre-lane run)', () => {
    const row = deriveSiblingSourceAccounting({ manifest: null, consumedArtifactIds: [] })
    expect(row.outcome).toBe('not-applicable')
  })

  it('includes an evidence pointer when manifestPath is provided', () => {
    const manifest = manifestFixture()
    const row = deriveSiblingSourceAccounting({ manifest, consumedArtifactIds: ['111#page'], manifestPath: 'output/x/_fetch.json' })
    expect(row.evidence).toBe('output/x/_fetch.json')
  })
})

describe('decideSpineSiblingRefresh', () => {
  it('reuses when the spine digest matches the current manifest digest', () => {
    expect(decideSpineSiblingRefresh({ spineDigest: 'abc', manifestDigest: 'abc', isGrandfathered: false })).toBe('reuse')
  })

  it('resolves when the digest differs', () => {
    expect(decideSpineSiblingRefresh({ spineDigest: 'abc', manifestDigest: 'def', isGrandfathered: false })).toBe('resolve')
  })

  it('resolves when the spine has no digest at all and is not grandfathered (post-v2, missing digest)', () => {
    expect(decideSpineSiblingRefresh({ spineDigest: null, manifestDigest: 'def', isGrandfathered: false })).toBe('resolve')
  })

  it('preserves grandfathering for a pre-v2 spine with no digest and no force/refine', () => {
    expect(decideSpineSiblingRefresh({ spineDigest: null, manifestDigest: 'def', isGrandfathered: true, force: false, refine: false })).toBe('grandfather')
  })

  it('overrides grandfathering on an explicit force refresh', () => {
    expect(decideSpineSiblingRefresh({ spineDigest: null, manifestDigest: 'def', isGrandfathered: true, force: true })).toBe('resolve')
  })

  it('overrides grandfathering on an explicit refine re-entry', () => {
    expect(decideSpineSiblingRefresh({ spineDigest: null, manifestDigest: 'def', isGrandfathered: true, refine: true })).toBe('resolve')
  })

  it('fails before dispatch when the current manifest is malformed', () => {
    expect(decideSpineSiblingRefresh({ spineDigest: 'abc', manifestDigest: 'abc', isGrandfathered: false, manifestValid: false })).toBe('fail')
  })
})
