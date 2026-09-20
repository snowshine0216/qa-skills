import { describe, expect, it } from 'vitest'
import { FROZEN_EVIDENCE_FAMILIES, validateFrozenManifest } from '../../lib/frozenEvidence/manifestSchema.mjs'

const MANIFEST_PATH = '/tmp/frozen-inputs/BCVE-6124/unified/frozen-evidence-manifest.json'
const SHA = 'a'.repeat(64)
const notApplicableFamilies = Object.fromEntries(FROZEN_EVIDENCE_FAMILIES
  .filter((family) => family !== 'jira' && family !== 'github')
  .map((family) => [family, { status: 'not_applicable', reason: `${family} is not invoked for this fixture` }]))

const validDocument = (overrides = {}) => ({
  schema_version: 1,
  manifest_path: MANIFEST_PATH,
  feature_id: 'BCVE-6124',
  lane: 'unified',
  trial: 1,
  as_of: '2026-07-20T00:00:00.000Z',
  qpo_commit: 'b'.repeat(40),
  captured_at: '2026-08-08T13:13:32.000Z',
  families: {
    jira: {
      status: 'frozen',
      files: [{
        source_path: 'shared/jira/jira_issue_BCVE-6124.md',
        target_path: 'context/jira_issue_BCVE-6124.md',
        byte_size: 17,
        sha256: SHA,
      }],
    },
    github: { status: 'not_applicable', reason: 'no cutoff-valid non-defect Jira keys resolved' },
    ...notApplicableFamilies,
  },
  ...overrides,
})

describe('validateFrozenManifest', () => {
  it('accepts a complete v1 manifest without changing the caller document', () => {
    const document = validDocument()
    const before = structuredClone(document)

    const result = validateFrozenManifest(document, { manifestPath: MANIFEST_PATH })

    expect(result).toEqual({ ok: true, failures: [], manifest: document })
    expect(document).toEqual(before)
  })

  it('requires every allowed retrieval family to be declared', () => {
    const document = validDocument()
    delete document.families.deep_research

    const result = validateFrozenManifest(document, { manifestPath: MANIFEST_PATH })

    expect(result.ok).toBe(false)
    expect(result.failures.join('\n')).toMatch(/missing family.*deep_research/i)
  })

  it.each([
    'context/spine_source_candidates_jira.json',
    'context/spine_source_manifest.json',
    'context/spine_source_obligations.json',
    'context/spine_source_review.json',
    'context/spine_obligation_bindings.json',
    'context/spine_obligation_review.json',
    'context/spine_decision_snapshot.json',
    'context/spine_coverage_receipt.json',
    'context/plan_spine_coverage.json',
    'coverage_spine.json',
  ])('rejects frozen source authority over reserved control target %s', (targetPath) => {
    const document = validDocument()
    document.families.jira.files[0].target_path = targetPath

    const result = validateFrozenManifest(document, { manifestPath: MANIFEST_PATH })

    expect(result.ok).toBe(false)
    expect(result.failures).toContain(
      'families.jira.files[0].target_path is reserved for orchestrator control artifacts',
    )
  })

  it('returns an independent deeply immutable manifest and failures projection', () => {
    const document = validDocument()
    const valid = validateFrozenManifest(document, { manifestPath: MANIFEST_PATH })
    document.feature_id = 'MUTATED-1'
    document.families.jira.files[0].target_path = 'context/mutated.md'

    expect(valid.manifest.feature_id).toBe('BCVE-6124')
    expect(valid.manifest.families.jira.files[0].target_path).toBe('context/jira_issue_BCVE-6124.md')
    expect(Object.isFrozen(valid)).toBe(true)
    expect(Object.isFrozen(valid.manifest.families.jira.files[0])).toBe(true)
    expect(() => { valid.manifest.feature_id = 'MUTATED-2' }).toThrow(TypeError)
    expect(() => { valid.manifest.families.jira.files[0].target_path = 'context/mutated-2.md' }).toThrow(TypeError)

    const invalid = validateFrozenManifest(validDocument({ schema_version: 2 }), { manifestPath: MANIFEST_PATH })
    expect(Object.isFrozen(invalid.failures)).toBe(true)
    expect(() => { invalid.failures.push('MUTATED') }).toThrow(TypeError)
  })

  it('rejects a document whose declared absolute identity differs from its loaded path', () => {
    const result = validateFrozenManifest(validDocument({ manifest_path: '/tmp/other.json' }), { manifestPath: MANIFEST_PATH })

    expect(result.ok).toBe(false)
    expect(result.failures.join('\n')).toMatch(/manifest_path.*match/i)
  })

  it('returns validation failures instead of throwing for a missing manifest path', () => {
    const result = validateFrozenManifest(validDocument({ manifest_path: null }), {})

    expect(result.ok).toBe(false)
    expect(result.failures.join('\n')).toMatch(/manifestPath.*absolute|manifest_path.*absolute/i)
  })

  it.each([
    ['absolute source', { source_path: '/outside.md' }],
    ['parent source traversal', { source_path: '../outside.md' }],
    ['absolute target', { target_path: '/context/outside.md' }],
    ['parent target traversal', { target_path: 'context/../outside.md' }],
  ])('rejects an unsafe %s path', (_name, rowPatch) => {
    const source = validDocument()
    const document = {
      ...source,
      families: {
        ...source.families,
        jira: { ...source.families.jira, files: [{ ...source.families.jira.files[0], ...rowPatch }] },
      },
    }

    const result = validateFrozenManifest(document, { manifestPath: MANIFEST_PATH })

    expect(result.ok).toBe(false)
    expect(result.failures.join('\n')).toMatch(/safe relative|traversal|absolute/i)
  })

  it('rejects duplicate run targets across families', () => {
    const source = validDocument()
    const document = {
      ...source,
      families: {
        ...source.families,
        confluence: {
          status: 'frozen',
          files: [{ ...source.families.jira.files[0], source_path: 'shared/confluence/design.md' }],
        },
      },
    }

    const result = validateFrozenManifest(document, { manifestPath: MANIFEST_PATH })

    expect(result.ok).toBe(false)
    expect(result.failures.join('\n')).toMatch(/duplicate.*target/i)
  })

  it('rejects an unknown retrieval family', () => {
    const source = validDocument()
    const result = validateFrozenManifest({
      ...source,
      families: { ...source.families, unlisted_source: { status: 'not_applicable', reason: 'not invoked' } },
    }, { manifestPath: MANIFEST_PATH })

    expect(result.ok).toBe(false)
    expect(result.failures.join('\n')).toMatch(/unknown family/i)
  })

  it('requires a deterministic reason for a not-applicable family', () => {
    const source = validDocument()
    const result = validateFrozenManifest({
      ...source,
      families: { ...source.families, github: { status: 'not_applicable' } },
    }, { manifestPath: MANIFEST_PATH })

    expect(result.ok).toBe(false)
    expect(result.failures.join('\n')).toMatch(/reason/i)
  })
})
