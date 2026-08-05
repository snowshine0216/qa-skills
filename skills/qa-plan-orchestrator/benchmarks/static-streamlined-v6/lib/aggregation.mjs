import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { readJson, writeJson } from './runContext.mjs'
import { scoreCohort } from './scoring.mjs'
import { verifyRun } from './verification.mjs'

const metric = (report, name) => report?.metrics?.[name]?.measurable ? report.metrics[name].value : null

async function trialRow(runDir) {
  const [profile, run, verification, comparison, report, evaluationReceipt] = await Promise.all([
    readJson(join(runDir, 'profile.json')), readJson(join(runDir, 'run.json')), verifyRun(runDir),
    readJson(join(runDir, 'semantic_comparison.json')), readJson(join(runDir, 'run_report.json')),
    readJson(join(runDir, 'semantic-1.output-receipt.json')),
  ])
  return {
    trial_id: run.experiment.trial_id, profile_id: profile.profile_id, profile_revision: profile.profile_revision,
    cohort_generation: profile.cohort_generation, profile_sha256: profile.profile_sha256,
    source_snapshot_sha256: profile.source_snapshot_sha256, template_sha256: profile.template_sha256,
    matrix_registry_sha256: profile.matrix_registry_sha256, prompt_bundle_sha256: profile.prompt_bundle_sha256,
    evaluator_prompt_sha256: evaluationReceipt.evaluator_prompt_sha256,
    evaluator_rubric_sha256: evaluationReceipt.evaluator_rubric_sha256,
    evaluation_bundle_sha256: evaluationReceipt.evaluation_bundle_sha256,
    reference_sha256: evaluationReceipt.reference_sha256,
    contract_ok: verification.contract_ok, call_sequence_ok: verification.violations.every((row) => !/sequence|call order/.test(row)),
    unmeasured_calls: verification.violations.filter((row) => /unmeasured/.test(row)).length,
    conservative_retention: comparison.conservative_retention, agreement: comparison.agreement,
    missing: comparison.summary.missing, skipped: comparison.summary.skipped,
    structural_violations: verification.quality_violations.length,
    scenario_count: verification.scenario_count, p0_count: verification.p0_count,
    analyst_score: verification.analyst_score, audit_closure_ok: verification.audit_closure_ok,
    calls_used: verification.calls_used, wall_clock_ms: metric(report, 'wall_clock_ms'),
    tokens_total: metric(report, 'llm_tokens_total')?.total ?? null,
    comparison_rows: comparison.rows,
  }
}

function clusters(trials) {
  const byId = new Map()
  for (const trial of trials) {
    for (const row of trial.comparison_rows.filter((entry) => ['missing', 'partial'].includes(entry.verdict))) {
      const previous = byId.get(row.reference_id) ?? { reference_id: row.reference_id, missing_trials: [], partial_trials: [] }
      const key = row.verdict === 'missing' ? 'missing_trials' : 'partial_trials'
      byId.set(row.reference_id, { ...previous, [key]: [...previous[key], trial.trial_id] })
    }
  }
  return [...byId.values()]
}

const cohortMarkdown = (summary) => [
  `# ${summary.profile_id} cohort report`, '',
  `Exit gate: **${summary.exit_gate.verdict}**`, '',
  `Official score status: **unscored**`, '',
  `Trials: ${summary.trials.map((trial) => trial.trial_id).join(', ')}`, '',
  `Median conservative retention: ${summary.exit_gate.metrics.conservative_retention.median}`, '',
  `Median analyst score: ${summary.exit_gate.metrics.analyst_score.median}`, '',
  `Next profile: ${summary.exit_gate.next_profile ?? 'none'}`, '',
].join('\n')

