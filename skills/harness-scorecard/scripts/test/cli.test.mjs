import { existsSync, mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { BASH_TIMEOUT_MS } from '../../../../test-support/childTimeouts.mjs'
import { withExampleRun } from './readers/areview/fixtureRoot.mjs'
import { formalRoot } from './readers/formal/fixtureRoot.mjs'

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
    const addList = run(['corrections', 'add', '--row', 'fix:direct:TC1', '--set', 'facts.tcs=["TC1","TC2"]', '--reason', 'from PR body'], { QA_SKILLS_MAIN_ROOT: root })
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
    expect(body.results).toHaveLength(137) // 43 Stage 1 (verify.not-testable, SPEC defect-verify-verdicts V1.5; 18 automation-review, with the three task-metric ones and the TC frequency view; on-schedule removed, D4; Grok removed, D6; 4 qa-test-explore outcomes, X7b) + 3 Stage 3 escapes + 54 cost/time (9 skills × 6) + 10 function totals (Feature delivery has none) + 4 turnarounds + 1 run duration + 8 formal + 14 Feature delivery (T3: rework.count, R1; T4: rework.time, rework.by-fixer, moss.wasted; T5: moss.close-reason; T6: regression.after-delivery, customer.by-feature; T7: attribution.checked)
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
      const source = { kind: 'areview-case', ref: 'r', hash: null, readAt: '2026-11-14T00:00:00Z' }
      store.appendRows([{ id: 'pipeline-tc:2026-11-01:JOB:A', lane: 'pipeline-tc', date: '2026-11-01', project: null, view: 'V', job: 'JOB', model: null, source, facts: { origin: 'areview', tc: 'A', triage: 'possible-prod', hand: 'hand-pass', fallbackReason: null, jiraKeys: [] } }], 't')
      store.appendReceipt({ sourceId: 'areview-summary', status: 'ok', quarantined: [] })
      store.appendReceipt({ sourceId: 'areview-hand', status: 'ok', quarantined: [] })
      store.close()
    }
    const precision = () => JSON.parse(run(['status', '--metric', 'areview.prod-precision'], { QA_SKILLS_MAIN_ROOT: root }).stdout).result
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
    const source = { kind: 'areview-case', ref: 'day1', hash: null, readAt: '2026-11-14T00:00:00Z' }
    const tcRow = (id, date, triage) => ({ id: `pipeline-tc:${date}:JOB:${id}`, lane: 'pipeline-tc', date, project: null, view: 'LibraryHome', job: 'JOB', model: null, source, facts: { origin: 'areview', tc: id, triage, hand: null, fallbackReason: null, jiraKeys: [] } })
    store.appendRows([tcRow('A', '2026-11-01', 'script'), tcRow('B', '2026-11-01', 'not-assessed'), tcRow('C', '2026-11-05', 'script')], 't')
    store.appendReceipt({ sourceId: 'areview-summary', status: 'ok', quarantined: [] })
    store.close()

    const all = JSON.parse(run(['status', '--metric', 'areview.coverage', '--trace'], { QA_SKILLS_MAIN_ROOT: root }).stdout)
    expect(all.result).toMatchObject({ state: 'ok', k: 2, n: 3 })
    expect(all.trace.misses.map((t) => t.rowId)).toEqual(['pipeline-tc:2026-11-01:JOB:B'])

    const ranged = JSON.parse(run(['status', '--metric', 'areview.coverage', '--to', '2026-11-02'], { QA_SKILLS_MAIN_ROOT: root }).stdout)
    expect(ranged.result).toMatchObject({ k: 1, n: 2 })

    const bad = run(['status', '--from', '2026-11-05', '--to', '2026-11-01'], { QA_SKILLS_MAIN_ROOT: root })
    expect(bad.status).toBe(1)
    expect(JSON.parse(bad.stdout)).toMatchObject({ error: 'INVALID_FILTER', errors: ['FROM_AFTER_TO'] })
  }, 4 * BASH_TIMEOUT_MS)

  it('read grok is a usage error: the Grok source is removed (SPEC-verify-areview-cost D6)', () => {
    const body = JSON.parse(run(['read', 'grok', '--dry-run'], { QA_SKILLS_MAIN_ROOT: root }).stdout)
    expect(body).toMatchObject({ exitCode: 1, error: 'USAGE' })
    expect(body.message).not.toMatch(/grok/)
  }, 2 * BASH_TIMEOUT_MS)

  it('collect writes the ledger under the primary root (--root is accepted, never read), and status then shows the numbers', () => {
    withExampleRun(root)
    const collected = run(['collect', '--root', join(root, 'no-such-qa-runs'), '--sources', 'areview'], { QA_SKILLS_MAIN_ROOT: root })
    expect(collected.status).toBe(0)
    expect(JSON.parse(collected.stdout)).toMatchObject({ exitCode: 0, written: 4 })
    expect(existsSync(join(realpathSync(root), 'output', 'harness-scorecard', 'ledger.sqlite'))).toBe(true)
    const status = JSON.parse(run(['status', '--metric', 'areview.coverage', '--as-of', '2026-11-23'], { QA_SKILLS_MAIN_ROOT: root }).stdout)
    expect(status.result).toMatchObject({ state: 'ok', k: 3, n: 4 })
  }, 3 * BASH_TIMEOUT_MS)

  it('read skills --dry-run reads the local skill runs under the primary output and writes nothing', () => {
    const result = run(['read', 'skills', '--dry-run'], { QA_SKILLS_MAIN_ROOT: root })
    expect(result.status).toBe(0)
    const body = JSON.parse(result.stdout)
    expect(body).toMatchObject({ exitCode: 0, dryRun: true, source: 'skills', rows: {} })
    expect(body.receipts.map((r) => [r.sourceId, r.status])).toEqual([['qa-wdio-fix-jobs', 'unavailable'], ['qa-test-plan', 'unavailable'], ['qa-test-run', 'unavailable'], ['qa-wdio-author', 'unavailable'], ['qa-test-explore', 'unavailable']])
    expect(existsSync(join(realpathSync(root), 'output', 'harness-scorecard', 'ledger.sqlite'))).toBe(false)
  }, 2 * BASH_TIMEOUT_MS)

  it('read areview --dry-run reads automation-review runs under the primary output and writes nothing', () => {
    const result = run(['read', 'areview', '--dry-run'], { QA_SKILLS_MAIN_ROOT: root })
    expect(result.status).toBe(0)
    const body = JSON.parse(result.stdout)
    expect(body).toMatchObject({ exitCode: 0, dryRun: true, source: 'areview', rows: {}, triage: {} })
    expect(body.receipts.map((r) => [r.sourceId, r.status])).toEqual([['areview-summary', 'unavailable'], ['areview-hand', 'unavailable'], ['areview-outcomes', 'unavailable'], ['areview-fix', 'unavailable']])
    expect(existsSync(join(realpathSync(root), 'output'))).toBe(false)
  }, 2 * BASH_TIMEOUT_MS)

  it('read formal --dry-run summarises the formal records by kind and writes nothing', () => {
    const fixture = formalRoot()
    try {
      const result = run(['read', 'formal', '--dry-run'], { QA_SKILLS_MAIN_ROOT: fixture })
      expect(result.status).toBe(0)
      const body = JSON.parse(result.stdout)
      expect(body).toMatchObject({ exitCode: 0, dryRun: true, source: 'formal', rows: { formal: 41 }, quarantine: { total: 0 } })
      expect(body.kinds).toEqual({ 'tlc-run': 4, coverage: 1, result: 6, 'pbt-run': 5, surface: 1, 'backlog-item': 16, plan: 2, arrow: 3, compare: 1, walks: 1, model: 1 })
      expect(body.receipts.map((r) => [r.sourceId, r.status])).toEqual([['formal-tlc', 'ok'], ['formal-plans', 'ok'], ['formal-pbt', 'ok'], ['formal-base', 'ok']])
      expect(existsSync(join(fixture, 'output', 'harness-scorecard'))).toBe(false)
    } finally {
      rmSync(fixture, { recursive: true, force: true })
    }
  }, 2 * BASH_TIMEOUT_MS)

  it('read with an unknown source is a usage error listing the sources', () => {
    expect(JSON.parse(run(['read', 'nope', '--dry-run'], { QA_SKILLS_MAIN_ROOT: root }).stdout)).toMatchObject({ exitCode: 1, error: 'USAGE' })
  }, 2 * BASH_TIMEOUT_MS)

  it('read without --dry-run is refused (collect writes)', () => {
    const result = run(['read', 'areview'], { QA_SKILLS_MAIN_ROOT: root })
    expect(result.status).toBe(1)
    expect(JSON.parse(result.stdout)).toMatchObject({ error: 'USAGE' })
  }, 2 * BASH_TIMEOUT_MS)

  it('an unknown verb exits 1 with a usage error', () => {
    const result = run(['nope'], { QA_SKILLS_MAIN_ROOT: root })
    expect(result.status).toBe(1)
    expect(JSON.parse(result.stdout)).toMatchObject({ exitCode: 1, error: 'UNKNOWN_COMMAND' })
  }, 2 * BASH_TIMEOUT_MS)
})
