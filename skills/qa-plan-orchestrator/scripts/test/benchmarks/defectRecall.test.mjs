// Four-role, time-sliced defect-recall acceptance benchmark tests.
//
// Two layers:
//  1. Always-on deterministic unit tests of the evaluator mechanics (plan parsing,
//     structural concept credit, trial aggregation, contradiction/proportionality
//     probes, run accounting, contamination scan, calibration refusal) on small
//     synthetic in-memory fixtures. These PASS from Task 1 onward.
//  2. The four-role corpus exit gate (the brief's Step-1 test, essentially verbatim),
//     guarded behind DEFECT_RECALL_CORPUS_GATE=1 so the default `npm test` suite stays
//     green mid-milestone. It is red on purpose against the current pre-improvement
//     plan snapshots — run it explicitly with:
//       DEFECT_RECALL_CORPUS_GATE=1 npx vitest run \
//         skills/qa-plan-orchestrator/scripts/test/benchmarks/defectRecall.test.mjs
//     `npm run eval:defect-recall` prints the same gates as a table.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, it, expect } from 'vitest'
import {
  BENCHMARK_DIR,
  FIXTURE_ROOT,
  evaluateCorpus,
  evaluateFeatureCase,
} from '../../../benchmarks/defect-recall/lib/corpus.mjs'
import * as corpusModule from '../../../benchmarks/defect-recall/lib/corpus.mjs'
import { parsePlan } from '../../../benchmarks/defect-recall/lib/planParser.mjs'
import { normalizeText, defectCoverage } from '../../../benchmarks/defect-recall/lib/conceptMatch.mjs'
import {
  scoreTrialSet,
  aggregateTrials,
  detectContradictions,
  detectUnsupportedRiskKinds,
  median,
} from '../../../benchmarks/defect-recall/lib/scoreFeature.mjs'
import { computeAmplification, computeFixtureBlockRates } from '../../../benchmarks/defect-recall/lib/runAccounting.mjs'
import { scanSealedKeys, computeAgreement } from '../../../benchmarks/defect-recall/lib/contamination.mjs'

const SYNTHETIC_PLAN = `# Feature QA Plan — TEST-1

## Common Setup
### CS-a-1
    - Sign in to Library as USR_Test
    - Open RPT_Alpha in outline mode

- Core Functional Flows
    - Sorting
        * <P1> Unchecking the hierarchical checkbox stops hierarchical ordering
            - Applies to: Library-Report/authoring
                - From Common Setup CS-a-1, uncheck the Sort metrics hierarchically checkbox and apply
                    - The grid stops sorting hierarchically and the checkbox stays unchecked on reopen
        * <P2> Scenario missing its oracle line
            - Applies to: Library-Report/authoring
                - From Common Setup CS-a-1, toggle something
        * <P1> Subtotal option scenario using RPT_Beta
            - Applies to: Library-Report/authoring
                - Open RPT_Beta and inspect the subtotal option
                    - The subtotal option is present
- Out of Scope / Assumptions
    - Deferred and excluded scope
        * <P3> Deferred parity item
            - Confirm the deferral note
                - Tracked under a later release
`

// A defect whose concepts all live in ONE scenario (plus its CS chain).
const COVERED_DEFECT = {
  defect_key: 'SYN-1',
  priority: 'High',
  classification: 'known_at_cutoff',
}
const COVERED_CONCEPTS = {
  precondition: [['outline mode']], // only present via the CS-a-1 dependency chain
  transition: [['uncheck']],
  coordinate: [['hierarchically', 'hierarchical']],
  oracle: [['stays unchecked', 'stops sorting']],
}
// A defect whose concepts are split across two scenarios with no connecting chain.
const SPLIT_CONCEPTS = {
  precondition: [['outline mode']],
  transition: [['uncheck']],
  oracle: [['subtotal option']], // only in the other scenario
}

describe('planParser', () => {
  const parsed = parsePlan(SYNTHETIC_PLAN)

  it('parses scenarios with priority, section, and applies-to', () => {
    expect(parsed.scenarios).toHaveLength(4)
    const [first] = parsed.scenarios
    expect(first.priority).toBe('P1')
    expect(first.section).toBe('Core Functional Flows')
    expect(first.appliesTo).toContain('Library-Report/authoring')
  })

  it('expands Common Setup references into the scenario search text', () => {
    const [first] = parsed.scenarios
    expect(normalizeText(first.searchText)).toContain('outline mode')
    expect(normalizeText(first.searchText)).toContain('rpt alpha')
  })

  it('counts executable scenarios excluding out-of-scope sections', () => {
    expect(parsed.executableScenarios).toBe(3)
  })

  it('counts an executable scenario without a deeper oracle line as an empty check', () => {
    expect(parsed.emptyChecks).toBe(1)
    const missing = parsed.scenarios.find((s) => s.title.includes('missing its oracle'))
    expect(missing.oracle).toBe('')
  })
})

