import { createHash } from 'node:crypto'
import { classifyAttempts, eligibleRows } from './attemptEligibility.mjs'
import { reportReconciliationProjection } from './reconciliationProjection.mjs'

const link = coordinate => typeof coordinate?.path === 'string' ? `[${coordinate.path}](${coordinate.path})` : '—'
const exactRows = exact => (exact?.checks ?? []).map(check => `| ${check.name} | ${check.status.toUpperCase()} | ${check.evidence_coordinates.map(link).join('<br>')} |`)
const semanticRows = rows => rows.map(row => `| ${row.id ?? 'unknown'} | ${row.disposition === 'invalid' ? '**INVALID**' : row.disposition === 'needs_human_review' ? '**DISAGREEMENT — NEEDS HUMAN REVIEW**' : row.disposition} | ${link(row.evidence_artifact)} |`)
const covered = row => ['covered_exact', 'covered_semantic'].includes(row.disposition)
const ratio = (numerator, denominator) => denominator === 0 ? 0 : numerator / denominator
const recall = rows => ratio(rows.filter(covered).length, rows.length)
const reportAttempt = attempt => Object.freeze({ identity: attempt.identity, score_eligible: attempt.score_eligible, canonical_status: attempt.canonical_status, exact: attempt.exact, reconciliation: { ...attempt.reconciliation, rows: (attempt.reconciliation?.rows ?? []).map(reportReconciliationProjection) }, semantic_archives: (attempt.semantic_archives ?? []).map(({ destination, judge, run, role, identity, digest, results }) => ({ destination, judge, run, role, identity, digest, results })) })
const attemptRows = attempts => attempts.map(attempt => `| ${attempt.identity?.case_id ?? 'unknown'} | ${attempt.identity?.lane ?? 'unknown'} | ${attempt.identity?.trial ?? 'unknown'} | ${attempt.identity?.attempt ?? 'unknown'} | ${attempt.score_eligible} | ${attempt.canonical_status} |`)

const aggregateMetrics = attempts => {
  const selected = classifyAttempts(attempts)
  const metricRows = metric => selected.flatMap(attempt => eligibleRows(attempt, metric))
  const recalled = metricRows('recall')
  const golden = recalled.filter(row => row.kind === 'golden')
  const defects = recalled.filter(row => row.kind === 'defect' && row.post_cutoff === true)
  const generated = metricRows('unsupported_rate')
  const primary = selected.filter(attempt => attempt.identity?.lane === 'cutoff_clean' && attempt.canonical_status === 'canonical')
  const shadow = selected.filter(attempt => attempt.identity?.lane === 'design_shadow' && attempt.canonical_status === 'canonical')
  const primaryRates = primary.map(attempt => recall(eligibleRows(attempt, 'recall').filter(row => row.kind === 'golden')))
  const variance = primaryRates.length ? Math.max(...primaryRates) - Math.min(...primaryRates) : 0
  return Object.freeze({
    golden_recall: recall(golden), p0_recall: recall(golden.filter(row => row.priority === 'P0')), p1_recall: recall(golden.filter(row => row.priority === 'P1')),
    post_cutoff_defect_recall: recall(defects), exact_credit: metricRows('exact_credit').length,
    semantic_credit: metricRows('semantic_credit').length, unsupported_rate: ratio(generated.filter(row => row.unsupported === true).length, generated.length),
    contamination_count: attempts.reduce((total, attempt) => total + (attempt.exact?.measurements?.contamination_count ?? 0), 0),
    judge_disagreement: metricRows('judge_disagreement').length, primary_variance: variance,
    design_shadow_delta: shadow.length && primary.length ? recall(shadow.flatMap(attempt => eligibleRows(attempt, 'recall')).filter(row => row.kind === 'golden')) - recall(primary.flatMap(attempt => eligibleRows(attempt, 'recall')).filter(row => row.kind === 'golden')) : null,
  })
}

const metricRows = metrics => Object.entries(metrics).map(([name, value]) => { const label = name.replaceAll('_', ' '); return `| ${label[0].toUpperCase()}${label.slice(1)} | ${value} |` })
const digestJson = value => createHash('sha256').update(`${JSON.stringify(value, null, 2)}\n`).digest('hex')
const headline = attempts => attempts.find(attempt => attempt.score_eligible && attempt.canonical_status === 'canonical') ?? attempts[0] ?? { exact: {}, reconciliation: {}, semantic_archives: [] }
const scoreDenominator = attempts => attempts.flatMap(attempt => eligibleRows(attempt, 'recall')).length

export const buildCampaignReport = ({ exact = {}, reconciliation = {}, semantic_archives = [], attempts, scope = {}, repetition = {} } = {}) => {
  const aggregate = classifyAttempts(Array.isArray(attempts) ? attempts : [{ identity: exact.identity, exact, reconciliation, semantic_snapshots: semantic_archives }])
  const selected = headline(aggregate)
  const metrics = aggregateMetrics(aggregate)
  const json = Object.freeze({ schema_version: 1, scope, repetition, attempts: aggregate.map(reportAttempt), metrics })
  const digest = digestJson(json)
  const markdown = [
    '# Plan-quality campaign report', '',
    '## Metrics', '', '| Metric | Value |', '|---|---:|', ...metricRows(metrics), '',
    '## Exact evidence', '', '| Check | Status | Artifacts |', '|---|---|---|', ...exactRows(selected.exact), '',
    '## Semantic evidence', '', '| Row | Reconciliation | Judge artifacts |', '|---|---|---|', ...semanticRows(selected.reconciliation?.rows ?? []), '',
    '## Semantic archives', '', ...(selected.semantic_archives ?? []).map(archive => `- ${archive.judge ?? 'judge'}: ${link({ path: archive.destination })}`), '',
    '## Attempt ledger', '', '| Case | Lane | Trial | Attempt | Score eligible | Status |', '|---|---|---:|---:|---|---|', ...attemptRows(aggregate), '',
    `Score denominator: ${scoreDenominator(aggregate)}; invalid and disagreement rows are excluded.`, '', `Report digest: ${digest}`,
  ].join('\n')
  return Object.freeze({ markdown, json, digest })
}
