export const BASE_REPRODUCED_HEADINGS = Object.freeze([
  'How to reproduce in-house',
  'Workaround',
  'Classification and causal evidence',
])

export const REPRODUCED_SCAFFOLD_HEADINGS = Object.freeze([
  'Investigation result',
  'Environment and fixture or artifact set',
  'Detailed reproduction steps',
  'Actual result',
  'Expected result',
  'Code-path and artifact findings',
  'Correlated network and console evidence',
  'Deployment lineage',
  'Classification and causal evidence',
  'Recommended ownership',
  'Recommended next engineering checks',
])

export const ARTIFACT_ONLY_SCAFFOLD_HEADINGS = Object.freeze([
  'Investigation result',
  'Environment and fixture or artifact set',
  'In-house reproduction decision',
  'Actual result',
  'Expected result',
  'Code-path and artifact findings',
  'Classification and causal evidence',
  'Recommended ownership',
  'Recommended next engineering checks',
])

const TRIED_HEADING = /tried|could not reproduce|did not reproduce/i
export const INTRODUCING_PR_HEADING = 'Which PR introduced it, and why'
const CLASSIFICATION_HEADING = BASE_REPRODUCED_HEADINGS[2]

export function markdownH2s(markdown) {
  return String(markdown ?? '')
    .split(/\r?\n/)
    .flatMap(function h2Title(line) {
      if (!/^## [^#]/.test(line)) return []
      return [line.slice(3).trim()]
    })
}

function hasBaseHeadings(headings) {
  return BASE_REPRODUCED_HEADINGS.every((title, index) => headings[index] === title)
}

function hasHeadingsInOrder(headings, required) {
  return required.every((title, index) => headings[index] === title)
}

export function reproducedDraftMeetsContract(markdown) {
  const headings = markdownH2s(markdown)
  if (!hasBaseHeadings(headings) && !hasHeadingsInOrder(headings, REPRODUCED_SCAFFOLD_HEADINGS)) return false
  return !headings.includes(INTRODUCING_PR_HEADING)
}

export function didNotReproDraftMeetsContract(markdown) {
  const headings = markdownH2s(markdown)
  if (hasHeadingsInOrder(headings, ARTIFACT_ONLY_SCAFFOLD_HEADINGS)) {
    return !headings.includes(INTRODUCING_PR_HEADING)
  }
  const hasTriedHeading = headings.some((title) => TRIED_HEADING.test(title))
  return hasTriedHeading
    && headings.includes(CLASSIFICATION_HEADING)
    && !headings.includes(INTRODUCING_PR_HEADING)
}
