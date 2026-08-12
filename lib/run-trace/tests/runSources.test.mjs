import { describe, expect, it } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createManagedRunSource } from '../managedRunSource.mjs'
import { createRunSourceRegistry } from '../runSources.mjs'

const entry = (sourceKind, dashboardKey, runDir) => ({ sourceKind, dashboardKey, runDir })

describe('run source registry', () => {
  it('deduplicates one physical run and rejects ambiguous dashboard coordinates', () => {
    const root = mkdtempSync(join(tmpdir(), 'run-source-registry-'))
    try {
      const one = join(root, 'one')
      const two = join(root, 'two')
      mkdirSync(one)
      mkdirSync(two)
      const managed = {
        list: () => ({ entries: [entry('managed', 'managed-1', one)], errors: [], walkErrors: ['managed unreadable'] }),
        resolve: () => entry('managed', 'shared-key', one),
      }
      const trials = {
        list: () => ({
          entries: [entry('plan-quality-trial', 'trial-1', one), entry('plan-quality-trial', 'trial-2', two)],
          errors: ['partial trial rejected'],
        }),
        resolve: () => entry('plan-quality-trial', 'shared-key', two),
      }
      const registry = createRunSourceRegistry([managed, trials])

      expect(registry.list({}).entries).toEqual([
        entry('managed', 'managed-1', one), entry('plan-quality-trial', 'trial-2', two),
      ])
      expect(registry.list({}).errors).toEqual(['partial trial rejected'])
      expect(registry.list({}).walkErrors).toEqual(['managed unreadable'])
      expect(() => registry.resolve({}, { runId: 'shared-key' })).toThrow(/ambiguous/i)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('deduplicates different path spellings of the same physical directory', () => {
    const root = mkdtempSync(join(tmpdir(), 'run-source-registry-'))
    try {
      const physical = join(root, 'physical')
      const alias = join(root, 'alias')
      mkdirSync(physical)
      symlinkSync(physical, alias, 'dir')
      const source = path => ({ list: () => ({ entries: [entry('source', path, path)], errors: [] }) })

      expect(createRunSourceRegistry([source(physical), source(alias)]).list({}).entries).toHaveLength(1)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('preserves managed resolution for an existing symlinked run path', () => {
    const root = mkdtempSync(join(tmpdir(), 'managed-run-source-'))
    try {
      const physical = join(root, 'physical')
      const runDir = join(root, 'output/skill/FEATURE/runs/run-1')
      mkdirSync(physical)
      mkdirSync(join(root, 'output/skill/FEATURE/runs'), { recursive: true })
      symlinkSync(physical, runDir, 'dir')

      expect(createManagedRunSource().resolve({ mainRoot: root }, {
        skill: 'skill', feature: 'FEATURE', runId: 'run-1',
      })).toMatchObject({ sourceKind: 'managed', runDir })
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('reserves synthetic plan-quality keys from managed discovery and resolution', () => {
    const root = mkdtempSync(join(tmpdir(), 'managed-run-source-'))
    try {
      const runDir = join(root, 'output/qa-plan-orchestrator/BCVE-6124/runs/pq-campaign--BCVE-6124--lane--t1--a1')
      mkdirSync(runDir, { recursive: true })
      const source = createManagedRunSource({ collectRows: () => ({ rows: [{
        skill: 'qa-plan-orchestrator', feature: 'BCVE-6124',
        run_id: 'pq-campaign--BCVE-6124--lane--t1--a1', run_dir: runDir,
      }], walkErrors: [] }) })

      expect(source.list({}).entries).toEqual([])
      expect(source.list({}).errors.join(' ')).toMatch(/reserved/i)
      expect(source.resolve({ mainRoot: root }, {
        skill: 'qa-plan-orchestrator', feature: 'BCVE-6124', runId: 'pq-campaign--BCVE-6124--lane--t1--a1',
      })).toBeNull()
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('surfaces canonicalization failures instead of silently keeping an undeduplicated path', () => {
    const result = createRunSourceRegistry([{
      list: () => ({ entries: [entry('plan-quality-trial', 'missing', '/definitely/missing/run')], errors: [] }),
    }]).list({})

    expect(result.entries).toEqual([])
    expect(result.errors.join(' ')).toMatch(/source rejected.*definitely\/missing/i)
  })
})
