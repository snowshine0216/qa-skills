import { mkdtemp, mkdir, readFile, writeFile, readdir, lstat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseQaPlan } from '../../lib/test-plan/parseQaPlan.mjs'
import { buildManifest } from '../../lib/coverage-contract/manifestBuilder.mjs'
import { freezeManifest } from '../../lib/coverage-contract/manifestFreeze.mjs'
import { initializeProgressStore } from '../../lib/progress-tracking/progressStore.mjs'
import { installObjectsManifest } from '../../lib/object-provisioning/objectsRepository.mjs'
import { defaultTask } from '../../lib/run-context/workflowState.mjs'
import { sha256Bytes } from '../../../../../lib/canonical-json.mjs'

export const json = (value) => JSON.stringify(value, null, 2) + '\n'
export async function fixture({ source: sourceInput, objects: objectsInput } = {}) {
  const runDir = await mkdtemp(join(tmpdir(), 'qbt-sync-test-'))
  const source = sourceInput ?? await readFile(new URL('../fixtures/coverage-contract-v2/inline_qa_plan.md', import.meta.url), 'utf8')
  const objects = objectsInput ?? JSON.parse(await readFile(new URL('../fixtures/coverage-contract-v2/objects_to_create.json', import.meta.url)))
  const envInfo = { project: 'SYNTHETIC', env: 'test' }
  const manifest = freezeManifest(buildManifest({ parsedPlan: parseQaPlan(source), objectsToCreate: objects, envBuildIdentity: envInfo }))
  await mkdir(join(runDir, 'context'))
  await writeFile(join(runDir, 'context/qa_plan_input.md'), source)
  await writeFile(join(runDir, 'context/environment.json'), json(envInfo))
  await writeFile(join(runDir, 'coverage_execution_manifest.json'), json(manifest))
  await installObjectsManifest(runDir, objects, { expectedFormat: 'missing' })
  const progress = await initializeProgressStore(runDir)
  const task = { ...defaultTask('SYNTHETIC', '', null), scenarios: progress.parsed.scenarios }
  task.stages.test_plan.status = 'completed'
  await writeFile(join(runDir, 'task.json'), json(task))
  await writeFile(join(runDir, 'run.json'), json({ strategy_test_run_dir: '/tmp/synthetic' }))
  return { runDir, source, objects, manifest, progress, path: join(runDir, 'test_progress/shards', progress.shards[0].file) }
}

export async function tree(root, prefix = '') {
  const entries = await readdir(join(root, prefix)).catch(() => [])
  const results = await Promise.all(entries.sort().map(async (entry) => {
    const path = prefix ? `${prefix}/${entry}` : entry
    const info = await lstat(join(root, path))
    if (info.isDirectory()) return tree(root, path)
    return { [path]: sha256Bytes(await readFile(join(root, path))) }
  }))
  return Object.assign({}, ...results)
}
