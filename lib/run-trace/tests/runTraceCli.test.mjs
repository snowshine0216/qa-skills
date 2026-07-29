// The `run-trace` CLI: verbs `index` and `prune`.
//
// Both verbs run against real temp trees. The prune verb is the ONLY deletion
// path in the tool (plan decision 10 — "never auto-delete", enforced by there
// being no reaper), so its tests assert what survives as hard as what goes.
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { existsSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { spawnResilient } from '../../../test-support/spawnResilient.mjs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { runTraceCli, parseArgs } from '../cli/runTrace.mjs'

// Measured, not guessed: these children were timed across a full idle run and
// three concurrent full-suite runs. The slowest sample in the repo was 13.6s and
// none of 417 exceeded 15s, so 30000 leaves >2x headroom over the measured tail —
// only a genuinely wedged child trips it. Bounding is the point: an unbounded slow
// child surfaces as a vitest testTimeout naming the TEST, while a bound surfaces as
// ETIMEDOUT naming the SPAWN, and spawnResilient then gives the transient one a retry.
//
// Comments go ABOVE the declaration: numericConstants() anchors on `\s*$`, so a
// trailing `// why` makes the value unresolvable and the gate silently falls back
// to its 30000 default.
const SPAWN_TIMEOUT_MS = 30000
// 1 x MAX_ATTEMPTS x SPAWN_TIMEOUT_MS
const ONE_SPAWN_BUDGET_MS = 60000

const HERE = dirname(fileURLToPath(import.meta.url))
const CLI = join(HERE, '..', 'cli', 'runTrace.mjs')

const SKILL = 'qa-plan-orchestrator'
const FEATURE = 'BCIN-8194'
const NOW = '2026-07-29T00:00:00.000Z'
const SHA = '46e934bb11535ae2097b86a074fb5b74369cdec5'

let root
let out

const io = () => ({
  log: (line) => out.push(String(line)),
  error: (line) => out.push(String(line)),
})

const text = () => out.join('\n')

function seedRun(runId, run, { skill = SKILL, feature = FEATURE } = {}) {
  const dir = join(root, 'output', skill, feature, 'runs', runId)
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'run.json'), JSON.stringify(run), 'utf8')
  return dir
}

// A run only contributes numbers when it has BOTH a passing version and a
// durable record to take them from, so a test about the FLOOR has to supply the
// record — otherwise it would pass for the wrong reason.
function seedDurable(runId, { skill = SKILL, feature = FEATURE } = {}) {
  const dir = join(root, 'runs', skill, feature)
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, `${runId}.json`), JSON.stringify({
    run: { skill, feature, run_id: runId },
    completeness: { verdict: 'pass', violations: [] },
    metrics: { stages_ran: { value: 14, measurable: true, reason: null } },
  }), 'utf8')
}

function seedLatest(runId, { skill = SKILL, feature = FEATURE } = {}) {
  writeFileSync(join(root, 'output', skill, feature, 'latest'), `${runId}\n`, 'utf8')
}

const stamped = (finalizedAt = '2026-07-28T11:45:02.553Z') => ({
  run_key: 'k', started_at: '2026-07-28T03:40:41.000Z', finalized_at: finalizedAt,
  version_at_start: '0.15.56.0', git_sha: SHA, flags: [],
})

const preS0 = { run_key: 'old', started_at: '2026-07-17T01:14:13.000Z', finalized_at: '2026-07-18T12:47:41.428Z' }

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'run-trace-cli-'))
  out = []
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

describe('parseArgs', () => {
  it('reads the verb off the front', () => {
    expect(parseArgs(['index', '--feature', FEATURE])).toMatchObject({ verb: 'index', feature: FEATURE })
  })

  it('rejects an unknown verb rather than defaulting to one', () => {
    expect(parseArgs(['delete']).error).toMatch(/Unknown verb/)
  })

  it('rejects a missing verb', () => {
    expect(parseArgs([]).error).toMatch(/verb is required/i)
  })

  it('rejects an unknown option', () => {
    expect(parseArgs(['index', '--force']).error).toMatch(/Unknown option/)
  })
})

