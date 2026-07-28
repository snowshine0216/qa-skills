import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DESIGN_INGESTION, persistDesignDecision } from '../../lib/design/designMapStore.mjs'
import { applyDesignSeedDecision } from '../../lib/phase0/designSeedGate.mjs'

const URL_A = 'https://x.atlassian.net/wiki/spaces/TPAC/pages/6479348189/Design'
const FID = 'BCIN-8194'

let runDir, mapDir, savedEnv, exitSpy, logs

beforeEach(() => {
  savedEnv = { ...process.env }
  runDir = mkdtempSync(join(tmpdir(), 'design-gate-run-'))
  mapDir = mkdtempSync(join(tmpdir(), 'design-gate-map-'))
  mkdirSync(join(runDir, 'context'), { recursive: true })
  process.env.FQPO_DESIGN_MAP_DIR = mapDir
  delete process.env.FQPO_SEED_CONFLUENCE_URL
  delete process.env.FQPO_DESIGN_INGESTION
  logs = []
  vi.spyOn(console, 'log').mockImplementation((m) => logs.push(String(m)))
  exitSpy = vi.spyOn(process, 'exit').mockImplementation((code) => {
    const err = new Error(`EXIT_${code}`)
    err.exitCode = code
    throw err
  })
})

afterEach(() => {
  process.env = savedEnv
  vi.restoreAllMocks()
  rmSync(runDir, { recursive: true, force: true })
  rmSync(mapDir, { recursive: true, force: true })
})

const traceLines = () => {
  const path = join(runDir, 'trace.jsonl')
  if (!existsSync(path)) return []
  return readFileSync(path, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l))
}
const designStep = () => traceLines().find((r) => r.name === 'design_ingestion')

describe('applyDesignSeedGate — halt', () => {
  it('exits 7 and prints the halt when nothing answers the question', async () => {
    const task = {}
    await expect(applyDesignSeedDecision({ featureId: FID, runDir, task })).rejects.toThrow('EXIT_7')
    expect(exitSpy).toHaveBeenCalledWith(7)
    expect(logs.join('\n')).toContain('HALT_DESIGN_LINK_UNCONFIRMED')
  })

  it('writes no shard when it halts — an unanswered question leaves no answer', async () => {
    await expect(applyDesignSeedDecision({ featureId: FID, runDir, task: {} })).rejects.toThrow('EXIT_7')
    expect(existsSync(join(mapDir, `${FID}.json`))).toBe(false)
  })
})

describe('applyDesignSeedGate — declarations', () => {
  it('--confluence-url seeds the task, persists the shard, and traces the outcome', async () => {
    process.env.FQPO_SEED_CONFLUENCE_URL = URL_A
    const task = {}

    await applyDesignSeedDecision({ featureId: FID, runDir, task })

    expect(task.seed_confluence_url).toBe(URL_A)
    expect(task.requested_source_families).toContain('confluence')
    expect(JSON.parse(readFileSync(join(mapDir, `${FID}.json`), 'utf8')).entry.design_ingestion).toBe('ingest')
    expect(designStep().reason.startsWith('seeded:')).toBe(true)
  })

  it('--no-design records an operator-signed skip and does NOT request the confluence family', async () => {
    process.env.FQPO_DESIGN_INGESTION = 'skipped'
    const task = { requested_source_families: ['jira'] }

    await applyDesignSeedDecision({ featureId: FID, runDir, task })

    expect(task.seed_confluence_url ?? null).toBeNull()
    expect(task.requested_source_families).not.toContain('confluence')
    expect(task.design_ingestion_skipped).toBe(true)
    const entry = JSON.parse(readFileSync(join(mapDir, `${FID}.json`), 'utf8')).entry
    expect(entry.design_ingestion).toBe('skipped')
    expect(entry.decided_by).toBeTruthy()
    expect(entry.decided_at).toBeTruthy()
  })

  // S4's convention: a step reason leads with a machine-readable outcome code, so
  // the reducer can group by path without re-parsing prose.
  it('records a skipped-status step whose reason leads with operator_skipped:', async () => {
    process.env.FQPO_DESIGN_INGESTION = 'skipped'
    await applyDesignSeedDecision({ featureId: FID, runDir, task: {} })
    const step = designStep()
    expect(step.status).toBe('skipped')
    expect(step.reason.startsWith('operator_skipped:')).toBe(true)
  })

  it('records an ok-status step when a design IS ingested', async () => {
    process.env.FQPO_SEED_CONFLUENCE_URL = URL_A
    await applyDesignSeedDecision({ featureId: FID, runDir, task: {} })
    expect(designStep().status).toBe('ok')
  })
})

describe('applyDesignSeedGate — the persisted answer', () => {
  it('a persisted ingest seeds the run without asking again', async () => {
    await persistDesignDecision(mapDir, FID, {
      design_ingestion: DESIGN_INGESTION.INGEST, seed_confluence_url: URL_A,
      decided_by: 'op', decided_at: '2026-07-28T00:00:00.000Z',
    })
    const task = {}

    await applyDesignSeedDecision({ featureId: FID, runDir, task })

    expect(exitSpy).not.toHaveBeenCalled()
    expect(task.seed_confluence_url).toBe(URL_A)
    expect(task.requested_source_families).toContain('confluence')
    expect(designStep().reason.startsWith('shard_ingest:')).toBe(true)
  })

  it('a persisted skip proceeds without asking again', async () => {
    await persistDesignDecision(mapDir, FID, {
      design_ingestion: DESIGN_INGESTION.SKIPPED, decided_by: 'op', decided_at: '2026-07-28T00:00:00.000Z',
    })
    const task = {}

    await applyDesignSeedDecision({ featureId: FID, runDir, task })

    expect(exitSpy).not.toHaveBeenCalled()
    expect(task.design_ingestion_skipped).toBe(true)
    expect(designStep().reason.startsWith('shard_skipped:')).toBe(true)
  })

  it('a run that already carries a seed url is not re-asked', async () => {
    const task = { seed_confluence_url: URL_A }
    await applyDesignSeedDecision({ featureId: FID, runDir, task })
    expect(exitSpy).not.toHaveBeenCalled()
    expect(designStep().reason.startsWith('task_seeded:')).toBe(true)
  })
})

describe('applyDesignSeedGate — eval mode', () => {
  it('is inert under EVAL_FIXTURES_DIR, which supplies its own evidence', async () => {
    process.env.EVAL_FIXTURES_DIR = join(runDir, 'fixtures')
    const task = {}
    await applyDesignSeedDecision({ featureId: FID, runDir, task })
    expect(exitSpy).not.toHaveBeenCalled()
    expect(existsSync(join(mapDir, `${FID}.json`))).toBe(false)
  })
})
