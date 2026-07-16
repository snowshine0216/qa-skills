// Deterministic sibling-retrieval evaluation engine (spec §9, plan Task 18b).
// Pure/deterministic: no network, no real filesystem -- `hydrator` is an
// injected function so production fixture reads never happen inside this
// module (Wave G2's benchmarks/sibling-retrieval/run-eval.mjs supplies a
// real fixture-reading hydrator; unit tests here inject a fake one).
//
// Runs the SAME production pipeline the live sibling lane uses
// (buildRetrievalProfile -> ranker.rankSiblingCandidates (stage1) ->
// hydrate -> ranker.rerankHydratedCandidates (stage2)) against a frozen,
// per-case candidate pool, and reports the legacy `legacySelect` baseline on
// the same cases for comparison only (never gated on).
//
// Design note on case validation: an invalid benchmark is signaled by a
// non-throwing `{ passed: false, gateResults: { case_validation: {...} } }`
// return (documented choice, spec §9 leaves the mechanism to the
// implementer) so callers (Wave G2's run-eval.mjs, this module's own tests)
// never need a try/catch around a pure function -- the "throw" alternative
// would be an unusual side channel for an otherwise-total pure function.
import { buildRetrievalProfile } from './profile.mjs'
import { catalogStats, isFolderOrIndexPage } from './candidateDiscovery.mjs'
import { legacySelect } from './legacyBaseline.mjs'
import { validateCases } from './evaluateCaseValidation.mjs'
import { recallAt5, precisionAt5, ndcgAt5, mrr, macroAverage } from './evaluateMetrics.mjs'
import { computeGateResults } from './evaluateGates.mjs'

// Mirrors candidateDiscovery.discoverCandidates' own exclusion rule (spec
// §5: "a candidate page's own Jira key is parsed from its title; a page
// whose own key equals the current Jira key is excluded") -- the frozen
// benchmark pool intentionally may include a current-key candidate (to
// prove exclusion), so this filter must run before ranking, not rely on the
// ranker itself to know about current-key exclusion (it doesn't; that's a
// discovery-stage concern in production).
function candidatePoolForCase(kase, catalog, currentKey) {
  const rows = kase.candidate_ids ? catalog.filter((c) => kase.candidate_ids.includes(c.page_id)) : catalog
  return rows.filter((row) => !(row.page_key && row.page_key === currentKey) && !isFolderOrIndexPage(row))
}

function buildCaseProfile(kase) {
  const task = kase.task || {}
  return buildRetrievalProfile({
    currentKey: task.current_key ?? null,
    summary: task.feature_summary ?? '',
    labels: task.jira_labels ?? [],
    components: task.jira_components ?? [],
    childSummaries: task.child_summaries ?? [],
  })
}

function runCasePipeline({ kase, catalog, ranker, hydrator }) {
  const profile = buildCaseProfile(kase)
  const pool = candidatePoolForCase(kase, catalog, profile.current_key)
  const stats = catalogStats(pool)
  const queries = ranker.buildSiblingQueries(profile, ranker.config, { indexPageId: ranker.indexPageId })

  const stage1 = ranker.rankSiblingCandidates({ profile, candidates: pool, catalogStats: stats, config: ranker.config })
  const hydrated = stage1.eligible.map((c) => ({ ...c, ...hydrator(c) }))
  const stage2 = ranker.rerankHydratedCandidates({ profile, candidates: hydrated, catalogStats: stats, config: ranker.config })

  return { profile, pool, queries, retrieved: stage2.selected, rejectedStage1: stage1.rejected, rejectedStage2: stage2.rejected }
}

function judgmentMapFor(kase) {
  return new Map((kase.judgments || []).map((j) => [j.page_id, j.judgment]))
}

function countXmindOnlyMisses(kase, retrievedIds) {
  return (kase.judgments || []).filter((j) => j.judgment === 2 && j.evidence === 'xmind' && !retrievedIds.includes(j.page_id))
    .length
}

