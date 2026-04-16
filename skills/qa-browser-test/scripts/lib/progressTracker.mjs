// Pure + I/O: progress tracking for test_progress.md.
//
// Pure functions build table rows and detail sections.
// I/O functions initialize and update the progress file.

import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

// Pure: extract numeric test number from scenario id
function testNumber(scenarioId) {
  const match = scenarioId.match(/(\d+)$/)
  return match ? Number(match[1]) : 0
}

// Pure: build a table row for one scenario result
export function buildProgressRow(result) {
  const num = testNumber(result.id)
  const status = result.status.toUpperCase()
  return `| ${num} | ${result.title} | ${result.priority} | Done | ${status} | ${result.notes || ''} |`
}

// Pure: build full markdown table from rows
export function buildProgressTable(rows) {
  const header = '| # | Test Case | Priority | Status | Result | Notes |'
  const separator = '|---|-----------|----------|--------|--------|-------|'
  return [header, separator, ...rows].join('\n')
}

// Pure: build detailed result section for one scenario
export function buildDetailSection(result) {
  const num = testNumber(result.id)
  const status = result.status.toUpperCase()
  const lines = [
    `### Test ${num}: ${result.title} (${result.priority})`,
    `**Status:** ${status}`,
  ]

  if (result.steps && result.steps.length > 0) {
    lines.push('**Steps Taken:**')
    result.steps.forEach((step, i) => {
      lines.push(`${i + 1}. ${step.action}`)
    })
    lines.push('**Observations:**')
    result.steps
      .filter((s) => s.observation)
      .forEach((step) => {
        lines.push(`- ${step.observation}`)
      })
  }

  lines.push(`**Result:** ${status}`)
  lines.push('')
  return lines.join('\n')
}

// Pure: format prerequisite inventory as a progress section
export function formatPrerequisiteProgressSection(inventory) {
  if (!inventory || inventory.summary.total === 0) return ''

  const lines = [
    '## Test Prerequisites',
    '',
    `**Total:** ${inventory.summary.total} | **Ready:** ${inventory.summary.ready} | **Pending:** ${inventory.summary.pending}`,
    '',
  ]

  if (inventory.standalone.length > 0) {
    lines.push('### Test Data Files')
    lines.push('| # | File Name | Type | Status |')
    lines.push('|---|-----------|------|--------|')
    inventory.standalone.forEach((item, i) => {
      const status = item.ready ? 'Ready' : 'Pending'
      lines.push(`| ${i + 1} | ${item.object_name} | ${item.file_extension || 'file'} | ${status} |`)
    })
    lines.push('')
  }

  if (inventory.platform.length > 0) {
    lines.push('### Platform Objects')
    lines.push('| # | Object Name | Type | Status |')
    lines.push('|---|-------------|------|--------|')
    inventory.platform.forEach((item, i) => {
      const status = item.ready ? 'Created' : 'Pending'
      lines.push(`| ${i + 1} | ${item.object_name} | ${item.object_type} | ${status} |`)
    })
    lines.push('')
  }

  return lines.join('\n')
}

// I/O: create the initial progress file.
// Supports two call signatures for backward compatibility:
//   initProgressFile(filePath, envInfo, prerequisiteInventory) — legacy positional
//   initProgressFile(filePath, { envInfo, dependencyType, prerequisites, scenarios, issueKey }) — BCED-4945 format
export async function initProgressFile(filePath, envInfoOrOpts, prerequisiteInventory = null) {
  await mkdir(dirname(filePath), { recursive: true })

  // Detect options-object signature (BCED-4945 format)
  if (envInfoOrOpts && typeof envInfoOrOpts === 'object' && envInfoOrOpts.dependencyType !== undefined) {
    const { buildProgressDocument } = await import('./progressBuilder.mjs')
    const doc = buildProgressDocument({
      envInfo: envInfoOrOpts.envInfo || {},
      issueKey: envInfoOrOpts.issueKey || 'unknown',
      prerequisites: envInfoOrOpts.prerequisites || { standalone: [], platform: [] },
      scenarios: envInfoOrOpts.scenarios || [],
      dependencyType: envInfoOrOpts.dependencyType,
    })
    await writeFile(filePath, doc, 'utf8')
    return
  }

  // Legacy positional signature
  const envInfo = envInfoOrOpts || {}
  const prereqSection = formatPrerequisiteProgressSection(prerequisiteInventory)

  const header = `# Test Progress

## Environment
- URL: ${envInfo.url}
- User: ${envInfo.user}
- Date: ${envInfo.date}
${prereqSection ? '\n' + prereqSection + '\n' : ''}
## Test Execution Log

| # | Test Case | Priority | Status | Result | Notes |
|---|-----------|----------|--------|--------|-------|

## Detailed Test Results

`
  await writeFile(filePath, header, 'utf8')
}

// I/O: append a scenario result to the progress file.
// Detects format:
//   - BCED-4945 format (has "## 4. Test Execution Matrix"): updates the pre-populated
//     matrix row in place (no duplicate rows, no detail section).
//   - Legacy format (has "## Detailed Test Results"): appends row + detail section.
export async function updateProgressFile(filePath, result) {
  const content = await readFile(filePath, 'utf8')

  // BCED-4945 format: update matrix row in place
  if (content.includes('## 4. Test Execution Matrix')) {
    const { updateTestResult } = await import('./progressBuilder.mjs')
    const updated = updateTestResult(content, result.id, result)
    await writeFile(filePath, updated, 'utf8')
    return
  }

  // Legacy format: append row + detail section
  const row = buildProgressRow(result)
  const detail = buildDetailSection(result)
  const detailMarker = '## Detailed Test Results'
  const markerIndex = content.indexOf(detailMarker)

  if (markerIndex === -1) {
    // No marker, just append
    await writeFile(filePath, `${content}\n${row}\n\n${detail}`, 'utf8')
    return
  }

  const beforeDetail = content.slice(0, markerIndex)
  const afterDetail = content.slice(markerIndex)

  // Add row to the table (before the detail section) and detail after the marker
  const updated = `${beforeDetail.trimEnd()}\n${row}\n\n${afterDetail.trimEnd()}\n\n${detail}`
  await writeFile(filePath, updated, 'utf8')
}
