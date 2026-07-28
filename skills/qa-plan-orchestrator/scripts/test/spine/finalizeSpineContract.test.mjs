// Item 4.4 — the ONE shared finalization pipeline (finalizeSpineContract.mjs)
// used by fresh phase 2.5 and --refine. These tests exercise the function
// DIRECTLY (not just through the two callers), pinning:
//   - the 10-step order matters (merge before sanitize/expand/provenance;
//     expand before provenance/accounting; reconciliation runs against
//     exactly the stanza set the caller supplies)
//   - fresh vs refine differ ONLY in stamping policy (step 8)
//   - this function never throws on a business-rule failure (ok:false + diagnostics)
//   - a required decision with zero consumed pairs yields ok:false
import { describe, it, expect } from 'vitest'
import { finalizeSpineContract } from '../../lib/spine/finalizeSpineContract.mjs'

const SLUG = 'capability-matrix-advanced-sort'
const STANZAS = [
  { id: 'metric-data-type', values: ['Integer', 'Long', 'Float', 'Text', 'HTML'], axes: ['rows', 'columns'] },
  { id: 'platform-leg', values: ['Library-Report', 'BI-Web-Report', 'Workstation'], axes: [] },
  { id: 'grid-metric-position', values: ['top', 'bottom'], axes: [] },
]

const emptyCapabilityArticle = { slug: null, resolvedPath: null, expectedPath: 'skills/qa-plan-orchestrator/references/parity-map/X.json', gatedReason: null, stanzas: [] }
const emptySiblingManifest = { manifest: null, manifestPath: 'output/x/context/sibling_plans_X/_fetch.json', manifestError: null }
const readableTaxonomy = { readable: true, path: 'skills/qa-plan-orchestrator/references/interrogation-taxonomy.md', axisValues: {} }

// Every axis mechanically disposed so a v2-stamped spine can pass full
// completeness validation when a test cares about `result.ok`.
const FULL_DISPOSITIONS = [
  { axis: 'data-type', disposition: 'not-applicable', reason: 'fixture' },
  { axis: 'object-type', disposition: 'not-applicable', reason: 'fixture' },
  { axis: 'structure-permutation', disposition: 'not-applicable', reason: 'fixture' },
  { axis: 'render-mode', disposition: 'not-applicable', reason: 'fixture' },
  { axis: 'settings-persistence', disposition: 'not-applicable', reason: 'fixture' },
  { axis: 'platform-leg', disposition: 'not-applicable', reason: 'fixture' },
]

const decisionOf = (fields) => ({ decided: true, source: 'operator-declaration', diagnostics: [], ...fields })