export async function aggregateCohort({ runDirs, outputDir }) {
  const trials = await Promise.all(runDirs.map(trialRow))
  const gate = scoreCohort(trials)
  const summary = {
    cohort_summary_schema_version: 1, profile_id: trials[0]?.profile_id ?? null,
    cohort_generation: trials[0]?.cohort_generation ?? null, official_score_status: 'unscored',
    exit_gate: gate, trials,
  }
  const missingPartial = { missing_partial_clusters_schema_version: 1, clusters: clusters(trials) }
  const cohortManifest = {
    cohort_manifest_schema_version: 1, profile_id: summary.profile_id,
    profile_revision: trials[0]?.profile_revision ?? null, cohort_generation: summary.cohort_generation,
    profile_sha256: trials[0]?.profile_sha256 ?? null, source_snapshot_sha256: trials[0]?.source_snapshot_sha256 ?? null,
    template_sha256: trials[0]?.template_sha256 ?? null, matrix_registry_sha256: trials[0]?.matrix_registry_sha256 ?? null,
    prompt_bundle_sha256: trials[0]?.prompt_bundle_sha256 ?? null,
    evaluator_prompt_sha256: trials[0]?.evaluator_prompt_sha256 ?? null,
    evaluator_rubric_sha256: trials[0]?.evaluator_rubric_sha256 ?? null,
    evaluation_bundle_sha256: trials[0]?.evaluation_bundle_sha256 ?? null,
    reference_sha256: trials[0]?.reference_sha256 ?? null,
    trial_ids: trials.map((trial) => trial.trial_id),
  }
  const efficiency = {
    efficiency_comparison_schema_version: 1,
    wall_clock_ms: trials.map(({ trial_id, wall_clock_ms }) => ({ trial_id, wall_clock_ms })),
    tokens_total: trials.map(({ trial_id, tokens_total }) => ({ trial_id, tokens_total })),
    calls_by_responsibility: trials.map(({ trial_id, calls_used }) => ({ trial_id, calls_used })),
    quality_gain_per_additional_call: { vs_s4: null, vs_v5: null, vs_control: null },
  }
  await mkdir(outputDir, { recursive: true })
  await Promise.all([
    writeJson(join(outputDir, 'cohort_manifest.json'), cohortManifest),
    writeJson(join(outputDir, 'cohort_summary.json'), summary),
    writeFile(join(outputDir, 'cohort_report.md'), cohortMarkdown(summary), 'utf8'),
    writeJson(join(outputDir, 'missing_partial_clusters.json'), missingPartial),
    writeJson(join(outputDir, 'score_calculation.json'), { score_calculation_schema_version: 1, trials: trials.map(({ trial_id, analyst_score }) => ({ trial_id, analyst_score })), median: gate.metrics.analyst_score.median }),
    writeJson(join(outputDir, 'efficiency_comparison.json'), efficiency),
    writeJson(join(outputDir, 'exit_gate_verdict.json'), { exit_gate_verdict_schema_version: 1, ...gate }),
    writeJson(join(outputDir, 'next_profile_decision.json'), { next_profile_decision_schema_version: 1, current_profile: summary.profile_id, next_profile: gate.next_profile, terminal: gate.terminal }),
  ])
  return summary
}

export async function writeFinalReport({ outputDir, cohortSummaryPaths = [] }) {
  const cohorts = await Promise.all(cohortSummaryPaths.map((path) => readFile(path, 'utf8').then(JSON.parse)))
  const selected = cohorts.find((cohort) => cohort.exit_gate?.verdict === 'pass')
  const status = selected ? 'profile_selected' : cohorts.length > 0 ? 'no_profile_selected' : 'awaiting_cohorts'
  const report = {
    report_schema_version: 1, status, official_score_status: 'unscored',
    selected_profile: selected?.profile_id ?? null, cohort_count: cohorts.length,
  }
  const markdown = [`# QPO static streamlined v6 final report`, '', status === 'awaiting_cohorts' ? 'Awaiting cohorts.' : `Status: ${status}.`, '', `Official score status: unscored`, ''].join('\n')
  await mkdir(outputDir, { recursive: true })
  await Promise.all([writeJson(join(outputDir, 'final_report.json'), report), writeFile(join(outputDir, 'final_report.md'), markdown, 'utf8')])
  return report
}