describe('conceptMatch structural credit', () => {
  const parsed = parsePlan(SYNTHETIC_PLAN)

  it('credits a defect only when ONE scenario (with its dependency chain) carries every concept', () => {
    const hit = defectCoverage(parsed.scenarios, COVERED_CONCEPTS)
    expect(hit.covered).toBe(true)
    expect(hit.by).toContain('Unchecking the hierarchical checkbox')
  })

  it('denies credit when concepts are split across scenarios without a chain', () => {
    const miss = defectCoverage(parsed.scenarios, SPLIT_CONCEPTS)
    expect(miss.covered).toBe(false)
    expect(miss.by).toBe(null)
  })
})

describe('scoreTrialSet and aggregation', () => {
  const parsed = parsePlan(SYNTHETIC_PLAN)
  const defects = [
    COVERED_DEFECT,
    { defect_key: 'SYN-2', priority: 'High', classification: 'known_at_cutoff' },
    { defect_key: 'SYN-3', priority: 'Low', classification: 'predictive_after_cutoff' },
  ]
  const assertionSet = {
    'SYN-1': COVERED_CONCEPTS,
    'SYN-2': SPLIT_CONCEPTS,
    'SYN-3': { oracle: [['subtotal option']] },
  }

  it('computes known and predictive recall from structural coverage', () => {
    const r = scoreTrialSet({ scenarios: parsed.scenarios, defects, assertionSet })
    expect(r.directDefectIds).toEqual(['SYN-1', 'SYN-3'])
    expect(r.knownHighRiskRecall).toBe(0.5)
    expect(r.knownRecall).toBe(0.5)
    expect(r.predictiveRecall).toBe(1)
  })

  it('aggregates known metrics with min and predictive with median across trials', () => {
    const trials = [
      { knownHighRiskRecall: 1, knownRecall: 0.9, predictiveHighShapeRecall: 1, predictiveRecall: 0.4, directDefectIds: ['A', 'B'] },
      { knownHighRiskRecall: 0.5, knownRecall: 1, predictiveHighShapeRecall: 1, predictiveRecall: 0.8, directDefectIds: ['A'] },
      { knownHighRiskRecall: 1, knownRecall: 0.8, predictiveHighShapeRecall: 0.5, predictiveRecall: 0.6, directDefectIds: ['A', 'C'] },
    ]
    const agg = aggregateTrials(trials)
    expect(agg.knownHighRiskRecall).toBe(0.5)
    expect(agg.knownRecall).toBe(0.8)
    expect(agg.predictiveHighShapeRecall).toBe(0.5)
    expect(agg.predictiveRecall).toBe(0.6)
    expect(agg.directDefectIds).toEqual(['A'])
  })

  it('median averages the two middle values for even counts', () => {
    expect(median([0.2, 0.8])).toBe(0.5)
    expect(median([3, 1, 2])).toBe(2)
  })
})

describe('contradiction and proportionality probes', () => {
  it('flags a plan exclusion claim contradicted by a real defect', () => {
    const probes = [{
      id: 'android-surface-contradiction',
      defect_key: 'SYN-9115',
      exclusion_patterns: ['mobile app clients not applicable'],
      evidence: 'defect SYN-9115 reproduces on Android',
    }]
    const planText = 'Platform: Mobile app clients — not applicable — feature ships only to web.'
    const found = detectContradictions(normalizeText(planText), probes)
    expect(found).toHaveLength(1)
    expect(found[0].id).toBe('android-surface-contradiction')
    expect(detectContradictions(normalizeText('Mobile app clients are exercised directly.'), probes)).toEqual([])
  })

  it('flags unsupported risk kinds only when the plan names them', () => {
    const parsed = parsePlan(SYNTHETIC_PLAN)
    const probes = [
      { kind: 'subtotal', patterns: [['subtotal']] },
      { kind: 'composition', patterns: [['panel stack', 'nested group']] },
    ]
    expect(detectUnsupportedRiskKinds(parsed.scenarios, probes)).toEqual(['subtotal'])
  })
})

