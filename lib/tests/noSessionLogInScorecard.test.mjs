// The session-log gate for the harness scorecard.
//
// AGENTS.md rule 7 (task metrics contract) states that the harness scorecard never
// reads session logs (owner, 2026-11-26). Every cost, time and effort number it shows
// comes from the qa-task-metrics/v1 records the skills write themselves, read as
// `task-metric` ledger rows. Phase 9 of the task-metrics plan (SPEC-records-only)
// deleted the transcript readers; this gate keeps them deleted.
//
// It scans every file under skills/harness-scorecard, INCLUDING comments and docs,
// for the same reason as noBridgeSelector: a comment that names a log path reads to
// the next grep exactly like a live read. It also walks each scanned module's import
// closure (into lib/ and other skills), so a barrel that re-exports a log reader is
// caught too. The rules live in helpers/sessionLogGate.mjs, outside the scanned tree.
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  BANNED, SCORECARD, bannedReachable, offendingLines, readerAt, scorecardFiles, specifiersOf,
} from './helpers/sessionLogGate.mjs'
import {
  BACKFILL_ZONE_RE, EXEMPT, KNOWN_BACKFILL_IMPORTS, SKIPPED_DIR_RE, backfillImports, scannedPaths,
} from './helpers/sessionLogScope.mjs'

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const read = readerAt(REPO_ROOT)
const git = (args, cwd) => execFileSync('git', args, { cwd, encoding: 'utf8', timeout: 4000, maxBuffer: 32 * 1024 * 1024 })

// The base commit before Phase 9 deleted the scorecard's log readers.
const BEFORE_PHASE9 = 'd41c3fce5'
// The Phase 9 merge bounds the historical audit so later, unrelated deletions do not become part of it.
const AFTER_PHASE9 = '2107d2e50ecd8dd29fe3166db509b98e953db0ef'
const hasPhase9History = (() => {
  try {
    for (const revision of [BEFORE_PHASE9, AFTER_PHASE9]) git(['cat-file', '-e', `${revision}^{commit}`], REPO_ROOT)
    return true
  } catch { return false }
})()
// Deleted files that computed over readings and opened no log, so no rule names them.
const PURE_DELETED = Object.freeze(['metrics/costPopulation', 'readers/areview/sessionLogReading', 'readers/areview/sessionLogRows',
  'readers/usage/adopted', 'readers/usage/cacheShape', 'readers/usage/pickReading', 'readers/usage/runAttribution',
  'readers/usage/runCostConfig', 'readers/usage/runCostCore', 'readers/usage/runCostReconcile', 'readers/usage/runCostReport',
  'readers/usage/runKeys', 'readers/usage/runSharedGroups', 'readers/usage/runSteps', 'readers/usage/runWindows',
  'readers/usage/sessionRows',
  // Moved under backfill/ (pure, read session rows the ledger already holds); git may list them as deleted, not renamed.
  'metrics/sessionParts', 'metrics/sessionSpend', 'metrics/sessionSplit', 'metrics/skillSessions'].map((p) => `${SCORECARD}scripts/lib/${p}.mjs`))

describe('session-log gate for the harness scorecard', () => {
  const files = scorecardFiles(REPO_ROOT)
  const paths = scannedPaths(files)

  it('scans a non-trivial slice of the scorecard (the gate is not vacuous)', () => {
    expect(paths.length).toBeGreaterThan(500)
  })

  it('finds no session-log path, log-pricing name or log-reading import', () => {
    expect(paths.flatMap((path) => offendingLines(path, read(path)))).toEqual([])
  })

  it('reaches no log-reading module through any chain of imports', () => {
    expect(bannedReachable(paths.filter((p) => !BACKFILL_ZONE_RE.test(p)), read)).toEqual([])
  })

  it('every exempt file exists and still needs its exemption (the allowlist stays narrow)', () => {
    for (const path of EXEMPT) expect(offendingLines(path, read(path)), path).not.toEqual([])
  })

  it('no scorecard module outside the backfill tool imports it', () => {
    const edges = files.filter((p) => !SKIPPED_DIR_RE.test(p)).flatMap((path) => backfillImports(path, read(path)))
    expect(edges).toEqual(KNOWN_BACKFILL_IMPORTS)
  })

  it.skipIf(!hasPhase9History)('flags every log reader Phase 9 deleted', () => {
    const deleted = git(['diff', '--name-only', '--diff-filter=D', `${BEFORE_PHASE9}..${AFTER_PHASE9}`, '--', `${SCORECARD}scripts/lib`], REPO_ROOT)
      .split('\n').filter(Boolean)
    expect(deleted.length).toBeGreaterThan(25)
    const missed = deleted.filter((p) => !PURE_DELETED.includes(p))
      .filter((p) => offendingLines(p, git(['show', `${BEFORE_PHASE9}:${p}`], REPO_ROOT)).length === 0)
    expect(missed).toEqual([])
  })
})

