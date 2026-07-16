import { describe, it, expect } from 'vitest'
import { evaluateSiblingRetrieval } from '../../lib/sibling/evaluate.mjs'
import { RANKER_CONFIG } from '../../lib/sibling/rankerConfig.mjs'
import { buildSiblingQueries, rankSiblingCandidates, rerankHydratedCandidates } from '../../lib/sibling/ranker.mjs'

// Deterministic metrics engine (spec §9, plan Task 18b). Exercises the SAME
// production ranker (ranker.mjs + RANKER_CONFIG) evaluate.mjs is built to
// drive -- no mocking of the module under test, and the hydrator is the only
// injected fake (spec §9: the offline benchmark supplies fixture-backed page
// body/XMind text; this wave injects a fake since no real fs is touched).

const RANKER = {
  config: RANKER_CONFIG,
  buildSiblingQueries,
  rankSiblingCandidates,
  rerankHydratedCandidates,
  indexPageId: '4895441192',
}

// No candidate in these fixtures carries page_body/xmind_texts fixtures worth
// hydrating for scoring purposes -- stage1 scores already clear stage2_min
// (16) on title+excerpt alone, mirroring ranker.test.mjs's proven fixtures.
// A fake hydrator (no fs) is exactly what this wave's discipline requires.
const NO_OP_HYDRATOR = () => ({})

// Shared feature-profile input (mirrors the real BCIN-8171 shape already
// proven in profile.test.mjs): produces phrases ["object browser", ...],
// distinctive_tokens ["browser", "information"], surface_tokens
// ["library-report"].
const TASK_A = {
  current_key: 'BCIN-9001',
  feature_summary: 'Ability to display the objects information in Library Report object browser.',
  jira_labels: ['Library_Report', 'WorkstationWeb'],
  jira_components: [],
}

function candidate({ id, key, title, excerpt, recency, folder }) {
  return { page_id: id, page_key: key, title, excerpt, recency, folder_title: folder }
}

const C1_PERTINENT = candidate({
  id: 'C1-PERTINENT',
  key: 'BCIN-7001',
  title: 'Library Report Object Browser Enhancements',
  excerpt: 'Adds object browser support for information display',
  recency: 2405,
  folder: '24.05',
})

const GENERIC_ONLY = candidate({
  id: 'GENERIC-ONLY',
  key: 'BCIN-7099',
  title: 'Report Library Enhancements',
  excerpt: 'General improvements to the report library experience',
  recency: 2412,
  folder: '24.12',
})

function rank5Filler(n, recency) {
  return candidate({
    id: 'C2-FILLER-' + n,
    key: 'BCIN-70' + (10 + n),
    title: 'Library Report Object Browser Variant ' + n,
    excerpt: 'object browser information variant ' + n + ' workflow',
    recency,
    folder: String(recency),
  })
}

const C2_PERTINENT = candidate({
  id: 'C2-PERTINENT',
  key: 'BCIN-7010',
  title: 'Object Browser Legacy Notes',
  excerpt: 'object browser information',
  recency: 2301,
  folder: '23.01',
})
const C2_FILLERS = [rank5Filler(1, 2410), rank5Filler(2, 2409), rank5Filler(3, 2408), rank5Filler(4, 2407)]

const CK_SELF = candidate({
  id: 'CK-SELF',
  key: 'BCIN-9001', // equals TASK_A.current_key -- must never be retrieved
  title: 'Library Report Object Browser Self Reference',
  excerpt: 'object browser information about itself',
  recency: 2406,
  folder: '24.06',
})
const CK_PERTINENT = candidate({
  id: 'CK-PERTINENT',
  key: 'BCIN-7020',
  title: 'Library Report Object Browser Companion',
  excerpt: 'object browser information companion workflow',
  recency: 2406,
  folder: '24.06',
})

const NR_ADJACENT = candidate({
  id: 'NR-ADJACENT',
  key: 'BCIN-7030',
  title: 'Unrelated Dashboard Notes',
  excerpt: 'Nothing distinctive about object browsing here',
  recency: 2401,
  folder: '24.01',
})

const CATALOG = [
  C1_PERTINENT,
  GENERIC_ONLY,
  C2_PERTINENT,
  ...C2_FILLERS,
  CK_SELF,
  CK_PERTINENT,
  NR_ADJACENT,
]

