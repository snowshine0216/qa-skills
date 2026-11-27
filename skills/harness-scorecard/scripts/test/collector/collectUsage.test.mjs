import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { collectCommand } from '../../lib/collector/collect.mjs'
import { dataPaths } from '../../../../../lib/scorecard-ledger/paths.mjs'
import { openStore } from '../../lib/ledger/store.mjs'
import { sessionRow } from '../metrics/costFixtures.mjs'

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), '../fixtures/skill-runs/fix-jobs/LibraryWeb_Report_Sort-20261027')
const FOLDER = 'LibraryWeb_Report_Sort-20261027'
const SID = 'aaaa-1111'
// The fixture's task carries a Fix Bot signal; with the Grok Fix Bot removed it is a direct fix (D6).
const FIX_ID = 'fix:direct:TC85322:2026-10-27'
const SESSION_ID = `session-usage:claude:${SID}`
const costLine = JSON.stringify({
  type: 'cost-state', totalCostUSD: 3.25,
  modelUsage: { 'claude-opus-5-5': { inputTokens: 1, outputTokens: 2, cacheReadInputTokens: 3, cacheCreationInputTokens: 4, costUSD: 3.25 } },
})

describe('collect --sources fixjobs,usage (real temp roots, real sqlite)', () => {
  let main, projects, codexRoot, paths, qaRuns
  // Temp Claude projects and Codex sessions roots: the usage source never reads the home dir. --root (the
  // retired Grok qa-runs folder) is still passed, to show it is accepted and never read.
  const collect = (sources = 'fixjobs,usage') => collectCommand(paths, ['--sources', sources, '--root', qaRuns], { claudeProjectsRoot: projects, codexSessionsRoot: codexRoot })
  const putRun = (rel, body) => { mkdirSync(join(qaRuns, rel, '..'), { recursive: true }); writeFileSync(join(qaRuns, rel), body) }
  const latest = () => {
    const store = openStore(paths.store)
    try {
      return Object.fromEntries(store.latestRows().map((r) => [r.id, r]))
    } finally {
      store.close()
    }
  }

  beforeEach(() => {
    main = mkdtempSync(join(tmpdir(), 'hs-usage-main-'))
    projects = mkdtempSync(join(tmpdir(), 'hs-usage-projects-'))
    codexRoot = mkdtempSync(join(tmpdir(), 'hs-usage-codex-'))
    qaRuns = join(main, 'qa-runs')
    mkdirSync(qaRuns)
    paths = dataPaths(main)
    const runDir = join(main, 'output', 'qa-wdio-fix-jobs', FOLDER)
    cpSync(FIXTURE, runDir, { recursive: true })
    mkdirSync(join(runDir, 'receipts'))
    writeFileSync(join(runDir, 'receipts', `session-claude-${SID}.json`), JSON.stringify({ schema: 1, skill: 'qa-wdio-fix-jobs', runtime: 'claude', sessionId: SID, startedAt: '2026-10-27T03:00:00.000Z', endedAt: '2026-10-27T04:00:00.000Z', cwd: '/work' }))
    mkdirSync(join(projects, '-proj'))
    writeFileSync(join(projects, '-proj', `${SID}.jsonl`), `{"type":"user","message":"do not keep"}\n${costLine}\n`)
  })
  afterEach(() => [main, projects, codexRoot].forEach((dir) => rmSync(dir, { recursive: true, force: true })))

  // T37: qa-wdio-fix-jobs is adopted, so its stamp is skipped: collect reads no log and writes no usage row.
  it('an adopted stamp writes no session row and the fix row gets no usage; the usage receipt reads 0 stamps', async () => {
    const out = await collect()
    expect(out).toMatchObject({ exitCode: 0, rejected: 0 })
    expect(out.receipts).toContainEqual({ sourceId: 'usage', status: 'ok', itemsRead: 0 })
    const rows = latest()
    expect(rows[SESSION_ID]).toBeUndefined()
    expect(rows[FIX_ID]).toBeDefined()
    expect(rows[FIX_ID].facts.usage).toBeUndefined()
    expect(rows[FIX_ID].facts.modelSource).not.toBe('usage')
    expect(JSON.stringify(rows)).not.toContain('do not keep')
  })

  it('a second collect writes 0 changed rows', async () => {
    await collect()
    expect(await collect()).toMatchObject({ exitCode: 0, written: 0 })
  })

  // What a collect does to the history already in the ledger (T37 report). T40 removed the usage-lane carry-over:
  // a stored session row is never joined again, so a collect with or without usage leaves the fix row the same.
  describe('a session row stored before T37', () => {
    const RUN_DIR = `qa-wdio-fix-jobs/${FOLDER}`
    const stored = () => sessionRow(SID, [FIX_ID], { costUsd: 3.25, date: '2026-10-27', runs: [{ skill: 'qa-wdio-fix-jobs', runDir: RUN_DIR }] })
    const seed = () => {
      const store = openStore(paths.store)
      try {
        store.appendRows([stored()], '2026-11-20T00:00:00.000Z')
      } finally {
        store.close()
      }
    }

    it('stays as stored and is never retired; a full collect reads no session, so the fix row has no usage', async () => {
      seed()
      expect(await collect()).toMatchObject({ exitCode: 0, rejected: 0, retired: 0 })
      const rows = latest()
      expect(rows[SESSION_ID].facts).toMatchObject({ status: 'reported', costUsd: 3.25 })
      expect(rows[FIX_ID].facts.usage).toBeUndefined()
    })

    it('a collect that does not read usage leaves the session as stored and writes nothing: no flip-flop', async () => {
      seed()
      await collect()
      const before = latest()
      expect(await collect('fixjobs')).toMatchObject({ exitCode: 0, rejected: 0, written: 0 })
      expect(latest()[FIX_ID]).toEqual(before[FIX_ID])
      expect(latest()[FIX_ID].facts.usage).toBeUndefined()
      expect(latest()[SESSION_ID]).toEqual(before[SESSION_ID])
    })
  })

  // T40: the fix row links the task-metric record of its run folder, the same with or without the usage source.
  describe('a qa-wdio-fix-jobs record in the run folder', () => {
    const record = () => ({
      schema: 'qa-task-metrics/v1', skill: 'qa-wdio-fix-jobs', task_id: `wdio_fix:${FOLDER}:a265901d`, run_id: FOLDER, task_type: 'wdio_fix_run',
      model: 'claude-opus-5-5', harness_version: 'unknown', product_area: 'unknown', build_id: null, platform_version: null,
      agent_verdict: 'done', reference_verdict: null, evidence: ['work/fix_plan.json'], round_id: `${FOLDER}@a265901d`, attempt: 1,
      attempts: [{ n: 1, kind: 'session', outcome: 'done', started_at: '2026-10-27T03:00:00.000Z', ended_at: '2026-10-27T04:00:00.000Z', model: 'claude-opus-5-5', elapsed_seconds: 3600, llm_cost_usd: 3.25 }],
      human_intervention_minutes: 0, elapsed_seconds: 3600, llm_cost_usd: 3.25, llm_cost_source: 'transcript',
      evaluation: { outcome_correct: null, evidence_sufficient: null, failure_category: null }, context: { folder: FOLDER }, recorded_at: '2026-10-27T04:00:00.000Z',
    })
    const putRecord = () => {
      const dir = join(main, 'output', 'qa-wdio-fix-jobs', FOLDER, 'metrics')
      mkdirSync(dir, { recursive: true })
      writeFileSync(join(dir, `wdio_fix_${FOLDER}.json`), JSON.stringify(record()))
    }

    it('a collect reading the record links the fix row with its cost and model; every later collect, with or without usage, writes 0 rows', async () => {
      putRecord()
      expect(await collect('fixjobs,usage,taskmetrics')).toMatchObject({ exitCode: 0, rejected: 0 })
      const rows = latest()
      const recordId = Object.values(rows).find((r) => r.lane === 'task-metric').id
      expect(rows[FIX_ID]).toMatchObject({ model: 'claude-opus-5-5', facts: { records: { ids: [recordId], costUsd: 3.25 }, modelSource: 'record' } })
      expect(rows[FIX_ID].facts.usage).toBeUndefined()
      for (const sources of ['fixjobs', 'usage', 'taskmetrics', 'fixjobs,usage', 'fixjobs,usage,taskmetrics']) {
        expect(await collect(sources)).toMatchObject({ exitCode: 0, rejected: 0, written: 0 })
      }
      expect(latest()[FIX_ID]).toEqual(rows[FIX_ID])
    })
  })

  it('a Grok bot usage receipt under the --root folder is never read (SPEC-verify-areview-cost §4.2)', async () => {
    putRun('20261117-afternoon/usage/review-0199f3c2-7a41-7d10-9e55-2b8c4f1a6d03.json', JSON.stringify({ session: { primaryModelId: 'grok-4.5', inputTokens: 1, cachedReadTokens: 0, outputTokens: 1, cacheCreationTokens: 0, costUsdTicks: 1e10 } }))
    const out = await collect('usage')
    expect(out).toMatchObject({ exitCode: 0, rejected: 0 })
    expect(out.receipts).toContainEqual({ sourceId: 'usage', status: 'ok', itemsRead: 0 })
    expect(Object.keys(latest()).filter((id) => id.startsWith('session-usage:grok:'))).toEqual([])
  })
})
