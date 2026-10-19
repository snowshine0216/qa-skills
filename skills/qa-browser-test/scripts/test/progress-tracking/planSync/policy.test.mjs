import { afterEach, describe, expect, it } from 'vitest'
import { readFile, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { resolveExecutionScope } from '../../../lib/scenario-execution/executionScope.mjs'
import { syncPlan } from '../../../lib/progress-tracking/planSync.mjs'
import { buildPlanAccessContext } from '../../../lib/test-plan/planAccessRuntime.mjs'
import { buildProgressHeader, renderUnitScaffold } from '../../../lib/test-plan/progressScaffold.mjs'
import { freezeManifest } from '../../../lib/coverage-contract/manifestFreeze.mjs'
import { fixture, tree, json } from '../planSync.fixtures.mjs'

const runtimeConfig = { QA_LIBRARY_DEFAULT_URL: 'https://synthetic.example/Library', ...Object.fromEntries([1, 2, 3, 4, 5]
  .flatMap((n) => [[`QA_LANE_${n}_USER`, `ai-admin-${n}`], [`QA_LANE_${n}_PASS`, 'never-serialize-this-password']])) }
const planAccess = buildPlanAccessContext({ config: runtimeConfig })
const dirs = []
afterEach(async () => { await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true }))) })
async function setup() {
  const f = await fixture(); dirs.push(f.runDir)
  const header = buildProgressHeader({ manifest: f.manifest, envInfo: { project: 'SYNTHETIC', env: 'test' }, objects: f.objects, planAccess })
  await writeFile(join(f.runDir, 'test_progress/header.md'), header)
  for (const shard of f.progress.shards) {
    const bytes = shard.unit_ids.map((id) => renderUnitScaffold(f.manifest.execution_units.find((unit) => unit.id === id), f.manifest, { planAccess })).join('\n')
    await writeFile(join(f.runDir, 'test_progress/shards', shard.file), bytes)
  }
  return f
}

describe('explicit required Library policy preparation upgrade', () => {
  it('dry-run validates full runtime configuration without writes; apply rebuilds only manifest identity/hash and scope', async () => {
    const f = await setup()
    const before = await tree(f.runDir)
    const options = { requireLibraryPool: true, planAccess, runtimeConfig }
    const preview = await syncPlan(f.runDir, { ...options, dryRun: true })
    expect(await tree(f.runDir)).toEqual(before)
    expect(preview.manifest_hash).not.toBe(f.manifest.content_hash)
    expect(JSON.stringify(preview)).not.toContain('never-serialize-this-password')
    const result = await syncPlan(f.runDir, options)
    expect(result.manifest_hash).toBe(preview.manifest_hash)
    const after = await tree(f.runDir)
    for (const path of Object.keys(before).filter((key) => key.startsWith('test_progress/'))) expect(after[path]).toBe(before[path])
    const manifest = JSON.parse(await readFile(join(f.runDir, 'coverage_execution_manifest.json')))
    const strip = ({ env_build_identity, content_hash, ...rest }) => rest
    expect(strip(manifest)).toEqual(strip(f.manifest))
    expect(manifest.env_build_identity.library_execution_policy).toBe('required-five-ai-admin-v1')
    expect(JSON.stringify(manifest)).not.toContain('never-serialize-this-password')
    expect(JSON.parse(await readFile(join(f.runDir, 'execution_scope.json'))).source_digest).toBe(manifest.content_hash)
  })

  it('preserves a task filter before the first scope freeze during a policy-only upgrade', async () => {
    const f = await setup()
    const taskPath = join(f.runDir, 'task.json')
    const task = JSON.parse(await readFile(taskPath))
    const selectedId = f.manifest.execution_units.find((unit) => unit.kind === 'browser').id
    await writeFile(taskPath, json({ ...task, flags: { ...task.flags, scenario_filter: selectedId } }))
    await syncPlan(f.runDir, { requireLibraryPool: true, planAccess, runtimeConfig })
    const manifest = JSON.parse(await readFile(join(f.runDir, 'coverage_execution_manifest.json')))
    const scope = await resolveExecutionScope({ runDir: f.runDir, expression: selectedId,
      candidates: manifest.execution_units.filter((unit) => unit.kind === 'browser'), sourceDigest: manifest.content_hash })
    expect(scope.selected_ids).toEqual([selectedId])
    expect(JSON.parse(await readFile(taskPath)).flags.scenario_filter).toBe(selectedId)
  })

  it.each(['missing', 'wrong-user', 'serial', 'wrong-count'])('rejects %s configuration before publication', async (kind) => {
    const f = await setup()
    const configs = { missing: { ...runtimeConfig, QA_LANE_5_PASS: '' }, 'wrong-user': { ...runtimeConfig, QA_LANE_5_USER: 'another' },
      serial: { ...runtimeConfig, QA_BROWSER_PARALLEL: 'false' }, 'wrong-count': { ...runtimeConfig, QA_BROWSER_LANES: '4' } }
    const before = await tree(f.runDir)
    await expect(syncPlan(f.runDir, { requireLibraryPool: true, planAccess, runtimeConfig: configs[kind] })).rejects.toMatchObject({ code: 'SYNC_LIBRARY_POOL_INVALID' })
    expect(await tree(f.runDir)).toEqual(before)
  })

  it('requires explicit upgrade/opt-in for mandatory header and refuses builder drift', async () => {
    const f = await setup()
    await expect(syncPlan(f.runDir, { planAccess, runtimeConfig })).rejects.toMatchObject({ code: 'SYNC_LIBRARY_POLICY_REQUIRED' })
    const path = join(f.runDir, 'coverage_execution_manifest.json')
    await writeFile(path, json(freezeManifest({ ...f.manifest, warnings: [] })))
    const before = await tree(f.runDir)
    await expect(syncPlan(f.runDir, { requireLibraryPool: true, planAccess, runtimeConfig })).rejects.toMatchObject({ code: 'SYNC_POLICY_CONTRACT_DRIFT' })
    expect(await tree(f.runDir)).toEqual(before)
  })
})