describe('finalizeSpineContract — step order (Item 4.4)', () => {
  it('merges operator overrides BEFORE provenance validation (steps 2 then 5/6): an operator-added platform entry citing a stanza IS validated and CAN be credited', () => {
    const candidateSpine = { feature_key: 'X', dimensions: [], platform_matrix: [] }
    const operatorOverrides = {
      added: [{ token: 'Library-Report', modes: ['authoring'], def: 'd', provenance: `capability:${SLUG}#platform-leg` }],
      excluded: [],
    }
    const result = finalizeSpineContract({
      candidateSpine,
      priorSpine: candidateSpine,
      operatorOverrides,
      decisionContext: { decision: decisionOf({ feature_type: 'enhancement', legacy_reference: null, capability_applicability: 'required' }) },
      capabilityArticle: { slug: SLUG, resolvedPath: 'knowledge/domain/x.md', expectedPath: 'knowledge/domain/x.md', gatedReason: null, stanzas: STANZAS },
      siblingManifest: emptySiblingManifest,
      taxonomy: readableTaxonomy,
      mode: 'fresh',
    })
    expect(result.spine.platform_matrix.map((e) => e.token)).toContain('Library-Report')
    const capEntry = result.spine.source_accounting.find((e) => e.source === 'capability_matrix')
    expect(capEntry.outcome).toBe('used')
    expect(capEntry.consumed).toEqual([{ stanzaId: 'platform-leg', dimensionId: 'platform:Library-Report', values: ['Library-Report'] }])
  })

  it('merges BEFORE sanitize (steps 2 then 3): an operator-added platform token never seen by the resolver still gets ";" stripped', () => {
    const candidateSpine = { feature_key: 'X', dimensions: [], platform_matrix: [] }
    const operatorOverrides = { added: [{ token: 'Workstation; DROP-Report', modes: ['authoring; DROP'], def: 'd' }], excluded: [] }
    const result = finalizeSpineContract({
      candidateSpine, priorSpine: candidateSpine, operatorOverrides,
      decisionContext: { decision: decisionOf({ feature_type: 'net-new', legacy_reference: null, capability_applicability: 'not-applicable' }) },
      capabilityArticle: emptyCapabilityArticle, siblingManifest: emptySiblingManifest, taxonomy: readableTaxonomy,
      mode: 'fresh',
    })
    expect(result.spine.platform_matrix.some((e) => e.token.includes(';'))).toBe(false)
    expect(result.spine.platform_matrix.map((e) => e.token)).toContain('Workstation DROP-Report')
    expect(result.spine.platform_matrix.find((e) => e.token === 'Workstation DROP-Report').modes).toEqual(['authoring DROP'])
  })

  it('expands per-axis (step 4) BEFORE provenance/accounting (5/6/7): the resolver emits ONE multi-axis dimension, and the EXPANDED dimensions are what gets validated, credited, and persisted', () => {
    const spine = {
      feature_key: 'X',
      dimensions: [{ id: 'metric-data-type', values: ['Integer', 'Long'], source: `capability:${SLUG}#metric-data-type`, status: 'confirmed', axes: null }],
      platform_matrix: [],
    }
    const result = finalizeSpineContract({
      candidateSpine: spine, priorSpine: spine, operatorOverrides: { added: [], excluded: [] },
      decisionContext: { decision: decisionOf({ feature_type: 'parity-port', legacy_reference: 'Workstation', capability_applicability: 'required' }) },
      capabilityArticle: { slug: SLUG, resolvedPath: 'x.md', expectedPath: 'x.md', gatedReason: null, stanzas: STANZAS },
      siblingManifest: emptySiblingManifest, taxonomy: readableTaxonomy,
      mode: 'fresh',
    })
    const ids = result.spine.dimensions.map((d) => d.id)
    expect(ids).toEqual(expect.arrayContaining(['metric-data-type-rows', 'metric-data-type-columns']))
    expect(ids).not.toContain('metric-data-type')
    expect(result.diagnostics.capabilityErrors).toEqual([])
    const capEntry = result.spine.source_accounting.find((e) => e.source === 'capability_matrix')
    expect(capEntry.outcome).toBe('used')
    expect(capEntry.consumed).toHaveLength(2)
  })

  it('reconciliation (5/6) runs against exactly the stanza set the caller supplies — a value already removed upstream (Item 3.5 subtraction) can never sneak back in as consumed', () => {
    // Simulates the caller having already run subtractUnconfirmedValues before
    // calling finalizeSpineContract: 'bottom' is simply absent here, as if the
    // article moved it to `## Unconfirmed`.
    const postSubtractionStanzas = [{ id: 'grid-metric-position', values: ['top'], axes: [] }]
    const spine = {
      feature_key: 'X',
      dimensions: [{ id: 'grid-metric-position', values: ['top', 'bottom'], source: `capability:${SLUG}#grid-metric-position`, status: 'confirmed' }],
      platform_matrix: [],
    }
    const result = finalizeSpineContract({
      candidateSpine: spine, priorSpine: spine, operatorOverrides: { added: [], excluded: [] },
      decisionContext: { decision: decisionOf({ feature_type: 'parity-port', legacy_reference: 'Workstation', capability_applicability: 'required' }) },
      capabilityArticle: { slug: SLUG, resolvedPath: 'x.md', expectedPath: 'x.md', gatedReason: null, stanzas: postSubtractionStanzas },
      siblingManifest: emptySiblingManifest, taxonomy: readableTaxonomy,
      mode: 'fresh',
    })
    // Atomic per row (capabilityProvenance.mjs): one out-of-scope value in the
    // row rejects the WHOLE row rather than partially crediting 'top'.
    expect(result.diagnostics.capabilityErrors).toEqual([
      expect.objectContaining({ dimensionId: 'grid-metric-position', reason: expect.stringMatching(/values-not-subset/) }),
    ])
    expect(result.ok).toBe(false)
  })
})

