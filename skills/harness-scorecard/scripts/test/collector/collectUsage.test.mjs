import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { collectCommand } from '../../lib/collector/collect.mjs'
import { dataPaths } from '../../../../../lib/scorecard-ledger/paths.mjs'
import { openStore } from '../../lib/ledger/store.mjs'

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), '../fixtures/skill-runs/fix-jobs/LibraryWeb_Report_Sort-20261027')
const FOLDER = 'LibraryWeb_Report_Sort-20261027'
const SID = 'aaaa-1111'
const FIX_ID = 'fix:grok:TC85322:2026-10-27'
const SESSION_ID = `session-usage:claude:${SID}`
const GROK_SID = '0199f3c2-7a41-7d10-9e55-2b8c4f1a6d03'
const GROK_RECEIPT = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../fixtures/grok-usage/session.json'), 'utf8')
const reviewSummary = JSON.stringify({ date: '2026-11-17', overall: { jobs: 5, passed: 3, failed: 2, notAssessed: 0 }, classifications: [
  { class: 'Possible prod failure', view: 'LibraryHome', job: 'JOB_A', buildNumber: 3, testIds: ['TC1001_01'] },
  { class: 'Script issue', view: 'LibraryHome', job: 'JOB_B', buildNumber: 4, testIds: ['TC1002_01'] },
] })
const costLine = JSON.stringify({
  type: 'cost-state', totalCostUSD: 3.25,
  modelUsage: { 'claude-opus-5-5': { inputTokens: 1, outputTokens: 2, cacheReadInputTokens: 3, cacheCreationInputTokens: 4, costUSD: 3.25 } },
})

const CODEX_SID = 'f0f0f0f0-0000-7000-8000-c0de5c0de001' // synthetic: never a real session id
const codexRollout = [
  JSON.stringify({ type: 'session_meta', payload: { id: CODEX_SID, session_id: CODEX_SID } }),
  JSON.stringify({ type: 'turn_context', payload: { model: 'gpt-5.6-sol' } }),
  JSON.stringify({ type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: { input_tokens: 8, cached_input_tokens: 5, cache_write_input_tokens: 0, output_tokens: 2, total_tokens: 10 } } } }),
].join('\n')

