const VERDICTS = Object.freeze(['full', 'partial', 'missing', 'skipped'])
const PRIORITY_LINE = /^\s*[*-]\s*<(?<priority>P[0-3])>\s*(?<title>.+?)\s*$/

import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { closeStage, now, openStage, refreshReport, traceFile, traceGate, traceStep } from './runContext.mjs'
import { verifyRun } from './verification.mjs'

const cleanTitle = (value) => String(value)
  .replace(/<!--.*?-->/g, '')
  .replace(/^(?:\[[^\]]+\]\s*)+/, '')
  .trim()

export function extractPriorityScenarios(text) {
  return String(text).split('\n').flatMap((line) => {
    const match = line.match(PRIORITY_LINE)
    if (!match || /\[explicit-exclusion\]/i.test(match.groups.title)) return []
    return [{
      id: `S${String(1).padStart(3, '0')}`,
      priority: match.groups.priority,
      title: cleanTitle(match.groups.title),
    }]
  }).map((row, index) => ({ ...row, id: `S${String(index + 1).padStart(3, '0')}` }))
}

export function validateVerdicts(verdicts, references) {
  const ids = new Set(references.map(({ id }) => id))
  const seen = new Set()
  const errors = []
  for (const row of verdicts) {
    if (!ids.has(row.reference_id)) errors.push(`unknown reference: ${row.reference_id}`)
    if (seen.has(row.reference_id)) errors.push(`duplicate reference: ${row.reference_id}`)
    if (!VERDICTS.includes(row.verdict)) errors.push(`invalid verdict for ${row.reference_id}: ${row.verdict}`)
    seen.add(row.reference_id)
  }
  for (const id of ids) if (!seen.has(id)) errors.push(`missing reference: ${id}`)
  return { ok: errors.length === 0, errors }
}

export function summarizeVerdicts(verdicts) {
  const counts = Object.fromEntries(VERDICTS.map((verdict) => [verdict, verdicts.filter((row) => row.verdict === verdict).length]))
  const denominator = verdicts.length - counts.skipped
  return {
    reference_scenarios: verdicts.length,
    ...counts,
    weighted_retention: denominator === 0 ? 0 : (counts.full + (0.5 * counts.partial)) / denominator,
  }
}

const numericSummary = (values) => {
  const sorted = [...values].sort((left, right) => left - right)
  const middle = Math.floor(sorted.length / 2)
  const median = sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
  return { median, min: sorted[0], max: sorted.at(-1) }
}

const identityViolations = (trials, field, label) => new Set(trials.map((trial) => trial[field])).size === 1
  ? []
  : [`${label} identity mismatch`]

const trialViolations = (trial) => [
  !trial.verification_ok ? `${trial.trial_id}: verification failed` : null,
  trial.calls_used > 4 ? `${trial.trial_id}: call budget exceeded (${trial.calls_used}/4)` : null,
  !trial.comparison?.target_passed ? `${trial.trial_id}: semantic target failed` : null,
  trial.unmeasured_calls > 0 ? `${trial.trial_id}: ${trial.unmeasured_calls} unmeasured calls` : null,
].filter(Boolean)

export function summarizeCohort(trials) {
  const violations = [
    ...(trials.length === 3 ? [] : [`expected 3 repeat trials, found ${trials.length}`]),
    ...identityViolations(trials, 'source_snapshot_sha256', 'source snapshot'),
    ...identityViolations(trials, 'template_sha256', 'template'),
    ...trials.flatMap(trialViolations),
  ]
  const metric = (selector) => numericSummary(trials.map(selector))
  const tokenSources = trials.reduce((counts, { token_source: source }) => ({ ...counts, [source]: (counts[source] ?? 0) + 1 }), {})
  return {
    ok: violations.length === 0,
    violations,
    trial_count: trials.length,
    token_sources: tokenSources,
    metrics: {
      weighted_retention: metric((trial) => trial.comparison.summary.weighted_retention),
      full: metric((trial) => trial.comparison.summary.full),
      partial: metric((trial) => trial.comparison.summary.partial),
      missing: metric((trial) => trial.comparison.summary.missing),
      skipped: metric((trial) => trial.comparison.summary.skipped),
      wall_clock_ms: metric((trial) => trial.wall_clock_ms),
      calls_used: metric((trial) => trial.calls_used),
      tokens_total: metric((trial) => trial.tokens_total),
    },
  }
}

const metricValue = (report, name) => report?.metrics?.[name]?.measurable ? report.metrics[name].value : null

async function cohortTrial(runDir, verificationOptions) {
  const [run, report, comparison, verification] = await Promise.all([
    readFile(join(runDir, 'run.json'), 'utf8').then(JSON.parse),
    readFile(join(runDir, 'run_report.json'), 'utf8').then(JSON.parse),
    readFile(join(runDir, 'semantic_comparison.json'), 'utf8').then(JSON.parse),
    verifyRun(runDir, verificationOptions),
  ])
  const experiment = run.experiment ?? {}
  return {
    trial_id: experiment.trial_id,
    source_snapshot_sha256: experiment.source_snapshot_sha256,
    template_sha256: experiment.template_sha256,
    verification_ok: verification.ok,
    verification_violations: verification.violations,
    calls_used: experiment.subagent_calls_used,
    wall_clock_ms: metricValue(report, 'wall_clock_ms'),
    tokens_total: metricValue(report, 'llm_tokens_total')?.total ?? null,
    token_source: metricValue(report, 'llm_tokens_source'),
    unmeasured_calls: metricValue(report, 'llm_tokens_unmeasured_calls'),
    comparison,
  }
}

