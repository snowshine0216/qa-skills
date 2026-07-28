import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { TAXONOMY_AXES } from '../../lib/spine/coverageSpine.mjs'
import {
  TAXONOMY_DISPOSITION_VALUES,
  CONTRACT_SOURCES,
  SOURCE_ACCOUNTING_OUTCOMES,
  SPINE_CONTRACT_VERSION,
  normalizeValue,
  parseTaxonomyAxisValues,
  buildValuePool,
  buildPlatformLegPool,
  computeAxisCoverage,
  deriveSourceAccounting,
  validateSpineV2,
  validateRequiredCapabilityConsumption,
  validateSiblingConsumption,
  carryForwardOrchestratorOwnedFields,
} from '../../lib/spine/spineCompletenessContract.mjs'
import * as contractModule from '../../lib/spine/spineCompletenessContract.mjs'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..')
const TAXONOMY = readFileSync(resolve(SKILL_ROOT, 'references', 'interrogation-taxonomy.md'), 'utf8')

describe('spineCompletenessContract — constants (criteria 1, 6, 11)', () => {
  it('exports the kebab-case enums and the v2 contract version', () => {
    expect(TAXONOMY_DISPOSITION_VALUES).toEqual(['covered', 'not-applicable', 'deferred'])
    expect(CONTRACT_SOURCES).toEqual(['capability_matrix', 'sibling_plans', 'taxonomy_backstop'])
    expect(SOURCE_ACCOUNTING_OUTCOMES).toEqual(['used', 'empty', 'unreachable', 'not-applicable'])
    expect(SPINE_CONTRACT_VERSION).toBe(2)
  })
})

describe('spineCompletenessContract — selected sibling consumption advisory', () => {
  const accounting = [
    { source: 'capability_matrix', outcome: 'not-applicable' },
    { source: 'sibling_plans', outcome: 'empty', reason: 'no cited artifact' },
    { source: 'taxonomy_backstop', outcome: 'used' },
  ]
  const selectedManifest = {
    selected: [{ page_id: '123456789', artifact_ids: ['123456789#page'] }],
  }

  it('emits a soft SIBLING_EVIDENCE_NOT_CITED diagnostic when selected artifacts are unused', () => {
    expect(validateSiblingConsumption({ manifest: selectedManifest, accounting, attempted: false })).toMatchObject({
      code: 'SIBLING_EVIDENCE_NOT_CITED',
      attempted: false,
    })
  })

  // The 2026-07-27 pilot's promoted spine carried FIVE valid sibling tokens on
  // dimensions[].source and interactions[].source, and was still recorded as
  // non-compliant — permanently, because the orchestrator then stamped "resolver
  // did not cite after 1 feedback round" into the artifact. The accounting row is
  // a DERIVED summary; the citations are the evidence. When they disagree, the
  // citations win, or a correct resolver is libelled and every downstream reader
  // of source_accounting is told no sibling evidence was used.
  it('does not diagnose a spine that actually cites a selected sibling artifact', () => {
    expect(validateSiblingConsumption({
      manifest: selectedManifest, accounting, attempted: false, consumedArtifactIds: ['123#page'],
    })).toBeNull()
  })

  it('still diagnoses when the citations resolved to nothing', () => {
    expect(validateSiblingConsumption({
      manifest: selectedManifest, accounting, attempted: false, consumedArtifactIds: [],
    })).toMatchObject({ code: 'SIBLING_EVIDENCE_NOT_CITED' })
  })

  it('does not diagnose absent selections or sibling evidence that was consumed', () => {
    expect(validateSiblingConsumption({ manifest: { selected: [] }, accounting, attempted: false })).toBeNull()
    expect(validateSiblingConsumption({
      manifest: selectedManifest,
      accounting: accounting.map((row) => row.source === 'sibling_plans' ? { ...row, outcome: 'used' } : row),
      attempted: true,
    })).toBeNull()
  })
})

describe('spineCompletenessContract — normalizeValue', () => {
  it('lowercases and strips every non-alphanumeric char (no plural strip)', () => {
    expect(normalizeValue('Big Decimal')).toBe('bigdecimal')
    expect(normalizeValue('cross-tab')).toBe('crosstab')
    expect(normalizeValue('Library (Report)')).toBe('libraryreport')
  })
})

