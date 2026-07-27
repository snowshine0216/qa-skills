import { describe, it, expect } from 'vitest'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildStage2SeedAwarePrompt, assertSeedEntriesPreserved } from '../lib/object-provisioning/seedAwarePrompt.mjs'
import { recordVerb } from '../../../strategy-object-inventory/scripts/lib/verbs.mjs'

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

    it('seeds the inventory block when an existing object matches the feature (end-to-end)', async () => {
      const runDir = mkdtempSync(join(tmpdir(), 's2-'))
      const repoRoot = mkdtempSync(join(tmpdir(), 's2-repo-'))
      try {
        await recordVerb({
          repoRoot, envId: 'tec-l-9', scannedAt: '2026-06-22T00:00:00Z',
          object: { name: 'QA-Existing-Dash', object_type: 'dashboard', folder_path: 'Shared Reports/BCED-4819', source: 'created' },
        })
        const prompt = await buildStage2SeedAwarePrompt({
          qaPlanText: 'plan', issueKey: 'BCED-4819', runDir,
          strategyTestRunDir: '/runs/x',
          envInfo: { envs: { bi_web: { urls: { default: 'https://tec-l-9.example.com/MicroStrategy' } } } },
          repoRoot,
        })
        expect(prompt).toContain('## Existing Objects (inventory)')
        expect(prompt).toContain('QA-Existing-Dash')
        expect(prompt).toContain('reused_from_inventory')
      } finally {
        rmSync(runDir, { recursive: true, force: true })
        rmSync(repoRoot, { recursive: true, force: true })
      }
    })

    it('degrades to no inventory block when envInfo has no URL', async () => {
      const runDir = mkdtempSync(join(tmpdir(), 's2-'))
      try {
        const prompt = await buildStage2SeedAwarePrompt({
          qaPlanText: 'plan', issueKey: 'BCED-4819', runDir,
          strategyTestRunDir: '/runs/x', envInfo: null, repoRoot: '/nonexistent',
        })
        expect(prompt).not.toContain('## Existing Objects (inventory)')
      } finally { rmSync(runDir, { recursive: true, force: true }) }
    })
  })

  describe('assertSeedEntriesPreserved', () => {
    it('passes when every seed name appears in the output with source and type preserved', () => {
      const seed = {
        strategy_objects: [{ name: 'A', object_type: 'dashboard', source: 'seed' }, { name: 'B', object_type: 'report', source: 'seed' }],
        standalone_files: [{ name: 'f.csv', source: 'seed' }],
      }
      const out = {
        strategy_objects: [
          { name: 'A', object_type: 'dashboard', source: 'seed' },
          { name: 'B', object_type: 'report', source: 'seed' },
          { name: 'C', object_type: 'dashboard', source: 'audit_inferred' },
        ],
        standalone_files: [{ name: 'f.csv', source: 'seed' }],
      }
      expect(() => assertSeedEntriesPreserved(seed, out)).not.toThrow()
    })

    it('throws when a seed entry source is changed from seed', () => {
      const seed = { strategy_objects: [{ name: 'A', source: 'seed' }], standalone_files: [] }
      const out = { strategy_objects: [{ name: 'A', source: 'audit_inferred' }], standalone_files: [] }
      expect(() => assertSeedEntriesPreserved(seed, out)).toThrow(/seed_entry_dropped.*source changed/)
    })

    it('throws when a seed entry is reclassified from strategy_objects to standalone_files', () => {
      const seed = { strategy_objects: [{ name: 'A', source: 'seed' }], standalone_files: [] }
      const out = { strategy_objects: [], standalone_files: [{ name: 'A', source: 'seed' }] }
      expect(() => assertSeedEntriesPreserved(seed, out)).toThrow(/seed_entry_dropped.*reclassified/)
    })

    it('throws when a seed entry object_type is changed', () => {
      const seed = { strategy_objects: [{ name: 'A', object_type: 'dashboard', source: 'seed' }], standalone_files: [] }
      const out = { strategy_objects: [{ name: 'A', object_type: 'report', source: 'seed' }], standalone_files: [] }
      expect(() => assertSeedEntriesPreserved(seed, out)).toThrow(/seed_entry_dropped.*object_type changed/)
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
