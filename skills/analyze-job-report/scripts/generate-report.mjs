/**
 * generateReport — pure function, no I/O, no side effects.
 *
 * Generates a markdown job failure report from failures + verdicts.
 *
 * @param {string} jobUrl   Full Jenkins job URL
 * @param {string} date     Date string, e.g. '2026-03-31'
 * @param {Array}  failures Array of failure objects (see README for shape)
 * @param {string} [baseUrl] Optional base URL of the environment under test
 * @returns {string} Markdown report
 */
export function generateReport(jobUrl, date, failures, baseUrl = '') {
  const header = buildHeader(jobUrl, date, failures, baseUrl)
  if (failures.length === 0) {
    return `${header}\nNo failures found\n`
  }
  const table = buildTable(failures)
  return `${header}\n${table}`
}

// ---------------------------------------------------------------------------
// Header
// ---------------------------------------------------------------------------

function buildHeader(jobUrl, date, failures, baseUrl = '') {
  const scriptCount = failures.filter(f => !f.spectreUrl).length
  const imageCount = failures.filter(f => f.spectreUrl).length
  const countLine = `**Total failures:** ${failures.length} (${scriptCount} script, ${imageCount} image comparison)`

  const lines = [
    '# Job Failure Report',
    '',
    `**Job:** [${jobUrl}](${jobUrl})`,
    `**Date:** ${date}`,
  ]
  if (baseUrl) lines.push(`**Base URL:** ${baseUrl}`)
  lines.push(countLine)
  return lines.join('\n')
}

// ---------------------------------------------------------------------------
// Table
// ---------------------------------------------------------------------------

const TABLE_HEADER = [
  '| TC ID | Spec File | Failure Type | Verdict | Action | Justification | Spectre Link |',
  '|-------|-----------|-------------|---------|--------|---------------|--------------|',
].join('\n')

function buildTable(failures) {
  const rows = failures.map(buildRow).join('\n')
  return `${TABLE_HEADER}\n${rows}\n`
}

// Escape pipe characters and strip newlines to prevent table corruption
function escapeCell(text) {
  return String(text ?? '').replace(/\r?\n/g, ' ').replace(/\|/g, '\\|')
}

function buildRow(failure) {
  const { tcId, specFile } = failure
  const failureType = resolveFailureType(failure)
  const verdict = resolveVerdict(failure)
  const action = resolveAction(failure)
  const justification = resolveJustification(failure)
  const spectreLink = resolveSpectreLink(failure)

  return `| ${escapeCell(tcId)} | ${escapeCell(specFile)} | ${failureType} | ${verdict} | ${action} | ${escapeCell(justification)} | ${spectreLink} |`
}

// ---------------------------------------------------------------------------
// Column resolvers
// ---------------------------------------------------------------------------

function resolveFailureType(failure) {
  return failure.spectreUrl ? 'Image comparison' : 'Script error'
}

function resolveVerdict(failure) {
  if (!failure.spectreUrl) return 'True failure'

  const v = failure.verdict?.verdict
  if (v === 'false_alarm') return 'False alarm'
  if (v === 'real_failure') return 'True failure'
  // update_baseline: intentional product UI change — baseline will be auto-updated via Spectre POST
  if (v === 'update_baseline') return 'Intentional change'
  return 'Unknown'
}

function resolveAction(failure) {
  if (!failure.spectreUrl) return 'fix script'

  const v = failure.verdict?.verdict
  // false_alarm: comparison is noise, baseline is correct — just dismiss/re-run
  if (v === 'false_alarm') return 'update image'
  if (v === 'real_failure') return 'fix script'
  // update_baseline: intentional product UI change — POST to Spectre to update baseline
  if (v === 'update_baseline') return 'update baseline'
  return 'log issue'
}

function resolveJustification(failure) {
  if (failure.verdict?.reason) return failure.verdict.reason
  return failure.errorMsg ?? ''
}

function resolveSpectreLink(failure) {
  if (!failure.spectreUrl) return '—'
  // Strip fragment for display — the full URL (with fragment) is kept on failure.spectreUrl
  // so fetchSpectreImages can still select the correct test entry from the Spectre JSON.
  const displayUrl = failure.spectreUrl.split('#')[0]
  return `[view](${displayUrl})`
}
