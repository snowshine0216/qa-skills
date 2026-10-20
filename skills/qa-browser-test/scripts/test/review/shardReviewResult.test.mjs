// Task 14 (Increment 3) Step 1/2 — failing schema + scoring tests for the
// structured per-shard/header qualitative review result. See
// .superpowers/sdd/task-14-brief.md for the full canonical-result union
// contract this module must enforce.

import { describe, it, expect } from 'vitest'
import {
  validateShardReviewResult, reviewInputFingerprint, computeReviewScore,
  classifyHeaderBlock, aggregateReviewReport,
} from '../../lib/review/shardReviewResult.mjs'
import { localApplicableRubrics, headerApplicableRubrics, scoreReview, buildRubrics } from '../../lib/review/reviewRubrics.mjs'

const SHA_A = 'a'.repeat(64)
const SHA_B = 'b'.repeat(64)
const SHA_C = 'c'.repeat(64)
const SHA_D = 'd'.repeat(64)
const SHA_E = 'e'.repeat(64)
const SHA_F = 'f'.repeat(64)

function validInputHashes(overrides = {}) {
  return {
    target_sha256: SHA_A,
    header_sha256: SHA_B,
    manifest_slice_sha256: SHA_C,
    source_slice_sha256: SHA_D,
    objects_slice_sha256: SHA_E,
    rubric_sha256: SHA_F,
    ...overrides,
  }
}

function localScoresAllTen() {
  return Object.fromEntries(localApplicableRubrics().map((r) => [r.id, 10]))
}

// Unambiguously below the PASS threshold regardless of weight distribution.
function localScoresFailing() {
  return Object.fromEntries(localApplicableRubrics().map((r) => [r.id, 3]))
}

function headerScoresAllTen() {
  return Object.fromEntries(headerApplicableRubrics().map((r) => [r.id, 10]))
}

function headerScoresFailing() {
  return Object.fromEntries(headerApplicableRubrics().map((r) => [r.id, 3]))
}

function validLocalResult(overrides = {}) {
  return {
    target: { kind: 'shard', shard_id: 'library-01' },
    input_hashes: validInputHashes(),
    scores: localScoresAllTen(),
    findings: [],
    verdict: 'PASS',
    ...overrides,
  }
}

function validHeaderResult(overrides = {}) {
  return {
    target: { kind: 'header' },
    // For a header review, target_sha256 === header_sha256 (both hash header.md).
    input_hashes: validInputHashes({ target_sha256: SHA_B }),
    scores: headerScoresAllTen(),
    findings: [],
    verdict: 'PASS',
    ...overrides,
  }
}