describe('run accounting', () => {
  it('computes initial and realized amplification from frozen run evidence', () => {
    const amp = computeAmplification({
      initially_schedulable_units: 244,
      activated_units: 244,
      unique_logical_checks: 77,
    })
    expect(amp.initial).toBeCloseTo(3.1688, 4)
    expect(amp.realized).toBeCloseTo(3.1688, 4)
    expect(computeAmplification(null)).toBe(null)
  })

  it('computes fixture block rates from infeasible fixture routing', () => {
    const parsed = parsePlan(SYNTHETIC_PLAN)
    const rates = computeFixtureBlockRates(parsed.scenarios, ['RPT_Beta'])
    // 1 of 3 executable scenarios routes through the infeasible RPT_Beta fixture, and it is P1.
    expect(rates.totalRate).toBeCloseTo(1 / 3, 4)
    expect(rates.p0p1Rate).toBeCloseTo(1 / 2, 4)
    expect(rates.blocked).toEqual([{ scenario: 'Subtotal option scenario using RPT_Beta', fixture: 'RPT_Beta', priority: 'P1' }])
  })
})

describe('contamination scan and semantic-judge calibration', () => {
  it('finds sealed keys leaked into planner-input artifacts', () => {
    const findings = scanSealedKeys(
      [{ path: 'inputs/feature.json', text: 'derived from BCED-9999 postmortem' }],
      ['BCED-9999', 'repo#123'],
      'inputs',
    )
    expect(findings).toEqual([{ path: 'inputs/feature.json', key: 'BCED-9999', kind: 'inputs' }])
  })

  it('finds sealed keys regardless of text casing', () => {
    const findings = scanSealedKeys(
      [{ path: 'knowledge/article.md', text: 'postmortem for bCeD-9999' }],
      ['BCED-9999'],
      'active_knowledge',
    )
    expect(findings).toEqual([{ path: 'knowledge/article.md', key: 'BCED-9999', kind: 'active_knowledge' }])
  })

  it('computes adjudicated agreement and treats missing rows as zero', () => {
    expect(computeAgreement([
      { judge_verdict: 'match', adjudicated_verdict: 'match' },
      { judge_verdict: 'match', adjudicated_verdict: 'no_match' },
    ])).toBe(0.5)
    expect(computeAgreement([])).toBe(0)
    expect(computeAgreement(null)).toBe(0)
  })

  it('refuses holdout scoring when calibration is below threshold', () => {
    const result = evaluateFeatureCase({
      featureDef: {
        feature_key: 'SYN-HOLD',
        role: 'blind_holdout',
        defects: [],
        assertion_sets: { canonical: {} },
      },
      trials: [{ id: 'trial-1', markdown: SYNTHETIC_PLAN }],
      corpusContext: { semanticJudgeAgreement: 0.5, refusalReasons: ['semantic_judge_calibration_below_threshold'] },
    })
    expect(result.refused).toBe(true)
    expect(result.refusalReasons).toContain('semantic_judge_calibration_below_threshold')
    expect(result.knownHighRiskRecall).toBe(0)
    expect(result.directDefectIds).toEqual([])
  })
})

describe('replay provenance integrity', () => {
  it('accepts only trials frozen to the configured model, prompt, evidence, knowledge, settings, and plan digest', () => {
    expect(corpusModule.validateReplayProvenance).toBeTypeOf('function')
    const config = {
      model_id: 'model-frozen',
      prompt_sha256: 'a'.repeat(64),
      evidence_sha256: 'b'.repeat(64),
      knowledge_sha256: 'c'.repeat(64),
      generation_settings: { temperature: 0, max_output_tokens: 1000 },
    }
    const trial = {
      id: 'trial-1',
      sha256: 'd'.repeat(64),
      provenance: {
        model_id: 'model-frozen',
        prompt_sha256: 'a'.repeat(64),
        evidence_sha256: 'b'.repeat(64),
        knowledge_sha256: 'c'.repeat(64),
        generation_settings: { temperature: 0, max_output_tokens: 1000 },
        sanitized_sha256: 'd'.repeat(64),
      },
    }
    expect(corpusModule.validateReplayProvenance(config, [trial])).toEqual([])
    expect(corpusModule.validateReplayProvenance(config, [{
      ...trial,
      provenance: { ...trial.provenance, prompt_sha256: 'e'.repeat(64) },
    }])).toEqual([{ trial: 'trial-1', field: 'prompt_sha256', expected: 'a'.repeat(64), actual: 'e'.repeat(64) }])
  })
})

