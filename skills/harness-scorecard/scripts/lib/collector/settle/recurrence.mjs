// Recurrence key (SPEC-no-silent-pending §4.3). Pure. A rerun often re-reports an issue an earlier
// run of the same feature already filed, naming the ticket only in prose. A finding with no key
// takes the key of the finding with the same normalised title in the latest earlier run of its
// feature that has one: jiraKeySource 'earlier-run', recurrenceOf { run, issueId }.
// Owner answers apply on read, after this: an owner's own link still wins, and an earlier issue
// keyed only by an owner answer is not a source here.

export const normalizeTitle = (title) => String(title ?? '').toLowerCase().replace(/\s+/g, ' ').trim()

const isFinding = (r) => r.lane === 'run-finding' && r.facts.kind === 'finding' && normalizeTitle(r.facts.title) !== ''
// A finding the run already decided ("- Filing: …") is never linked: the run's decision stands.
const isKeyless = (r) => isFinding(r) && !r.facts.jiraKey && !r.facts.filing
const isEarlier = (a, b) => a.date < b.date || (a.date === b.date && a.facts.run < b.facts.run)
const latestFirst = (a, b) => (isEarlier(a, b) ? 1 : isEarlier(b, a) ? -1 : 0)

const sameIssue = (target) => (k) =>
  k.facts.feature === target.facts.feature && k.facts.run !== target.facts.run
  && normalizeTitle(k.facts.title) === normalizeTitle(target.facts.title) && isEarlier(k, target)

const linked = (row, source) => ({
  ...row,
  facts: { ...row.facts, jiraKey: source.facts.jiraKey, jiraKeySource: 'earlier-run', recurrenceOf: { run: source.facts.run, issueId: source.facts.issueId ?? null } },
})

export const linkRecurrences = (rows) => {
  const keyed = rows.filter((r) => isFinding(r) && r.facts.jiraKey).sort(latestFirst)
  return rows.map((row) => {
    if (!isKeyless(row)) return row
    const source = keyed.find(sameIssue(row))
    return source ? linked(row, source) : row
  })
}
