import { buildFailureRow, TABLE_HEADER, isImageComparisonFailure } from '../../../lib/report-columns.mjs'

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
  const scriptCount = failures.filter(f => !isImageComparisonFailure(f)).length
  const imageCount = failures.filter(f => isImageComparisonFailure(f)).length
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

function buildTable(failures) {
  const rows = failures.map(buildFailureRow).join('\n')
  return `${TABLE_HEADER}\n${rows}\n`
}
