import { runRetrievalCase } from './retrievalEngine.mjs'

const average = (values) => values.length
  ? Number((values.reduce((total, value) => total + value, 0) / values.length).toFixed(6))
  : 1

export function summarizeRetrievalCases(suite, records) {
  const cases = records.map((record) => ({
    ...runRetrievalCase(record),
    evidence_fixture: record.evidence_fixture,
    required_behavior: record.required_behavior,
    required_negatives: record.required_negatives,
    primary_assertion: record.primary_assertion,
  }))
  return {
    suite,
    summary: {
      total: cases.length,
      passed: cases.filter(({ passed }) => passed).length,
      failed: cases.filter(({ passed }) => !passed).length,
      macro_recall: average(cases.map(({ metrics }) => metrics.recall)),
      macro_precision: average(cases.map(({ metrics }) => metrics.precision)),
      macro_ndcg: average(cases.map(({ metrics }) => metrics.ndcg)),
      negative_hits: cases.reduce((total, { metrics }) => total + metrics.negative_hits.length, 0),
    },
    cases,
  }
}

export function runMutationCases(records) {
  return records.filter(({ mutation_guard: guard }) => guard).map((record) => {
    const result = runRetrievalCase(record, { disabled: [record.mutation_guard] })
    return {
      case_id: record.case_id,
      guard: record.mutation_guard,
      mutation_detected: !result.passed,
      observed_failures: result.failures,
      negative_hits: result.metrics.negative_hits,
    }
  })
}
