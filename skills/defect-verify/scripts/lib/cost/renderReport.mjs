// Markdown and one-line renderings of a rollupCost result — PURE.
// Numbers, model ids and step names only: no message text ever reaches a report.

const HEADER = '| step | status | wall | gate wait | input | output | cache read | cache write | USD |'
const DIVIDER = '|---|---|---:|---:|---:|---:|---:|---:|---:|'
const TOKEN_KEYS = ['input', 'output', 'cacheRead', 'cacheCreation']

export const formatDuration = (ms) => {
  const total = Math.round(Math.max(0, ms ?? 0) / 1000)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  if (h > 0) return `${h}h ${m}m ${s}s`
  if (m > 0) return `${m}m ${s}s`
  return `${s}s`
}

const grouped = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
const cell = (text) => String(text ?? '').replaceAll('|', '\\|').replaceAll('\n', ' ')
const usdText = (usd) => (usd === null ? 'unpriced' : usd.toFixed(4))
const notMeasured = (reason) => `not measured: ${reason ?? 'unknown'}`

const costCells = (row) => {
  if (row.tokens === null) return [notMeasured(row.notMeasured), '-', '-', '-', '-']
  return [...TOKEN_KEYS.map((k) => grouped(row.tokens[k])), usdText(row.usd)]
}

const tableRow = (cells) => `| ${cells.map(cell).join(' | ')} |`

const stepRow = (s) => tableRow([s.name, s.status, formatDuration(s.wallMs), formatDuration(s.gateWaitMs), ...costCells(s)])

const totalsRow = (t) => tableRow(['**total**', '', formatDuration(t.wallMs), formatDuration(t.gateWaitMs), ...costCells(t)])

const headerLines = (meta, report) => [
  `# defect-verify cost report: ${meta.key ?? '?'}`,
  '',
  `- Run: ${meta.run ?? '?'}`,
  `- Runtime: ${meta.runtime ?? 'unknown'}, session ${meta.sessionId ?? 'unknown'}`,
  `- Rates as of: ${report.rateAsOf ?? meta.rateAsOf ?? 'unknown'}`,
  ...(meta.generatedAt ? [`- Generated: ${meta.generatedAt}`] : []),
  '- Wall time excludes human-gate waiting, which is shown as gate wait.',
]

const footerLines = (totals) => {
  const unpriced = totals.unpricedModels ?? []
  if (unpriced.length === 0) return []
  return ['', `Unpriced models (tokens shown, no USD): ${unpriced.join(', ')}`]
}

export const renderMarkdown = (report, meta = {}) => [
  ...headerLines(meta, report),
  '',
  HEADER,
  DIVIDER,
  ...report.steps.map(stepRow),
  totalsRow(report.totals),
  ...footerLines(report.totals),
  '',
].join('\n')

const usdSummary = (totals) => {
  if (totals.usd !== null) return `USD ${totals.usd.toFixed(4)}`
  return `USD unpriced (${(totals.unpricedModels ?? []).join(', ')})`
}

const tokenSummary = (totals) => {
  if (totals.tokens === null) return `tokens ${notMeasured(totals.notMeasured)}`
  const t = totals.tokens
  const counts = `in ${grouped(t.input)} / out ${grouped(t.output)} / cache read ${grouped(t.cacheRead)} / cache write ${grouped(t.cacheCreation)}`
  return `tokens ${counts}, ${usdSummary(totals)}`
}

export const totalsLine = (report) => {
  const t = report.totals
  return `cost: wall ${formatDuration(t.wallMs)}, gate wait ${formatDuration(t.gateWaitMs)}, ${tokenSummary(t)}`
}
