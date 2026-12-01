// Pure planning for `strategy-knowledge contribute`: which knowledge/ files go
// into the PR, what refuses it, and the PR text. No I/O; the executor
// (cmd-contribute.mjs) supplies git output and the secret predicate.

const KNOWLEDGE_PREFIX = 'knowledge/'

// Parses `git status --porcelain -z`: NUL-separated "XY path" records, paths
// verbatim (no quoting or octal escapes), and a rename/copy followed by one
// extra record holding its source path.
const isRenameOrCopy = (status) => /[RC]/.test(status)

const toEntries = (records) =>
  records.reduce(({ out, skip }, record, i) => {
    if (skip) return { out, skip: false }
    const status = record.slice(0, 2)
    const path = record.slice(3)
    if (!isRenameOrCopy(status)) return { out: [...out, { path, deleted: status.includes('D') }], skip: false }
    const source = records[i + 1]
    const moved = [{ path, deleted: false }, ...(status.includes('R') ? [{ path: source, deleted: true }] : [])]
    return { out: [...out, ...moved], skip: true }
  }, { out: [], skip: false }).out

export const parsePorcelain = (output) =>
  toEntries(output.split('\0').filter((record) => record.length > 0))
    .filter(({ path }) => path?.startsWith(KNOWLEDGE_PREFIX))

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
