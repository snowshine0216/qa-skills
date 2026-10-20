// Kind guess (T13 spec (a), D8). A valid results block names the kind; otherwise the title and branch
// habits are read together: agreement (or a single match) gives that kind, disagreement is a conflict,
// nothing is no-match. `unknown` never counts; the owner names a kind when confirming.
const TITLE_RULES = [[/^QAC-569;/, 'ai-fix'], [/^[A-Z][A-Z0-9]+-\d+: WDIO coverage/, 'new-automation']]
const BRANCH_RULES = [['fix/', 'ai-fix'], ['qa/', 'new-automation']]

const titleKind = title => TITLE_RULES.find(([pattern]) => pattern.test(title ?? ''))?.[1] ?? null
const branchKind = headRef => BRANCH_RULES.find(([prefix]) => (headRef ?? '').startsWith(prefix))?.[1] ?? null

export function guessKind({ blockKind = null, title, headRef }) {
  if (blockKind) return { kind: blockKind, basis: 'results-block' }
  const byTitle = titleKind(title), byBranch = branchKind(headRef)
  if (byTitle && byBranch && byTitle !== byBranch) return { kind: 'unknown', basis: 'conflict' }
  if (byBranch) return { kind: byBranch, basis: 'branch' }
  if (byTitle) return { kind: byTitle, basis: 'title' }
  return { kind: 'unknown', basis: 'no-match' }
}
