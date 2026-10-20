import { CAPTURE_STARTED } from './weekly.mjs'

// Markdown for one frozen weekly eval report. Every unavailable row stays visible with its reason.
const METRIC_ROWS = [
  ['successRate', 'Fix success rate'], ['acceptedOnly', 'Accepted only'], ['turnsToSuccess', 'Turns to success'],
  ['userTurnsPerAcceptedFix', 'User turns per accepted fix'], ['tokensPerAcceptedFix', 'Tokens per accepted fix'],
  ['costPerAcceptedFix', 'Cost per accepted fix (USD)'], ['toolCallsPerAttempt', 'Tool calls per attempt'],
  ['falseFixRate', 'False-fix rate'], ['successByRootCause', 'Success by root cause']]
const TREND_COLUMNS = [['successRate', 'Fix success rate'], ['turnsToSuccess', 'Turns to success'],
  ['costPerAcceptedFix', 'Cost per accepted fix (USD)'], ['falseFixRate', 'False-fix rate']]
const RATES = ['successRate', 'falseFixRate']
const DASH = '–'
const SHANGHAI_OFFSET_MS = 8 * 3_600_000

const day = stamp => stamp.slice(0, 10)
const weekLabel = period => `${day(period.start)} → ${day(period.end)}`
const shanghaiTime = instant => `${new Date(Date.parse(instant) + SHANGHAI_OFFSET_MS).toISOString().slice(0, 16).replace('T', ' ')} UTC+8`
const row = cells => `| ${cells.join(' | ')} |`
const tableHead = labels => [row(labels), `|${labels.map(() => '---').join('|')}|`]

const CURRENCY_KEYS = ['costPerAcceptedFix']
const CENT = 0.01
const NOT_CAPTURED = 'not captured'

// Two decimals, except that a non-zero cost below one cent keeps two significant digits.
function number(key, value) {
  const subCent = CURRENCY_KEYS.includes(key) && value !== 0 && Math.abs(value) < CENT
  return String(Number(subCent ? value.toPrecision(2) : value.toFixed(2)))
}

function amount(key, metric) {
  if (RATES.includes(key)) return percent(metric.value)
  return number(key, metric.value ?? metric.count)
}

const percent = value => `${Math.round(value * 100)}%`

// Success by root cause lists each reviewed root cause as accepted / reviewed (rate).
const rootCauseRates = metric => metric.byRootCause
  .map(({ rootCause, numerator, denominator, value }) => `${rootCause} ${numerator}/${denominator} (${percent(value)})`).join(' · ')

function figure(key, metric) {
  if (metric.state === 'unavailable') return 'unavailable'
  if (metric.byRootCause) return rootCauseRates(metric)
  return metric.state === 'partial' ? `${amount(key, metric)} (partial)` : amount(key, metric)
}

const valueCell = (key, metric) => (metric.state === 'unavailable' ? `unavailable (${metric.reason})` : figure(key, metric))
const ratioCell = (key, metric) => (metric.denominator === undefined ? DASH
  : `${metric.numerator === null ? DASH : number(key, metric.numerator)} / ${metric.denominator}`)
const coverageCell = metric => (metric.coverage ? `${metric.coverage.withValue}/${metric.coverage.acceptedFixes}` : DASH)

function trackASection({ headline, trackA }) {
  const { gate, metrics } = trackA
  return ['## Track A', '', ...(headline === 'no qualifying events' ? ['No qualifying events.', ''] : []),
    `3/3 gate: started ${gate.started} · qualified ${gate.qualified} · unresolved ${gate.unresolved} · pending ${gate.pending}`, '',
    ...tableHead(['Metric', 'Value', 'n', 'Numerator / denominator', 'Coverage']),
    ...METRIC_ROWS.map(([key, label]) => row([label, valueCell(key, metrics[key]), metrics[key].n, ratioCell(key, metrics[key]),
      coverageCell(metrics[key])]))]
}

function trendCells(item) {
  if (item.capture === 'not-captured') return [NOT_CAPTURED, ...TREND_COLUMNS.map(() => NOT_CAPTURED)]
  return [item.fixTasks, ...TREND_COLUMNS.map(([key]) => figure(key, item[key]))]
}

function trendLabel(item, reportWeek) {
  const notes = [...(item.period.start === reportWeek.start ? ['this week'] : []),
    ...(item.capture === 'partial' ? ['partial capture'] : [])]
  return notes.length === 0 ? weekLabel(item.period) : `${weekLabel(item.period)} (${notes.join(', ')})`
}

function trendSection({ trend, period }) {
  const label = item => trendLabel(item, period)
  return ['## Trend', '', ...tableHead(['Week', 'Fix tasks', ...TREND_COLUMNS.map(([, title]) => title)]),
    ...trend.map(item => row([label(item), ...trendCells(item)]))]
}

const counts = tally => Object.entries(tally).map(([name, count]) => `${name} ${count}`).join(' · ')

// Item 3: the fix-quality mix shows how many `wrong` answers the product-bug rule forced.
function evidenceSection({ completeness, verdicts }) {
  const ofFixTasks = count => `${count}/${completeness.fixTasks}`
  const { complete } = completeness
  const headline = complete.state === 'available' ? `${ofFixTasks(complete.count)} complete` : `unavailable (${complete.reasons.join('; ')})`
  return ['## P0/P1 evidence', '',
    `- Record completeness: ${headline}; rerun batch ${ofFixTasks(completeness.rerunBatch)}, ` +
      `scan ${ofFixTasks(completeness.scan)}, verdict ${ofFixTasks(completeness.verdict)}, usage ${ofFixTasks(completeness.usage)}.`,
    `- Verdicts: ${verdicts.count} of ${completeness.fixTasks} fix tasks (${counts(verdicts.mix)}); P1 needs ${verdicts.p1Needs}.`,
    `- Fix quality: ${counts(verdicts.fixQuality)}; wrong forced by product-bug-test-change: ${verdicts.forcedWrong}.`]
}

const BLOCKER_LINES = {
  source: item => `- Source ${item.sourceId}${item.release ? ` ${item.release}` : ''}: ${item.status}` +
    `${item.freshness === 'stale' ? ', stale' : ''}.`,
  'pending-reviews': item => `- Pending reviews: ${item.count}.`,
  'usage-unavailable': item => `- Usage unavailable: ${item.measure} for ${item.missing} of ${item.of} fix tasks.`,
}

function blockerSection(blockers) {
  return ['## Blockers', '', ...(blockers.length === 0 ? ['- None.'] : blockers.map(item => BLOCKER_LINES[item.kind](item)))]
}

const CAPTURE_NOTES = { partial: 'partial capture', 'not-captured': 'not captured' }
const captureNote = period => (CAPTURE_NOTES[period.capture]
  ? `${CAPTURE_NOTES[period.capture]} (capture began ${day(CAPTURE_STARTED)}) · ` : '')

export function renderWeeklyReport(report) {
  const { period, baseline, restates } = report
  const sections = [
    [`# QA progress weekly report: ${weekLabel(period)}`, '',
      `As of ${shanghaiTime(period.cutoff)} · ${period.partial ? 'partial' : 'complete'} week · ${captureNote(period)}` +
        `baseline period: no targets and no verdicts before ${baseline.until}.`,
      ...(restates ? ['', `Restates report ${restates}: evidence recorded late, before this cutoff.`] : [])],
    trackASection(report), trendSection(report), evidenceSection(report.evidence), blockerSection(report.blockers)]
  return `${sections.map(lines => lines.join('\n')).join('\n\n')}\n`
}
