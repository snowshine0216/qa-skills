import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DESIGN_INGESTION, persistDesignDecision, readDesignShard } from '../../lib/design/designMapStore.mjs'
import {
  DESIGN_SEED_EXIT_CODE,
  DESIGN_SEED_OUTCOMES,
  renderDesignSeedHalt,
  resolveDesignSeedDecision,
} from '../../lib/design/designSeedDecision.mjs'

const URL_A = 'https://x.atlassian.net/wiki/spaces/TPAC/pages/6479348189/Design'

describe('renderDesignSeedHalt', () => {
  const text = renderDesignSeedHalt({ featureId: 'BCIN-8194' })

  it('leads with the halt marker and names the phase and feature', () => {
    expect(text.split('\n')[0]).toBe('HALT_DESIGN_LINK_UNCONFIRMED')
    expect(text).toContain('PHASE: phase0')
    expect(text).toContain('FEATURE: BCIN-8194')
  })

  it('offers exactly the two legal remedies', () => {
    expect(text).toContain('--confluence-url')
    expect(text).toContain('--no-design')
  })

  it('says where the answer is persisted and that it is asked once', () => {
    expect(text).toContain('references/design-map/BCIN-8194.json')
    expect(text).toMatch(/ONCE/)
  })

  it('explains the cost of proceeding blind, so the operator can weigh the skip', () => {
    expect(text).toMatch(/wiki retrieval|Jira key alone/i)
  })

  it('uses exit code 7 — 0..6 are already spoken for', () => {
    expect(DESIGN_SEED_EXIT_CODE).toBe(7)
  })
})