describe('spineCompletenessContract — parseTaxonomyAxisValues (RD-Q3)', () => {
  const axisValues = parseTaxonomyAxisValues(TAXONOMY)

  it('resolves every TAXONOMY_AXES id to exactly one row against the real reference', () => {
    expect(Object.keys(axisValues).sort()).toEqual([...TAXONOMY_AXES].sort())
    expect(axisValues['data-type']).toContain('integer')
    expect(axisValues['data-type']).toContain('html')
    expect(axisValues['structure-permutation']).toContain('crosstab')
    expect(axisValues['platform-leg']).toContain('library')
  })

  it('throws TAXONOMY_AXIS_UNRESOLVED when an axis heading is renamed incompatibly (fail-loud)', () => {
    const broken = TAXONOMY.replace('Data types', 'Metric numeric kinds')
    expect(() => parseTaxonomyAxisValues(broken)).toThrow(/TAXONOMY_AXIS_UNRESOLVED/)
  })
})

describe('spineCompletenessContract — mechanical axis coverage (criterion 3, RD-Q2)', () => {
  const AXIS_VALUES = parseTaxonomyAxisValues(TAXONOMY)

  it('covers data-type via metric-data-type values and structure-permutation via a hierarchical dim, but not render-mode/settings-persistence', () => {
    const spine = {
      dimensions: [
        { id: 'metric-data-type', values: ['Integer', 'HTML'] },
        { id: 'hierarchical-variant', values: ['cross-tab', 'subtotaled'] },
        { id: 'xfunc-mode', values: ['modeA'] }, // feature-specific, never needs an axis row
      ],
      platform_matrix: [],
    }
    const cov = computeAxisCoverage(spine, AXIS_VALUES)
    expect(cov['data-type']).toBe(true)
    expect(cov['structure-permutation']).toBe(true)
    expect(cov['render-mode']).toBe(false)
    expect(cov['settings-persistence']).toBe(false)
  })

  it('covers platform-leg via the -split segments of a platform_matrix token, not via dimensions', () => {
    const spine = { dimensions: [], platform_matrix: [{ token: 'Library-Report', modes: ['authoring'] }] }
    expect(computeAxisCoverage(spine, AXIS_VALUES)['platform-leg']).toBe(true)
  })

  it('buildValuePool contains ONLY dimension values (ship-blocked P0-B fix: platform token segments must not leak into the general pool)', () => {
    const pool = buildValuePool({ dimensions: [{ id: 'd', values: ['Integer'] }], platform_matrix: [{ token: 'Library-Report' }] })
    expect(pool.has('integer')).toBe(true)
    expect(pool.has('library')).toBe(false)
    expect(pool.has('report')).toBe(false)
  })

  it('buildPlatformLegPool contains only the "-"-split platform_matrix token segments', () => {
    const pool = buildPlatformLegPool({ dimensions: [{ id: 'd', values: ['Integer'] }], platform_matrix: [{ token: 'Library-Report' }] })
    expect(pool.has('library')).toBe(true)
    expect(pool.has('report')).toBe(true)
    expect(pool.has('integer')).toBe(false)
  })

  // Ship-blocked fix round 1, P0-B (code reviewer, reproduced): the OLD
  // buildValuePool poured platform_matrix[].token "-"-split segments into the
  // FLAT pool used for ALL axes, so a bare {token:'Library-Metric'} vacuously
  // credited `object-type` (whose real values include "metric (OP)" ->
  // normalized "metric") with ZERO actual object-type dimensions. Token
  // segments must satisfy ONLY the platform-leg axis.
  it('a platform_matrix token segment must NOT cross-credit a non-platform axis (cross-axis collision, P0-B)', () => {
    const spine = { dimensions: [], platform_matrix: [{ token: 'Library-Metric', modes: ['authoring'] }] }
    const cov = computeAxisCoverage(spine, AXIS_VALUES)
    expect(cov['object-type']).toBe(false)
    expect(cov['platform-leg']).toBe(true)
  })
})