describe('collect --sources fixjobs,usage (real temp roots, real sqlite)', () => {
  let main, projects, codexRoot, paths, qaRuns
  // Temp qa-runs, Claude projects and Codex sessions roots: the usage source never reads the home dir.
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

  it('writes the session row, attributes it to the fix row, and fills the model', async () => {
    const out = await collect()
    expect(out).toMatchObject({ exitCode: 0, rejected: 0 })
    expect(out.receipts).toContainEqual({ sourceId: 'usage', status: 'ok', itemsRead: 1 })
    const rows = latest()
    expect(rows[SESSION_ID]).toMatchObject({ lane: 'session-usage', model: 'claude-opus-5-5', facts: { status: 'reported', costUsd: 3.25, attribution: { class: 'single', rowIds: [FIX_ID] } } })
    expect(rows[FIX_ID]).toMatchObject({ model: 'claude-opus-5-5', facts: { usage: { sessions: [SESSION_ID], covered: true, costUsd: 3.25, tokensOnly: false }, modelSource: 'usage' } })
    expect(JSON.stringify(rows)).not.toContain('do not keep')
  })

  it('a second collect writes 0 changed rows', async () => {
    await collect()
    expect(await collect()).toMatchObject({ exitCode: 0, written: 0 })
  })

  it('a deleted log keeps the session row from the cache and retires nothing', async () => {
    await collect()
    rmSync(join(projects, '-proj', `${SID}.jsonl`))
    expect(await collect()).toMatchObject({ exitCode: 0, written: 0, retired: 0 })
    expect(latest()[SESSION_ID].facts).toMatchObject({ status: 'reported', costUsd: 3.25 })
  })

  it('a stamp removed from the output tree: the session row stays as stored (never retired); the run row\'s usage is recomputed from the current stamps', async () => {
    await collect()
    const before = latest()
    rmSync(join(main, 'output', 'qa-wdio-fix-jobs', FOLDER, 'receipts'), { recursive: true })
    expect(await collect()).toMatchObject({ exitCode: 0, retired: 0 })
    const rows = latest()
    expect(rows[SESSION_ID]).toEqual(before[SESSION_ID])
    expect(before[FIX_ID].facts.usage).toBeDefined()
    expect(rows[FIX_ID].facts.usage).toBeUndefined()
    expect(rows[FIX_ID].facts.modelSource).not.toBe('usage')
  })

  it('a partial collect keeps the usage join: run-row sources alone keep the fix row\'s usage and model; usage alone keeps the attribution; each writes 0 rows', async () => {
    await collect()
    const before = latest()
    for (const sources of ['skills', 'fixjobs', 'grok']) {
      expect(await collect(sources), sources).toMatchObject({ exitCode: 0, written: 0, rejected: 0 })
      expect(latest()[FIX_ID], sources).toEqual(before[FIX_ID])
    }
    expect(latest()[FIX_ID]).toMatchObject({ model: 'claude-opus-5-5', facts: { usage: { sessions: [SESSION_ID], covered: true }, modelSource: 'usage' } })
    expect(await collect('usage')).toMatchObject({ exitCode: 0, written: 0, rejected: 0 })
    expect(latest()[SESSION_ID]).toEqual(before[SESSION_ID])
    expect(latest()[SESSION_ID].facts.attribution).toMatchObject({ class: 'single', rowIds: [FIX_ID] })
  })

  it('a codex stamp is read from a rollout under the injected Codex sessions root: tokens-only; a second collect writes 0', async () => {
    writeFileSync(join(main, 'output', 'qa-wdio-fix-jobs', FOLDER, 'receipts', `session-codex-${CODEX_SID}.json`), JSON.stringify({ schema: 1, skill: 'qa-wdio-fix-jobs', runtime: 'codex', sessionId: CODEX_SID, startedAt: '2026-10-27T05:00:00.000Z', endedAt: '2026-10-27T06:00:00.000Z', cwd: '/work' }))
    mkdirSync(join(codexRoot, '2026', '10', '27'), { recursive: true })
    writeFileSync(join(codexRoot, '2026', '10', '27', `rollout-2026-10-27T05-00-00-${CODEX_SID}.jsonl`), codexRollout)
    expect(await collect()).toMatchObject({ exitCode: 0, rejected: 0 })
    expect(latest()[`session-usage:codex:${CODEX_SID}`]).toMatchObject({
      model: 'gpt-5.6-sol', facts: { status: 'tokens-only', costUsd: null, attribution: { class: 'single', rowIds: [FIX_ID] } },
    })
    expect(await collect()).toMatchObject({ exitCode: 0, written: 0 })
  })

  it('a Review Bot receipt in a report folder pays for that day\'s review rows (grok + usage)', async () => {
    putRun('20261117-afternoon/afternoon-review-2026-11-17-summary.json', reviewSummary)
    putRun(`20261117-afternoon/usage/review-${GROK_SID}.json`, GROK_RECEIPT)
    const out = await collect('grok,usage')
    expect(out).toMatchObject({ exitCode: 0, rejected: 0 })
    const rows = latest()
    const session = rows[`session-usage:grok:${GROK_SID}`]
    expect(session).toMatchObject({ date: '2026-11-17', model: 'grok-4.5', facts: { status: 'reported', costUsd: 2.17345, reportDay: '2026-11-17', runs: [{ skill: 'grok-review-bot', runDir: '20261117-afternoon' }] } })
    expect(session.facts.attribution).toMatchObject({ class: 'single', rowIds: ['pipeline-tc:2026-11-17:JOB_A:TC1001_01', 'pipeline-tc:2026-11-17:JOB_B:TC1002_01'] })
    expect(rows['pipeline-tc:2026-11-17:JOB_A:TC1001_01']).toMatchObject({ model: 'grok-4.5', facts: { usage: { covered: true, costUsd: null }, modelSource: 'usage' } })
    expect(JSON.stringify(rows)).not.toContain('PLANTED-PROMPT-TEXT')
  })
})