describe('finalizeSpineContract — fresh vs refine differ only in stamping policy (step 8)', () => {
  it('fresh mode always stamps spine_contract_version + source_accounting, even with no prior spine at all', () => {
    const spine = { feature_key: 'X', dimensions: [], platform_matrix: [] }
    const result = finalizeSpineContract({
      candidateSpine: spine, priorSpine: null, operatorOverrides: { added: [], excluded: [] },
      decisionContext: { decision: decisionOf({ feature_type: 'net-new', legacy_reference: null, capability_applicability: 'not-applicable' }) },
      capabilityArticle: emptyCapabilityArticle, siblingManifest: emptySiblingManifest, taxonomy: readableTaxonomy,
      mode: 'fresh',
    })
    expect(result.spine.spine_contract_version).toBe(2)
    expect(Array.isArray(result.spine.source_accounting)).toBe(true)
  })

  it('refine mode never upgrades a grandfathered (pre-002) spine — no stamp when the prior spine never carried one', () => {
    const spine = { feature_key: 'X', dimensions: [], platform_matrix: [] }
    const result = finalizeSpineContract({
      candidateSpine: spine, priorSpine: spine, operatorOverrides: { added: [], excluded: [] },
      decisionContext: { decision: decisionOf({ feature_type: 'net-new', legacy_reference: null, capability_applicability: 'not-applicable' }) },
      capabilityArticle: emptyCapabilityArticle, siblingManifest: emptySiblingManifest, taxonomy: readableTaxonomy,
      mode: 'refine',
    })
    expect(result.spine.spine_contract_version).toBeUndefined()
    expect(result.spine.source_accounting).toBeUndefined()
  })

  it('refine mode re-derives source_accounting from CURRENT inputs (never carries forward stale bytes) once the prior spine already carries the v2 stamp', () => {
    const priorSpine = {
      feature_key: 'X', dimensions: [], platform_matrix: [], spine_contract_version: 2,
      source_accounting: [{ source: 'capability_matrix', outcome: 'unreachable', evidence: 'x', reason: 'stale — article missing at authoring time' }],
    }
    // The resolver's fresh re-resolution is contractually forbidden from
    // authoring spine_contract_version/source_accounting — this is what it
    // actually looks like: neither field present.
    const freshResolved = { feature_key: 'X', dimensions: [], platform_matrix: [] }
    const result = finalizeSpineContract({
      candidateSpine: freshResolved, priorSpine, operatorOverrides: { added: [], excluded: [] },
      decisionContext: { decision: decisionOf({ feature_type: 'net-new', legacy_reference: null, capability_applicability: 'not-applicable' }) },
      capabilityArticle: emptyCapabilityArticle, siblingManifest: emptySiblingManifest, taxonomy: readableTaxonomy,
      mode: 'refine',
    })
    expect(result.spine.spine_contract_version).toBe(2)
    const capEntry = result.spine.source_accounting.find((e) => e.source === 'capability_matrix')
    expect(capEntry.outcome).toBe('not-applicable')
    expect(capEntry.reason).not.toMatch(/stale — article missing/)
  })
})

describe('finalizeSpineContract — ok:false never throws', () => {
  it('a null candidateSpine returns ok:false with a typed diagnostic instead of throwing', () => {
    const call = () => finalizeSpineContract({
      candidateSpine: null, priorSpine: null, operatorOverrides: { added: [], excluded: [] },
      decisionContext: { decision: decisionOf({ feature_type: 'net-new', legacy_reference: null, capability_applicability: 'not-applicable' }) },
      capabilityArticle: emptyCapabilityArticle, siblingManifest: {}, taxonomy: {}, mode: 'fresh',
    })
    expect(call).not.toThrow()
    const result = call()
    expect(result.ok).toBe(false)
    expect(result.diagnostics.errors).toEqual(['spine is not an object'])
    expect(result.diagnostics.capabilityErrors).toEqual([])
    expect(result.diagnostics.requiredConsumption).toBeNull()
  })

  it('a non-object (string) candidateSpine also degrades to ok:false rather than throwing', () => {
    const call = () => finalizeSpineContract({
      candidateSpine: 'not-a-spine', priorSpine: null, operatorOverrides: { added: [], excluded: [] },
      decisionContext: { decision: decisionOf({ feature_type: 'net-new', legacy_reference: null, capability_applicability: 'not-applicable' }) },
      capabilityArticle: emptyCapabilityArticle, siblingManifest: {}, taxonomy: {}, mode: 'refine',
    })
    expect(call).not.toThrow()
    expect(call().ok).toBe(false)
  })

  it('a spoofed capability citation (copied token on an unrelated dimension) returns ok:false with capabilityErrors populated, never throws', () => {
    const spine = {
      feature_key: 'X',
      dimensions: [{ id: 'unrelated-security-mode', values: ['fabricated'], source: `capability:${SLUG}#metric-data-type` }],
      platform_matrix: [],
    }
    const call = () => finalizeSpineContract({
      candidateSpine: spine, priorSpine: spine, operatorOverrides: { added: [], excluded: [] },
      decisionContext: { decision: decisionOf({ feature_type: 'parity-port', legacy_reference: 'Workstation', capability_applicability: 'required' }) },
      capabilityArticle: { slug: SLUG, resolvedPath: 'x.md', expectedPath: 'x.md', gatedReason: null, stanzas: STANZAS },
      siblingManifest: emptySiblingManifest, taxonomy: readableTaxonomy,
      mode: 'fresh',
    })
    expect(call).not.toThrow()
    const result = call()
    expect(result.ok).toBe(false)
    expect(result.diagnostics.capabilityErrors).toEqual([
      expect.objectContaining({ dimensionId: 'unrelated-security-mode', reason: expect.stringMatching(/id-mismatch/) }),
    ])
  })
})

