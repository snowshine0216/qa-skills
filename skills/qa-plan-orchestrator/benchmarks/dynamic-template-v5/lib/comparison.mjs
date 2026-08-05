const VERDICTS = Object.freeze(['full', 'partial', 'missing', 'skipped'])
const PRIORITY_LINE = /^\s*[*-]\s*<(?<priority>P[0-3])>\s*(?<title>.+?)\s*$/

import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { closeStage, now, openStage, refreshReport, traceFile, traceGate, traceStep } from './runContext.mjs'

const cleanTitle = (value) => String(value)
  .replace(/<!--.*?-->/g, '')
  .replace(/^\[[^\]]+\]\s*/g, '')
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
