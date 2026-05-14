import { describe, it, expect } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildStage2SeedAwarePrompt, assertSeedEntriesPreserved } from '../lib/runStage.mjs'

describe('Stage 2 seed-aware helpers', () => {
  describe('buildStage2SeedAwarePrompt', () => {
    it('returns the from-scratch prompt when no normalized seed file exists', async () => {
      const runDir = mkdtempSync(join(tmpdir(), 's2-'))
      try {
        const prompt = await buildStage2SeedAwarePrompt({
          qaPlanText: 'plan', issueKey: 'X-1', runDir,
          strategyTestRunDir: '/runs/x', envInfo: null,
        })
        expect(prompt).not.toContain('## Seed')
        expect(prompt).toContain('produce a JSON file')
      } finally { rmSync(runDir, { recursive: true, force: true }) }
    })

    it('returns the audit prompt when objects_to_create.seed.normalized.json exists', async () => {
      const runDir = mkdtempSync(join(tmpdir(), 's2-'))
      try {
        writeFileSync(join(runDir, 'objects_to_create.seed.normalized.json'), JSON.stringify({
          strategy_objects: [{ name: 'D', object_type: 'dashboard', source: 'seed' }],
          standalone_files: [], typed_index: { dashboard: ['D'], personal_view: [], document: [], user: [] },
          seed_metadata: {},
        }))
        const prompt = await buildStage2SeedAwarePrompt({
          qaPlanText: 'plan', issueKey: 'X-1', runDir,
          strategyTestRunDir: '/runs/x', envInfo: null,
        })
        expect(prompt).toContain('## Seed')
        expect(prompt).toContain('"D"')
      } finally { rmSync(runDir, { recursive: true, force: true }) }
    })
  })

  describe('assertSeedEntriesPreserved', () => {
    it('passes when every seed name appears in the output', () => {
      const seed = { strategy_objects: [{ name: 'A' }, { name: 'B' }], standalone_files: [{ name: 'f.csv' }] }
      const out = { strategy_objects: [{ name: 'A' }, { name: 'B' }, { name: 'C' }], standalone_files: [{ name: 'f.csv' }] }
      expect(() => assertSeedEntriesPreserved(seed, out)).not.toThrow()
    })

    it('throws with seed_entry_dropped when a seed entry is missing', () => {
      const seed = { strategy_objects: [{ name: 'A' }, { name: 'B' }], standalone_files: [] }
      const out = { strategy_objects: [{ name: 'A' }], standalone_files: [] }
      expect(() => assertSeedEntriesPreserved(seed, out))
        .toThrow(/seed_entry_dropped.*B/)
    })

    it('handles missing arrays defensively', () => {
      expect(() => assertSeedEntriesPreserved({}, {})).not.toThrow()
    })
  })
})