describe('finalizeSpineContract — required means consumed (ADR 0025 §3)', () => {
  it('a required decision with zero consumed capability pairs yields ok:false with a typed CAPABILITY_REQUIRED_EVIDENCE_NOT_CONSUMED diagnostic', () => {
    const spine = { feature_key: 'X', dimensions: [], platform_matrix: [] }
    const result = finalizeSpineContract({
      candidateSpine: spine, priorSpine: spine, operatorOverrides: { added: [], excluded: [] },
      decisionContext: { decision: decisionOf({ feature_type: 'parity-port', legacy_reference: 'Workstation', capability_applicability: 'required' }) },
      capabilityArticle: { slug: SLUG, resolvedPath: 'x.md', expectedPath: 'x.md', gatedReason: null, stanzas: STANZAS },
      siblingManifest: emptySiblingManifest, taxonomy: readableTaxonomy,
      mode: 'fresh',
    })
    expect(result.ok).toBe(false)
    expect(result.diagnostics.requiredConsumption).toMatchObject({ code: 'CAPABILITY_REQUIRED_EVIDENCE_NOT_CONSUMED' })
  })

  it('the SAME zero-consumption shape is not-applicable in the decision -> requiredConsumption is null and the gate never fires (given otherwise-complete taxonomy coverage)', () => {
    const spine = {
      feature_key: 'X', dimensions: [], platform_matrix: [{ token: 'Library-Report', modes: ['authoring'], def: 'd' }],
      taxonomy_dispositions: FULL_DISPOSITIONS,
    }
    const result = finalizeSpineContract({
      candidateSpine: spine, priorSpine: spine, operatorOverrides: { added: [], excluded: [] },
      decisionContext: { decision: decisionOf({ feature_type: 'net-new', legacy_reference: null, capability_applicability: 'not-applicable' }) },
      capabilityArticle: emptyCapabilityArticle, siblingManifest: emptySiblingManifest, taxonomy: readableTaxonomy,
      mode: 'fresh',
    })
    expect(result.diagnostics.requiredConsumption).toBeNull()
    expect(result.ok).toBe(true)
  })

  it('required + at least one consumed pair finalizes ok (given otherwise-complete taxonomy coverage)', () => {
    const spine = {
      feature_key: 'X',
      dimensions: [{ id: 'grid-metric-position', values: ['top'], source: `capability:${SLUG}#grid-metric-position`, status: 'confirmed' }],
      platform_matrix: [{ token: 'Library-Report', modes: ['authoring'], def: 'd' }],
      taxonomy_dispositions: FULL_DISPOSITIONS,
    }
    const result = finalizeSpineContract({
      candidateSpine: spine, priorSpine: spine, operatorOverrides: { added: [], excluded: [] },
      decisionContext: { decision: decisionOf({ feature_type: 'enhancement', legacy_reference: null, capability_applicability: 'required' }) },
      capabilityArticle: { slug: SLUG, resolvedPath: 'x.md', expectedPath: 'x.md', gatedReason: null, stanzas: STANZAS },
      siblingManifest: emptySiblingManifest, taxonomy: readableTaxonomy,
      mode: 'fresh',
    })
    expect(result.diagnostics.requiredConsumption).toBeNull()
    expect(result.ok).toBe(true)
  })
})

