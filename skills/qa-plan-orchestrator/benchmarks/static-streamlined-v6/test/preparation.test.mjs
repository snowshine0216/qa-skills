import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { prepareExperiment, verifyFixtures } from '../lib/preparation.mjs'

describe('static streamlined preparation', () => {
  it('prepares an immutable portable S6 identity and matrix inventory', async () => {
    const outputRoot = await mkdtemp(join(tmpdir(), 'qpo-v6-prep-'))
    const manifest = await prepareExperiment({ outputRoot, profileId: 'static-s6', trialId: 's6-pilot-1' })
    const profile = JSON.parse(await readFile(join(manifest.run_dir, 'profile.json'), 'utf8'))
    const inventory = JSON.parse(await readFile(join(manifest.run_dir, 'matrix_inventory.json'), 'utf8'))
    expect(profile).toMatchObject({ profile_id: 'static-s6', profile_revision: 1, cohort_generation: 1, call_budget: 6 })
    expect(inventory.coordinates).toHaveLength(90)
    expect(manifest.source_snapshot_sha256).toBe('494820dc299a3c01c3e8eb83c2763b0c89fc02c98fb65b392d1132f45ebe00d0')
    expect(await readFile(join(manifest.run_dir, 'source_snapshot.json'), 'utf8')).not.toContain('/Users/')
  })

  it('refuses fixture digest drift before preparation', async () => {
    const result = await verifyFixtures()
    expect(result.ok).toBe(true)
    expect(result.violations).toEqual([])
  })
})
