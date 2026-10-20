import { mkdtemp, mkdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { proseFixture } from '../progress-tracking/proseLifecycle.fixtures.mjs'
import { loadState } from '../../lib/run-context/workflowState.mjs'
export async function authoringFixture() {
  const context = proseFixture()
  const runDir = await mkdtemp(join(tmpdir(), 'checkpoint-authoring-'))
  await mkdir(join(runDir, 'context'))
  await writeFile(join(runDir, 'context/qa_plan_input.md'), context.sourcePlanBytes)
  await writeFile(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(context.coverageManifest))
  await writeFile(join(runDir, 'context/environment.json'), '{}')
  await writeFile(join(runDir, 'objects_to_create.json'), JSON.stringify({ strategy_objects: [], standalone_files: [] }))
  const loaded = await loadState(runDir, { runId: 'authoring-test', flags: {} })
  const state = { ...loaded, run: { ...loaded.run, strategy_test_run_dir: join(runDir, 'strategy-test') } }
  await writeFile(join(runDir, 'run.json'), JSON.stringify(state.run))
  return { ...context, runDir, state }
}
export const draftFor = (context, packet) => ({ schema: 'qa-browser-checkpoint-description-draft/v1',
  coverage_manifest_content_hash: context.coverageManifest.content_hash, source_plan_sha256: context.sourcePlanSha256,
  entries: context.checkpointPresentation.entries.filter((e) => packet.checkIds.includes(e.check_id)) })
export async function captureWave(promise) {
  try { return { state: await promise } } catch (error) {
    if (error.type !== 'SpawnSignal') throw error
    const { readFile } = await import('node:fs/promises')
    return JSON.parse(await readFile(error.manifestPath, 'utf8'))
  }
}
