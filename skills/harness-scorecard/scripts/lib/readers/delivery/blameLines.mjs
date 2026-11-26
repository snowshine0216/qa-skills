// Lines to blame from a fix PR's files (SPEC-feature-delivery § 15.3). Pure.
// A file is a GitHub pulls/files record ({ filename, previous_filename?, status, patch? }). The lines are on the
// old side (the merge base): the lines a hunk removes or replaces (SZZ). An insertion blames nothing: in the
// 2026-11-26 real check the line above one was the previous last entry of a list the fix appended to, which
// belonged to an unrelated feature. Added files, files that only add, files without a patch, tests, lock files
// and docs are left out and counted.
export const MAX_FILES = 20
export const MAX_LINES = 100

const HUNK = /^@@ -(\d+)(?:,\d+)? \+\d+(?:,\d+)? @@/
const TEST_PATH = /(?:^|\/)(?:test|tests|__tests__|spec|e2e)\/|\.(?:test|spec)\.[^/]+$/
const LOCK_FILE = /(?:^|\/)(?:package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml)$/
const DOCS = /\.md$/i

const START = Object.freeze({ old: 0, lines: [], inHunk: false })

const step = (cap) => (s, line) => {
  const hunk = HUNK.exec(line)
  if (hunk) return { ...s, old: Number(hunk[1]) || 0, inHunk: true }
  if (!s.inHunk || line.startsWith('\\') || line.startsWith('+')) return s
  if (line.startsWith('-')) return { ...s, lines: s.lines.length < cap ? [...s.lines, s.old] : s.lines, old: s.old + 1 }
  return { ...s, old: s.old + 1 }
}

// The old-side line numbers a patch removes or replaces, ascending and unique, the first `cap` of them (collection
// stops there, so a huge patch costs one pass). A missing or malformed patch → [].
export const oldLinesOfPatch = (patch, cap = Infinity) => {
  if (typeof patch !== 'string') return []
  return [...new Set(patch.split('\n').reduce(step(cap), START).lines)].sort((a, b) => a - b)
}

// Why a file is left out, or null when it is blamed.
export const skipReason = (file) => {
  const path = String(file?.filename ?? '')
  if (file?.status === 'added') return 'added'
  if (typeof file?.patch !== 'string') return 'no-patch'
  if (TEST_PATH.test(path)) return 'test'
  if (LOCK_FILE.test(path)) return 'lock'
  return DOCS.test(path) ? 'docs' : null
}

const count = (acc, reason) => ({ ...acc, [reason]: (acc[reason] ?? 0) + 1 })
const oldPath = (file) => (typeof file.previous_filename === 'string' ? file.previous_filename : file.filename)

const addFile = (acc, file) => {
  const reason = skipReason(file)
  if (reason) return { ...acc, skipped: count(acc.skipped, reason) }
  if (acc.targets.length >= MAX_FILES) return { ...acc, skipped: count(acc.skipped, 'over-cap') }
  const lines = oldLinesOfPatch(file.patch, MAX_LINES)
  if (!lines.length) return { ...acc, skipped: count(acc.skipped, 'only-adds') }
  return { ...acc, targets: [...acc.targets, { path: oldPath(file), lines }] }
}

// files: a PR's pulls/files records → { targets: [{ path, lines }], skipped: { reason: count } }.
export const blameTargets = (files) => files.reduce(addFile, { targets: [], skipped: {} })
