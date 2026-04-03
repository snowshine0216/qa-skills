import { readFileSync, writeFileSync } from 'node:fs'

// Pattern: a line that starts a table row
const TABLE_ROW_RE = /^\|/

// Pattern: a valid separator row (e.g. |---|---| or |:---|:---:|---:|)
const SEPARATOR_ROW_RE = /^\|[\s\-:|]+\|/

// Pure: detect markdown table formatting issues in content
// Returns { valid: boolean, issues: Array<{ line: number, description: string }> }
export function validateMarkdownTables(content) {
  const lines = content.split('\n')
  const issues = []

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const lineNum = i + 1

    if (!TABLE_ROW_RE.test(line)) continue

    // Check if this is the start of a table (previous non-empty line is NOT also a table row)
    const prevNonEmpty = findPrevNonEmptyLine(lines, i)
    if (prevNonEmpty !== null && !TABLE_ROW_RE.test(prevNonEmpty.content)) {
      // Table row immediately follows non-table content — must have blank line
      const prevIdx = prevNonEmpty.index
      const linesInBetween = i - prevIdx - 1
      if (linesInBetween === 0) {
        issues.push({
          line: lineNum,
          description: `Missing blank line before table at line ${lineNum} (precedes non-table content at line ${prevIdx + 1})`,
        })
      }
      // This is the start of a table — check the separator row
      const nextLine = lines[i + 1] ?? ''
      if (nextLine && TABLE_ROW_RE.test(nextLine) && !SEPARATOR_ROW_RE.test(nextLine)) {
        issues.push({
          line: lineNum + 1,
          description: `Invalid or missing table separator row at line ${lineNum + 1}`,
        })
      }
    } else if (prevNonEmpty === null) {
      // Table at start of document — still check separator
      const nextLine = lines[i + 1] ?? ''
      if (nextLine && TABLE_ROW_RE.test(nextLine) && !SEPARATOR_ROW_RE.test(nextLine)) {
        issues.push({
          line: lineNum + 1,
          description: `Invalid or missing table separator row at line ${lineNum + 1}`,
        })
      }
    }
  }

  return { valid: issues.length === 0, issues }
}

// Pure helper: find the previous non-empty line index and content
function findPrevNonEmptyLine(lines, fromIndex) {
  for (let i = fromIndex - 1; i >= 0; i--) {
    if (lines[i].trim() !== '') return { index: i, content: lines[i] }
  }
  return null
}

// Pure: auto-fix known markdown table formatting issues
// Currently fixes: missing blank line before table
// Returns the fixed content string
export function fixMarkdownTables(content) {
  const lines = content.split('\n')
  const result = []

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]

    if (TABLE_ROW_RE.test(line)) {
      const prevNonEmpty = findPrevNonEmptyLine(lines, i)
      if (prevNonEmpty !== null && !TABLE_ROW_RE.test(prevNonEmpty.content)) {
        const prevIdx = prevNonEmpty.index
        const linesInBetween = i - prevIdx - 1
        if (linesInBetween === 0) {
          // Insert blank line before this table row
          result.push('')
        }
      }
    }

    result.push(line)
  }

  return result.join('\n')
}

// Pure: validate → fix → recheck loop
// Returns { content, fixed, iterations, remaining }
export function validateAndFix(content, maxIterations = 3) {
  const initial = validateMarkdownTables(content)
  if (initial.valid) return { content, fixed: false, iterations: 0, remaining: [] }

  let current = content
  let iterations = 0

  for (let i = 0; i < maxIterations; i++) {
    const validation = validateMarkdownTables(current)
    if (validation.valid) break

    const fixable = validation.issues.filter(issue => issue.description.match(/blank line/i))
    if (fixable.length === 0) break

    current = fixMarkdownTables(current)
    iterations++
  }

  const final = validateMarkdownTables(current)
  const remaining = final.issues.map(iss => iss.description)

  return { content: current, fixed: true, iterations, remaining }
}

// Effect: read file, validateAndFix, write back if fixed
// Returns { fixed, iterations, remaining }
export function validateAndFixReport(filePath) {
  const content = readFileSync(filePath, 'utf8')
  const result = validateAndFix(content)
  if (result.fixed) {
    writeFileSync(filePath, result.content, 'utf8')
  }
  return { fixed: result.fixed, iterations: result.iterations, remaining: result.remaining }
}