describe('index verb', () => {
  it('lists every run of a feature as one feature block', () => {
    seedRun('20260717T011413Z-6d796d22', preS0)
    seedRun('20260728T034041Z-020d2b9d', stamped())

    expect(runTraceCli(['index', '--main-root', root, '--now', NOW], io())).toBe(0)
    expect(text()).toContain(`${SKILL}/${FEATURE}`)
    expect(text()).toContain('20260717T011413Z-6d796d22')
    expect(text()).toContain('20260728T034041Z-020d2b9d')
  })

  // The S7 acceptance sentence, verbatim: excluded from metric views, still
  // listed. A run that is merely absent is the failure this plan exists to
  // remove.
  it('lists a below-floor run while excluding it from the metric population', () => {
    seedRun('20260728T034041Z-020d2b9d', stamped())
    seedDurable('20260728T034041Z-020d2b9d')
    seedRun('20260701T000000Z-cccccccc', { ...stamped(), version_at_start: '0.15.49' })
    seedDurable('20260701T000000Z-cccccccc')

    expect(runTraceCli(['index', '--main-root', root, '--floor', '0.15.53.0', '--now', NOW], io())).toBe(0)
    expect(text()).toContain('20260701T000000Z-cccccccc')
    expect(text()).toMatch(/below_floor/)
    expect(text()).toMatch(/population 1\/2/)
  })

  // The two gates are independent: a run can be shut out by the floor, by having
  // no durable record, or by both. The column has to say which, because "raise a
  // report" and "the version is too old" are different actions.
  it('distinguishes a run with no durable record from one below the floor', () => {
    seedRun('20260728T034041Z-020d2b9d', stamped())

    runTraceCli(['index', '--main-root', root, '--floor', '0.15.53.0', '--now', NOW], io())
    expect(text()).toMatch(/not_indexed/)
    expect(text()).not.toMatch(/below_floor/)
  })

  it('names the floor it applied, so a reader never has to guess which one was in force', () => {
    seedRun('20260728T034041Z-020d2b9d', stamped())

    runTraceCli(['index', '--main-root', root, '--floor', '0.15.53.0', '--now', NOW], io())
    expect(text()).toContain('floor 0.15.53.0')
  })

  it('says so explicitly when no floor is configured', () => {
    seedRun('20260728T034041Z-020d2b9d', stamped())

    runTraceCli(['index', '--main-root', root, '--now', NOW], io())
    expect(text()).toMatch(/floor \(none\)/)
  })

  it('marks the two unstamped pre-S0 runs as unstamped rather than dropping them', () => {
    seedRun('20260717T011413Z-6d796d22', preS0)

    runTraceCli(['index', '--main-root', root, '--floor', '0.15.53.0', '--now', NOW], io())
    expect(text()).toContain('20260717T011413Z-6d796d22')
    expect(text()).toMatch(/unstamped/)
  })

  it('emits the whole index as JSON when asked', () => {
    seedRun('20260728T034041Z-020d2b9d', stamped())

    expect(runTraceCli(['index', '--main-root', root, '--now', NOW, '--json'], io())).toBe(0)
    const parsed = JSON.parse(text())
    expect(parsed.features[0]).toMatchObject({ skill: SKILL, feature: FEATURE, run_count: 1 })
  })

  it('refuses an unparsable floor instead of silently admitting everything', () => {
    seedRun('20260728T034041Z-020d2b9d', stamped())

    expect(runTraceCli(['index', '--main-root', root, '--floor', 'latest', '--now', NOW], io())).toBe(2)
    expect(text()).toMatch(/INVALID_ELIGIBILITY_FLOOR/)
  })

  it('exits 3 when there is nothing on disk to index', () => {
    expect(runTraceCli(['index', '--main-root', root, '--now', NOW], io())).toBe(3)
    expect(text()).toMatch(/NO_RUNS_FOUND/)
  })
})

