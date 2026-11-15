// Revert detection. Pure. A PR is reverted by a later PR in the same repo whose title or body says
// "revert" and either names its number (#N or /pull/N) or quotes its title (the GitHub revert button
// writes `Revert "<title>"` with body `Reverts <owner>/<repo>#N`). Callers pass same-repo candidates.
const SAYS_REVERT = /\brevert/i
const MIN_TITLE_LENGTH = 10

const textOf = (candidate) => `${candidate.title ?? ''}\n${candidate.body ?? ''}`
const namesNumber = (text, number) => new RegExp(String.raw`(?:#|/pull/)${number}(?!\d)`).test(text)
const quotesTitle = (text, title) => title.length >= MIN_TITLE_LENGTH && text.toLowerCase().includes(title.toLowerCase())

const reverts = (pr) => (candidate) => {
  if (candidate.number === pr.number || !(candidate.createdAt > pr.createdAt)) return false
  const text = textOf(candidate)
  return SAYS_REVERT.test(text) && (namesNumber(text, pr.number) || quotesTitle(text, pr.title ?? ''))
}

// The number of the earliest PR that reverts `pr`, or null.
export const revertOf = (pr, candidates) => {
  const hits = candidates.filter(reverts(pr)).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  return hits.length ? hits[0].number : null
}
