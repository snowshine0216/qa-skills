// Pure: prerequisite analysis for qa-browser-test pipeline.
//
// Scans parsed QA plans for implicit file prerequisites (e.g., "Prepare .xlsx file"),
// discovers pre-existing test data, and builds a structured inventory.
// All functions are pure (no I/O, no side effects).

const STANDALONE_TYPES = new Set(['test_data_file'])

const FILE_PATTERN_RE = /\bPrepare\s+\.(txt|csv|xlsx|xls|pdf|docx|json)\b/i

// Pure: classify an object type as standalone (local file) or platform (MicroStrategy object)
export function classifyPrereqKind(objectType) {
  if (objectType && STANDALONE_TYPES.has(objectType)) return 'standalone'
  return 'platform'
}

// Pure: scan parsed plan scenarios for implicit file prerequisites
export function extractImplicitPrerequisites(parsedPlan) {
  if (!parsedPlan || !parsedPlan.scenarios) return []

  // Deduplicate by description text
  const seen = new Map() // description → { prereq, needed_by[] }

  for (const scenario of parsedPlan.scenarios) {
    const steps = scenario.steps || []
    for (const step of steps) {
      if (!step.action) continue
      const match = step.action.match(FILE_PATTERN_RE)
      if (!match) continue

      const extension = `.${match[1].toLowerCase()}`
      const description = step.action
      const objectName = `implicit_${extension.slice(1)}_${seen.size + 1}`

      if (seen.has(description)) {
        seen.get(description).needed_by.push(scenario.id)
      } else {
        seen.set(description, {
          prereq: {
            object_type: 'test_data_file',
            object_name: objectName,
            prereq_kind: 'standalone',
            file_extension: extension,
            description,
            ready: false,
            platform_info: null,
          },
          needed_by: [scenario.id],
        })
      }
    }
  }

  return [...seen.values()].map(({ prereq, needed_by }) => ({
    ...prereq,
    needed_by,
  }))
}

// Pure: merge explicit prerequisites (from config) with implicit ones (from plan scan).
// Explicit entries win when duplicates exist (matched by object_type + object_name).
export function mergePrerequisites(explicit, implicit) {
  const merged = [...explicit]
  const keys = new Set(explicit.map((p) => `${p.object_type}::${p.object_name}`))

  for (const imp of implicit) {
    const key = `${imp.object_type}::${imp.object_name}`
    if (!keys.has(key)) {
      merged.push(imp)
      keys.add(key)
    }
  }
  return merged
}

// Pure: mark prerequisites whose object_name matches an existing file as ready.
// Returns new array (does not mutate input).
export function matchExistingFiles(prerequisites, existingFileList) {
  const fileSet = new Set(existingFileList)
  return prerequisites.map((p) => ({
    ...p,
    ready: fileSet.has(p.object_name) ? true : p.ready,
  }))
}

// Pure: build structured inventory from flat prerequisite list.
export function buildPrerequisiteInventory(prerequisites) {
  const standalone = prerequisites.filter((p) => p.prereq_kind === 'standalone')
  const platform = prerequisites.filter((p) => p.prereq_kind === 'platform')
  const readyCount = prerequisites.filter((p) => p.ready).length

  return {
    standalone,
    platform,
    summary: {
      total: prerequisites.length,
      ready: readyCount,
      pending: prerequisites.length - readyCount,
    },
  }
}

// Pure: format inventory as a markdown section for the test plan header.
export function formatPrerequisiteSection(inventory) {
  if (inventory.summary.total === 0) {
    return '## Test Prerequisites\n\nNo prerequisites detected.\n'
  }

  const lines = ['## Test Prerequisites', '']
  lines.push(
    `**Summary:** ${inventory.summary.total} total | ${inventory.summary.ready} ready | ${inventory.summary.pending} pending`,
  )
  lines.push('')
  lines.push('| Type | Name | Kind | Status |')
  lines.push('|------|------|------|--------|')

  for (const item of [...inventory.standalone, ...inventory.platform]) {
    const status = item.ready ? '✅' : '⏳'
    lines.push(`| ${item.object_type} | ${item.object_name} | ${item.prereq_kind} | ${status} |`)
  }

  lines.push('')
  return lines.join('\n')
}

// Pure: build prompt context string for the test plan subagent.
// Returns empty string if no prerequisites exist.
export function buildPrerequisitePromptContext(inventory) {
  if (inventory.summary.total === 0) return ''

  const lines = [
    '## Test Prerequisites (DO NOT recreate these)',
    '',
    'The following test prerequisites have been prepared. Do NOT write "Prepare file" steps.',
    'Reference prerequisites by name in your test scenarios.',
    '',
  ]

  if (inventory.standalone.length > 0) {
    lines.push('### Test Data Files')
    lines.push('| File | Status |')
    lines.push('|------|--------|')
    for (const item of inventory.standalone) {
      const status = item.ready ? 'Ready (in test-data/)' : 'Pending'
      lines.push(`| ${item.object_name} | ${status} |`)
    }
    lines.push('')
  }

  if (inventory.platform.length > 0) {
    lines.push('### Platform Objects')
    lines.push('| Type | Name | Status |')
    lines.push('|------|------|--------|')
    for (const item of inventory.platform) {
      const status = item.ready ? 'Created' : 'Pending creation'
      lines.push(`| ${item.object_type} | ${item.object_name} | ${status} |`)
    }
    lines.push('')
  }

  return lines.join('\n')
}
