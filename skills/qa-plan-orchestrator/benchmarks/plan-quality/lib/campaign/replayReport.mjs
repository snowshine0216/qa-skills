import { eligibleRows } from './attemptEligibility.mjs'

const covered = row => ['covered_exact', 'covered_semantic'].includes(row.disposition)
const ratio = (numerator, denominator) => denominator === 0 ? 0 : numerator / denominator
const recall = rows => ratio(rows.filter(covered).length, rows.length)
const caseAttempts = (attempts, caseId) => attempts.filter(item => item.identity?.case_id === caseId)
const specFor = (bars, caseId) => bars.cases.find(row => row.case_id === caseId)
const closedTrial = trial => trial?.stage === 'operator_closed'
const projectionHits = (records, caseId) => Object.values(records ?? {}).some(item => item?.identity?.case_id === caseId)
const measurable = field => field && typeof field === 'object' && field.measurable !== false ? field.value : undefined

const tokenTotal = value => {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  return value && typeof value === 'object' && Number.isFinite(value.total) ? value.total : undefined
}

const canonicalTrials = (attempts, caseId, lane) => new Set(
  caseAttempts(attempts, caseId)
    .filter(item => item.identity?.lane === lane && item.score_eligible && item.canonical_status === 'canonical')
    .map(item => item.identity.trial),
)

const requiredComplete = (attempts, config, caseId) => (config.lanes ?? []).every(lane => {
  const required = Array.from({ length: config.laneTrialCount(lane) }, (_value, index) => index + 1)
  const observed = canonicalTrials(attempts, caseId, lane)
  return required.every(trial => observed.has(trial))
})

const started = ({ attempts, projection, caseId }) => (
  caseAttempts(attempts, caseId).length > 0
  || projectionHits(projection?.attempts, caseId)
  || projectionHits(projection?.trials, caseId)
)

export const caseStatus = ({ attempts, projection, config, caseId }) => {
  if (Object.values(projection?.trials ?? {}).some(trial => trial?.identity?.case_id === caseId && closedTrial(trial))) return 'operator_closed'
  if (requiredComplete(attempts, config, caseId)) return 'scored'
  return started({ attempts, projection, caseId }) ? 'incomplete' : 'not_run'
}

export const poolCaseScore = attempts => {
  const golden = attempts.flatMap(item => eligibleRows(item, 'recall')).filter(row => row.kind === 'golden')
  const generated = attempts.flatMap(item => eligibleRows(item, 'unsupported_rate'))
  return Object.freeze({
    golden_recall: recall(golden),
    unsupported_rate: ratio(generated.filter(row => row.unsupported === true).length, generated.length),
  })
}

export const parseCostRecord = (runReport, { trial } = {}) => {
  const calls = measurable(runReport?.metrics?.llm_calls_total)
  if (!Number.isFinite(calls)) return null
  const tokens = tokenTotal(measurable(runReport.metrics.llm_tokens_total))
  const source = measurable(runReport.metrics.llm_tokens_source)
  const wall = measurable(runReport.metrics.wall_clock_ms)
  return Object.freeze({
    trial,
    llm_calls_total: calls,
    ...(tokens === undefined ? {} : { llm_tokens_total: tokens }),
    ...(typeof source === 'string' && tokens !== undefined ? { llm_tokens_source: source } : {}),
    ...(Number.isFinite(wall) ? { wall_clock_ms: wall } : {}),
  })
}

const contamination = attempts => attempts
  .filter(item => item.reporting_role !== 'canary')
  .reduce((total, item) => total + (item.exact?.measurements?.contamination_count ?? 0), 0)

export const similarityBar = ({ status, score, attempts, bars, caseId }) => {
  if (status === 'operator_closed') return 'fail'
  if (status !== 'scored' || !score) return undefined
  const spec = specFor(bars, caseId)
  if (contamination(attempts) !== bars.contamination_max) return 'fail'
  if (score.golden_recall < spec.golden_recall_floor || score.unsupported_rate > spec.unsupported_rate_cap) return 'fail'
  return 'pass'
}

export const costBar = ({ records, bars, caseId }) => {
  const spec = specFor(bars, caseId)
  const failed = records.some(record => !Number.isFinite(record.llm_tokens_total)
    || record.llm_calls_total > spec.calls_max
    || record.llm_tokens_total > spec.tokens_max)
  if (failed) return 'fail'
  return records.length >= 3 ? 'pass' : undefined
}

const scoredAttempts = (attempts, caseId) => caseAttempts(attempts, caseId)
  .filter(item => item.score_eligible && item.canonical_status === 'canonical')

const officialRow = ({ caseId, attempts, projection, config, bars, costRecords }) => {
  const status = caseStatus({ attempts, projection, config, caseId })
  const scoped = caseAttempts(attempts, caseId)
  const score = status === 'scored' ? poolCaseScore(scoredAttempts(attempts, caseId)) : null
  const records = costRecords.filter(item => item.case_id === caseId).map(({ case_id: _id, ...rest }) => Object.freeze(rest))
  const similarity = similarityBar({ status, score, attempts: scoped, bars, caseId })
  const cost = costBar({ records, bars, caseId })
  return Object.freeze({
    case_id: caseId, status, ...(score ?? {}),
    ...(records.length ? { cost_records: Object.freeze(records) } : {}),
    ...(similarity ? { similarity_bar: similarity } : {}),
    ...(cost ? { cost_bar: cost } : {}),
  })
}

export const buildOfficialCases = ({ config, attempts, projection, bars, costRecords = [], case_id } = {}) => Object.freeze({
  cases: Object.freeze((case_id ? [case_id] : config.cases).map(caseId => officialRow({
    caseId, attempts, projection, config, bars, costRecords,
  }))),
})

const cell = value => value === undefined || value === null ? '—' : String(value)

export const renderOfficialMarkdown = official => {
  const rows = official.cases.map(row => `| ${row.case_id} | ${row.status} | ${cell(row.golden_recall)} | ${cell(row.unsupported_rate)} | ${cell(row.similarity_bar)} | ${cell(row.cost_bar)} |`)
  const costs = official.cases.flatMap(row => (row.cost_records ?? []).map(record => `| ${row.case_id} | ${record.trial} | ${record.llm_calls_total} | ${cell(record.llm_tokens_total)} | ${cell(record.llm_tokens_source)} | ${cell(record.wall_clock_ms)} |`))
  return [
    '## Official (per case)', '',
    '| Case | Status | Golden recall | Unsupported rate | Similarity bar | Cost bar |',
    '|---|---|---:|---:|---|---|', ...rows,
    ...(costs.length ? ['', '### Cost records', '', '| Case | Trial | Calls | Tokens | Source | Wall (ms) |', '|---|---:|---:|---:|---|---:|', ...costs] : []),
  ].join('\n')
}
