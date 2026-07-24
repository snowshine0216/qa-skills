// Pure gate construction and rendering for the defect-recall benchmark runner.
// Gate names/thresholds mirror cases.json `thresholds` — the fixed benchmark gates
// from the plan (never tuned after seeing results).
const slug = (featureKey) => featureKey.toLowerCase().replace(/-/g, '')

function gate(value, threshold, ok, unit) {
  return { value, threshold, ok, unit }
}

function featureGates(featureKey, spec, result) {
  const p = slug(featureKey)
  const rows = {}
  if (spec.known_high_risk_recall !== undefined) {
    rows[`${p}_known_high_recall`] = gate(result.knownHighRiskRecall, `== ${spec.known_high_risk_recall}`, result.knownHighRiskRecall === spec.known_high_risk_recall, 'recall')
  }
  if (spec.known_recall_min !== undefined) {
    rows[`${p}_known_recall`] = gate(result.knownRecall, `>= ${spec.known_recall_min}`, result.knownRecall >= spec.known_recall_min, 'recall')
  }
  if (spec.predictive_high_shape_recall !== undefined) {
    rows[`${p}_predictive_high_shape_recall`] = gate(result.predictiveHighShapeRecall, `== ${spec.predictive_high_shape_recall}`, result.predictiveHighShapeRecall === spec.predictive_high_shape_recall, 'recall')
  }
  if (spec.predictive_recall_min !== undefined) {
    rows[`${p}_predictive_recall`] = gate(result.predictiveRecall, `>= ${spec.predictive_recall_min}`, result.predictiveRecall >= spec.predictive_recall_min, 'recall')
  }
  if (spec.contradictions_max !== undefined) {
    rows[`${p}_contradictions`] = gate(result.contradictions.length, `<= ${spec.contradictions_max}`, result.contradictions.length <= spec.contradictions_max, 'count')
  }
  if (spec.initial_amplification_max !== undefined) {
    const value = result.initialAmplification
    rows[`${p}_initial_amplification`] = gate(value ?? 'n/a', `<= ${spec.initial_amplification_max}`, value !== null && value <= spec.initial_amplification_max, 'ratio')
  }
  if (spec.realized_amplification_max !== undefined) {
    const value = result.realizedAmplification
    rows[`${p}_realized_amplification`] = gate(value ?? 'n/a', `<= ${spec.realized_amplification_max}`, value !== null && value <= spec.realized_amplification_max, 'ratio')
  }
  if (spec.infeasible_high_risk_routes_max !== undefined) {
    rows[`${p}_infeasible_high_risk_routes`] = gate(result.infeasibleHighRiskRoutes.length, `<= ${spec.infeasible_high_risk_routes_max}`, result.infeasibleHighRiskRoutes.length <= spec.infeasible_high_risk_routes_max, 'count')
  }
  if (spec.empty_checks_max !== undefined) {
    rows[`${p}_empty_checks`] = gate(result.emptyChecks, `<= ${spec.empty_checks_max}`, result.emptyChecks <= spec.empty_checks_max, 'count')
  }
  if (spec.required_direct_defect !== undefined) {
    const hit = result.directDefectIds.includes(spec.required_direct_defect)
    rows[`${p}_required_direct_defect`] = gate(hit, `${spec.required_direct_defect} direct`, hit, 'bool')
  }
  if (spec.direct_defects_min !== undefined) {
    rows[`${p}_direct_defects`] = gate(result.directDefectIds.length, `>= ${spec.direct_defects_min}`, result.directDefectIds.length >= spec.direct_defects_min, 'count')
  }
  if (spec.executable_scenarios_max !== undefined) {
    rows[`${p}_executable_scenarios`] = gate(result.executableScenarios, `<= ${spec.executable_scenarios_max}`, result.executableScenarios > 0 && result.executableScenarios <= spec.executable_scenarios_max, 'count')
  }
  if (spec.unsupported_risk_kinds_max !== undefined) {
    rows[`${p}_unsupported_risk_kinds`] = gate(result.unsupportedRiskKinds.length, `<= ${spec.unsupported_risk_kinds_max}`, result.unsupportedRiskKinds.length <= spec.unsupported_risk_kinds_max, 'count')
  }
  return { ...rows, ...valueEquivalenceGates(p, spec, result.valueEquivalence) }
}

// Task 4B value-equivalence gates (executed-value semantics — see
// valueEquivalenceChecks.mjs). Absent measurements read 'n/a' and FAIL, never
// silently pass.
function valueEquivalenceGates(p, spec, ve) {
  const rows = {}
  if (spec.data_type_values_per_axis_max !== undefined) {
    const value = ve?.maxExecutedValuesPerAxis ?? null
    rows[`${p}_data_type_values_per_axis`] = gate(value ?? 'n/a', `<= ${spec.data_type_values_per_axis_max}`, value !== null && value <= spec.data_type_values_per_axis_max, 'count')
  }
  if (spec.library_unauthorable_units_max !== undefined) {
    const units = ve?.unauthorableUnits ?? null
    rows[`${p}_library_unauthorable_units`] = gate(units ? units.length : 'n/a', `<= ${spec.library_unauthorable_units_max}`, units !== null && units.length <= spec.library_unauthorable_units_max, 'count')
  }
  if (spec.recomputed_initial_amplification_max !== undefined) {
    const value = ve?.recomputedInitialAmplification ?? null
    rows[`${p}_recomputed_initial_amplification`] = gate(value ?? 'n/a', `<= ${spec.recomputed_initial_amplification_max}`, value !== null && value <= spec.recomputed_initial_amplification_max, 'ratio')
  }
  if (spec.direct_value_scenarios_required) {
    const checks = ve?.directChecks ?? []
    if (checks.length === 0) {
      rows[`${p}_direct_value_scenarios`] = gate('n/a', '>= 1 configured check', false, 'count')
    }
    for (const check of checks) {
      rows[`${p}_direct_value_${check.id.replace(/-/g, '_')}`] = gate(check.covered, 'covered in every trial', check.covered, 'bool')
    }
  }
  return rows
}

