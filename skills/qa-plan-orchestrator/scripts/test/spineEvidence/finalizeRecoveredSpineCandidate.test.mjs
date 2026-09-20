import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { finalizeRecoveredSpineCandidate } from '../../lib/spineEvidence/finalizeRecoveredSpineCandidate.mjs'

const dirs = []
const json = (value) => `${JSON.stringify(value, null, 2)}\n`

async function seedRun(featureId) {
  const runDir = await mkdtemp(join(tmpdir(), 'qpo-finalize-recovery-'))
  dirs.push(runDir)
  await mkdir(join(runDir, 'context'), { recursive: true })
  await Promise.all([
    writeFile(join(runDir, 'task.json'), json({ feature_id: featureId, spine_coverage_contract_version: 1 })),
    writeFile(join(runDir, 'run.json'), json({ run_id: featureId })),
    writeFile(join(runDir, 'context', 'spine_source_obligations.json'), json({ obligations: [] })),
  ])
  return runDir
}

async function writeJson(path, value) {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, json(value))
}

const candidate = (featureId) => ({
  feature_key: featureId,
  dimensions: [{ id: 'metric-data-type', values: ['Integer', 'HTML'] }],
  platform_matrix: [{ token: 'Library-Report', modes: ['authoring'] }],
  interactions: [],
  taxonomy_dispositions: [
    { axis: 'object-type', disposition: 'not-applicable', reason: 'not part of this feature' },
    { axis: 'structure-permutation', disposition: 'not-applicable', reason: 'not part of this feature' },
    { axis: 'render-mode', disposition: 'not-applicable', reason: 'not part of this feature' },
    { axis: 'settings-persistence', disposition: 'not-applicable', reason: 'not part of this feature' },
  ],
})

afterEach(async () => {
  while (dirs.length) await rm(dirs.pop(), { recursive: true, force: true })
})

describe('finalizeRecoveredSpineCandidate', () => {
  it('runs normal strict finalization and derives the v2 source-accounting contract', async () => {
    const featureId = 'X-FINALIZE-RECOVERY'
    const runDir = await seedRun(featureId)
    const spine = candidate(featureId)
    const result = await finalizeRecoveredSpineCandidate({
      featureId, runDir, candidateSpine: spine, candidateBindings: { bindings: [] }, priorSpine: null,
      env: { ...process.env, FQPO_PARITY_MAP_DIR: join(runDir, 'parity-map'),
        FQPO_FEATURE_TYPE: 'feature_type=enhancement capability_applicability=not-applicable' },
    })
    expect(result.failures).toEqual([])
    expect(result.spine.spine_contract_version).toBe(2)
    expect(result.spine.source_accounting.map((row) => row.source).sort())
      .toEqual(['capability_matrix', 'sibling_plans', 'taxonomy_backstop'])
  })

  it('rejects resolver-authored source provenance outside the exact current sibling context', async () => {
    const featureId = 'X-FINALIZE-PROVENANCE'
    const runDir = await seedRun(featureId)
    const spine = candidate(featureId)
    spine.dimensions[0].source = 'sibling:999999#page'
    const result = await finalizeRecoveredSpineCandidate({
      featureId, runDir, candidateSpine: spine, candidateBindings: { bindings: [] }, priorSpine: null,
      env: { ...process.env, FQPO_PARITY_MAP_DIR: join(runDir, 'parity-map'),
        FQPO_FEATURE_TYPE: 'feature_type=enhancement capability_applicability=not-applicable' },
    })
    expect(result.failures.join('\n')).toMatch(/SPINE_SIBLING_PROVENANCE_INVALID/)
  })

  it('rejects an uncited selected sibling with exact feedback and accepts its valid token', async () => {
    const featureId = 'X-FINALIZE-SIBLING-CITATION'
    const runDir = await seedRun(featureId)
    const token = 'sibling:123#page'
    await writeJson(join(runDir, 'context', `sibling_plans_${featureId}`, '_fetch.json'), {
      selected: [{ page_id: '123', artifact_ids: ['123#page'] }],
      artifacts: [{ artifact_id: '123#page', status: 'usable', source_token: token, path: 'output/fake-sibling.md' }],
    })
    const env = { ...process.env, FQPO_PARITY_MAP_DIR: join(runDir, 'parity-map'),
      FQPO_FEATURE_TYPE: 'feature_type=enhancement capability_applicability=not-applicable',
      FQPO_ENABLE_SIBLING_PLANS: '1' }
    const uncited = await finalizeRecoveredSpineCandidate({ featureId, runDir,
      candidateSpine: candidate(featureId), candidateBindings: { bindings: [] }, priorSpine: null, env })
    expect(uncited.siblingConsumption).toMatchObject({ code: 'SIBLING_EVIDENCE_NOT_CITED' })
    expect(uncited.siblingFeedback).toContain('sibling:123#page')
    const citedSpine = candidate(featureId)
    citedSpine.dimensions[0].source = token
    const cited = await finalizeRecoveredSpineCandidate({ featureId, runDir,
      candidateSpine: citedSpine, candidateBindings: { bindings: [] }, priorSpine: null, env })
    expect(cited.failures).toEqual([])
  })
})
