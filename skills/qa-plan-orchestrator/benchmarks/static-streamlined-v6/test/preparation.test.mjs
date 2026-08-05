import { createHash } from 'node:crypto'
import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { prepareExperiment, validateBaselineManifest, verifyFixtures } from '../lib/preparation.mjs'
import { canonicalPromptBundle } from '../lib/profileContract.mjs'

const sha256 = (value) => createHash('sha256').update(value).digest('hex')

describe('static streamlined preparation', () => {
  it('prepares an immutable portable S6 identity and matrix inventory', async () => {
    const outputRoot = await mkdtemp(join(tmpdir(), 'qpo-v6-prep-'))
    const manifest = await prepareExperiment({ outputRoot, profileId: 'static-s6', trialId: 's6-pilot-1' })
    const profile = JSON.parse(await readFile(join(manifest.run_dir, 'profile.json'), 'utf8'))
    const inventory = JSON.parse(await readFile(join(manifest.run_dir, 'matrix_inventory.json'), 'utf8'))
    const promptTemplates = JSON.parse(await readFile(join(manifest.run_dir, 'prompt_templates.json'), 'utf8'))
    const pinnedInputs = JSON.parse(await readFile(join(manifest.run_dir, 'pinned_inputs.json'), 'utf8'))
    expect(profile).toMatchObject({ profile_id: 'static-s6', profile_revision: 3, cohort_generation: 1, call_budget: 6 })
    expect(profile.prompt_bundle_sha256).toBe(sha256(canonicalPromptBundle(profile.call_sequence, promptTemplates)))
    expect(pinnedInputs.files.map((row) => row.path)).toContain('prompt_templates.json')
    expect(JSON.stringify(promptTemplates)).not.toContain(manifest.run_dir)
    expect(inventory.coordinates).toHaveLength(54)
    expect(inventory.blocking_source_gaps).toHaveLength(2)
    expect(manifest.source_snapshot_sha256).toBe('494820dc299a3c01c3e8eb83c2763b0c89fc02c98fb65b392d1132f45ebe00d0')
    expect(await readFile(join(manifest.run_dir, 'source_snapshot.json'), 'utf8')).not.toContain('/Users/')
  })

  it('accepts revision 3 generation 1, keeps later generations legal, and rejects historical revision 2', async () => {
    const outputRoot = await mkdtemp(join(tmpdir(), 'qpo-v6-revision-'))
    await expect(prepareExperiment({
      outputRoot, profileId: 'static-s4', trialId: 'revision-2', profileRevision: 2,
    })).rejects.toThrow(/revision identity/)
    const prepared = await prepareExperiment({
      outputRoot, profileId: 'static-s4', trialId: 'revision-3', profileRevision: 3,
    })
    expect(JSON.parse(await readFile(join(prepared.run_dir, 'profile.json'), 'utf8')))
      .toMatchObject({ profile_id: 'static-s4', profile_revision: 3, cohort_generation: 1 })
    const generationTwo = await prepareExperiment({
      outputRoot, profileId: 'static-s4', trialId: 'revision-3-generation-2',
      profileRevision: 3, cohortGeneration: 2,
    })
    expect(JSON.parse(await readFile(join(generationTwo.run_dir, 'profile.json'), 'utf8')))
      .toMatchObject({ profile_revision: 3, cohort_generation: 2 })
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