describe('resolveDesignSeedDecision', () => {
  const withDir = async (fn) => {
    const dir = mkdtempSync(join(tmpdir(), 'design-seed-'))
    try { return await fn(dir) } finally { rmSync(dir, { recursive: true, force: true }) }
  }

  it('a --confluence-url declaration wins and is persisted', async () => {
    await withDir(async (mapDir) => {
      const decision = await resolveDesignSeedDecision({
        featureId: 'BCIN-1', mapDir, declaredUrl: URL_A, declaredSkip: false,
        decidedBy: 'op', nowIso: '2026-07-28T00:00:00.000Z',
      })
      expect(decision.ok).toBe(true)
      expect(decision.outcome).toBe(DESIGN_SEED_OUTCOMES.SEEDED)
      expect(decision.seedUrl).toBe(URL_A)
      expect((await readDesignShard(mapDir, 'BCIN-1')).design_ingestion).toBe('ingest')
    })
  })

  it('--no-design persists an operator-signed skip', async () => {
    await withDir(async (mapDir) => {
      const decision = await resolveDesignSeedDecision({
        featureId: 'BCIN-1', mapDir, declaredUrl: '', declaredSkip: true,
        decidedBy: 'op', nowIso: '2026-07-28T00:00:00.000Z',
      })
      expect(decision.ok).toBe(true)
      expect(decision.outcome).toBe(DESIGN_SEED_OUTCOMES.OPERATOR_SKIPPED)
      expect(decision.seedUrl).toBeNull()
      const entry = await readDesignShard(mapDir, 'BCIN-1')
      expect(entry.design_ingestion).toBe('skipped')
      expect(entry.decided_by).toBe('op')
    })
  })

  it('halts when nothing has ever been declared, and writes NO shard', async () => {
    await withDir(async (mapDir) => {
      const decision = await resolveDesignSeedDecision({
        featureId: 'BCIN-1', mapDir, declaredUrl: '', declaredSkip: false,
        decidedBy: 'op', nowIso: '2026-07-28T00:00:00.000Z',
      })
      expect(decision.ok).toBe(false)
      expect(decision.haltText).toContain('HALT_DESIGN_LINK_UNCONFIRMED')
      expect(await readDesignShard(mapDir, 'BCIN-1')).toBeNull()
    })
  })

  it('a persisted ingest answers the next run without asking again', async () => {
    await withDir(async (mapDir) => {
      await persistDesignDecision(mapDir, 'BCIN-1', {
        design_ingestion: DESIGN_INGESTION.INGEST, seed_confluence_url: URL_A,
        decided_by: 'op', decided_at: '2026-07-28T00:00:00.000Z',
      })
      const decision = await resolveDesignSeedDecision({
        featureId: 'BCIN-1', mapDir, declaredUrl: '', declaredSkip: false,
        decidedBy: 'op', nowIso: '2026-07-29T00:00:00.000Z',
      })
      expect(decision.ok).toBe(true)
      expect(decision.outcome).toBe(DESIGN_SEED_OUTCOMES.SHARD_INGEST)
      expect(decision.seedUrl).toBe(URL_A)
    })
  })

  it('a persisted skip answers the next run without asking again', async () => {
    await withDir(async (mapDir) => {
      await persistDesignDecision(mapDir, 'BCIN-1', {
        design_ingestion: DESIGN_INGESTION.SKIPPED, decided_by: 'op', decided_at: '2026-07-28T00:00:00.000Z',
      })
      const decision = await resolveDesignSeedDecision({
        featureId: 'BCIN-1', mapDir, declaredUrl: '', declaredSkip: false,
        decidedBy: 'op', nowIso: '2026-07-29T00:00:00.000Z',
      })
      expect(decision.ok).toBe(true)
      expect(decision.outcome).toBe(DESIGN_SEED_OUTCOMES.SHARD_SKIPPED)
      expect(decision.seedUrl).toBeNull()
    })
  })

  it('a task that already carries a seed url needs no shard and no halt', async () => {
    await withDir(async (mapDir) => {
      const decision = await resolveDesignSeedDecision({
        featureId: 'BCIN-1', mapDir, declaredUrl: '', declaredSkip: false, taskSeedUrl: URL_A,
        decidedBy: 'op', nowIso: '2026-07-28T00:00:00.000Z',
      })
      expect(decision.ok).toBe(true)
      expect(decision.outcome).toBe(DESIGN_SEED_OUTCOMES.TASK_SEEDED)
      expect(decision.seedUrl).toBe(URL_A)
    })
  })

  it('a declaration overrides an earlier skip and rewrites the shard', async () => {
    await withDir(async (mapDir) => {
      await persistDesignDecision(mapDir, 'BCIN-1', {
        design_ingestion: DESIGN_INGESTION.SKIPPED, decided_by: 'op', decided_at: '2026-07-28T00:00:00.000Z',
      })
      const decision = await resolveDesignSeedDecision({
        featureId: 'BCIN-1', mapDir, declaredUrl: URL_A, declaredSkip: false,
        decidedBy: 'op', nowIso: '2026-07-29T00:00:00.000Z',
      })
      expect(decision.outcome).toBe(DESIGN_SEED_OUTCOMES.SEEDED)
      expect((await readDesignShard(mapDir, 'BCIN-1')).design_ingestion).toBe('ingest')
    })
  })

  it('refuses a declaration that is not an http url, without writing anything', async () => {
    await withDir(async (mapDir) => {
      await expect(resolveDesignSeedDecision({
        featureId: 'BCIN-1', mapDir, declaredUrl: 'notaurl', declaredSkip: false,
        decidedBy: 'op', nowIso: '2026-07-28T00:00:00.000Z',
      })).rejects.toThrow(/must be an http\/https URL/)
      expect(await readDesignShard(mapDir, 'BCIN-1')).toBeNull()
    })
  })

  it('refuses a url and a skip declared together — they contradict', async () => {
    await withDir(async (mapDir) => {
      await expect(resolveDesignSeedDecision({
        featureId: 'BCIN-1', mapDir, declaredUrl: URL_A, declaredSkip: true,
        decidedBy: 'op', nowIso: '2026-07-28T00:00:00.000Z',
      })).rejects.toThrow(/DESIGN_SEED_CONTRADICTORY_DECLARATION/)
    })
  })

  it('every outcome carries a reason leading with its machine-readable code', async () => {
    await withDir(async (mapDir) => {
      const decision = await resolveDesignSeedDecision({
        featureId: 'BCIN-1', mapDir, declaredUrl: '', declaredSkip: true,
        decidedBy: 'op', nowIso: '2026-07-28T00:00:00.000Z',
      })
      expect(decision.reason.startsWith(`${decision.outcome}:`)).toBe(true)
    })
  })
})