describe('value-equivalence wiring (Task 4B)', () => {
  it('evaluateFeatureCase computes valueEquivalence when the feature carries the config', () => {
    const result = evaluateFeatureCase({
      featureDef: {
        feature_key: 'SYN-VE',
        role: 'training_regression',
        defects: [],
        assertion_sets: { canonical: {} },
        value_equivalence: {
          data_type_dimension_prefix: 'metric-data-type',
          library_unauthorable_values: ['Long'],
          direct_value_scenarios: [{
            id: 'sample-direct',
            required_concepts: { transition: [['uncheck']] },
          }],
        },
      },
      trials: [{ id: 'trial-1', markdown: SYNTHETIC_PLAN }],
    })
    expect(result.valueEquivalence).not.toBe(null)
    expect(result.valueEquivalence.maxExecutedValuesPerAxis).toBe(0)
    expect(result.valueEquivalence.unauthorableUnits).toEqual([])
    expect(result.valueEquivalence.recomputedInitialAmplification).toBe(1)
    expect(result.valueEquivalence.directChecks[0]).toMatchObject({ id: 'sample-direct', covered: true })
  })

  it('evaluateFeatureCase reports null valueEquivalence for unconfigured features', () => {
    const result = evaluateFeatureCase({
      featureDef: { feature_key: 'SYN-NOVE', role: 'training_regression', defects: [], assertion_sets: { canonical: {} } },
      trials: [{ id: 'trial-1', markdown: SYNTHETIC_PLAN }],
    })
    expect(result.valueEquivalence).toBe(null)
  })
})

describe('frozen cases.json integrity', () => {
  it('keeps canonical and paraphrase assertion sets classification-identical for training features', async () => {
    const cases = JSON.parse(await readFile(join(BENCHMARK_DIR, 'cases.json'), 'utf8'))
    const training = cases.features.filter((f) => f.role === 'training_regression')
    expect(training.map((f) => f.feature_key).sort()).toEqual(['BCIN-8171', 'BCIN-8337'])
    for (const feature of training) {
      const keys = feature.defects.map((d) => d.defect_key).sort()
      expect(Object.keys(feature.assertion_sets.canonical).sort()).toEqual(keys)
      expect(Object.keys(feature.assertion_sets.paraphrase).sort()).toEqual(keys)
      for (const defect of feature.defects) {
        expect(defect.classification).toMatch(/^(known_at_cutoff|predictive_after_cutoff)$/)
        expect(Date.parse(defect.created)).toBeLessThanOrEqual(Date.parse(feature.evidence_cutoff))
      }
    }
  })

  it('carries the Task 4B value-equivalence assertions for the two training regressions', async () => {
    const cases = JSON.parse(await readFile(join(BENCHMARK_DIR, 'cases.json'), 'utf8'))
    const bcin8337 = cases.features.find((f) => f.feature_key === 'BCIN-8337')
    expect(bcin8337.value_equivalence.data_type_dimension_prefix).toBe('metric-data-type')
    expect(bcin8337.value_equivalence.library_unauthorable_values).toContain('Long')
    expect(cases.thresholds['BCIN-8337'].data_type_values_per_axis_max).toBe(3)
    expect(cases.thresholds['BCIN-8337'].library_unauthorable_units_max).toBe(0)
    expect(cases.thresholds['BCIN-8337'].recomputed_initial_amplification_max).toBe(1.5)
    const bcin8171 = cases.features.find((f) => f.feature_key === 'BCIN-8171')
    expect(cases.thresholds['BCIN-8171'].direct_value_scenarios_required).toBe(true)
    const [check] = bcin8171.value_equivalence.direct_value_scenarios
    const flat = JSON.stringify(check.required_concepts).toLowerCase()
    expect(flat).toMatch(/datetime/)
    expect(flat).toMatch(/zero falsy/)
    expect(flat).toMatch(/filter/)
    expect(flat).toMatch(/apply/)
    expect(flat).toMatch(/execute/)
    // Sealed holdout stays untouched: no value-equivalence config on BCED-4819.
    expect(cases.features.find((f) => f.feature_key === 'BCED-4819').value_equivalence).toBeUndefined()
  })

  it('records the four roles, fixed thresholds, three-trial config, and active-knowledge digest', async () => {
    const cases = JSON.parse(await readFile(join(BENCHMARK_DIR, 'cases.json'), 'utf8'))
    expect(cases.features.map((f) => f.role).sort()).toEqual([
      'blind_holdout', 'proportionality_control', 'training_regression', 'training_regression',
    ])
    expect(cases.trial_config.trials_required).toBe(3)
    expect(cases.trial_config.predictive_aggregation).toBe('median')
    expect(cases.semantic_judge.calibration_min_agreement).toBe(0.9)
    expect(cases.active_knowledge.entries.length).toBeGreaterThan(0)
    for (const entry of cases.active_knowledge.entries) {
      expect(entry.sha256).toMatch(/^[0-9a-f]{64}$/)
    }
    const excludedPaths = cases.active_knowledge.excluded_for_holdout.map((entry) => entry.path).sort()
    expect(excludedPaths).toEqual([
      'knowledge/cross_functional/xf_association_type_parity_across_remapping_on_copy_or_move.md',
      'knowledge/domain/context-menu-multi-selection-state-isolation-for-unselected-mosaic-models-BCIN-8729.md',
      'knowledge/domain/import-prompt-progress.md',
    ])
    expect(cases.active_knowledge.entries.map((entry) => entry.path)).not.toEqual(
      expect.arrayContaining(excludedPaths),
    )
    for (const entry of cases.active_knowledge.excluded_for_holdout) {
      expect(entry.sha256).toMatch(/^[0-9a-f]{64}$/)
      expect(entry.reason).toMatch(/sealed holdout/i)
    }
    const holdout = cases.features.find((f) => f.role === 'blind_holdout')
    // Sealed data never sits in cases.json — only a pointer into fixtures/BCED-4819/sealed/.
    expect(holdout.defects).toBeUndefined()
    expect(holdout.sealed_classification).toBe('fixtures/BCED-4819/sealed/classification.json')
  })
})