export async function compareCohort({ runDirs, expectedSourceSha, expectedTemplateSha }) {
  const verificationOptions = { expectedSourceSha, expectedTemplateSha }
  const trials = await Promise.all(runDirs.map((runDir) => cohortTrial(runDir, verificationOptions)))
  return {
    ...summarizeCohort(trials),
    official_score_status: 'unscored',
    reason: 'BCIN-8194 golden obligations are not human-approved',
    trials,
  }
}

function gapMinerRows(comparison) {
  const missing = (comparison?.missing_scenarios ?? []).map((row) => ({
    row,
    location: row.section_in_reference,
    verdict: row.verdict === 'partially_covered' ? 'partial' : 'missing',
  }))
  const covered = (comparison?.already_covered ?? []).map((row) => ({ row, location: row.scenario_in_reference, verdict: 'full' }))
  const skipped = (comparison?.skipped_in_reference ?? []).map((row) => ({ row, location: row.scenario_in_reference, verdict: 'skipped' }))
  return [...missing, ...covered, ...skipped]
}

export function verdictsFromGapMiner({ references, comparison }) {
  const rows = gapMinerRows(comparison)
  return references.map((reference) => {
    const matches = rows.filter(({ location }) => String(location ?? '').includes(reference.title))
    if (matches.length !== 1) throw new Error(`expected one gap-miner verdict for ${reference.id} ${reference.title}, found ${matches.length}`)
    const [{ row, verdict }] = matches
    return { reference_id: reference.id, verdict, evaluator_row: row }
  })
}

export function buildComparison({ controlText, verdicts }) {
  const references = extractPriorityScenarios(controlText)
  const validation = validateVerdicts(verdicts, references)
  if (!validation.ok) throw new Error(`invalid semantic comparison: ${validation.errors.join('; ')}`)
  return { score_status: 'analyst_only', references, verdicts, summary: summarizeVerdicts(verdicts) }
}

const sha256 = (text) => createHash('sha256').update(text).digest('hex')

export async function compareToControl({ candidatePlanPath, controlPlanPath, verdictPath, gapComparisonPath, runDir }) {
  const [candidateText, controlText] = await Promise.all([
    readFile(candidatePlanPath, 'utf8'),
    readFile(controlPlanPath, 'utf8'),
  ])
  const references = extractPriorityScenarios(controlText)
  const verdicts = gapComparisonPath
    ? verdictsFromGapMiner({ references, comparison: JSON.parse(await readFile(gapComparisonPath, 'utf8')) })
    : JSON.parse(await readFile(verdictPath, 'utf8'))
  const comparison = buildComparison({ controlText, verdicts })
  const thresholds = { missing_max: 8, weighted_retention_min: 0.6 }
  const targetPassed = comparison.summary.missing <= thresholds.missing_max && comparison.summary.weighted_retention >= thresholds.weighted_retention_min
  const result = {
    ...comparison,
    official_score_status: 'unscored',
    reason: 'BCIN-8194 golden obligations are not human-approved',
    candidate_plan_sha256: sha256(candidateText),
    control_plan_sha256: sha256(controlText),
    candidate_scenarios: extractPriorityScenarios(candidateText).length,
    thresholds,
    target_passed: targetPassed,
    v4_dynamic_baseline: { reference_scenarios: 53, full: 12, partial: 24, missing: 13, skipped: 4, weighted_retention: 24 / 49 },
    delta_from_v4_dynamic: {
      missing: comparison.summary.missing - 13,
      weighted_retention: comparison.summary.weighted_retention - (24 / 49),
    },
  }
  if (!runDir) return result
  const jsonPath = join(runDir, 'semantic_comparison.json')
  const markdownPath = join(runDir, 'semantic_comparison.md')
  await openStage(runDir, 'experiment_score', 'compare candidate with the 53-scenario v4 control')
  await writeFile(jsonPath, `${JSON.stringify(result, null, 2)}\n`, 'utf8')
  await writeFile(markdownPath, [
    '# Dynamic boilerplate v5 semantic comparison',
    '',
    `Official score status: **unscored**`,
    '',
    `Analyst-only target: **${targetPassed ? 'pass' : 'fail'}**`,
    '',
    '| Reference | Full | Partial | Missing | Skipped | Weighted retention |',
    '|---|---:|---:|---:|---:|---:|',
    `| v5 candidate vs control | ${result.summary.full} | ${result.summary.partial} | ${result.summary.missing} | ${result.summary.skipped} | ${(result.summary.weighted_retention * 100).toFixed(1)}% |`,
    `| v4 dynamic vs control | 12 | 24 | 13 | 4 | ${((24 / 49) * 100).toFixed(1)}% |`,
    '',
  ].join('\n'), 'utf8')
  await traceFile(runDir, 'experiment_score', 'out', jsonPath)
  await traceFile(runDir, 'experiment_score', 'out', markdownPath)
  await traceGate(runDir, 'experiment_score', 'semantic_target', targetPassed ? 'pass' : 'fail', targetPassed ? [] : ['missing or retention threshold not met'])
  await traceStep(runDir, 'experiment_score', 'semantic_comparison', targetPassed ? 'ok' : 'failed', `${result.summary.missing} missing; ${result.summary.weighted_retention.toFixed(4)} retention`)
  await closeStage(runDir, 'experiment_score', 'analyst-only comparison complete')
  const runPath = join(runDir, 'run.json')
  const run = JSON.parse(await readFile(runPath, 'utf8'))
  await writeFile(runPath, `${JSON.stringify({ ...run, finalized_at: now() }, null, 2)}\n`, 'utf8')
  await refreshReport(runDir)
  return result
}