// ADR 0025 §3 — "required means consumed": the production gate keys off the
// DECIDED capability_applicability, never feature_type, so a parity port and an
// enhancement marked `required` are held to the same bar.
describe('validateRequiredCapabilityConsumption', () => {
  const accounting = (outcome, reason) => [{ source: 'capability_matrix', outcome, evidence: 'a.md', ...(reason ? { reason } : {}) }]
  const ctx = (capability_applicability, feature_type = 'parity-port') => ({ decision: { capability_applicability, feature_type } })

  it('passes when a required decision consumed evidence', () => {
    expect(validateRequiredCapabilityConsumption({ decisionContext: ctx('required'), accounting: accounting('used') })).toBeNull()
  })

  it.each(['empty', 'unreachable', 'not-applicable'])('fails a required decision on outcome %s', (outcome) => {
    const err = validateRequiredCapabilityConsumption({ decisionContext: ctx('required'), accounting: accounting(outcome, 'r') })
    expect(err.code).toBe('CAPABILITY_REQUIRED_EVIDENCE_NOT_CONSUMED')
  })

  // The behavioral extension: this used to be a parity-port-only gate.
  it('fails a required ENHANCEMENT with nothing consumed, exactly like a parity port', () => {
    expect(validateRequiredCapabilityConsumption({ decisionContext: ctx('required', 'enhancement'), accounting: accounting('empty', 'r') }).code)
      .toBe('CAPABILITY_REQUIRED_EVIDENCE_NOT_CONSUMED')
  })

  it.each(['not-applicable', 'unconfirmed'])('never runs for a %s decision, whatever the feature_type', (applicability) => {
    for (const type of ['parity-port', 'enhancement', 'net-new']) {
      expect(validateRequiredCapabilityConsumption({ decisionContext: ctx(applicability, type), accounting: accounting('empty', 'r') })).toBeNull()
    }
  })

  it('fails closed when the capability entry is missing entirely', () => {
    expect(validateRequiredCapabilityConsumption({ decisionContext: ctx('required'), accounting: [] }).code)
      .toBe('CAPABILITY_REQUIRED_EVIDENCE_NOT_CONSUMED')
  })
})

// Gap 4: spineMatchesStanzas is DELETED. Bare stanza-id overlap was never
// evidence of consumption — `object-type` is simultaneously a taxonomy axis and
// an article stanza id, so a taxonomy-authored dimension credited the article
// and vacuously satisfied the parity-evidence gate. Its successor is
// validateCapabilityProvenance (capabilityProvenance.test.mjs), which requires a
// citation token + matching id + value subset. The Nit-E concern it carried —
// reconstructing a per-axis id with the SAME sanitizer that generates it — now
// lives in the shared spineValueNormalizers.perAxisDimensionId, so the two
// cannot drift.
describe('spineCompletenessContract — the superseded id-overlap credit is gone', () => {
  it('no longer exports spineMatchesStanzas', () => {
    expect(contractModule.spineMatchesStanzas).toBeUndefined()
  })
})