describe('finalizeSpineContract — decision fields travel on the spine for both modes', () => {
  it('stamps feature_type/legacy_reference/capability_applicability onto the persisted spine', () => {
    const spine = { feature_key: 'X', dimensions: [], platform_matrix: [] }
    const result = finalizeSpineContract({
      candidateSpine: spine, priorSpine: spine, operatorOverrides: { added: [], excluded: [] },
      decisionContext: { decision: decisionOf({ feature_type: 'parity-port', legacy_reference: 'Workstation', capability_applicability: 'not-applicable' }) },
      capabilityArticle: emptyCapabilityArticle, siblingManifest: emptySiblingManifest, taxonomy: readableTaxonomy,
      mode: 'fresh',
    })
    expect(result.spine.feature_type).toBe('parity-port')
    expect(result.spine.legacy_reference).toBe('Workstation')
    expect(result.spine.capability_applicability).toBe('not-applicable')
  })
})

describe('finalizeSpineContract — pendingReview stamping (Item 5.5)', () => {
  it('is a no-op when decisionContext.pendingReview is absent: no row stamped, no top-level marker', () => {
    const spine = {
      feature_key: 'X',
      dimensions: [{ id: 'grid-metric-position', values: ['top'], source: `capability:${SLUG}#grid-metric-position`, status: 'confirmed' }],
      platform_matrix: [],
    }
    const result = finalizeSpineContract({
      candidateSpine: spine, priorSpine: spine, operatorOverrides: { added: [], excluded: [] },
      decisionContext: { decision: decisionOf({ feature_type: 'enhancement', legacy_reference: null, capability_applicability: 'required' }) },
      capabilityArticle: { slug: SLUG, resolvedPath: 'x.md', expectedPath: 'x.md', gatedReason: null, stanzas: STANZAS },
      siblingManifest: emptySiblingManifest, taxonomy: readableTaxonomy,
      mode: 'fresh',
    })
    expect(result.spine.dimensions.some((d) => d.evidence_status)).toBe(false)
    const capEntry = result.spine.source_accounting.find((e) => e.source === 'capability_matrix')
    expect(capEntry.evidence_status).toBeUndefined()
    expect(result.spine.capability_draft_pending_review).toBeUndefined()
  })

  it('stamps the spine top-level capability_draft_pending_review AND evidence_status:draft-pending-review on every capability-consumed dimension/platform row and the accounting entry when decisionContext.pendingReview is set', () => {
    const spine = {
      feature_key: 'X',
      dimensions: [{ id: 'grid-metric-position', values: ['top'], source: `capability:${SLUG}#grid-metric-position`, status: 'confirmed' }],
      platform_matrix: [{ token: 'Library-Report', provenance: `capability:${SLUG}#platform-leg`, modes: ['authoring'], def: 'd' }],
    }
    const result = finalizeSpineContract({
      candidateSpine: spine, priorSpine: spine, operatorOverrides: { added: [], excluded: [] },
      decisionContext: {
        decision: decisionOf({ feature_type: 'enhancement', legacy_reference: null, capability_applicability: 'required' }),
        pendingReview: { slug: SLUG, path: `knowledge/domain/${SLUG}.md` },
      },
      capabilityArticle: { slug: SLUG, resolvedPath: 'x.md', expectedPath: 'x.md', gatedReason: null, stanzas: STANZAS },
      siblingManifest: emptySiblingManifest, taxonomy: readableTaxonomy,
      mode: 'fresh',
    })
    expect(result.spine.capability_draft_pending_review).toEqual({ slug: SLUG, path: `knowledge/domain/${SLUG}.md` })
    const dim = result.spine.dimensions.find((d) => d.id === 'grid-metric-position')
    expect(dim.evidence_status).toBe('draft-pending-review')
    const platformEntry = result.spine.platform_matrix.find((e) => e.token === 'Library-Report')
    expect(platformEntry.evidence_status).toBe('draft-pending-review')
    const capEntry = result.spine.source_accounting.find((e) => e.source === 'capability_matrix')
    expect(capEntry.evidence_status).toBe('draft-pending-review')
  })

  it('clears a stale top-level capability_draft_pending_review marker once the article is promoted (pendingReview absent this round)', () => {
    const spine = {
      feature_key: 'X',
      capability_draft_pending_review: { slug: SLUG, path: `knowledge/domain/${SLUG}.md` },
      dimensions: [{ id: 'grid-metric-position', values: ['top'], source: `capability:${SLUG}#grid-metric-position`, status: 'confirmed', evidence_status: 'draft-pending-review' }],
      platform_matrix: [],
    }
    const result = finalizeSpineContract({
      candidateSpine: spine, priorSpine: spine, operatorOverrides: { added: [], excluded: [] },
      decisionContext: { decision: decisionOf({ feature_type: 'enhancement', legacy_reference: null, capability_applicability: 'required' }) },
      capabilityArticle: { slug: SLUG, resolvedPath: 'x.md', expectedPath: 'x.md', gatedReason: null, stanzas: STANZAS },
      siblingManifest: emptySiblingManifest, taxonomy: readableTaxonomy,
      mode: 'fresh',
    })
    expect(result.spine.capability_draft_pending_review).toBeUndefined()
    expect('capability_draft_pending_review' in result.spine).toBe(false)
  })
})