function judgment(pageId, value, rationale, extra = {}) {
  return { page_id: pageId, judgment: value, rationale, page_body_fixture: 'pages/' + pageId + '.md', ...extra }
}

// I1 (adversarial review): stale_cache/provenance_invalid_credited now
// default to a failing, not-measured row (evaluateGates.mjs) unless the
// caller supplies externalGates -- a fixture-supplied "these are genuinely
// measured and both clean" pair, for tests whose actual point is unrelated
// metrics (recall/precision/etc.) and that still want result.passed to be
// governed only by those metrics.
const CLEAN_EXTERNAL_GATES = {
  stale_cache: { ok: true, value: 0, threshold: 0, unit: 'cases' },
  provenance_invalid_credited: { ok: true, value: 0, threshold: 0, unit: 'cases' },
}

describe('evaluateSiblingRetrieval', () => {
  it('recalls a known grade-2 page at rank 1 with Recall@5 = 1 and reports NDCG/precision/MRR', () => {
    const cases = [
      {
        id: 'case-rank1',
        type: 'positive',
        task: TASK_A,
        candidate_ids: [C1_PERTINENT.page_id, GENERIC_ONLY.page_id],
        current_key_exclusion: false,
        judgments: [judgment('C1-PERTINENT', 2, 'The canonical pertinent QA-plan sibling for this feature.', { evidence: 'xmind' })],
      },
    ]

    const result = evaluateSiblingRetrieval({
      cases, catalog: CATALOG, ranker: RANKER, hydrator: NO_OP_HYDRATOR, externalGates: CLEAN_EXTERNAL_GATES,
    })

    expect(result.passed).toBe(true)
    expect(result.perCase).toHaveLength(1)
    const [row] = result.perCase
    expect(row.retrieved_ids).toEqual(['C1-PERTINENT'])
    expect(row.metrics.recall_at_5).toBe(1)
    expect(row.metrics.precision_at_5).toBe(1)
    expect(row.metrics.ndcg_at_5).toBe(1)
    expect(row.metrics.mrr).toBe(1)
    expect(result.aggregate.recall_at_5).toBe(1)
    expect(result.gateResults.recall_at_5).toEqual({ ok: true, value: 1, threshold: 1, unit: 'ratio' })
    expect(result.gateResults.xmind_discovery_conversion.value).toBe(0)
  })

  it('recalls a grade-2 page at rank 5: recall stays 1 but precision reflects position', () => {
    const cases = [
      {
        id: 'case-rank5',
        type: 'positive',
        task: TASK_A,
        candidate_ids: [C2_PERTINENT.page_id, ...C2_FILLERS.map((f) => f.page_id)],
        judgments: [judgment('C2-PERTINENT', 2, 'The oldest sibling is still the pertinent one, buried under newer filler pages.')],
      },
    ]

    const result = evaluateSiblingRetrieval({ cases, catalog: CATALOG, ranker: RANKER, hydrator: NO_OP_HYDRATOR })

    const [row] = result.perCase
    expect(row.retrieved_ids).toHaveLength(5)
    expect(row.retrieved_ids[4]).toBe('C2-PERTINENT') // last by score: zero recency bonus
    expect(row.metrics.recall_at_5).toBe(1)
    expect(row.metrics.precision_at_5).toBeCloseTo(0.2, 5)
    expect(row.metrics.ndcg_at_5).toBeLessThan(1) // rank-5 placement discounts gain
  })

  it('a true no-result case retrieves nothing and does not corrupt the NDCG macro average', () => {
    const cases = [
      {
        id: 'case-rank1',
        type: 'positive',
        task: TASK_A,
        candidate_ids: [C1_PERTINENT.page_id],
        judgments: [judgment('C1-PERTINENT', 2, 'Pertinent sibling.')],
      },
      {
        id: 'case-no-result',
        type: 'no-result',
        task: TASK_A,
        candidate_ids: [NR_ADJACENT.page_id],
        judgments: [],
      },
    ]

    const result = evaluateSiblingRetrieval({ cases, catalog: CATALOG, ranker: RANKER, hydrator: NO_OP_HYDRATOR })

    const noResultRow = result.perCase.find((c) => c.id === 'case-no-result')
    expect(noResultRow.retrieved).toEqual([])
    expect(noResultRow.metrics.ndcg_at_5).toBeNull() // zero IDCG -- excluded, not zero-forced
    expect(result.aggregate.ndcg_at_5).toBe(1) // only the rank-1 case counts
    expect(result.gateResults.no_result_filled).toEqual({ ok: true, value: 0, threshold: 0, unit: 'cases' })
  })

  it('a current-key-exclusion case never retrieves the page whose own key equals current_key', () => {
    const cases = [
      {
        id: 'case-current-key',
        type: 'positive',
        task: TASK_A,
        current_key_exclusion: true,
        candidate_ids: [CK_SELF.page_id, CK_PERTINENT.page_id],
        judgments: [
          judgment('CK-PERTINENT', 2, 'The real sibling, distinct from the current feature itself.'),
          judgment('CK-SELF', 0, 'This page is the current feature key itself and must be excluded regardless of text similarity.'),
        ],
      },
    ]

    const result = evaluateSiblingRetrieval({ cases, catalog: CATALOG, ranker: RANKER, hydrator: NO_OP_HYDRATOR })

    const [row] = result.perCase
    expect(row.retrieved_ids).not.toContain('CK-SELF')
    expect(row.retrieved_ids).toContain('CK-PERTINENT')
    expect(result.gateResults.current_key_exclusion).toEqual({ ok: true, value: 0, threshold: 0, unit: 'cases' })
  })

  it('reports the legacy baseline selecting a generic page the new ranker correctly rejects', () => {
    const cases = [
      {
        id: 'case-baseline-gap',
        type: 'positive',
        task: TASK_A,
        candidate_ids: [C1_PERTINENT.page_id, GENERIC_ONLY.page_id],
        judgments: [judgment('C1-PERTINENT', 2, 'Pertinent sibling.')],
      },
    ]

    const result = evaluateSiblingRetrieval({ cases, catalog: CATALOG, ranker: RANKER, hydrator: NO_OP_HYDRATOR })

    const [row] = result.perCase
    // The old includes(anyTerm) filter matches "report"/"library" as bare
    // words and selects the generic page; the new ranker requires a phrase
    // or two distinct/surface tokens and correctly rejects it.
    expect(row.legacy.retrieved_ids).toContain('GENERIC-ONLY')
    expect(row.retrieved_ids).not.toContain('GENERIC-ONLY')
    expect(result.aggregate.legacy_baseline).toBeDefined()
  })

  it('gateResults carries all nine spec §9 gates with the documented shape', () => {
    const cases = [
      {
        id: 'case-rank1',
        type: 'positive',
        task: TASK_A,
        candidate_ids: [C1_PERTINENT.page_id],
        judgments: [judgment('C1-PERTINENT', 2, 'Pertinent sibling.')],
      },
    ]
    const result = evaluateSiblingRetrieval({ cases, catalog: CATALOG, ranker: RANKER, hydrator: NO_OP_HYDRATOR })
    expect(Object.keys(result.gateResults).sort()).toEqual(
      [
        'current_key_exclusion',
        'generic_sweep',
        'ndcg_at_5',
        'no_result_filled',
        'precision_at_5',
        'recall_at_5',
        'stale_cache',
        'provenance_invalid_credited',
        'xmind_discovery_conversion',
      ].sort(),
    )
  })

  // I1 (adversarial review): stale_cache/provenance_invalid_credited used to
  // be hardcoded `{ok:true, value:0, unit:'n/a'}` stubs -- compile-time-true
  // regardless of what actually happened, so a real staleness/provenance
  // regression could never fail this gate report. Now they default to an
  // explicitly failing, `not-measured` row so a caller (a benchmark harness,
  // a future test) that forgets to measure them never gets a silent pass.
  it('stale_cache and provenance_invalid_credited default to a FAILING, not-measured row when externalGates is omitted -- never a silent pass', () => {
    const cases = [
      {
        id: 'case-rank1',
        type: 'positive',
        task: TASK_A,
        candidate_ids: [C1_PERTINENT.page_id],
        judgments: [judgment('C1-PERTINENT', 2, 'Pertinent sibling.')],
      },
    ]
    const result = evaluateSiblingRetrieval({ cases, catalog: CATALOG, ranker: RANKER, hydrator: NO_OP_HYDRATOR })
    expect(result.gateResults.stale_cache).toEqual({ ok: false, value: null, threshold: 0, unit: 'not-measured' })
    expect(result.gateResults.provenance_invalid_credited).toEqual({ ok: false, value: null, threshold: 0, unit: 'not-measured' })
    // Every other gate genuinely passes on this case, so the un-measured pair
    // is the ONLY reason the overall result fails -- proving the default is
    // load-bearing, not incidental.
    expect(result.passed).toBe(false)
  })

  it('accepts externalGates to report genuinely measured stale_cache/provenance_invalid_credited results, overriding the not-measured default', () => {
    const cases = [
      {
        id: 'case-rank1',
        type: 'positive',
        task: TASK_A,
        candidate_ids: [C1_PERTINENT.page_id],
        judgments: [judgment('C1-PERTINENT', 2, 'Pertinent sibling.')],
      },
    ]
    const externalGates = {
      stale_cache: { ok: true, value: 0, threshold: 0, unit: 'cases' },
      provenance_invalid_credited: { ok: false, value: 2, threshold: 0, unit: 'cases' },
    }
    const result = evaluateSiblingRetrieval({ cases, catalog: CATALOG, ranker: RANKER, hydrator: NO_OP_HYDRATOR, externalGates })
    expect(result.gateResults.stale_cache).toEqual(externalGates.stale_cache)
    expect(result.gateResults.provenance_invalid_credited).toEqual(externalGates.provenance_invalid_credited)
    expect(result.passed).toBe(false) // the failing provenance gate still fails the overall result
  })

  describe('case validation (invalidates the whole benchmark before scoring)', () => {
    it('rejects a case with more than 5 grade-2 rows', () => {
      const judgments = Array.from({ length: 6 }, (_, i) => judgment('PAGE-' + i, 2, 'rationale ' + i))
      const cases = [{ id: 'too-many-grade2', type: 'positive', task: TASK_A, judgments }]

      const result = evaluateSiblingRetrieval({ cases, catalog: CATALOG, ranker: RANKER, hydrator: NO_OP_HYDRATOR })

      expect(result.passed).toBe(false)
      expect(result.gateResults.case_validation.ok).toBe(false)
      expect(result.gateResults.case_validation.errors.some((e) => /grade-2/.test(e))).toBe(true)
      expect(result.perCase).toEqual([])
    })

    it('rejects a case with a duplicate page id in judgments', () => {
      const cases = [
        {
          id: 'dup-page-id',
          type: 'positive',
          task: TASK_A,
          judgments: [judgment('C1-PERTINENT', 2, 'first'), judgment('C1-PERTINENT', 1, 'second, duplicate id')],
        },
      ]
      const result = evaluateSiblingRetrieval({ cases, catalog: CATALOG, ranker: RANKER, hydrator: NO_OP_HYDRATOR })
      expect(result.passed).toBe(false)
      expect(result.gateResults.case_validation.errors.some((e) => /duplicate/i.test(e))).toBe(true)
    })

    it('rejects a case with a judgment value outside {0,1,2}', () => {
      const cases = [
        {
          id: 'bad-judgment-value',
          type: 'positive',
          task: TASK_A,
          judgments: [judgment('C1-PERTINENT', 3, 'invalid judgment value')],
        },
      ]
      const result = evaluateSiblingRetrieval({ cases, catalog: CATALOG, ranker: RANKER, hydrator: NO_OP_HYDRATOR })
      expect(result.passed).toBe(false)
      expect(result.gateResults.case_validation.errors.some((e) => /0\|1\|2/.test(e))).toBe(true)
    })

    it('rejects a case with a judgment missing its rationale', () => {
      const cases = [
        {
          id: 'missing-rationale',
          type: 'positive',
          task: TASK_A,
          judgments: [{ page_id: 'C1-PERTINENT', judgment: 2, page_body_fixture: 'pages/C1-PERTINENT.md' }],
        },
      ]
      const result = evaluateSiblingRetrieval({ cases, catalog: CATALOG, ranker: RANKER, hydrator: NO_OP_HYDRATOR })
      expect(result.passed).toBe(false)
      expect(result.gateResults.case_validation.errors.some((e) => /rationale/.test(e))).toBe(true)
    })
  })
})
