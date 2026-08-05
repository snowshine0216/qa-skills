import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { prepareExperiment, validateBaselineManifest, verifyFixtures } from '../lib/preparation.mjs'

describe('static streamlined preparation', () => {
  it('prepares an immutable portable S6 identity and matrix inventory', async () => {
    const outputRoot = await mkdtemp(join(tmpdir(), 'qpo-v6-prep-'))
    const manifest = await prepareExperiment({ outputRoot, profileId: 'static-s6', trialId: 's6-pilot-1' })
    const profile = JSON.parse(await readFile(join(manifest.run_dir, 'profile.json'), 'utf8'))
    const inventory = JSON.parse(await readFile(join(manifest.run_dir, 'matrix_inventory.json'), 'utf8'))
    expect(profile).toMatchObject({ profile_id: 'static-s6', profile_revision: 2, cohort_generation: 1, call_budget: 6 })
    expect(inventory.coordinates).toHaveLength(54)
    expect(inventory.blocking_source_gaps).toHaveLength(2)
    expect(manifest.source_snapshot_sha256).toBe('494820dc299a3c01c3e8eb83c2763b0c89fc02c98fb65b392d1132f45ebe00d0')
    expect(await readFile(join(manifest.run_dir, 'source_snapshot.json'), 'utf8')).not.toContain('/Users/')
  })

  it('accepts revision 2 and rejects revision 1 for new runs', async () => {
    const outputRoot = await mkdtemp(join(tmpdir(), 'qpo-v6-revision-'))
    await expect(prepareExperiment({
      outputRoot, profileId: 'static-s4', trialId: 'revision-1', profileRevision: 1,
    })).rejects.toThrow(/revision identity/)
    const prepared = await prepareExperiment({
      outputRoot, profileId: 'static-s4', trialId: 'revision-2', profileRevision: 2,
    })
    expect(JSON.parse(await readFile(join(prepared.run_dir, 'profile.json'), 'utf8')))
      .toMatchObject({ profile_id: 'static-s4', profile_revision: 2, cohort_generation: 1 })
  })

  it('refuses fixture digest drift before preparation', async () => {
    const result = await verifyFixtures()
    expect(result.ok).toBe(true)
    expect(result.violations).toEqual([])
  })

  it('rejects a baseline manifest that drifts from the independently pinned contract', async () => {
    const root = new URL('../fixtures/', import.meta.url)
    const baselines = JSON.parse(await readFile(new URL('baselines.json', root), 'utf8'))
    const missing = structuredClone(baselines)
    missing.artifacts.pop()
    expect(validateBaselineManifest(missing)).toContain('baseline manifest does not match the pinned artifact contract')
    const rewritten = structuredClone(baselines)
    rewritten.artifacts[0].sha256 = '0'.repeat(64)
    expect(validateBaselineManifest(rewritten)).toContain('baseline manifest does not match the pinned artifact contract')
  })
})
