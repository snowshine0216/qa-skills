// backfill-task-metrics.mjs end to end in a subprocess: a temp QA_SKILLS_MAIN_ROOT with a temp sqlite ledger seeded
// with real ledger rows (fake session ids), stamped run folders for them, and an empty Claude projects dir.
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { loadNodeSqlite } from '../../../../../lib/nodeSqlite.mjs'
import { readTaskMetrics } from '../../../../../lib/task-metrics/writeIo.mjs'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { rowsOfSessions, sid, stampsOf } from './fixtures/ledgerFixture.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const SCRIPTS = join(HERE, '..', '..')
const PAUSED_RESULTS = join(HERE, '..', '..', '..', '..', 'qa-test-run', 'scripts', 'test', 'execution', 'fixtures', 'paused.md')
const DDL = `CREATE TABLE rows (id TEXT NOT NULL, revision INTEGER NOT NULL, digest TEXT NOT NULL, body TEXT NOT NULL,
  lane TEXT NOT NULL, date TEXT NOT NULL, written_at TEXT NOT NULL, PRIMARY KEY (id, revision))`
// plan BCVE-11350 (one session), defect-verify BCED-8036 + BCVE-11686 (one shared session, no verdicts),
// author BCVE-11350 (two runs, one shared session), test-run BCIN-6386 20261117-1439 (one session).
const SESSIONS = [22, 21, 17, 13]
const TEST_RUN = 'qa-test-run/BCIN-6386/runs/20261117-1439'

const dateOf = (row) => (row.facts.firstStartedAt ?? row.facts.window?.start).slice(0, 10)

const seedLedger = (path, rows) => {
  mkdirSync(dirname(path), { recursive: true })
  const { DatabaseSync } = loadNodeSqlite()
  const db = new DatabaseSync(path)
  db.exec(DDL)
  const insert = db.prepare('INSERT INTO rows VALUES (?, ?, ?, ?, ?, ?, ?)')
  rows.forEach((row) => insert.run(row.id, 1, 'd1', JSON.stringify({ ...row, date: dateOf(row) }), row.lane, dateOf(row), '2026-11-27T00:00:00Z'))
  db.close()
}

// One stamp file per (run, session), its widest window.
const writeStamps = (output, rows) => {
  const merged = Map.groupBy(stampsOf(rows), (s) => `${s.runDir}\u0000${s.sessionId}`)
  ;[...merged.values()].forEach((list) => {
    const s = list[0]
    const dir = join(output, s.runDir, 'receipts')
    mkdirSync(dir, { recursive: true })
    const startedAt = list.map((x) => x.startedAt).sort()[0]
    const endedAt = list.map((x) => x.endedAt).sort().at(-1)
    writeFileSync(join(dir, `session-${s.runtime}-${s.sessionId}.json`), JSON.stringify({ schema: 1, skill: s.skill, runtime: s.runtime, sessionId: s.sessionId, startedAt, endedAt }))
  })
}

const filesUnder = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? filesUnder(join(dir, e.name)) : [join(dir, e.name)]))
const treeSum = (dir) => createHash('sha256').update(filesUnder(dir).sort().map((f) => `${f}:${statSync(f).mtimeMs}:${createHash('sha256').update(readFileSync(f)).digest('hex')}`).join('\n')).digest('hex')

const cli = (args, env) => spawnSync(process.execPath, ['backfill-task-metrics.mjs', ...args], { cwd: SCRIPTS, env, encoding: 'utf8', timeout: NODE_TIMEOUT_MS })