// Ship-blocked fix round 1, P0-C: refine.mjs:515-523 rebuilt the spine from the
// resolver's FRESH output, which is contractually forbidden from authoring
// `spine_contract_version`/`source_accounting` — mergeOperatorOverrides then
// spread that fresh (unstamped) spine, so both fields silently vanished on
// disk, permanently reverting an already-v2 plan to pre-002 on every --refine.
// Fix round 2, Finding 2: the helper no longer carries the STALE
// source_accounting forward either — that block describes evidence as it stood
// at authoring time and goes stale/lying the moment evidence drifts; the refine
// caller re-derives it from CURRENT inputs and attaches it itself. The helper's
// job is now: carry the stamp, strip the resolver-forbidden fields from fresh,
// and carry taxonomy_dispositions only when fresh omits them.
describe('spineCompletenessContract — carryForwardOrchestratorOwnedFields (P0-C, round-2 F2 semantics)', () => {
  const stale = {
    feature_key: 'X',
    spine_contract_version: 2,
    dimensions: [{ id: 'metric-data-type', values: ['Integer'] }],
    platform_matrix: [{ token: 'Library-Report' }],
    taxonomy_dispositions: [{ axis: 'object-type', disposition: 'not-applicable', reason: 'stale reason' }],
    source_accounting: [{ source: 'taxonomy_backstop', outcome: 'used', evidence: 't' }],
  }

  it('carries spine_contract_version forward but NOT the stale source_accounting (round 2, F2: the caller re-derives accounting from current inputs)', () => {
    const fresh = { feature_key: 'X', dimensions: [{ id: 'sort-flow', values: ['enabled'] }], platform_matrix: [] }
    const out = carryForwardOrchestratorOwnedFields(fresh, stale)
    expect(out.spine_contract_version).toBe(2)
    expect(out.source_accounting).toBeUndefined()
    // Fresh dimensions are otherwise untouched.
    expect(out.dimensions).toEqual(fresh.dimensions)
  })

  it('carries taxonomy_dispositions forward ONLY when the fresh output omits the field entirely', () => {
    const freshOmits = { feature_key: 'X', dimensions: [] }
    expect(carryForwardOrchestratorOwnedFields(freshOmits, stale).taxonomy_dispositions).toEqual(stale.taxonomy_dispositions)

    const freshUpdates = { feature_key: 'X', dimensions: [], taxonomy_dispositions: [{ axis: 'render-mode', disposition: 'deferred', reason: 'new reason' }] }
    expect(carryForwardOrchestratorOwnedFields(freshUpdates, stale).taxonomy_dispositions).toEqual(freshUpdates.taxonomy_dispositions)
  })

  // Fix round 2, Finding 5: a resolver emitting `taxonomy_dispositions: []`
  // (an empty array, not an omitted field) defeated the carry-forward — the
  // empty array clobbered the stale rows, the v2 completeness check then
  // failed every non-mechanically-covered axis, and the plan went perpetually
  // stale on every refine round. Empty-fresh + non-empty-stale is treated the
  // same as omitted.
  it('treats an EMPTY-ARRAY fresh taxonomy_dispositions with a non-empty stale set as omitted (carries stale forward, round 2 F5)', () => {
    const freshEmpty = { feature_key: 'X', dimensions: [], taxonomy_dispositions: [] }
    expect(carryForwardOrchestratorOwnedFields(freshEmpty, stale).taxonomy_dispositions).toEqual(stale.taxonomy_dispositions)

    // Both empty (or stale absent): fresh's empty array stands — nothing to carry.
    const staleEmpty = { ...stale, taxonomy_dispositions: [] }
    expect(carryForwardOrchestratorOwnedFields(freshEmpty, staleEmpty).taxonomy_dispositions).toEqual([])
    const staleAbsent = { feature_key: 'X', spine_contract_version: 2 }
    expect(carryForwardOrchestratorOwnedFields(freshEmpty, staleAbsent).taxonomy_dispositions).toEqual([])
  })

  it('strips any spine_contract_version/source_accounting the resolver may have illegally authored (never trusts the fresh value)', () => {
    const freshWithForbiddenFields = {
      feature_key: 'X',
      dimensions: [],
      spine_contract_version: 99,
      source_accounting: [{ source: 'capability_matrix', outcome: 'used', evidence: 'forged' }],
    }
    const out = carryForwardOrchestratorOwnedFields(freshWithForbiddenFields, stale)
    expect(out.spine_contract_version).toBe(2)
    expect(out.source_accounting).toBeUndefined()
  })

  it('a pre-002 stale spine (no v2 fields) stays grandfathered — nothing is added', () => {
    const preO02Stale = { feature_key: 'X', dimensions: [], platform_matrix: [] }
    const fresh = { feature_key: 'X', dimensions: [] }
    const out = carryForwardOrchestratorOwnedFields(fresh, preO02Stale)
    expect(out.spine_contract_version).toBeUndefined()
    expect(out.source_accounting).toBeUndefined()
  })
})

