export const REPRODUCED_HEADINGS = Object.freeze([
  'How to reproduce in-house',
  'Workaround',
  'Which PR introduced it, and why',
])

const TRIED_HEADING = /tried|could not reproduce|did not reproduce/i
const PR_HEADING = REPRODUCED_HEADINGS[2]

export function markdownH2s(markdown) {
  return String(markdown ?? '')
    .split(/\r?\n/)
    .flatMap(function h2Title(line) {
      if (!/^## [^#]/.test(line)) return []
      return [line.slice(3).trim()]
    })
}

function envOnlyDraftMeetsContract(headings) {
  return headings[0] === REPRODUCED_HEADINGS[0]
    && headings[1] === REPRODUCED_HEADINGS[1]
    && !headings.includes(PR_HEADING)
}

export function reproducedDraftMeetsContract(markdown, { defectClass } = {}) {
  const headings = markdownH2s(markdown)
  if (defectClass === 'env-only') return envOnlyDraftMeetsContract(headings)
  return REPRODUCED_HEADINGS.every((title, index) => headings[index] === title)
}

export function didNotReproDraftMeetsContract(markdown) {
  const headings = markdownH2s(markdown)
  const hasTriedHeading = headings.some((title) => TRIED_HEADING.test(title))
  return hasTriedHeading && !headings.includes(PR_HEADING)
}