describe('backfill-task-metrics.mjs (subprocess)', () => {
  let base, output, env
  const setup = (rows) => {
    seedLedger(join(output, 'harness-scorecard', 'ledger.sqlite'), rows)
    writeStamps(output, rows)
    copyFileSync(PAUSED_RESULTS, join(output, TEST_RUN, 'test-results.md'))
  }
  beforeEach(() => {
    base = mkdtempSync(join(tmpdir(), 'backfill-cli-'))
    output = join(base, 'main', 'output')
    mkdirSync(join(base, 'projects'), { recursive: true })
    env = { PATH: process.env.PATH, HOME: base, QA_SKILLS_MAIN_ROOT: join(base, 'main'), CLAUDE_PROJECTS_DIR: join(base, 'projects') }
  })
  afterEach(() => rmSync(base, { recursive: true, force: true }))

  it('a dry run reports and leaves the whole tree unchanged', { timeout: NODE_TIMEOUT_MS + 5000 }, () => {
    setup(rowsOfSessions(...SESSIONS))
    const before = treeSum(base)
    const r = cli([], env)
    expect(r.stderr).toBe('')
    expect(r.status).toBe(0)
    expect(r.stdout).toMatch(/^# Task-metrics backfill — dry run \(nothing written\)/)
    expect(r.stdout).toContain('Outcome: ok')
    expect(treeSum(base)).toBe(before)
  })

  it('--write writes valid records once; a second --write writes nothing', { timeout: 2 * NODE_TIMEOUT_MS + 5000 }, () => {
    setup(rowsOfSessions(...SESSIONS))
    const first = cli(['--write', '--json'], env)
    expect(first.status).toBe(0)
    const result = JSON.parse(first.stdout)
    expect(result.aborted).toBe(false)
    expect(result.written.map((p) => p.split('/metrics/')[0]).sort()).toEqual([
      'defect-verify/BCED-8036/20261118T0604Z-claude', 'qa-test-plan/BCVE-11350', TEST_RUN,
      'qa-wdio-author/BCVE-11350/runs/20261121T073710Z-364a3d9d', 'qa-wdio-author/BCVE-11350/runs/20261121T073710Z-364a3d9d',
      'qa-wdio-author/BCVE-11350/runs/20261123T054629Z-975db39f',
    ])
    const reads = result.written.map((p) => p.split('/metrics/')[0]).flatMap((d) => readTaskMetrics(join(output, d)))
    expect(reads.flatMap((x) => x.errors)).toEqual([])
    expect(reads.every((x) => x.record.harness_version === 'unknown' && x.record.context.backfill_from)).toBe(true)
    const after = treeSum(base)
    const second = cli(['--write', '--json'], env)
    expect(second.status).toBe(0)
    expect(JSON.parse(second.stdout).written).toEqual([])
    expect(treeSum(base)).toBe(after)
  })

  it('a transcript run far from its ledger split falls back to the ledger source and still writes', { timeout: NODE_TIMEOUT_MS + 5000 }, () => {
    setup(rowsOfSessions(...SESSIONS))
    const proj = join(base, 'projects', 'proj')
    mkdirSync(proj, { recursive: true })
    const usage = { input_tokens: 1000, output_tokens: 10, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 }
    writeFileSync(join(proj, `${sid(22)}.jsonl`), `${JSON.stringify({ type: 'assistant', timestamp: '2026-11-18T22:10:00.000Z', requestId: 'r1', message: { id: 'm1', model: 'claude-opus-5-5', usage } })}\n`)
    const r = cli(['--write', '--json'], env)
    expect(r.status).toBe(0)
    const result = JSON.parse(r.stdout)
    expect(result.checks).toEqual([expect.objectContaining({ level: 'warn', code: 'TRANSCRIPT_FALLBACK', runDir: 'qa-test-plan/BCVE-11350' })])
    expect(result.runs.find((x) => x.runDir === 'qa-test-plan/BCVE-11350')).toMatchObject({ source: 'session', usd: expect.closeTo(3.6357, 4) })
    expect(result.reconciliation.find((x) => x.skill === 'qa-test-plan')).toMatchObject({ ledgerDiff: expect.closeTo(0, 9), transcriptRecords: 0 })
    const [plan] = readTaskMetrics(join(output, 'qa-test-plan', 'BCVE-11350'))
    expect([plan.errors, plan.record.llm_cost_source, plan.record.context.backfill_source]).toEqual([[], 'backfill', 'session'])
  })

  it('a planted total mismatch exits 1 and writes nothing', { timeout: NODE_TIMEOUT_MS + 5000 }, () => {
    setup(rowsOfSessions(...SESSIONS))
    seedLedger(join(base, 'planted.sqlite'), rowsOfSessions(...SESSIONS, 4))
    const ledger = join(output, 'harness-scorecard', 'ledger.sqlite')
    copyFileSync(join(base, 'planted.sqlite'), ledger)
    const before = treeSum(base)
    const r = cli(['--write'], env)
    expect(r.status).toBe(1)
    expect(r.stdout).toContain('LEDGER_MISMATCH qa-test-run')
    expect(r.stdout).toContain('ABORTED (nothing written)')
    expect(treeSum(base)).toBe(before)
  })

  it.each([
    ['a run folder', 'qa-test-plan/BCVE-11350', 'qa-test-plan'],
    ['the host of a shared_session', 'defect-verify/BCED-8036/20261118T0604Z-claude', 'defect-verify'],
  ])('a live record of the skill in %s aborts with exit 1 and writes nothing', { timeout: NODE_TIMEOUT_MS + 5000 }, (_, runDir, skill) => {
    setup(rowsOfSessions(...SESSIONS))
    mkdirSync(join(output, runDir, 'metrics'))
    writeFileSync(join(output, runDir, 'metrics', 'live.json'), JSON.stringify({ skill, task_id: 'live', context: {} }))
    const before = treeSum(base)
    const r = cli(['--write'], env)
    expect(r.status).toBe(1)
    expect(r.stdout).toContain(`LIVE_RECORD ${runDir}: ${runDir}/metrics/`)
    expect(r.stdout).toContain('ABORTED (nothing written)')
    expect(treeSum(base)).toBe(before)
  })

  it('refuses bad arguments and a managed-checkout main root with exit 2', { timeout: 3 * NODE_TIMEOUT_MS + 5000 }, () => {
    expect(cli(['--write', '--ledger', join(base, 'x.sqlite')], env).status).toBe(2)
    expect(cli(['--skill', 'not-a-skill'], env).status).toBe(2)
    const managed = cli([], { ...env, QA_SKILLS_MAIN_ROOT: join(base, '.claude', 'worktrees', 'x') })
    expect([managed.status, managed.stderr]).toEqual([2, expect.stringContaining('managed')])
  })
})
