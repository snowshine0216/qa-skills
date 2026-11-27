// The session-log gate for the harness scorecard.
//
// AGENTS.md rule 7 (task metrics contract) states that the harness scorecard never
// reads session logs (owner, 2026-11-26). Every cost, time and effort number it shows
// comes from the qa-task-metrics/v1 records the skills write themselves, read as
// `task-metric` ledger rows. Before records existed the scorecard priced Claude and
// Codex transcripts on its own, and two readers of the same session gave two answers
// that nothing reconciled. Phase 9 of the task-metrics plan (SPEC-records-only)
// deleted those readers; this gate keeps them deleted.
//
// It scans every file under skills/harness-scorecard, INCLUDING comments and docs,
// for the same reason as noBridgeSelector: a comment that names a log path reads to
// the next grep exactly like a live read, and a gate that cannot tell the two apart
// is a gate that gets disabled. This file lives outside the scanned tree, so it is
// free to name what it bans.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, posix, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const SCORECARD = 'skills/harness-scorecard/'

// Names that point at a session log or at the code that prices one. Assembled from
// fragments so this array is the ONLY literal occurrence of each name in the file.
const BANNED = [
  ['.claude', 'projects'].join('/'),
  ['.codex', 'sessions'].join('/'),
  ['logs', 'sessions'].join('/'),
  ['cost', 'Session'].join(''),
  ['session', 'Files'].join(''),
]

// Import specifiers that reach a session log: the transcript pricing I/O, any
// transcript module (lib/task-metrics/transcript, lib/run-trace/usage/transcriptRead)
// and the session-file locator.
const BANNED_IMPORTS = [
  { label: 'lib/task-metrics/costIo', test: (spec) => /task-metrics\/costIo(\.mjs)?$/.test(spec) },
  { label: 'a transcript module', test: (spec) => /transcript[^/]*$/i.test(spec) },
  { label: 'lib/run-trace/usage/sessionFiles', test: (spec) => /run-trace\/usage\/sessionFiles(\.mjs)?$/.test(spec) },
  // Indirect readers: lib/task-metrics/ownCostIo reads a session's usage, and defect-verify's cost/sessionLogs
  // loads its session logs.
  { label: 'lib/task-metrics/ownCostIo', test: (spec) => /task-metrics\/ownCostIo(\.mjs)?$/.test(spec) },
  { label: 'a sessionLogs module', test: (spec) => /\/sessionLogs(\.mjs)?$/.test(spec) },
]

// The ONE exemption: the one-time backfill migration tool. By design-backfill.md
// decision 2 it prices history from the transcripts it locates, so it must name the
// locator. It writes records; it never feeds a scorecard metric (the last test below
// checks that no metric module imports it). Only the files that really hit are listed.
// A new backfill file that needs a log is added here by name, with a reason.
const EXEMPT = Object.freeze([
  'skills/harness-scorecard/scripts/backfill-task-metrics.mjs', // the CLI: resolves the projects dir
  'skills/harness-scorecard/scripts/lib/backfill/inventory.mjs', // locates each run's session file
  'skills/harness-scorecard/scripts/lib/backfill/planRecords.mjs', // prices a transcript-sourced plan round (ownCostIo)
  'skills/harness-scorecard/scripts/lib/backfill/skillRecords.mjs', // prices a defect-verify run (its sessionLogs)
])

// The backfill tool and its tests. Files in here may import each other; nothing
// outside may import an EXEMPT file.
const BACKFILL_ZONE_RE = /^skills\/harness-scorecard\/scripts\/(backfill-task-metrics\.mjs$|lib\/backfill\/|test\/backfill\/)/

// Known imports of a backfill module from outside the zone: none. A new one must be a
// constant that reads no log, listed here with a reason, and never an EXEMPT file.
const KNOWN_BACKFILL_IMPORTS = Object.freeze([])

const SKIPPED_DIR_RE = /(^|\/)(node_modules|output)\//

// MEASURED bound, copied from noBridgeSelector (docs/handoffs/2026-07-30-unbounded-exec-bounds.md):
// it catches a WEDGED git and never a merely slow one.
const GIT_TIMEOUT_MS = 4000

// Tracked files plus untracked ones that are not ignored, so a new file is caught
// before it is staged.
function scorecardFiles() {
  return execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', SCORECARD],
    { cwd: REPO_ROOT, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, timeout: GIT_TIMEOUT_MS })
    .split('\0')
    .filter(Boolean)
}

export function scannedPaths(files) {
  return [...new Set(files)].filter((path) =>
    path.startsWith(SCORECARD) && !SKIPPED_DIR_RE.test(path) && !EXEMPT.includes(path))
}

const SPEC_RE = /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)['"]([^'"]+)['"]/g

// Pure: every module specifier a line imports.
export const specifiersOf = (line) => [...line.matchAll(SPEC_RE)].map((m) => m[1])

const lineOffences = (path, line, n) => [
  ...BANNED.filter((token) => line.includes(token)).map((token) => `${path}:${n}: ${token} — ${line.trim()}`),
  ...specifiersOf(line).flatMap((spec) => BANNED_IMPORTS
    .filter((rule) => rule.test(spec))
    .map((rule) => `${path}:${n}: imports ${rule.label} — ${line.trim()}`)),
]