// The brief's Step-1 exit gate, red on purpose against the current pre-improvement
// snapshots. Enable with DEFECT_RECALL_CORPUS_GATE=1.
describe('four-role corpus exit gate', () => {
  it.runIf(process.env.DEFECT_RECALL_CORPUS_GATE === '1')('holds the four-role benchmark exit gate', async () => {
    const result = await evaluateCorpus(FIXTURE_ROOT)
    const featureResults = [result.BCIN_8337, result.BCIN_8171, result.BCED_4819, result.BCIN_2681]
    expect(result.BCIN_8337.knownHighRiskRecall).toBe(1)
    expect(result.BCIN_8171.knownHighRiskRecall).toBe(1)
    expect(result.BCIN_8337.knownRecall).toBeGreaterThanOrEqual(0.85)
    expect(result.BCIN_8171.knownRecall).toBeGreaterThanOrEqual(0.80)
    expect(result.BCED_4819.knownHighRiskRecall).toBe(1)
    expect(result.BCED_4819.predictiveHighShapeRecall).toBe(1)
    expect(result.BCED_4819.predictiveRecall).toBeGreaterThanOrEqual(0.70)
    expect(result.BCIN_2681.knownRecall).toBeGreaterThanOrEqual(0.80)
    expect(result.BCIN_2681.directDefectIds).toContain('BCIN-7994')
    expect(result.BCIN_2681.directDefectIds.length).toBeGreaterThanOrEqual(4)
    expect(result.BCIN_2681.executableScenarios).toBeLessThanOrEqual(40)
    expect(result.BCIN_2681.unsupportedRiskKinds).toEqual([])
    expect(result.corpus.p0p1FixtureBlockRate).toBe(0)
    expect(result.corpus.totalFixtureBlockRate).toBeLessThanOrEqual(0.05)
    expect(result.corpus.semanticJudgeAgreement).toBeGreaterThanOrEqual(0.90)
    expect(result.BCIN_8337.contradictions).toEqual([])
    expect(result.BCIN_8337.infeasibleHighRiskRoutes).toEqual([])
    expect(result.BCIN_8337.emptyChecks).toBe(0)
    expect(result.BCIN_8337.initialAmplification).toBeLessThanOrEqual(1.5)
    expect(result.BCIN_8337.realizedAmplification).toBeLessThanOrEqual(2)
    expect(featureResults.flatMap(({ provenanceLeaks }) => provenanceLeaks)).toEqual([])
    expect(result.corpus.replayProvenanceFailures).toEqual([])
    expect(featureResults.every(({ trials }) => trials.length === 3)).toBe(true)
  })
})