describe('prune verb', () => {
  const pruneArgs = (runId, extra = []) => [
    'prune', '--main-root', root, '--skill', SKILL, '--feature', FEATURE, '--run-id', runId, ...extra,
  ]

  beforeEach(() => {
    seedRun('20260717T011413Z-6d796d22', preS0)
    seedRun('20260727T111947Z-b9510658', { ...stamped(null), finalized_at: null })
    seedRun('20260728T034041Z-020d2b9d', stamped())
    seedLatest('20260728T034041Z-020d2b9d')
  })

  it('refuses the latest run and leaves the directory in place', () => {
    expect(runTraceCli(pruneArgs('20260728T034041Z-020d2b9d', ['--yes']), io())).toBe(4)
    expect(text()).toMatch(/REFUSED: is_latest/)
    expect(existsSync(join(root, 'output', SKILL, FEATURE, 'runs', '20260728T034041Z-020d2b9d'))).toBe(true)
  })

  it('refuses an unfinalized run and leaves the directory in place', () => {
    expect(runTraceCli(pruneArgs('20260727T111947Z-b9510658', ['--yes']), io())).toBe(4)
    expect(text()).toMatch(/REFUSED: unfinalized/)
    expect(existsSync(join(root, 'output', SKILL, FEATURE, 'runs', '20260727T111947Z-b9510658'))).toBe(true)
  })

  // Default dry-run: the one destructive path in the tool does not fire on a
  // typo. `--yes` is the whole opt-in, and there is no timer or threshold that
  // can supply it.
  it('is a DRY RUN by default — it prints what it would remove and removes nothing', () => {
    expect(runTraceCli(pruneArgs('20260717T011413Z-6d796d22'), io())).toBe(0)
    expect(text()).toMatch(/DRY RUN/)
    expect(existsSync(join(root, 'output', SKILL, FEATURE, 'runs', '20260717T011413Z-6d796d22'))).toBe(true)
  })

  it('removes an older finalized run only with --yes', () => {
    expect(runTraceCli(pruneArgs('20260717T011413Z-6d796d22', ['--yes']), io())).toBe(0)
    expect(text()).toMatch(/PRUNED/)
    expect(existsSync(join(root, 'output', SKILL, FEATURE, 'runs', '20260717T011413Z-6d796d22'))).toBe(false)
    // The two protected runs are untouched.
    expect(existsSync(join(root, 'output', SKILL, FEATURE, 'runs', '20260728T034041Z-020d2b9d'))).toBe(true)
    expect(existsSync(join(root, 'output', SKILL, FEATURE, 'runs', '20260727T111947Z-b9510658'))).toBe(true)
  })

  it('leaves the durable record behind, so the run keeps its place in the workbook', () => {
    const durable = join(root, 'runs', SKILL, FEATURE)
    mkdirSync(durable, { recursive: true })
    writeFileSync(join(durable, '20260717T011413Z-6d796d22.json'), '{}', 'utf8')

    runTraceCli(pruneArgs('20260717T011413Z-6d796d22', ['--yes']), io())
    expect(existsSync(join(durable, '20260717T011413Z-6d796d22.json'))).toBe(true)
  })

  it('refuses a run id that is not on disk', () => {
    expect(runTraceCli(pruneArgs('20260101T000000Z-deadbeef', ['--yes']), io())).toBe(4)
    expect(text()).toMatch(/REFUSED: not_found/)
  })

  it('requires skill, feature and run id', () => {
    expect(runTraceCli(['prune', '--main-root', root, '--run-id', 'x'], io())).toBe(2)
    expect(text()).toMatch(/--skill.*--feature.*--run-id|required/s)
  })
})

describe('subprocess entry point', () => {
  // The main guard is not reachable from an in-process call, so it gets its own
  // test per CLAUDE.md — a broken guard makes every documented command a no-op
  // while every unit test still passes.
  it('runs as a real process and exits 3 on an empty tree', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const result = spawnResilient(process.execPath, [CLI, 'index', '--main-root', root, '--now', NOW], { timeout: SPAWN_TIMEOUT_MS, encoding: 'utf8' })
    expect(result.status).toBe(3)
    expect(result.stderr).toMatch(/NO_RUNS_FOUND/)
  })

  it('runs as a real process and prints an index', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    seedRun('20260728T034041Z-020d2b9d', stamped())

    const result = spawnResilient(process.execPath, [CLI, 'index', '--main-root', root, '--now', NOW], { timeout: SPAWN_TIMEOUT_MS, encoding: 'utf8' })
    expect(result.status).toBe(0)
    expect(result.stdout).toContain('20260728T034041Z-020d2b9d')
  })

  it('exits 2 with usage on no verb', { timeout: ONE_SPAWN_BUDGET_MS }, () => {
    const result = spawnResilient(process.execPath, [CLI], { timeout: SPAWN_TIMEOUT_MS, encoding: 'utf8' })
    expect(result.status).toBe(2)
    expect(result.stderr).toMatch(/Usage: runTrace\.mjs/)
  })
})