describe('validateShardReviewResult — closed discriminated union', () => {
  it('accepts a valid local (shard) result', () => {
    const out = validateShardReviewResult(validLocalResult())
    expect(out.ok).toBe(true)
    expect(out.result.target).toEqual({ kind: 'shard', shard_id: 'library-01' })
  })

  it('accepts a valid header result', () => {
    const out = validateShardReviewResult(validHeaderResult())
    expect(out.ok).toBe(true)
    expect(out.result.target).toEqual({ kind: 'header' })
  })

  it('rejects an unknown top-level key', () => {
    const out = validateShardReviewResult({ ...validLocalResult(), extra_field: 'nope' })
    expect(out.ok).toBe(false)
    expect(out.errors.join(' ')).toMatch(/extra_field/)
  })

  it('rejects a missing top-level key', () => {
    const { verdict, ...rest } = validLocalResult()
    const out = validateShardReviewResult(rest)
    expect(out.ok).toBe(false)
    expect(out.errors.join(' ')).toMatch(/verdict/)
  })

  it('rejects a header target carrying a shard_id (header target must be exactly {kind})', () => {
    const out = validateShardReviewResult(validHeaderResult({ target: { kind: 'header', shard_id: 'library-01' } }))
    expect(out.ok).toBe(false)
    expect(out.errors.join(' ')).toMatch(/shard_id/)
  })

  it('rejects a shard target missing shard_id', () => {
    const out = validateShardReviewResult(validLocalResult({ target: { kind: 'shard' } }))
    expect(out.ok).toBe(false)
  })

  it('rejects an unrecognized target.kind', () => {
    const out = validateShardReviewResult(validLocalResult({ target: { kind: 'bogus', shard_id: 'library-01' } }))
    expect(out.ok).toBe(false)
  })

  it('rejects a local finding without shard ownership (missing shard_id)', () => {
    const out = validateShardReviewResult(validLocalResult({
      verdict: 'FAIL',
      scores: localScoresFailing(),
      findings: [{ rubric_id: 'step_specificity', message: 'too vague', unit_ids: [] }],
    }))
    expect(out.ok).toBe(false)
    expect(out.errors.join(' ')).toMatch(/shard_id/)
  })

  it('rejects a local finding whose shard_id does not match the target shard', () => {
    const out = validateShardReviewResult(validLocalResult({
      verdict: 'FAIL',
      scores: localScoresFailing(),
      findings: [{ rubric_id: 'step_specificity', message: 'too vague', shard_id: 'library-02', unit_ids: [] }],
    }))
    expect(out.ok).toBe(false)
  })

  it('rejects a local finding naming a unit ID outside the shard', () => {
    const out = validateShardReviewResult(validLocalResult({
      verdict: 'FAIL',
      scores: localScoresFailing(),
      findings: [{ rubric_id: 'step_specificity', message: 'too vague', shard_id: 'library-01', unit_ids: ['unit-outside'] }],
    }), { shardUnitIds: ['unit-a', 'unit-b'] })
    expect(out.ok).toBe(false)
    expect(out.errors.join(' ')).toMatch(/unit-outside/)
  })

  it('accepts a local finding naming a unit ID that IS in the shard', () => {
    const out = validateShardReviewResult(validLocalResult({
      verdict: 'FAIL',
      scores: localScoresFailing(),
      findings: [{ rubric_id: 'step_specificity', message: 'too vague', shard_id: 'library-01', unit_ids: ['unit-a'] }],
    }), { shardUnitIds: ['unit-a', 'unit-b'] })
    expect(out.ok).toBe(true)
  })

  it('rejects an unknown shard ID against a supplied known-shard list', () => {
    const out = validateShardReviewResult(validLocalResult({ target: { kind: 'shard', shard_id: 'ghost-shard' } }), {
      knownShardIds: ['library-01', 'biweb-01'],
    })
    expect(out.ok).toBe(false)
    expect(out.errors.join(' ')).toMatch(/ghost-shard/)
  })

  it('rejects a header finding carrying a shard_id', () => {
    const out = validateShardReviewResult(validHeaderResult({
      verdict: 'FAIL',
      scores: headerScoresFailing(),
      findings: [{ rubric_id: 'object_inventory', message: 'missing prereq', classification: 'source_data', unit_ids: [], shard_id: 'library-01' }],
    }))
    expect(out.ok).toBe(false)
  })

  it('rejects a header finding with a non-empty unit_ids array', () => {
    const out = validateShardReviewResult(validHeaderResult({
      verdict: 'FAIL',
      scores: headerScoresFailing(),
      findings: [{ rubric_id: 'object_inventory', message: 'missing prereq', classification: 'source_data', unit_ids: ['x'] }],
    }))
    expect(out.ok).toBe(false)
  })

  it('rejects a header finding with an invalid classification value', () => {
    const out = validateShardReviewResult(validHeaderResult({
      verdict: 'FAIL',
      scores: headerScoresFailing(),
      findings: [{ rubric_id: 'object_inventory', message: 'missing prereq', classification: 'not_a_real_value', unit_ids: [] }],
    }))
    expect(out.ok).toBe(false)
  })

  it('rejects a header finding missing classification entirely', () => {
    const out = validateShardReviewResult(validHeaderResult({
      verdict: 'FAIL',
      scores: headerScoresFailing(),
      findings: [{ rubric_id: 'object_inventory', message: 'missing prereq', unit_ids: [] }],
    }))
    expect(out.ok).toBe(false)
  })

  it('rejects malformed scores — missing an applicable rubric id', () => {
    const scores = localScoresAllTen()
    delete scores.step_specificity
    const out = validateShardReviewResult(validLocalResult({ scores }))
    expect(out.ok).toBe(false)
    expect(out.errors.join(' ')).toMatch(/step_specificity/)
  })

  it('rejects malformed scores — an extra, non-applicable rubric id for the header target', () => {
    const out = validateShardReviewResult(validHeaderResult({ scores: { ...headerScoresAllTen(), step_specificity: 10 } }))
    expect(out.ok).toBe(false)
    expect(out.errors.join(' ')).toMatch(/step_specificity/)
  })

  it('rejects a non-finite score value', () => {
    const out = validateShardReviewResult(validLocalResult({ scores: { ...localScoresAllTen(), step_specificity: NaN } }))
    expect(out.ok).toBe(false)
  })

  it('rejects an out-of-range score value (> 10)', () => {
    const out = validateShardReviewResult(validLocalResult({ scores: { ...localScoresAllTen(), step_specificity: 11 } }))
    expect(out.ok).toBe(false)
  })

  it('rejects an out-of-range score value (< 0)', () => {
    const out = validateShardReviewResult(validLocalResult({ scores: { ...localScoresAllTen(), step_specificity: -1 } }))
    expect(out.ok).toBe(false)
  })

  it('rejects free-form Markdown instead of the structured object', () => {
    const out = validateShardReviewResult('# Review\n\nLooks good, PASS.')
    expect(out.ok).toBe(false)
  })

  it('rejects a missing input_hashes key', () => {
    const { manifest_slice_sha256, ...rest } = validInputHashes()
    const out = validateShardReviewResult(validLocalResult({ input_hashes: rest }))
    expect(out.ok).toBe(false)
    expect(out.errors.join(' ')).toMatch(/manifest_slice_sha256/)
  })

  it('rejects an unknown key inside input_hashes', () => {
    const out = validateShardReviewResult(validLocalResult({ input_hashes: validInputHashes({ bogus_hash: SHA_A }) }))
    expect(out.ok).toBe(false)
  })

  it('rejects a non-hex input_hash value', () => {
    const out = validateShardReviewResult(validLocalResult({ input_hashes: validInputHashes({ target_sha256: 'not-a-hash' }) }))
    expect(out.ok).toBe(false)
  })

  it('rejects a verdict/score disagreement (claims PASS but scores compute to FAIL)', () => {
    const out = validateShardReviewResult(validLocalResult({
      scores: Object.fromEntries(localApplicableRubrics().map((r) => [r.id, 2])),
      verdict: 'PASS',
    }))
    expect(out.ok).toBe(false)
    expect(out.errors.join(' ')).toMatch(/verdict/)
  })

  it('rejects an unrecognized verdict literal', () => {
    const out = validateShardReviewResult(validLocalResult({ verdict: 'MAYBE' }))
    expect(out.ok).toBe(false)
  })

  it('canonicalizes a valid result to a plain, deep-equal object (no extraneous prototype state)', () => {
    const raw = validLocalResult()
    const out = validateShardReviewResult(raw)
    expect(out.result).toEqual(raw)
    expect(out.result).not.toBe(raw)
  })
})