// Pure: every (path, line, reason) triple a scanned file offends on.
export function offendingLines(path, contents) {
  return contents.split('\n').flatMap((line, index) => lineOffences(path, line, index + 1))
}

// Pure: the repo path a relative specifier in `path` resolves to; bare specifiers → null.
export const resolvedImport = (path, spec) => (spec.startsWith('.') ? posix.join(posix.dirname(path), spec) : null)

// Pure: 'importer -> target' for every import of a backfill-zone file from outside the zone.
export function backfillImports(path, contents) {
  if (BACKFILL_ZONE_RE.test(path)) return []
  return contents.split('\n').flatMap(specifiersOf)
    .map((spec) => resolvedImport(path, spec))
    .filter((target) => target && BACKFILL_ZONE_RE.test(target))
    .map((target) => `${path} -> ${target}`)
}

const readOrEmpty = (path) => {
  try {
    return readFileSync(join(REPO_ROOT, path), 'utf8')
  } catch {
    return ''
  }
}

describe('session-log gate for the harness scorecard', () => {
  const files = scorecardFiles()
  const paths = scannedPaths(files)

  it('scans a non-trivial slice of the scorecard (the gate is not vacuous)', () => {
    expect(paths.length).toBeGreaterThan(500)
  })

  it('finds no session-log path, log-pricing name or log-reading import', () => {
    expect(paths.flatMap((path) => offendingLines(path, readOrEmpty(path)))).toEqual([])
  })

  it('every exempt file exists and still needs its exemption (the allowlist stays narrow)', () => {
    for (const path of EXEMPT) expect(offendingLines(path, readOrEmpty(path)), path).not.toEqual([])
  })

  it('no scorecard module outside the backfill tool imports it', () => {
    const edges = files.filter((p) => !SKIPPED_DIR_RE.test(p)).flatMap((path) => backfillImports(path, readOrEmpty(path)))
    expect(edges).toEqual(KNOWN_BACKFILL_IMPORTS)
    expect(edges.map((edge) => edge.split(' -> ')[1]).filter((target) => EXEMPT.includes(target))).toEqual([])
  })
})

describe('the gate itself is live (planted violations)', () => {
  const planted = 'skills/harness-scorecard/scripts/lib/readers/planted.mjs'

  it('flags each banned name, in code or in a comment', () => {
    for (const token of BANNED) expect(offendingLines(planted, `// reads ~/${token}/x\n`), token).toHaveLength(1)
  })

  it('flags each banned import, static or dynamic', () => {
    const lines = [
      "import { costOf } from '../../../../../lib/task-metrics/costIo.mjs'",
      "const t = await import('../../../../../lib/task-metrics/transcript.mjs')",
      "import { readLines } from '../../../../../lib/run-trace/usage/transcriptRead.mjs'",
      "import { readSessionUsage } from '../../../../../lib/task-metrics/ownCostIo.mjs'",
      "import { loadSessionUsage } from '../../../../defect-verify/scripts/lib/cost/sessionLogs.mjs'",
    ]
    for (const line of lines) expect(offendingLines(planted, line), line).toHaveLength(1)
  })

  it('passes a clean file, and a name that only mentions a transcript in a string', () => {
    const clean = "import { taskMetricRow } from '../taskmetrics/rows.mjs'\nconst kind = 'rebuilt-from-transcript'\n"
    expect(offendingLines(planted, clean)).toEqual([])
  })

  it('flags a planted file on disk and passes a clean one', () => {
    const dir = mkdtempSync(join(tmpdir(), 'no-session-log-'))
    try {
      writeFileSync(join(dir, 'bad.mjs'), `export const DIR = '~/${BANNED[0]}'\n`)
      writeFileSync(join(dir, 'good.mjs'), "export const DIR = 'output/qa-test-plan'\n")
      expect(offendingLines(planted, readFileSync(join(dir, 'bad.mjs'), 'utf8'))).toHaveLength(1)
      expect(offendingLines(planted, readFileSync(join(dir, 'good.mjs'), 'utf8'))).toEqual([])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('scans new scorecard files, skips node_modules, output and the exempt files', () => {
    const exempt = EXEMPT[0]
    const skipped = [`${SCORECARD}node_modules/x/a.js`, `${SCORECARD}output/run/a.json`, 'lib/other.mjs', exempt]
    expect(scannedPaths([planted, ...skipped])).toEqual([planted])
  })

  it('catches a metric module importing an exempt backfill file', () => {
    const metric = 'skills/harness-scorecard/scripts/lib/metrics/planted.mjs'
    const edges = backfillImports(metric, "import { readStamps } from '../backfill/inventory.mjs'\n")
    expect(edges).toEqual([`${metric} -> skills/harness-scorecard/scripts/lib/backfill/inventory.mjs`])
    expect(backfillImports('skills/harness-scorecard/scripts/lib/backfill/x.mjs', "import { a } from './inventory.mjs'")).toEqual([])
  })
})
