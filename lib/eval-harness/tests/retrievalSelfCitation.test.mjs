// Retrieval self-citation — S10 finding #8, the eval case plan S11 §3 asks for.
//
// WHAT THE DEFECT IS, in the pipeline's own words
// (skills/qa-plan-orchestrator/SKILL.md:84): recompiling a wiki article from
// identical inputs "churns the article, and feeds the next run's retrieval its
// own prior output — the self-citation the 2026-07-27 pilot reproduced live".
//
// So a run planning BCIN-8194 retrieves a wiki article that a PREVIOUS run of
// BCIN-8194 wrote, and counts it as evidence. It is not evidence; it is the
// pipeline agreeing with itself. Nothing in the pipeline notices, because a
// retrieved article looks the same whoever wrote it — which is exactly why this
// is an eval case and not a gate.
//
// Pure. The harness reads the run; this scores what it read.
import { describe, it, expect } from 'vitest'
import { classifyProvenance, scoreRetrievalSelfCitation } from '../retrievalSelfCitation.mjs'

const article = (over = {}) => ({ id: 'capability-matrix-advanced-sort', type: 'domain', ...over })

describe('classifyProvenance — who wrote the article this run just retrieved', () => {
  it('is `self` when the article names the feature under test as its source', () => {
    expect(classifyProvenance('BCIN-8194', article({ source_feature: 'BCIN-8194' }))).toBe('self')
  })

  it('is `self` when a source file path runs through the feature’s own raw knowledge dir', () => {
    expect(classifyProvenance('BCIN-8194', article({
      source_files: ['knowledge/raw/qa-plan-orchestrator/BCIN-8194/phase4a.md'],
    }))).toBe('self')
  })

  // The article id carries the feature key by convention:
  // `<slug>-BCIN-8337.md`. Matched on a key-shaped boundary so BCIN-8194 never
  // matches BCIN-81940.
  it('is `self` when the article id carries the feature key as a suffix', () => {
    expect(classifyProvenance('BCIN-8337', article({ id: 'advanced-sort-editor-column-axis-BCIN-8337' }))).toBe('self')
    expect(classifyProvenance('BCIN-8194', article({ id: 'advanced-sort-BCIN-81940' }))).not.toBe('self')
  })

  it('is `independent` when the provenance names a different feature', () => {
    expect(classifyProvenance('BCIN-8194', article({ source_feature: 'BCED-4819' }))).toBe('independent')
  })

  it('is `independent` for an article authored from legacy sources rather than a run', () => {
    expect(classifyProvenance('BCIN-8194', article({ source: 'legacy-capability-research/advanced-sort', source_files: [] })))
      .toBe('independent')
  })

  // The load-bearing third answer. An article with no provenance at all is not
  // known to be independent — it is unread. Counting it as independent would
  // make the score better the LESS the pipeline recorded, which inverts the
  // thing being measured.
  it('is `unknown` when the article carries no provenance of any kind', () => {
    expect(classifyProvenance('BCIN-8194', { id: 'mystery' })).toBe('unknown')
  })
})

describe('scoreRetrievalSelfCitation', () => {
  it('scores 1 when every retrieved article came from somewhere else', () => {
    const result = scoreRetrievalSelfCitation({
      featureKey: 'BCIN-8194',
      retrieved: [article({ id: 'a', source_feature: 'BCED-4819' }), article({ id: 'b', source: 'legacy-capability-research/x' })],
    })
    expect(result).toMatchObject({ measurable: true, score: 1, self_cited: [], unknown: [] })
  })

  it('scores 0 when every retrieved article is the run’s own prior output', () => {
    const result = scoreRetrievalSelfCitation({
      featureKey: 'BCIN-8194',
      retrieved: [article({ id: 'a', source_feature: 'BCIN-8194' }), article({ id: 'b', source_files: ['knowledge/raw/qa-plan-orchestrator/BCIN-8194/p.md'] })],
    })
    expect(result.score).toBe(0)
    expect(result.self_cited.map((row) => row.id)).toEqual(['a', 'b'])
  })

  it('scores the independent fraction, and names which articles were self-cited', () => {
    const result = scoreRetrievalSelfCitation({
      featureKey: 'BCIN-8194',
      retrieved: [
        article({ id: 'own', source_feature: 'BCIN-8194' }),
        article({ id: 'other', source_feature: 'BCED-4819' }),
        article({ id: 'legacy', source: 'legacy-capability-research/x' }),
      ],
    })
    expect(result.score).toBeCloseTo(2 / 3, 10)
    expect(result.self_cited.map((row) => row.id)).toEqual(['own'])
    expect(result.independent.map((row) => row.id)).toEqual(['other', 'legacy'])
  })

  // A run that retrieved nothing did not achieve perfect independence — it has
  // no retrieval to judge. Scoring it 1 would put the pipeline's worst outcome
  // at the top of the leaderboard.
  it('is NOT measurable when nothing was retrieved, and says why', () => {
    const result = scoreRetrievalSelfCitation({ featureKey: 'BCIN-8194', retrieved: [] })
    expect(result.measurable).toBe(false)
    expect(result.score).toBeNull()
    expect(result.reason).toMatch(/retrieved nothing/)
  })

  it('is NOT measurable when no retrieved article carries any provenance', () => {
    const result = scoreRetrievalSelfCitation({ featureKey: 'BCIN-8194', retrieved: [{ id: 'x' }, { id: 'y' }] })
    expect(result.measurable).toBe(false)
    expect(result.score).toBeNull()
    expect(result.unknown).toHaveLength(2)
    expect(result.reason).toMatch(/no provenance/)
  })

  // Unknowns are excluded from the denominator AND reported. Folding them into
  // either bucket would state a guess with the same number a measurement uses.
  it('excludes unknown-provenance articles from the score but reports them', () => {
    const result = scoreRetrievalSelfCitation({
      featureKey: 'BCIN-8194',
      retrieved: [article({ id: 'own', source_feature: 'BCIN-8194' }), article({ id: 'other', source_feature: 'X-1' }), { id: 'mystery' }],
    })
    expect(result.score).toBe(0.5)
    expect(result.unknown.map((row) => row.id)).toEqual(['mystery'])
    expect(result.counted).toBe(2)
    expect(result.retrieved_total).toBe(3)
  })

  it('is NOT measurable without a feature key — there is nothing to compare against', () => {
    const result = scoreRetrievalSelfCitation({ featureKey: '', retrieved: [article({ source_feature: 'X' })] })
    expect(result.measurable).toBe(false)
    expect(result.reason).toMatch(/feature key/)
  })

  it('tolerates a non-array `retrieved` rather than throwing inside a harness stage', () => {
    for (const retrieved of [null, undefined, {}, 'x']) {
      expect(() => scoreRetrievalSelfCitation({ featureKey: 'F-1', retrieved })).not.toThrow()
      expect(scoreRetrievalSelfCitation({ featureKey: 'F-1', retrieved }).measurable).toBe(false)
    }
  })

  it('is deterministic — the same input scores identically twice', () => {
    const input = { featureKey: 'BCIN-8194', retrieved: [article({ source_feature: 'BCIN-8194' }), article({ id: 'b', source: 'legacy/x' })] }
    expect(scoreRetrievalSelfCitation(input)).toEqual(scoreRetrievalSelfCitation(input))
  })
})