describe('the gate itself is live (planted violations)', () => {
  const planted = 'skills/harness-scorecard/scripts/lib/readers/planted.mjs'

  it('flags each banned name, in code or in a comment', () => {
    for (const token of BANNED) expect(offendingLines(planted, `// reads ~/${token}/x\n`), token).toHaveLength(1)
  })

  it('flags a log path split into join() arguments, in any quote style', () => {
    const lines = ["join(home, '.claude', 'x')", 'join(home, ".codex", x)', 'join(home, `.claude`)', "join(root, 'logs', 'sessions')"]
    for (const line of lines) expect(offendingLines(planted, line), line).toHaveLength(1)
    expect(offendingLines(planted, "join(base, '.claude/worktrees/x')")).toEqual([])
  })

  it('flags homedir() outside the one allowed file', () => {
    expect(offendingLines(planted, 'const h = homedir()')).toHaveLength(1)
    expect(offendingLines(`${SCORECARD}scripts/lib/cli/scheduleCommand.mjs`, 'const h = homedir()')).toEqual([])
  })

  it('flags each banned import, static or dynamic, in any quote style', () => {
    const lines = [
      "import { costOf } from '../../../../../lib/task-metrics/costIo.mjs'",
      "const t = await import('../../../../../lib/task-metrics/transcript.mjs')",
      'const t = await import(`../../../../../lib/task-metrics/costIo.mjs`)',
      'import { readLines } from "../../../../../lib/run-trace/usage/transcriptRead.mjs"',
      "import { readSessionUsage } from '../../../../../lib/task-metrics/ownCostIo.mjs'",
      "import { loadSessionUsage } from '../../../../defect-verify/scripts/lib/cost/sessionLogs.mjs'",
    ]
    for (const line of lines) expect(offendingLines(planted, line), line).toHaveLength(1)
    expect(specifiersOf('await import(`../backfill/inventory.mjs`)')).toEqual(['../backfill/inventory.mjs'])
  })

  it('passes a clean file, and a name that only mentions a transcript in a string', () => {
    const clean = "import { taskMetricRow } from '../taskmetrics/rows.mjs'\nconst kind = 'rebuilt-from-transcript'\n"
    expect(offendingLines(planted, clean)).toEqual([])
  })

  it('follows imports through a barrel into lib/ and reports the chain', () => {
    const src = {
      [planted]: "import { a } from '../../../../../lib/x/index.mjs'\nimport { b } from './clean.mjs'",
      'skills/harness-scorecard/scripts/lib/readers/clean.mjs': "import { a } from '../../../../../lib/x/index.mjs'",
      'lib/x/index.mjs': "export * from './ok.mjs'\nexport { costOf } from '../task-metrics/costIo.mjs'",
      'lib/x/ok.mjs': "export * from './index.mjs'",
    }
    expect(bannedReachable([planted], (p) => src[p] ?? '')).toEqual([`${planted} > lib/x/index.mjs > lib/task-metrics/costIo.mjs`])
    expect(bannedReachable(['lib/x/ok.mjs'], (p) => (p === 'lib/x/index.mjs' ? '' : src[p] ?? ''))).toEqual([])
  })

  it('stops a runaway closure at its bound', () => {
    const chain = (p) => `import x from './${Number(p.match(/(\d+)/)[1]) + 1}.mjs'`
    expect(bannedReachable(['a/0.mjs'], chain, 50)).toEqual(['closure exceeds 50 files'])
  })

  it('lists and flags an untracked new file in a fresh git repo', () => {
    const dir = mkdtempSync(join(tmpdir(), 'no-session-log-'))
    try {
      git(['init', '-q'], dir)
      mkdirSync(join(dir, dirname(planted)), { recursive: true })
      writeFileSync(join(dir, planted), "const dir = join(homedir(), '.claude', 'projects')\n")
      expect(scorecardFiles(dir)).toEqual([planted])
      expect(scannedPaths(scorecardFiles(dir)).flatMap((p) => offendingLines(p, readerAt(dir)(p)))).toHaveLength(2)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('scans new scorecard files, skips node_modules, output and the exempt files', () => {
    const skipped = [`${SCORECARD}node_modules/x/a.js`, `${SCORECARD}output/run/a.json`, 'lib/other.mjs', EXEMPT[0]]
    expect(scannedPaths([planted, ...skipped])).toEqual([planted])
  })

  it('catches a metric module importing an exempt backfill file', () => {
    const metric = 'skills/harness-scorecard/scripts/lib/metrics/planted.mjs'
    const edges = backfillImports(metric, 'const m = await import(`../backfill/inventory.mjs`)\n')
    expect(edges).toEqual([`${metric} -> skills/harness-scorecard/scripts/lib/backfill/inventory.mjs`])
    expect(backfillImports('skills/harness-scorecard/scripts/lib/backfill/x.mjs', "import { a } from './inventory.mjs'")).toEqual([])
  })
})