describe('spineCompletenessContract — deriveSourceAccounting (criterion 7, all branches)', () => {
  const taxonomyUsed = { readable: true, path: 'skills/qa-plan-orchestrator/references/interrogation-taxonomy.md' }

  it('emits exactly the three CONTRACT_SOURCES in order', () => {
    const sa = deriveSourceAccounting({
      sibling: { manifest: null, manifestPath: 'output/x/context/sibling_plans_K/_fetch.json' },
      capability: { slug: null, resolvedPath: null, expectedPath: 'skills/qa-plan-orchestrator/references/parity-map.json', dimensions: [], stanzas: [] },
      taxonomy: taxonomyUsed,
    })
    expect(sa.map((e) => e.source)).toEqual(['capability_matrix', 'sibling_plans', 'taxonomy_backstop'])
  })

  it('sibling: absent manifest -> not-applicable with the phase-1 reason; empty/unreachable carry a reason; used with count 0 normalizes to empty', () => {
    const rel = 'output/x/context/sibling_plans_K/_fetch.json'
    const abs = deriveSourceAccounting({ sibling: { manifest: null, manifestPath: rel }, capability: { slug: null, resolvedPath: null, expectedPath: 'p', dimensions: [], stanzas: [] }, taxonomy: taxonomyUsed })
      .find((e) => e.source === 'sibling_plans')
    // Wave F2: this reason string now comes from provenance.deriveSiblingSourceAccounting
    // (delegated to, rather than authored inline, by deriveSiblingAccounting).
    expect(abs).toEqual({ source: 'sibling_plans', outcome: 'not-applicable', evidence: rel, reason: 'phase-1 produced no sibling manifest (grandfathered/pre-lane run)' })

    const empty = deriveSourceAccounting({ sibling: { manifest: { outcome: 'empty' }, manifestPath: rel }, capability: { slug: null, resolvedPath: null, expectedPath: 'p', dimensions: [], stanzas: [] }, taxonomy: taxonomyUsed })
      .find((e) => e.source === 'sibling_plans')
    expect(empty.outcome).toBe('empty')
    expect(empty.reason).toBeTruthy()

    const zeroUsed = deriveSourceAccounting({ sibling: { manifest: { outcome: 'used', count: 0 }, manifestPath: rel }, capability: { slug: null, resolvedPath: null, expectedPath: 'p', dimensions: [], stanzas: [] }, taxonomy: taxonomyUsed })
      .find((e) => e.source === 'sibling_plans')
    expect(zeroUsed.outcome).toBe('empty')

    // Wave F2 (spec §8, acceptance criterion 9): `used` is consumption-based,
    // not manifest-outcome-based — it requires at least one consumedArtifactIds
    // entry (from the caller's validateSiblingProvenance() over the finalized
    // spine's tokens), regardless of manifest.count.
    const used = deriveSourceAccounting({ sibling: { manifest: { outcome: 'used', count: 3 }, manifestPath: rel, consumedArtifactIds: ['111#page'] }, capability: { slug: null, resolvedPath: null, expectedPath: 'p', dimensions: [], stanzas: [] }, taxonomy: taxonomyUsed })
      .find((e) => e.source === 'sibling_plans')
    expect(used).toEqual({ source: 'sibling_plans', outcome: 'used', evidence: rel })
  })

  // Wave F2 (spec §8, acceptance criterion 9): the case the OLD manifest-
  // outcome-mapping credited incorrectly — a manifest reporting outcome:'used'
  // with a non-zero count, but the resolver's spine cited NO valid sibling
  // token at all (consumedArtifactIds is empty), must land on 'empty', not
  // 'used'. "This intentionally differs from the current behavior" (spec §8).
  it('sibling: manifest outcome "used" with no consumed tokens -> "empty" (acceptance criterion 9, never silently credited)', () => {
    const rel = 'output/x/context/sibling_plans_K/_fetch.json'
    const row = deriveSourceAccounting({
      sibling: { manifest: { outcome: 'used', count: 3 }, manifestPath: rel, consumedArtifactIds: [] },
      capability: { slug: null, resolvedPath: null, expectedPath: 'p', dimensions: [], stanzas: [] },
      taxonomy: taxonomyUsed,
    }).find((e) => e.source === 'sibling_plans')
    expect(row.outcome).toBe('empty')
    expect(row.reason).toBeTruthy()
  })

  // Gap 4: `used` is driven by CONSUMED PAIRS, not by stanza-id overlap.
  it('capability: no slug -> not-applicable; slug but unresolved -> unreachable; consumed pairs -> used; resolved + none consumed -> empty', () => {
    const ARTICLE = 'knowledge/domain/capability-matrix-advanced-sort.md'
    const capBase = { expectedPath: 'skills/qa-plan-orchestrator/references/parity-map/X.json' }
    const call = (capability) => deriveSourceAccounting({ sibling: { manifest: null, manifestPath: 'm' }, capability, taxonomy: taxonomyUsed }).find((e) => e.source === 'capability_matrix')

    expect(call({ ...capBase, slug: null, resolvedPath: null, consumed: [] }).outcome).toBe('not-applicable')
    expect(call({ ...capBase, slug: 'advanced-sort', resolvedPath: null, consumed: [] }).outcome).toBe('unreachable')

    const consumed = [{ stanzaId: 'metric-data-type', dimensionId: 'metric-data-type-rows', values: ['Integer'] }]
    const used = call({ slug: 'advanced-sort', resolvedPath: ARTICLE, expectedPath: ARTICLE, consumed })
    expect(used.outcome).toBe('used')
    expect(used.evidence).toBe(ARTICLE)
    // The consumed rows are persisted, dimensionId included — the accounting
    // must say WHICH dimension proved consumption, not just that some did.
    expect(used.consumed).toEqual(consumed)

    const empty = call({ slug: 'advanced-sort', resolvedPath: ARTICLE, expectedPath: ARTICLE, consumed: [] })
    expect(empty.outcome).toBe('empty')
    expect(empty.reason).toMatch(/no spine dimension proved consumption/)
  })

  // The exact Gap 4 false credit, at the accounting boundary: a taxonomy-authored
  // dimension whose id collides with a stanza id consumes nothing, so the article
  // resolves but is `empty` — not `used`.
  it('a resolved article with a name-colliding taxonomy dimension is empty, never used', () => {
    const ARTICLE = 'knowledge/domain/capability-matrix-advanced-sort.md'
    const entry = deriveSourceAccounting({
      sibling: { manifest: null, manifestPath: 'm' },
      capability: { slug: 'advanced-sort', resolvedPath: ARTICLE, expectedPath: ARTICLE, consumed: [] },
      taxonomy: taxonomyUsed,
    }).find((e) => e.source === 'capability_matrix')
    expect(entry.outcome).toBe('empty')
  })

  it('a gatedReason becomes the not-applicable reason (Gap 2: "not required" != "unmapped")', () => {
    const entry = deriveSourceAccounting({
      sibling: { manifest: null, manifestPath: 'm' },
      capability: { slug: null, resolvedPath: null, expectedPath: 'p', consumed: [], gatedReason: 'capability_applicability "not-applicable" (feature_type net-new) — capability lane not required' },
      taxonomy: taxonomyUsed,
    }).find((e) => e.source === 'capability_matrix')
    expect(entry.outcome).toBe('not-applicable')
    expect(entry.reason).toMatch(/capability lane not required/)
  })

  it('taxonomy: readable -> used (never not-applicable); unreadable -> unreachable with a reason', () => {
    const unreadable = deriveSourceAccounting({ sibling: { manifest: null, manifestPath: 'm' }, capability: { slug: null, resolvedPath: null, expectedPath: 'p', dimensions: [], stanzas: [] }, taxonomy: { readable: false, path: 'skills/qa-plan-orchestrator/references/interrogation-taxonomy.md', reason: 'unreadable' } })
      .find((e) => e.source === 'taxonomy_backstop')
    expect(unreadable.outcome).toBe('unreachable')
    expect(unreadable.reason).toBeTruthy()
  })
})

