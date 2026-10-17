import { commentFormat, compactMeetsContract } from './format-adapter.mjs'
export const INVESTIGATION_RESULT_HEADING = 'Investigation result'
export const INTRODUCING_PR_HEADING = 'Which PR introduced it, and why'

export const REPRODUCED_SCAFFOLD_HEADINGS = Object.freeze([
  'Environment and fixture',
  'Detailed reproduction steps',
  'Actual result',
  'Expected result',
  'Network findings',
  'Discriminating control',
  'Code-path findings',
  'Deployment lineage',
  'Regression assessment',
  'Regression coverage gap',
  'Recommended ownership',
  'Recommended next engineering checks',
])

export const ARTIFACT_ONLY_SCAFFOLD_HEADINGS = Object.freeze([
  'Environment and fixture',
  'In-house reproduction decision',
  'Actual result',
  'Expected result',
  'Network findings',
  'Discriminating control',
  'Code-path findings',
  'Deployment lineage',
  'Regression assessment',
  'Regression coverage gap',
  'Recommended ownership',
  'Recommended next engineering checks',
])

const REGRESSION_CLARIFICATION = /\b(?:not a proven regression|suspected regression|proven regression)\b/i

function headingTitles(markdown, pattern, offset) {
  return String(markdown ?? '')
    .split(/\r?\n/)
    .flatMap(function title(line) {
      if (!pattern.test(line)) return []
      return [line.slice(offset).trim()]
    })
}

export function markdownH2s(markdown) {
  return headingTitles(markdown, /^## [^#]/, 3)
}

export function markdownH3s(markdown) {
  return headingTitles(markdown, /^### [^#]/, 4)
}

export function markdownSection(markdown, headingLine) {
  const lines = String(markdown ?? '').replace(/\r\n/g, '\n').split('\n')
  const starts = lines.flatMap((line, index) => (
    line.trim() === headingLine ? [index] : []
  ))
  if (starts.length !== 1) return { body: '', section: '', count: starts.length }
  const start = starts[0]
  const relativeEnd = lines.slice(start + 1).findIndex((line) => /^#{2,3} [^#]/.test(line))
  const end = relativeEnd === -1 ? lines.length : start + 1 + relativeEnd
  const block = lines.slice(start, end)
  return { body: block.slice(1).join('\n'), section: block.join('\n'), count: 1 }
}

function hasExactHeadings(headings, required) {
  return headings.length === required.length
    && required.every((title, index) => headings[index] === title)
}

function withOptionalRelatedObservation(required) {
  const index = required.indexOf('Discriminating control')
  if (index === -1) return [required]
  return [
    required,
    [...required.slice(0, index + 1), 'Related observation', ...required.slice(index + 1)],
  ]
}

function hasAllowedHeadings(headings, required) {
  return withOptionalRelatedObservation(required).some((allowed) => hasExactHeadings(headings, allowed))
}

function stripHtmlComments(text) {
  return String(text ?? '').replace(/<!--[\s\S]*?-->/g, '')
}

function meetsInvestigationContract(markdown, h3s) {
  const titles = [...markdownH2s(markdown), ...markdownH3s(markdown)]
  const investigationBody = stripHtmlComments(
    markdownSection(markdown, `## ${INVESTIGATION_RESULT_HEADING}`).body,
  )
  return markdownH2s(markdown).length === 1
    && markdownH2s(markdown)[0] === INVESTIGATION_RESULT_HEADING
    && hasAllowedHeadings(markdownH3s(markdown), h3s)
    && !titles.includes(INTRODUCING_PR_HEADING)
    && REGRESSION_CLARIFICATION.test(investigationBody)
}

export function reproducedDraftMeetsContract(markdown) {
  return commentFormat(markdown).format === 'compact'
    ? compactMeetsContract(markdown, 'reproduce-and-diagnose')
    : meetsInvestigationContract(markdown, REPRODUCED_SCAFFOLD_HEADINGS)
}

export function didNotReproDraftMeetsContract(markdown) {
  return commentFormat(markdown).format === 'compact'
    ? compactMeetsContract(markdown, 'artifact-only')
    : meetsInvestigationContract(markdown, ARTIFACT_ONLY_SCAFFOLD_HEADINGS)
}
