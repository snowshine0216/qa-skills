// Pure + I/O: learning capture for lessons_learned.md.
//
// Pure functions build lesson entries and format the final file.
// I/O functions handle file read/write at the edges.

import { mkdir, readFile, writeFile, appendFile } from 'node:fs/promises'
import { dirname } from 'node:path'

// Pure: extract numeric test number from scenario id (e.g., "scenario-05" → 5)
function testNumber(scenarioId) {
  const match = scenarioId.match(/(\d+)$/)
  return match ? Number(match[1]) : 0
}

// Pure: build a single lesson entry matching BCIN-2681 format
export function buildLessonEntry(scenarioResult) {
  const num = testNumber(scenarioResult.id)
  const header = `### Test ${num}: ${scenarioResult.title} (${scenarioResult.priority})`
  const knowledge = `**Knowledge Required:** ${scenarioResult.knowledgeRequired || 'None specified'}`

  let lessonsText
  if (!scenarioResult.lessons || scenarioResult.lessons.length === 0) {
    lessonsText = '**Lessons:**\n- No lessons captured'
  } else {
    const items = scenarioResult.lessons.map((l) => `- ${l}`).join('\n')
    lessonsText = `**Lessons:**\n${items}`
  }

  return `${header}\n${knowledge}\n${lessonsText}\n`
}

// Pure: build the complete lessons_learned.md file
export function buildFinalLessonsFile(envInfo, lessonEntries, extras = {}) {
  const { generalObservations = [], recommendations = [] } = extras

  const envSection = `## Environment Knowledge
- URL: ${envInfo.url}
- Application: ${envInfo.application}
- Feature: ${envInfo.feature}
`

  const lessonsSection = lessonEntries.length > 0
    ? lessonEntries.join('\n---\n\n')
    : 'No lessons captured during this run.'

  const obsSection = generalObservations.length > 0
    ? generalObservations.map((o, i) => `${i + 1}. ${o}`).join('\n')
    : 'None.'

  const recSection = recommendations.length > 0
    ? recommendations.map((r, i) => `${i + 1}. ${r}`).join('\n')
    : 'None.'

  return `# Lessons Learned & Knowledge Required

${envSection}
## Lessons Learned

${lessonsSection}

## General Observations

${obsSection}

## Recommendations

${recSection}
`
}

// Pure: truncate lessons text to maxLines, keeping env knowledge + most recent entries
export function truncateLessons(text, maxLines = 200) {
  if (!text) return ''
  const lines = text.split('\n')
  if (lines.length <= maxLines) return text

  // Find the Environment Knowledge section (always keep it)
  const envStart = lines.findIndex((l) => l.startsWith('## Environment Knowledge'))
  const lessonsStart = lines.findIndex((l) => l.startsWith('## Lessons Learned'))

  if (envStart === -1 || lessonsStart === -1) {
    // No sections found, just keep the last maxLines
    return lines.slice(-maxLines).join('\n')
  }

  // Keep env section fully
  const envLines = lines.slice(envStart, lessonsStart)

  // From the lessons section, keep the most recent entries
  const lessonLines = lines.slice(lessonsStart)
  const remainingBudget = maxLines - envLines.length - 2 // 2 for header + blank
  const keptLessons = lessonLines.slice(-remainingBudget)

  return [...envLines, '', ...keptLessons].join('\n')
}

// I/O: append a lesson entry to the lessons file
export async function appendLesson(filePath, entry) {
  await mkdir(dirname(filePath), { recursive: true })
  await appendFile(filePath, `${entry}\n`, 'utf8')
}

// I/O: read lessons file for propagation to next scenario
export async function readLessonsForPropagation(filePath, maxLines = 200) {
  try {
    const content = await readFile(filePath, 'utf8')
    return truncateLessons(content, maxLines) || content
  } catch (error) {
    if (error.code === 'ENOENT') return ''
    throw error
  }
}