describe('spineCompletenessContract — validateSpineV2 (criteria 2, 4, 6, 9)', () => {
  const AXIS_VALUES = parseTaxonomyAxisValues(TAXONOMY)
  // A spine that covers data-type (+ platform-leg via token) mechanically and
  // disposes the other four axes; source_accounting complete; not parity.
  const okSpine = () => ({
    spine_contract_version: 2,
    dimensions: [{ id: 'metric-data-type', values: ['Integer', 'HTML'] }],
    platform_matrix: [{ token: 'Library-Report', modes: ['authoring'] }],
    taxonomy_dispositions: [
      { axis: 'object-type', disposition: 'not-applicable', reason: 'n/a' },
      { axis: 'structure-permutation', disposition: 'not-applicable', reason: 'n/a' },
      { axis: 'render-mode', disposition: 'deferred', reason: 'later' },
      { axis: 'settings-persistence', disposition: 'not-applicable', reason: 'n/a' },
    ],
    source_accounting: [
      { source: 'capability_matrix', outcome: 'not-applicable', evidence: 'p', reason: 'r' },
      { source: 'sibling_plans', outcome: 'empty', evidence: 'm', reason: 'r' },
      { source: 'taxonomy_backstop', outcome: 'used', evidence: 't' },
    ],
  })
  const ctx = { featureType: 'enhancement', taxonomyAxisValues: AXIS_VALUES }

  it('passes a mechanically-covered + fully-disposed spine', () => {
    expect(validateSpineV2(okSpine(), ctx)).toEqual({ errors: [], warnings: [], hardErrors: [] })
  })

  it('criterion 2: an axis neither covered nor disposed -> error naming the axis', () => {
    const spine = okSpine()
    spine.taxonomy_dispositions = spine.taxonomy_dispositions.filter((r) => r.axis !== 'render-mode')
    const r = validateSpineV2(spine, ctx)
    expect(r.errors.join(' ')).toMatch(/render-mode/)
  })

  it('criterion 1: a taxonomy_dispositions row with an out-of-enum disposition -> error', () => {
    const spine = okSpine()
    spine.taxonomy_dispositions[0].disposition = 'skipped'
    expect(validateSpineV2(spine, ctx).errors.join(' ')).toMatch(/invalid disposition/)
  })

  it('criterion 4: covered row naming a non-existent dimension -> error; not-applicable row with no reason -> error', () => {
    const covered = okSpine()
    covered.taxonomy_dispositions.push({ axis: 'data-type', disposition: 'covered', dimensions: ['ghost'] })
    expect(validateSpineV2(covered, ctx).errors.join(' ')).toMatch(/covered/)

    const noReason = okSpine()
    noReason.taxonomy_dispositions[0] = { axis: 'object-type', disposition: 'not-applicable' }
    expect(validateSpineV2(noReason, ctx).errors.join(' ')).toMatch(/object-type/)
  })

  it('criterion 6: missing source_accounting / a missing contract source / an invalid outcome -> error', () => {
    const none = okSpine(); delete none.source_accounting
    expect(validateSpineV2(none, ctx).errors.join(' ')).toMatch(/source_accounting must be an array/)

    const missing = okSpine(); missing.source_accounting = missing.source_accounting.filter((e) => e.source !== 'sibling_plans')
    expect(validateSpineV2(missing, ctx).errors.join(' ')).toMatch(/missing the "sibling_plans" entry/)

    const bad = okSpine(); bad.source_accounting[0].outcome = 'bogus'
    expect(validateSpineV2(bad, ctx).errors.join(' ')).toMatch(/invalid outcome/)

    const noReason = okSpine(); noReason.source_accounting[1] = { source: 'sibling_plans', outcome: 'empty', evidence: 'm' }
    expect(validateSpineV2(noReason, ctx).errors.join(' ')).toMatch(/missing a reason/)
  })

  // Wave F2 (spec §8, plan Task 17): unknown/rejected/failed/stale-generation
  // sibling provenance references fail Phase 2.5 validation — never silently
  // accepted, regardless of how mechanically complete the rest of the spine is.
  it('sibling provenance: context.siblingProvenanceErrors surfaces as a hard SPINE_SIBLING_PROVENANCE_INVALID error', () => {
    const spine = okSpine()
    const withProvenanceError = {
      ...ctx,
      siblingProvenanceErrors: [{ token: 'sibling:999999#page', artifact_id: '999999#page', reason: 'unknown-or-stale-generation' }],
    }
    const r = validateSpineV2(spine, withProvenanceError)
    expect(r.errors.join(' ')).toMatch(/SPINE_SIBLING_PROVENANCE_INVALID/)
    expect(r.errors.join(' ')).toMatch(/sibling:999999#page/)
  })

  it('sibling provenance: no errors when context.siblingProvenanceErrors is absent/empty', () => {
    expect(validateSpineV2(okSpine(), ctx).errors).toEqual([])
    expect(validateSpineV2(okSpine(), { ...ctx, siblingProvenanceErrors: [] }).errors).toEqual([])
  })

  // I3 (adversarial review): sibling-provenance errors must be exposed as
  // their OWN bucket (`hardErrors`), distinct from taxonomy/source_accounting
  // errors that may otherwise appear in the same `errors` array — this is
  // what lets runPhase2_5.mjs's enforceSpineValidation refuse to degrade them
  // even on a finalized re-entry, while still degrading the softer bucket.
  it('sibling provenance: surfaces in hardErrors distinctly from softer taxonomy/source_accounting errors in the same errors array', () => {
    const spine = okSpine()
    spine.taxonomy_dispositions = spine.taxonomy_dispositions.filter((r) => r.axis !== 'render-mode') // a soft taxonomy error
    const withProvenanceError = {
      ...ctx,
      siblingProvenanceErrors: [{ token: 'sibling:999999#page', artifact_id: '999999#page', reason: 'unknown-or-stale-generation' }],
    }
    const r = validateSpineV2(spine, withProvenanceError)
    expect(r.hardErrors).toHaveLength(1)
    expect(r.hardErrors[0]).toMatch(/SPINE_SIBLING_PROVENANCE_INVALID/)
    // The soft taxonomy error is present in `errors` but NOT in `hardErrors`.
    expect(r.errors.some((e) => /render-mode/.test(e))).toBe(true)
    expect(r.hardErrors.some((e) => /render-mode/.test(e))).toBe(false)
  })

  it('sibling provenance: hardErrors is empty when context.siblingProvenanceErrors is absent/empty, even with other v2 errors present', () => {
    const spine = okSpine()
    spine.taxonomy_dispositions[0].disposition = 'skipped' // a soft, out-of-enum error
    expect(validateSpineV2(spine, ctx).hardErrors).toEqual([])
  })

  // Criterion 9 RETIRED (Task 6, 2026-07-17 capability-evidence-acquisition
  // plan, decision (b)). SPINE_PARITY_EVIDENCE_MISSING used to be emitted here
  // (via the now-deleted evaluateParityGate) on `capabilityApplicability ===
  // 'required' && capabilityEvidenceConsumed === false` — the EXACT same
  // condition validateRequiredCapabilityConsumption (tested above) already
  // gates on. Before Task 6 that real gate only blocked fresh authoring, so
  // this warning served as the visible signal on the finalized-re-entry/
  // refine legs where the hard gate didn't reach. Now that
  // validateRequiredCapabilityConsumption blocks on every leg
  // (runPhase2_5.mjs / refine.mjs), keeping both would be two gates that could
  // disagree about the same fact — retired, not promoted. These three tests
  // now pin the RETIREMENT: validateSpineV2 must never emit
  // SPINE_PARITY_EVIDENCE_MISSING again, for any context shape that used to
  // trigger it (with/without an unconfirmed[] admission, parity-port or
  // enhancement, required or not-applicable).
  it('criterion 9 (retired): a required decision with no consumed evidence no longer warns via validateSpineV2 — with or without an unconfirmed[] admission', () => {
    const ctx = { featureType: 'parity-port', capabilityApplicability: 'required', capabilityEvidenceConsumed: false, taxonomyAxisValues: AXIS_VALUES }

    const withAdmission = okSpine()
    withAdmission.unconfirmed = [{ id: 'a:b', reason: 'gap' }]
    const warn = validateSpineV2(withAdmission, ctx)
    expect(warn.errors).toEqual([])
    expect(warn.warnings.join(' ')).not.toMatch(/SPINE_PARITY_EVIDENCE_MISSING/)

    const noAdmission = validateSpineV2(okSpine(), ctx)
    expect(noAdmission.errors).toEqual([])
    expect(noAdmission.warnings.join(' ')).not.toMatch(/SPINE_PARITY_EVIDENCE_MISSING/)
  })

  it('criterion 9 (retired): an enhancement decided required with no consumed evidence also no longer warns via validateSpineV2', () => {
    const r = validateSpineV2(okSpine(), { featureType: 'enhancement', capabilityApplicability: 'required', capabilityEvidenceConsumed: false, taxonomyAxisValues: AXIS_VALUES })
    expect(r.warnings.join(' ')).not.toMatch(/SPINE_PARITY_EVIDENCE_MISSING/)
  })

  it('criterion 9 (retired): capability_applicability=not-applicable never triggered the gate either, for any feature_type', () => {
    for (const featureType of ['parity-port', 'enhancement', 'net-new']) {
      const noAdmission = okSpine()
      const r = validateSpineV2(noAdmission, { featureType, capabilityApplicability: 'not-applicable', capabilityEvidenceConsumed: false, taxonomyAxisValues: AXIS_VALUES })
      expect(r.errors.join(' ')).not.toMatch(/SPINE_PARITY_EVIDENCE_MISSING/)
      expect(r.warnings.join(' ')).not.toMatch(/SPINE_PARITY_EVIDENCE_MISSING/)
    }
  })
})