describe('reviewInputFingerprint', () => {
  const materials = {
    targetBytes: 'shard text',
    headerBytes: 'header text',
    manifestSliceBytes: '{"units":[]}',
    sourceSliceBytes: '{"scenarios":[]}',
    objectsSliceBytes: '{"objects":[]}',
    rubricBytes: '{"rubrics":[]}',
  }

  it('is a pure function of its six inputs — same inputs, same six sha256-hex hashes', () => {
    const a = reviewInputFingerprint(materials)
    const b = reviewInputFingerprint({ ...materials })
    expect(a).toEqual(b)
    for (const key of ['target_sha256', 'header_sha256', 'manifest_slice_sha256', 'source_slice_sha256', 'objects_slice_sha256', 'rubric_sha256']) {
      expect(a[key]).toMatch(/^[0-9a-f]{64}$/)
    }
  })

  it('changes target_sha256 (only) when targetBytes changes', () => {
    const a = reviewInputFingerprint(materials)
    const b = reviewInputFingerprint({ ...materials, targetBytes: 'different shard text' })
    expect(b.target_sha256).not.toBe(a.target_sha256)
    expect(b.header_sha256).toBe(a.header_sha256)
    expect(b.manifest_slice_sha256).toBe(a.manifest_slice_sha256)
  })

  it('changes rubric_sha256 (only) when rubricBytes changes', () => {
    const a = reviewInputFingerprint(materials)
    const b = reviewInputFingerprint({ ...materials, rubricBytes: '{"rubrics":["changed"]}' })
    expect(b.rubric_sha256).not.toBe(a.rubric_sha256)
    expect(b.target_sha256).toBe(a.target_sha256)
  })
})

