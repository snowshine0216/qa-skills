export const BASE_REPRODUCED_HEADINGS = Object.freeze([
  'How to reproduce in-house',
  'Workaround',
  'Classification and causal evidence',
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

export function reproducedDraftMeetsContract(markdown) {
  const headings = markdownH2s(markdown)
  if (!hasBaseHeadings(headings)) return false
  return !headings.includes(INTRODUCING_PR_HEADING)
}

export function didNotReproDraftMeetsContract(markdown) {
  const headings = markdownH2s(markdown)
  const hasTriedHeading = headings.some((title) => TRIED_HEADING.test(title))
  return hasTriedHeading
    && headings.includes(CLASSIFICATION_HEADING)
    && !headings.includes(INTRODUCING_PR_HEADING)
}
