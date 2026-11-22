import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { BASH_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'

const SKILL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..')
const RUN_SH = join(SKILL_ROOT, 'scripts', 'run.sh')

const run = (args, env) =>
  spawnSync('bash', [RUN_SH, ...args], { cwd: SKILL_ROOT, env: { ...process.env, ...env }, encoding: 'utf8', timeout: BASH_TIMEOUT_MS })

describe('harness-scorecard CLI', () => {
  let root

  beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'harness-scorecard-cli-')) })
  afterEach(() => rmSync(root, { recursive: true, force: true }))

  it('--self-test loads every module and exits 0', () => {
    const result = run(['--self-test'], { QA_SKILLS_MAIN_ROOT: root })
    expect(result.status).toBe(0)
    expect(JSON.parse(result.stdout)).toMatchObject({ apiVersion: 'harness-scorecard/v1', exitCode: 0, selfTest: 'ok' })
  }, 2 * BASH_TIMEOUT_MS)

  it('status on an empty store prints versioned JSON with the store path under the primary root', () => {
    const result = run(['status'], { QA_SKILLS_MAIN_ROOT: root })
    expect(result.status).toBe(0)
    const body = JSON.parse(result.stdout)
    expect(body).toMatchObject({ apiVersion: 'harness-scorecard/v1', exitCode: 0 })
    expect(body.store).toBe(join(realpathSync(root), 'output', 'harness-scorecard', 'ledger.sqlite'))
  }, 2 * BASH_TIMEOUT_MS)

  it('corrections add → export → import into a fresh root reproduces the same corrections', () => {
    const add = run(['corrections', 'add', '--row', 'defect:BCIN-1', '--set', 'verdict=not-real', '--reason', 'config issue'], { QA_SKILLS_MAIN_ROOT: root })
    expect(add.status).toBe(0)
    expect(JSON.parse(add.stdout).correction).toMatchObject({ rowId: 'defect:BCIN-1', field: 'verdict', to: 'not-real', actor: 'owner' })
    const addList = run(['corrections', 'add', '--row', 'fix:grok:TC1', '--set', 'facts.tcs=["TC1","TC2"]', '--reason', 'from PR body'], { QA_SKILLS_MAIN_ROOT: root })
    expect(JSON.parse(addList.stdout).correction.to).toEqual(['TC1', 'TC2'])

    const exportFile = join(root, 'export.json')
    expect(run(['corrections', 'export', '--out', exportFile], { QA_SKILLS_MAIN_ROOT: root }).status).toBe(0)

    const fresh = mkdtempSync(join(tmpdir(), 'harness-scorecard-cli-fresh-'))
    try {
      expect(JSON.parse(run(['corrections', 'import', '--in', exportFile], { QA_SKILLS_MAIN_ROOT: fresh }).stdout)).toMatchObject({ imported: 2, skipped: 0 })
      const listed = JSON.parse(run(['corrections', 'list'], { QA_SKILLS_MAIN_ROOT: fresh }).stdout)
      const original = JSON.parse(run(['corrections', 'list'], { QA_SKILLS_MAIN_ROOT: root }).stdout)
      const byId = (list) => [...list].sort((a, b) => a.id.localeCompare(b.id))
      expect(byId(listed.corrections)).toEqual(byId(original.corrections))
    } finally { rmSync(fresh, { recursive: true, force: true }) }
  }, 7 * BASH_TIMEOUT_MS)

  it('corrections add without a reason exits 1 and writes nothing', () => {
    const result = run(['corrections', 'add', '--row', 'defect:BCIN-1', '--set', 'verdict=real'], { QA_SKILLS_MAIN_ROOT: root })
    expect(result.status).toBe(1)
    expect(JSON.parse(run(['corrections', 'list'], { QA_SKILLS_MAIN_ROOT: root }).stdout).corrections).toEqual([])
  }, 3 * BASH_TIMEOUT_MS)

  it('status on an empty store: every metric is an error (source not collected), never a number', () => {
    const body = JSON.parse(run(['status'], { QA_SKILLS_MAIN_ROOT: root }).stdout)
    expect(body.results).toHaveLength(123) // 47 Stage 1 (14 automation-review; on-schedule removed, D4) + 3 Stage 3 escapes + 60 cost/time + 6 function totals + 6 turnarounds + 1 run duration
    body.results.filter((r) => r.state !== 'later-stage').forEach((r) => {
      expect(r.state).toBe('error')
      expect(r.reason).toMatch(/^SOURCE_NOT_COLLECTED:/)
      expect(r.value).toBeNull()
    })
  }, 2 * BASH_TIMEOUT_MS)

  it('a correction changes the next status, is counted as corrected, and survives deleting ledger.sqlite', async () => {
    const { openStore } = await import('../lib/ledger/store.mjs')
    const storePath = join(realpathSync(root), 'output', 'harness-scorecard', 'ledger.sqlite')
    const seed = () => {
      const store = openStore(storePath)
      const source = { kind: 'grok-hand-report', ref: 'r', hash: null, readAt: '2026-11-14T00:00:00Z' }
      store.appendRows([{ id: 'pipeline-tc:2026-11-01:JOB:A', lane: 'pipeline-tc', date: '2026-11-01', project: null, view: 'V', job: 'JOB', model: null, source, facts: { tc: 'A', triage: 'possible-prod', hand: 'hand-pass', fallbackReason: null, jiraKeys: [] } }], 't')
      store.appendReceipt({ sourceId: 'grok-summary-json', status: 'ok', quarantined: [] })
      store.appendReceipt({ sourceId: 'grok-hand-report', status: 'ok', quarantined: [] })
      store.close()
    }
    const precision = () => JSON.parse(run(['status', '--metric', 'review.prod-precision'], { QA_SKILLS_MAIN_ROOT: root }).stdout).result
    seed()
    expect(precision()).toMatchObject({ k: 0, n: 1, corrected: 0 })
    run(['corrections', 'add', '--row', 'pipeline-tc:2026-11-01:JOB:A', '--set', 'verdict=real', '--reason', 'confirmed product in Jira'], { QA_SKILLS_MAIN_ROOT: root })
    expect(precision()).toMatchObject({ k: 1, n: 1, corrected: 1 })
    rmSync(storePath)
    seed()
    expect(precision()).toMatchObject({ k: 1, n: 1, corrected: 1 })
  }, 5 * BASH_TIMEOUT_MS) // precision() runs status three times, plus one corrections add

  it('status --metric --trace on a seeded store lists the exact rows and honours filters', async () => {
    const { openStore } = await import('../lib/ledger/store.mjs')
    const store = openStore(join(realpathSync(root), 'output', 'harness-scorecard', 'ledger.sqlite'))
    const source = { kind: 'grok-summary-json', ref: 'day1', hash: null, readAt: '2026-11-14T00:00:00Z' }
    const tcRow = (id, date, triage) => ({ id: `pipeline-tc:${date}:JOB:${id}`, lane: 'pipeline-tc', date, project: null, view: 'LibraryHome', job: 'JOB', model: null, source, facts: { tc: id, triage, hand: null, fallbackReason: null, jiraKeys: [] } })
    store.appendRows([tcRow('A', '2026-11-01', 'script'), tcRow('B', '2026-11-01', 'not-assessed'), tcRow('C', '2026-11-05', 'script')], 't')
    store.appendReceipt({ sourceId: 'grok-summary-json', status: 'ok', quarantined: [] })
    store.close()

    const all = JSON.parse(run(['status', '--metric', 'review.coverage', '--trace'], { QA_SKILLS_MAIN_ROOT: root }).stdout)
    expect(all.result).toMatchObject({ state: 'ok', k: 2, n: 3 })
    expect(all.trace.misses.map((t) => t.rowId)).toEqual(['pipeline-tc:2026-11-01:JOB:B'])

    const ranged = JSON.parse(run(['status', '--metric', 'review.coverage', '--to', '2026-11-02'], { QA_SKILLS_MAIN_ROOT: root }).stdout)
    expect(ranged.result).toMatchObject({ k: 1, n: 2 })

    const bad = run(['status', '--from', '2026-11-05', '--to', '2026-11-01'], { QA_SKILLS_MAIN_ROOT: root })
    expect(bad.status).toBe(1)
    expect(JSON.parse(bad.stdout)).toMatchObject({ error: 'INVALID_FILTER', errors: ['FROM_AFTER_TO'] })
  }, 4 * BASH_TIMEOUT_MS)

  it('read grok --dry-run summarizes a qa-runs folder and writes nothing under the data root', () => {
    const qaRuns = mkdtempSync(join(tmpdir(), 'hs-cli-qaruns-'))
    try {
      const day = join(qaRuns, '20261106-afternoon')
      mkdirSync(day)
      writeFileSync(join(day, 'afternoon-review-2026-11-06-summary.json'), JSON.stringify({ date: '2026-11-06', overall: { jobs: 2, passed: 1, failed: 1, notAssessed: 0 }, classifications: [{ class: 'Script failure', job: 'J', ids: ['TC1001'] }] }))
      const result = run(['read', 'grok', '--root', qaRuns, '--dry-run'], { QA_SKILLS_MAIN_ROOT: root })
      expect(result.status).toBe(0)
      const body = JSON.parse(result.stdout)
      expect(body).toMatchObject({ exitCode: 0, dryRun: true, rows: { 'pipeline-tc': 1 }, files: { summary: 1 }, quarantine: { total: 0 } })
      expect(body.dateRange).toEqual({ from: '2026-11-06', to: '2026-11-06' })
      expect(existsSync(join(realpathSync(root), 'output'))).toBe(false)
    } finally { rmSync(qaRuns, { recursive: true, force: true }) }
  }, 2 * BASH_TIMEOUT_MS)

  it('collect --root writes the ledger under the primary root, and status then shows the numbers', () => {
    const qaRuns = mkdtempSync(join(tmpdir(), 'hs-cli-collect-'))
    try {
      mkdirSync(join(qaRuns, '20261106-afternoon'))
      writeFileSync(join(qaRuns, '20261106-afternoon', 'afternoon-review-2026-11-06-summary.json'), JSON.stringify({ date: '2026-11-06', overall: { jobs: 2, passed: 1, failed: 1, notAssessed: 0 }, classifications: [{ class: 'Script failure', job: 'J', ids: ['TC1001'] }] }))
      const collected = run(['collect', '--root', qaRuns, '--sources', 'grok'], { QA_SKILLS_MAIN_ROOT: root })
      expect(collected.status).toBe(0)
      expect(JSON.parse(collected.stdout)).toMatchObject({ exitCode: 0, written: 1 })
      expect(existsSync(join(realpathSync(root), 'output', 'harness-scorecard', 'ledger.sqlite'))).toBe(true)
      const status = JSON.parse(run(['status', '--metric', 'review.coverage'], { QA_SKILLS_MAIN_ROOT: root }).stdout)
      expect(status.result).toMatchObject({ state: 'ok', k: 1, n: 1 })
    } finally { rmSync(qaRuns, { recursive: true, force: true }) }
  }, 3 * BASH_TIMEOUT_MS)

  it('read skills --dry-run reads the local skill runs under the primary output and writes nothing', () => {
    const result = run(['read', 'skills', '--dry-run'], { QA_SKILLS_MAIN_ROOT: root })
    expect(result.status).toBe(0)
    const body = JSON.parse(result.stdout)
    expect(body).toMatchObject({ exitCode: 0, dryRun: true, source: 'skills', rows: {} })
    expect(body.receipts.map((r) => [r.sourceId, r.status])).toEqual([['qa-wdio-fix-jobs', 'unavailable'], ['qa-test-plan', 'unavailable'], ['qa-test-run', 'unavailable'], ['qa-wdio-author', 'unavailable']])
    expect(existsSync(join(realpathSync(root), 'output', 'harness-scorecard', 'ledger.sqlite'))).toBe(false)
  }, 2 * BASH_TIMEOUT_MS)

  it('read areview --dry-run reads automation-review runs under the primary output and writes nothing', () => {
    const result = run(['read', 'areview', '--dry-run'], { QA_SKILLS_MAIN_ROOT: root })
    expect(result.status).toBe(0)
    const body = JSON.parse(result.stdout)
    expect(body).toMatchObject({ exitCode: 0, dryRun: true, source: 'areview', rows: {}, triage: {} })
    expect(body.receipts.map((r) => [r.sourceId, r.status])).toEqual([['areview-summary', 'unavailable'], ['areview-hand', 'unavailable'], ['areview-outcomes', 'unavailable']])
    expect(existsSync(join(realpathSync(root), 'output'))).toBe(false)
  }, 2 * BASH_TIMEOUT_MS)

  it('read with an unknown source is a usage error listing the sources', () => {
    expect(JSON.parse(run(['read', 'nope', '--dry-run'], { QA_SKILLS_MAIN_ROOT: root }).stdout)).toMatchObject({ exitCode: 1, error: 'USAGE' })
  }, 2 * BASH_TIMEOUT_MS)

  it('read grok without --dry-run is refused in Milestone 1 (collect writes)', () => {
    const result = run(['read', 'grok'], { QA_SKILLS_MAIN_ROOT: root })
    expect(result.status).toBe(1)
    expect(JSON.parse(result.stdout)).toMatchObject({ error: 'USAGE' })
  }, 2 * BASH_TIMEOUT_MS)

  it('an unknown verb exits 1 with a usage error', () => {
    const result = run(['nope'], { QA_SKILLS_MAIN_ROOT: root })
    expect(result.status).toBe(1)
    expect(JSON.parse(result.stdout)).toMatchObject({ exitCode: 1, error: 'UNKNOWN_COMMAND' })
  }, 2 * BASH_TIMEOUT_MS)
})