describe('computeReviewScore', () => {
  it('local: all applicable rubrics at 10 -> weighted score 10, PASS', () => {
    const rubrics = localApplicableRubrics()
    const { score, verdict } = computeReviewScore({ scores: Object.fromEntries(rubrics.map((r) => [r.id, 10])), rubrics })
    expect(score).toBe(10)
    expect(verdict).toBe('PASS')
  })

  it('local: all applicable rubrics at 6 -> FAIL (below 7 regardless of weight distribution)', () => {
    const rubrics = localApplicableRubrics()
    const { score, verdict } = computeReviewScore({ scores: Object.fromEntries(rubrics.map((r) => [r.id, 6])), rubrics })
    expect(score).toBe(6)
    expect(verdict).toBe('FAIL')
  })

  it('local: exactly 7 -> PASS (boundary)', () => {
    const rubrics = localApplicableRubrics()
    const { verdict } = computeReviewScore({ scores: Object.fromEntries(rubrics.map((r) => [r.id, 7])), rubrics })
    expect(verdict).toBe('PASS')
  })

  it('header: applicable rubric weights are normalized by the HEADER subset total, not the full 100', () => {
    const rubrics = headerApplicableRubrics()
    const totalWeight = rubrics.reduce((sum, r) => sum + r.weight, 0)
    expect(totalWeight).toBeLessThan(100) // fewer rubrics apply to header than globally
    const { score, verdict } = computeReviewScore({ scores: Object.fromEntries(rubrics.map((r) => [r.id, 10])), rubrics })
    expect(score).toBe(10) // perfect header score is still 10/10, not weight/100
    expect(verdict).toBe('PASS')
  })

  it('header: a single failing applicable rubric can still pass if others compensate above the 7 threshold', () => {
    const rubrics = headerApplicableRubrics()
    const scores = Object.fromEntries(rubrics.map((r) => [r.id, 10]))
    scores[rubrics[0].id] = 0
    const { verdict } = computeReviewScore({ scores, rubrics })
    // With 3 header rubrics weighted 20/5/5, zeroing the heaviest (20) yields
    // (0*20 + 10*5 + 10*5) / 30 = 3.33 -> FAIL; this proves the weight actually matters.
    expect(verdict).toBe('FAIL')
  })

  // Pin test (post-review fix): computeReviewScore must DELEGATE to reviewRubrics.mjs's
  // scoreReview — the single shared formula implementation — rather than reimplement the
  // weighted-average/round/threshold math a second time. A second implementation could
  // silently drift from v1's verdict semantics; this test pins score+verdict agreement
  // between the two entry points for the SAME inputs, across the local rubric set, the
  // header rubric set, and the full v1 8-rubric table, so any future reimplementation
  // (independent of whether it happens to be numerically equivalent today) fails loudly.
  it('agrees EXACTLY with reviewRubrics.mjs\'s scoreReview for identical inputs (single formula, no drift)', () => {
    const cases = [
      { rubrics: localApplicableRubrics(), scores: Object.fromEntries(localApplicableRubrics().map((r) => [r.id, 10])) },
      { rubrics: localApplicableRubrics(), scores: Object.fromEntries(localApplicableRubrics().map((r) => [r.id, 6])) },
      { rubrics: localApplicableRubrics(), scores: Object.fromEntries(localApplicableRubrics().map((r, i) => [r.id, (i * 3) % 11])) },
      { rubrics: headerApplicableRubrics(), scores: Object.fromEntries(headerApplicableRubrics().map((r, i) => [r.id, i * 4 + 1])) },
      { rubrics: buildRubrics(), scores: Object.fromEntries(buildRubrics().map((r) => [r.id, 7])) },
      { rubrics: buildRubrics(), scores: {} }, // every criterion defaults to 0
    ]
    for (const { rubrics, scores } of cases) {
      const viaComputeReviewScore = computeReviewScore({ scores, rubrics })
      const viaScoreReview = scoreReview(scores, rubrics)
      expect(viaComputeReviewScore.score).toBe(viaScoreReview.score)
      expect(viaComputeReviewScore.verdict).toBe(viaScoreReview.verdict)
    }
  })
})

