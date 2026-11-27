// The rules behind lib/tests/noSessionLogInScorecard.test.mjs (the scorecard's session-log gate).
// Pure, except scorecardFiles (git) and readerAt (fs). Lives outside the scanned tree, so it may
// name what it bans; the names are still assembled from fragments so a grep finds them only here.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join, posix } from 'node:path'

export const SCORECARD = 'skills/harness-scorecard/'

// Names that point at a session log or at the code that prices one.
export const BANNED = Object.freeze([
  ['.claude', 'projects'].join('/'),
  ['.codex', 'sessions'].join('/'),
  ['logs', 'sessions'].join('/'),
  ['cost', 'Session'].join(''),
  ['session', 'Files'].join(''),
  ['session', 'Logs', 'Dir'].join(''),
  // What the deleted log readers named a log by: the roots they walked, Claude's cost-state
  // record, Codex's session_meta record and rollout file names.
  ['projects', 'Root'].join(''),
  ['sessions', 'Root'].join(''),
  ['cost', 'state'].join('-'),
  ['session', 'meta'].join('_'),
  ['rollout', ''].join('-'),
])

// The same paths written as join() arguments: a quoted home-dir segment, or 'logs', 'sessions'.
const PATTERNS = Object.freeze([
  { label: 'a quoted .claude segment', re: /(['"`])\.claude\1/ },
  { label: 'a quoted .codex segment', re: /(['"`])\.codex\1/ },
  { label: 'a split logs/sessions path', re: /(['"`])logs\1\s*,\s*(['"`])sessions\2/ },
])

// homedir() is how a log path starts. The ONE scorecard use writes the launchd plist under
// ~/Library/LaunchAgents (the `schedule` verb); a new use is added here by name, with a reason.
const HOMEDIR = { label: 'homedir()', re: /\bhomedir\s*\(/ }
export const HOMEDIR_ALLOWED = Object.freeze([
  'skills/harness-scorecard/scripts/lib/cli/scheduleCommand.mjs', // ~/Library/LaunchAgents plist
])

// Modules that reach a session log: the transcript pricing I/O, any transcript module
// (lib/task-metrics/transcript, lib/run-trace/usage/transcriptRead), the session-file locator,
// lib/task-metrics/ownCostIo (reads a session's usage) and defect-verify's cost/sessionLogs.
export const BANNED_IMPORTS = Object.freeze([
  { label: 'lib/task-metrics/costIo', test: (spec) => /task-metrics\/costIo(\.mjs)?$/.test(spec) },
  { label: 'a transcript module', test: (spec) => /transcript[^/]*$/i.test(spec) },
  { label: 'lib/run-trace/usage/sessionFiles', test: (spec) => /run-trace\/usage\/sessionFiles(\.mjs)?$/.test(spec) },
  { label: 'lib/task-metrics/ownCostIo', test: (spec) => /task-metrics\/ownCostIo(\.mjs)?$/.test(spec) },
  { label: 'a sessionLogs module', test: (spec) => /\/sessionLogs(\.mjs)?$/.test(spec) },
])

const SPEC_RE = /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)(['"`])([^'"`]+)\1/g

// Pure: every module specifier a line imports (any quote style, static or dynamic).
export const specifiersOf = (line) => [...line.matchAll(SPEC_RE)].map((m) => m[2])

const lineRules = (path) => [
  ...BANNED.map((token) => ({ label: token, hit: (line) => line.includes(token) })),
  ...[...PATTERNS, ...(HOMEDIR_ALLOWED.includes(path) ? [] : [HOMEDIR])].map(({ label, re }) => ({ label, hit: (line) => re.test(line) })),
]

const lineOffences = (path, rules, line, n) => [
  ...rules.filter((rule) => rule.hit(line)).map((rule) => `${path}:${n}: ${rule.label} — ${line.trim()}`),
  ...specifiersOf(line).flatMap((spec) => BANNED_IMPORTS
    .filter((rule) => rule.test(spec))
    .map((rule) => `${path}:${n}: imports ${rule.label} — ${line.trim()}`)),
]

// Pure: every 'path:line: reason' a file offends on.
export function offendingLines(path, contents) {
  const rules = lineRules(path)
  return contents.split('\n').flatMap((line, index) => lineOffences(path, rules, line, index + 1))
}

// Pure: the repo path a relative specifier in `path` resolves to; bare or escaping specifiers → null.
export const resolvedImport = (path, spec) => {
  if (!spec.startsWith('.')) return null
  const target = posix.join(posix.dirname(path), spec)
  return target.startsWith('..') ? null : target
}

const isScript = (path) => /\.(m?js|cjs)$/.test(path)
export const MAX_CLOSURE_FILES = 5000

const importsOf = (path, source) => source.split('\n').flatMap(specifiersOf)
  .map((spec) => resolvedImport(path, spec)).filter(Boolean)

// Pure over readSource (path → text, '' when missing): 'root > … > module' for every banned module
// reachable through relative imports from roots. One breadth-first walk shared by every root
// (each file is read once), capped at MAX_CLOSURE_FILES.
export function bannedReachable(roots, readSource, max = MAX_CLOSURE_FILES) {
  const seen = new Set(roots)
  const queue = roots.filter(isScript).map((path) => [path])
  const found = []
  for (let i = 0; i < queue.length; i += 1) {
    if (seen.size > max) return [...found, `closure exceeds ${max} files`]
    const chain = queue[i]
    const path = chain[chain.length - 1]
    for (const target of importsOf(path, readSource(path))) {
      if (BANNED_IMPORTS.some((rule) => rule.test(target))) found.push([...chain, target].join(' > '))
      else if (!seen.has(target) && isScript(target)) queue.push([...chain, target])
      seen.add(target)
    }
  }
  return found
}

// MEASURED bound, copied from noBridgeSelector (docs/handoffs/2026-07-30-unbounded-exec-bounds.md):
// it catches a WEDGED git and never a merely slow one.
const GIT_TIMEOUT_MS = 4000

// I/O: tracked files under the scorecard plus untracked ones that are not ignored, so a new file
// is caught before it is staged.
export function scorecardFiles(root) {
  return execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', SCORECARD],
    { cwd: root, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, timeout: GIT_TIMEOUT_MS })
    .split('\0')
    .filter(Boolean)
}

// I/O: a reader of repo-relative paths under root; a missing or unreadable file reads as ''.
export const readerAt = (root) => (path) => {
  try {
    return readFileSync(join(root, path), 'utf8')
  } catch {
    return ''
  }
}
