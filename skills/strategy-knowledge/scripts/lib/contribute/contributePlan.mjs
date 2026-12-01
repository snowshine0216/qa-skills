// Pure planning for `strategy-knowledge contribute`: which knowledge/ files go
// into the PR, what refuses it, and the PR text. No I/O; the executor
// (cmd-contribute.mjs) supplies git output and the secret predicate.

const KNOWLEDGE_PREFIX = 'knowledge/'

const stripQuotes = (p) => (p.startsWith('"') && p.endsWith('"') ? p.slice(1, -1) : p)

const parseLine = (line) => {
  const status = line.slice(0, 2)
  const rest = line.slice(3)
  const path = stripQuotes(rest.includes(' -> ') ? rest.split(' -> ').pop() : rest)
  return { path, deleted: status.includes('D') }
}

export const parsePorcelain = (output) =>
  output
    .split('\n')
    .filter((line) => line.length > 3)
    .map(parseLine)
    .filter(({ path }) => path.startsWith(KNOWLEDGE_PREFIX))

const pad = (n) => String(n).padStart(2, '0')
const stamp = (d) =>
  `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}-${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}`
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'user'

export const branchName = (user, now) => `knowledge/${slug(user)}-${stamp(now)}`

export const planContribution = ({ files, hasSecret, reviewers }) => {
  if (files.length === 0) return { kind: 'nothing' }
  const copy = files.filter((f) => !f.deleted).map((f) => f.path)
  const flagged = copy.filter(hasSecret)
  if (flagged.length > 0) return { kind: 'refused', flagged }
  if (!reviewers?.length) return { kind: 'no-reviewer' }
  const remove = files.filter((f) => f.deleted).map((f) => f.path)
  return { kind: 'ready', copy, remove, reviewers }
}

export const prTitle = (plan, user) =>
  `knowledge: ${plan.copy.length + plan.remove.length} file(s) from ${user}`

export const prBody = (plan, user) =>
  [
    `Knowledge contributed by ${user} via \`strategy-knowledge contribute\`.`,
    '',
    '## Files',
    ...plan.copy.map((p) => `- \`${p}\``),
    ...plan.remove.map((p) => `- removed: \`${p}\``),
    '',
    'Every file passed the strategy-knowledge secret scan before this PR was opened.',
    'Review stays human: merge only after reading the articles; drafts reach the',
    'reviewed base through the existing `promote` step, never through this PR.',
  ].join('\n')