// TODOS.md "## Tests": the `siblingPlansDisabled() ? null : siblingManifest.manifest`
// call site inside buildFinalResult had no direct test. The predicate itself is
// pinned by spineResolverPromptBlocks.test.mjs and the prompt block that reads it
// is pinned there too, but THIS branch — the one that decides whether an uncited
// sibling selection is reported as SIBLING_EVIDENCE_NOT_CITED — was exercised only
// end to end. It is the switch that made the BCIN-8194 backtest run (FQPO_NO_SIBLING_PLANS=1)
// legible: with siblings withheld the manifest's selections were never put in front
// of the resolver, so an uncited selection is the switch working, not evidence ignored.
describe('finalizeSpineContract — FQPO_NO_SIBLING_PLANS nulls the manifest for the consumption check', () => {
  const SIBLING_MANIFEST_WITH_SELECTIONS = {
    manifest: { selected: [{ feature_key: 'BCIN-1', artifact_ids: ['sib-a1', 'sib-a2'] }] },
    manifestPath: 'output/x/context/sibling_plans_X/_fetch.json',
    manifestError: null,
  }

  function finalizeWithUncitedSiblings() {
    const candidateSpine = { feature_key: 'X', dimensions: [], platform_matrix: [] }
    return finalizeSpineContract({
      candidateSpine,
      priorSpine: candidateSpine,
      operatorOverrides: { added: [], excluded: [] },
      decisionContext: { decision: decisionOf({ feature_type: 'net-new', legacy_reference: null, capability_applicability: 'not-applicable' }) },
      capabilityArticle: emptyCapabilityArticle,
      siblingManifest: SIBLING_MANIFEST_WITH_SELECTIONS,
      taxonomy: readableTaxonomy,
      mode: 'fresh',
    })
  }

  const withEnv = (value, fn) => {
    const previous = process.env.FQPO_NO_SIBLING_PLANS
    if (value === undefined) delete process.env.FQPO_NO_SIBLING_PLANS
    else process.env.FQPO_NO_SIBLING_PLANS = value
    try { return fn() } finally {
      if (previous === undefined) delete process.env.FQPO_NO_SIBLING_PLANS
      else process.env.FQPO_NO_SIBLING_PLANS = previous
    }
  }

  it('reports SIBLING_EVIDENCE_NOT_CITED when siblings were offered and none was cited (flag off)', () => {
    const result = withEnv(undefined, finalizeWithUncitedSiblings)
    expect(result.diagnostics.siblingConsumption).not.toBeNull()
    expect(result.diagnostics.siblingConsumption.code).toBe('SIBLING_EVIDENCE_NOT_CITED')
    expect(result.diagnostics.siblingConsumption.message).toContain('selected 2 artifact(s)')
  })

  it('reports nothing for the SAME inputs when the operator withheld siblings (flag on)', () => {
    const result = withEnv('1', finalizeWithUncitedSiblings)
    expect(result.diagnostics.siblingConsumption).toBeNull()
  })

  it('treats a falsy flag value as siblings-enabled', () => {
    expect(withEnv('0', finalizeWithUncitedSiblings).diagnostics.siblingConsumption?.code).toBe('SIBLING_EVIDENCE_NOT_CITED')
    expect(withEnv('', finalizeWithUncitedSiblings).diagnostics.siblingConsumption?.code).toBe('SIBLING_EVIDENCE_NOT_CITED')
  })

  it('nulls only the consumption check\'s view — source_accounting still records the real manifest outcome', () => {
    const off = withEnv(undefined, finalizeWithUncitedSiblings)
    const on = withEnv('1', finalizeWithUncitedSiblings)
    const siblingRow = (r) => r.spine.source_accounting.find((e) => e.source === 'sibling_plans')
    expect(siblingRow(on)).toEqual(siblingRow(off))
  })
})