describe('classifyHeaderBlock', () => {
  it('classifies as builder_defect when any finding says so', () => {
    const findings = [
      { rubric_id: 'object_inventory', message: 'x', classification: 'source_data', unit_ids: [] },
      { rubric_id: 'environment_accuracy', message: 'y', classification: 'builder_defect', unit_ids: [] },
    ]
    expect(classifyHeaderBlock(findings)).toBe('builder_defect')
  })

  it('classifies as source_data when no finding says builder_defect', () => {
    const findings = [{ rubric_id: 'object_inventory', message: 'x', classification: 'source_data', unit_ids: [] }]
    expect(classifyHeaderBlock(findings)).toBe('source_data')
  })

  it('defaults to source_data for an empty findings list', () => {
    expect(classifyHeaderBlock([])).toBe('source_data')
  })
})

describe('aggregateReviewReport', () => {
  it('renders a human-readable Markdown summary including header and shard verdicts', () => {
    const headerResult = validHeaderResult()
    const shardResults = [
      validLocalResult({ target: { kind: 'shard', shard_id: 'library-01' } }),
      validLocalResult({
        target: { kind: 'shard', shard_id: 'biweb-01' },
        verdict: 'FAIL',
        scores: { ...localScoresAllTen(), step_specificity: 2 },
        findings: [{ rubric_id: 'step_specificity', message: 'too vague', shard_id: 'biweb-01', unit_ids: [] }],
      }),
    ]
    const md = aggregateReviewReport({ headerResult, shardResults })
    expect(md).toContain('header')
    expect(md).toContain('library-01')
    expect(md).toContain('biweb-01')
    expect(md).toContain('PASS')
    expect(md).toContain('FAIL')
    expect(md).toContain('too vague')
  })

  it('renders a pending placeholder when the header has not been reviewed yet', () => {
    const md = aggregateReviewReport({ headerResult: null, shardResults: [] })
    expect(md).toMatch(/pending/i)
  })
})

it('binds prose review fingerprints to the exact presentation digest', async () => {
  const { reviewInputFingerprint } = await import('../../lib/review/shardReviewResult.mjs')
  const materials = { targetBytes: 'a', headerBytes: 'b', manifestSliceBytes: 'c', sourceSliceBytes: 'd', objectsSliceBytes: 'e', rubricBytes: 'f', checkpointPresentationSha256: 'a'.repeat(64) }
  expect(reviewInputFingerprint(materials).checkpoint_presentation_sha256).toBe('a'.repeat(64))
})