function scoreCase(kase, pipelineResult) {
  const retrievedIds = pipelineResult.retrieved.map((r) => r.page_id)
  const judgmentMap = judgmentMapFor(kase)
  const weakProfile = pipelineResult.profile.phrases.length === 0 && pipelineResult.profile.distinctive_tokens.length === 0

  return {
    id: kase.id,
    type: kase.type,
    profile: pipelineResult.profile,
    queries: pipelineResult.queries,
    retrieved: pipelineResult.retrieved,
    retrieved_ids: retrievedIds,
    rejected_stage1: pipelineResult.rejectedStage1,
    rejected_stage2: pipelineResult.rejectedStage2,
    metrics: {
      recall_at_5: recallAt5({ retrievedIds, judgmentMap }),
      precision_at_5: precisionAt5({ retrievedIds, judgmentMap }),
      ndcg_at_5: ndcgAt5({ retrievedIds, judgmentMap }),
      mrr: mrr({ retrievedIds, judgmentMap }),
    },
    flags: {
      current_key_exclusion: Boolean(kase.current_key_exclusion),
      weak_profile: weakProfile,
      xmind_only_misses: countXmindOnlyMisses(kase, retrievedIds),
    },
  }
}

function scoreLegacyForCase(kase, pool) {
  const retrievedIds = legacySelect({ task: kase.task, candidates: pool, cap: 5 })
  const judgmentMap = judgmentMapFor(kase)
  return {
    retrieved_ids: retrievedIds,
    recall_at_5: recallAt5({ retrievedIds, judgmentMap }),
    precision_at_5: precisionAt5({ retrievedIds, judgmentMap }),
  }
}

function computeAggregate(perCase) {
  const positive = perCase.filter((c) => c.type === 'positive')
  const ndcgEligible = perCase.filter((c) => c.metrics.ndcg_at_5 !== null)
  const legacyPositive = positive.map((c) => c.legacy)

  return {
    case_count: perCase.length,
    positive_case_count: positive.length,
    no_result_case_count: perCase.length - positive.length,
    recall_at_5: macroAverage(positive.map((c) => c.metrics.recall_at_5)),
    precision_at_5: macroAverage(positive.map((c) => c.metrics.precision_at_5)),
    ndcg_at_5: macroAverage(ndcgEligible.map((c) => c.metrics.ndcg_at_5)),
    mrr: macroAverage(positive.map((c) => c.metrics.mrr)),
    // Reported only -- never gated on (spec §9).
    legacy_baseline: {
      recall_at_5: macroAverage(legacyPositive.map((l) => l.recall_at_5)),
      precision_at_5: macroAverage(legacyPositive.map((l) => l.precision_at_5)),
    },
  }
}

// `externalGates` (I1, adversarial review): an optional
// `{ stale_cache?, provenance_invalid_credited? }` object of
// `{ok,value,threshold,unit}` rows for the two gates this pure/no-fs
// evaluator cannot measure itself (see evaluateGates.mjs). Omitting either
// key reports that gate as a failing, explicitly `not-measured` row rather
// than a silent pass -- the benchmark harness (run-eval.mjs) is expected to
// always supply both, computed against real production code on local
// fixtures/temp dirs.
export function evaluateSiblingRetrieval({ cases, catalog, ranker, hydrator, gates, externalGates }) {
  const validation = validateCases(cases)
  if (!validation.ok) {
    return {
      perCase: [],
      aggregate: {},
      gateResults: { case_validation: { ok: false, errors: validation.errors } },
      passed: false,
    }
  }

  const pool = catalog || []
  const perCase = (cases || []).map((kase) => {
    const pipelineResult = runCasePipeline({ kase, catalog: pool, ranker, hydrator })
    return { ...scoreCase(kase, pipelineResult), legacy: scoreLegacyForCase(kase, pipelineResult.pool) }
  })

  const aggregate = computeAggregate(perCase)
  const gateResults = computeGateResults({ perCase, aggregate, gates, externalGates })
  const passed = Object.values(gateResults).every((g) => g.ok)

  return { perCase, aggregate, gateResults, passed }
}