// Pure: thresholds + corpus evaluation -> named gate rows.
export function buildGates(thresholds, result, featureKeys) {
  const perFeature = featureKeys.reduce((acc, featureKey) => ({
    ...acc, ...featureGates(featureKey, thresholds[featureKey], result[featureKey.replace(/-/g, '_')]),
  }), {})
  const corpusSpec = thresholds.corpus
  const trialCounts = featureKeys.map((key) => result[key.replace(/-/g, '_')].trials.length)
  const leaks = featureKeys.reduce((acc, key) => acc + result[key.replace(/-/g, '_')].provenanceLeaks.length, 0)
  return {
    ...perFeature,
    corpus_p0p1_fixture_block_rate: gate(result.corpus.p0p1FixtureBlockRate, `== ${corpusSpec.p0p1_fixture_block_rate}`, result.corpus.p0p1FixtureBlockRate === corpusSpec.p0p1_fixture_block_rate, 'rate'),
    corpus_total_fixture_block_rate: gate(result.corpus.totalFixtureBlockRate, `<= ${corpusSpec.total_fixture_block_rate_max}`, result.corpus.totalFixtureBlockRate <= corpusSpec.total_fixture_block_rate_max, 'rate'),
    corpus_semantic_judge_agreement: gate(result.corpus.semanticJudgeAgreement, `>= ${corpusSpec.semantic_judge_agreement_min}`, result.corpus.semanticJudgeAgreement >= corpusSpec.semantic_judge_agreement_min, 'ratio'),
    corpus_trials_complete: gate(Math.min(...trialCounts), `== ${corpusSpec.trials_required} per feature`, trialCounts.every((count) => count === corpusSpec.trials_required), 'trials'),
    corpus_provenance_leaks: gate(leaks, `<= ${corpusSpec.provenance_leaks_max}`, leaks <= corpusSpec.provenance_leaks_max, 'count'),
    corpus_replay_provenance: gate(result.corpus.replayProvenanceFailures.length, '== 0 frozen-config mismatches', result.corpus.replayProvenanceFailures.length === 0, 'count'),
    corpus_contamination: gate(result.corpus.contaminationFindings.length, `<= ${corpusSpec.contamination_max}`, result.corpus.contaminationFindings.length <= corpusSpec.contamination_max, 'count'),
  }
}

// Pure: fixed-width gate table text (sibling-retrieval house format).
export function renderGateTable(gates) {
  const rows = Object.entries(gates).map(([name, row]) => ({
    name,
    status: row.ok ? 'PASS' : 'FAIL',
    value: typeof row.value === 'number' ? String(Math.round(row.value * 10000) / 10000) : String(row.value),
    threshold: String(row.threshold),
    unit: row.unit,
  }))
  const width = (key, header) => Math.max(...rows.map((row) => row[key].length), header.length)
  const w = { name: width('name', 'gate'), status: 6, value: width('value', 'value'), threshold: width('threshold', 'threshold') }
  const pad = (text, len) => String(text).padEnd(len)
  const lines = [
    `${pad('gate', w.name)}  ${pad('status', w.status)}  ${pad('value', w.value)}  ${pad('threshold', w.threshold)}  unit`,
    ...rows.map((row) => `${pad(row.name, w.name)}  ${pad(row.status, w.status)}  ${pad(row.value, w.value)}  ${pad(row.threshold, w.threshold)}  ${row.unit}`),
  ]
  return lines.join('\n')
}

// Pure: full markdown report body.
export function renderReportMarkdown({ gates, result, featureKeys, passed }) {
  const missSection = featureKeys.flatMap((key) => {
    const feature = result[key.replace(/-/g, '_')]
    return feature.perTrial.flatMap((trial) => Object.entries(trial.sets).map(([setName, set]) =>
      `- ${key} ${trial.id} [${setName}] misses: ${set.misses.map((m) => `${m.defect_key}(${m.priority},${m.classification})`).join(', ') || 'none'}`))
  })
  return [
    '# defect-recall benchmark report',
    '',
    `Overall: ${passed ? 'ALL GATES PASSED' : 'GATE FAILURE'}`,
    '',
    '```',
    renderGateTable(gates),
    '```',
    '',
    '## Per-trial misses',
    ...(missSection.length > 0 ? missSection : ['- no trials scored']),
    '',
    '## Holdout refusal',
    `- reasons: ${result.corpus.holdoutRefusalReasons.join(', ') || 'none'}`,
    '',
    '## Contamination findings',
    ...(result.corpus.contaminationFindings.map((f) => `- ${f.kind}: ${f.key} in ${f.path}`) ?? []),
    '',
  ].join('\n')
}
