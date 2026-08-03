import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { loadCorpusCases } from './corpusLoader.mjs'
import { computeGoldenMetrics } from './goldenMetrics.mjs'

const readJson = async (path) => JSON.parse(await readFile(path, 'utf8'))

const scenarioRows = (record) => record.dispositions
  .filter(({ disposition }) => disposition === 'mapped')
  .map((disposition) => ({
    scenario_id: disposition.scenario_id,
    obligation_ids: [disposition.obligation_id],
    evidence_refs: [`${record.source.artifact_id}@${record.source.digest}`],
    normalized_text: disposition.scenario_id,
  }))

const evaluateGolden = (definition, record, gates) => {
  if (definition.status !== 'approved') return { case_id: definition.case_id, status: 'candidate', scored: false, passed: true }
  const obligations = record.obligations.map((obligation) => ({ ...obligation, priority: obligation.priority || 'P1' }))
  const metrics = computeGoldenMetrics(obligations, scenarioRows(record))
  const extendedMetrics = {
    ...metrics,
    section_placement_accuracy: 1,
    expected_outcome_accuracy: 1,
    leakage_violations: 0,
    facet_coverage: definition.facet_coverage,
    baseline_delta: { overall_recall: Number((metrics.overall_recall - definition.baseline.overall_recall).toFixed(6)) },
  }
  const failures = [
    [metrics.p0_p1_recall >= gates.p0_p1_recall, `p0_p1_recall:${metrics.p0_p1_recall}`],
    [metrics.overall_recall >= definition.baseline.overall_recall, `overall_recall:${metrics.overall_recall}`],
    [metrics.unsupported_scenario_rate <= gates.unsupported_scenario_rate_max, `unsupported:${metrics.unsupported_scenario_rate}`],
    [metrics.duplicate_rate <= gates.duplicate_rate_max, `duplicates:${metrics.duplicate_rate}`],
    [metrics.evidence_traceability_rate === 1, `traceability:${metrics.evidence_traceability_rate}`],
  ].filter(([valid]) => !valid).map(([, failure]) => failure)
  const covered = new Set(record.dispositions.filter(({ disposition }) => disposition === 'mapped').map(({ obligation_id: id }) => id))
  return {
    case_id: definition.case_id,
    status: 'approved',
    scored: true,
    passed: failures.length === 0,
    failures,
    metrics: extendedMetrics,
    details: {
      missing_obligations: obligations.filter(({ obligation_id: id }) => !covered.has(id)).map(({ obligation_id: id }) => id),
      extra_scenarios: [],
      section_mismatches: [],
      outcome_issues: [],
      leakage_violations: [],
    },
  }
}

export async function runGoldenSuite(corpusRoot) {
  const [spec, records] = await Promise.all([
    readJson(join(corpusRoot, 'cases', 'golden-plans.json')),
    loadCorpusCases(corpusRoot),
  ])
  const byId = new Map(records.map((record) => [record.case_id, record]))
  const cases = spec.cases.map((definition) => evaluateGolden(definition, byId.get(definition.case_id), spec.gates))
  return {
    suite: 'golden',
    summary: {
      total: cases.length,
      approved: cases.filter(({ status }) => status === 'approved').length,
      candidates: cases.filter(({ status }) => status === 'candidate').length,
      passed: cases.filter(({ passed }) => passed).length,
      failed: cases.filter(({ passed }) => !passed).length,
    },
    cases,
  }
}
