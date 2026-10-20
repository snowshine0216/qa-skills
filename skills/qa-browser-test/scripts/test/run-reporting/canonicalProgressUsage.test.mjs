import { afterEach, expect, it } from 'vitest'
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { proseFixture } from '../progress-tracking/proseLifecycle.fixtures.mjs'
import { initializeProgressStore, checkoutProgressShard, promoteProgressShard } from '../../lib/progress-tracking/progressStore.mjs'
import { readProgress } from '../../lib/progress-tracking/progressRepository.mjs'
import { aggregateRunUsage } from '../../lib/run-reporting/runUsageAggregator.mjs'
import { harvestPlannerShardUsage } from '../../lib/run-reporting/usageHarvest.mjs'
import { resolvePromotedOutput } from '../../lib/run-reporting/promotedOutputResolver.mjs'
import { sidecarPathFor } from '../../lib/run-reporting/depClassifierUsageBackfill.mjs'
import { writeRunCostSnapshot } from '../../lib/run-reporting/costSnapshotIo.mjs'

const roots = []
afterEach(async () => { await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))) })

async function fixture(format) {
  const runDir = await mkdtemp(join(tmpdir(), 'qbt-canonical-usage-'))
  roots.push(runDir)
  const supplied = proseFixture()
  const context = format === 'prose' ? supplied : { ...supplied, checkpointPresentation: undefined }
  await mkdir(join(runDir, 'context'))
  await writeFile(join(runDir, 'context/qa_plan_input.md'), context.sourcePlanBytes)
  await writeFile(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(context.coverageManifest))
  const progress = await initializeProgressStore(runDir, context)
  const shard = progress.shards[0]
  const label = `test-plan-shard-${shard.id}`
  const checkout = await checkoutProgressShard(runDir, shard.id, { actor: 'planner' }, context)
  const outputFile = checkout.stagingPath
  await writeFile(join(runDir, 'spawn_manifest_test_plan.json'), JSON.stringify({ requests: [{
    dispatch: { agentName: 'qa-test-planner', args: { label, output_file: outputFile } },
  }] }))
  await writeFile(join(runDir, 'events.jsonl'), '')
  return { runDir, context, progress, shard, label, checkout, outputFile }
}

async function promote(f) {
  await promoteProgressShard(f.runDir, f.checkout, f.context)
  // Completed traces bind the actual promoted output, while manifests keep their original staged path.
  const promoted = resolvePromotedOutput({ runDir: f.runDir, outputFile: f.outputFile, label: f.label })
  await writeFile(join(f.runDir, 'trace.jsonl'), JSON.stringify({ kind: 'llm', lifecycle: 'completed',
    manifest_path: join(f.runDir, 'spawn_manifest_test_plan.json'), output_path: promoted.promotedPath }) + '\n')
  return promoted.promotedPath
}

for (const format of ['prose', 'legacy']) {
  it(`${format}: real backfill and aggregation leave the canonical store readable and retain estimated accounting`, async () => {
    const f = await fixture(format)
    const canonicalPath = await promote(f)
    const before = await readFile(canonicalPath)
    const result = await aggregateRunUsage({ runDir: f.runDir })
    expect(await readdir(join(f.runDir, 'test_progress/shards'))).toEqual(f.progress.shards.map((s) => s.file))
    expect((await readProgress(f.runDir, f.context)).assembledText).toBe(f.progress.assembledText)
    expect(await readFile(canonicalPath)).toEqual(before)
    const sidecar = JSON.parse(await readFile(join(f.runDir, `${f.label}.usage.json`), 'utf8'))
    expect(sidecar.tokens_source).toBe('estimated_backfill')
    expect(sidecar.output_tokens).toBeGreaterThan(0)
    expect(result.canonical.captured_keys.filter((key) => key === f.label)).toHaveLength(1)
    expect(result.canonical.totals.output_tokens).toBe(sidecar.output_tokens)
    expect(result.canonical.totals.tokens_source).toBe('estimated_backfill')
    expect(await aggregateRunUsage({ runDir: f.runDir })).toEqual(result)
  })

  it(`${format}: reported staged usage survives real promotion, trace remap, aggregate and parent stage accounting`, async () => {
    const f = await fixture(format)
    await writeFile(f.outputFile, '## Usage\n- input_tokens: 111\n- output_tokens: 222\n\n' + (await readFile(f.outputFile, 'utf8')))
    const harvested = await harvestPlannerShardUsage({ runDir: f.runDir, shardId: f.shard.id, stagedPath: f.outputFile })
    expect(harvested.sidecarPath).toBe(join(f.runDir, `${f.label}.usage.json`))
    const canonicalPath = await promote(f)
    const result = await aggregateRunUsage({ runDir: f.runDir })
    expect(result.canonical.captured_keys.filter((key) => key === f.label)).toHaveLength(1)
    expect(result.canonical.totals).toMatchObject({ input_tokens: 111, output_tokens: 222, total_tokens: 333 })
    const usage = JSON.parse(await readFile(harvested.sidecarPath, 'utf8'))
    expect(usage.tokens_source).not.toBe('estimated_backfill')
    expect((await readProgress(f.runDir, f.context)).assembledText).toBe(f.progress.assembledText)
    expect(await readFile(canonicalPath, 'utf8')).not.toMatch(/^## Usage/m)
    await writeFile(join(f.runDir, 'events.jsonl'), [
      { kind: 'start', stage: 'test_plan', attempt: 1, timestamp: '2026-10-20T00:00:00Z' },
      { kind: 'end', stage: 'test_plan', attempt: 1, timestamp: '2026-10-20T00:00:01Z' },
    ].map(JSON.stringify).join('\n') + '\n')
    await writeFile(join(f.runDir, 'run_usage.json'), JSON.stringify(result.canonical))
    const report = await writeRunCostSnapshot(f.runDir)
    expect(report.stages.find((stage) => stage.stage === 'test_plan').tokens).toMatchObject({ input: 111, output: 222 })
  })
}

it('keeps existing unknown canonical entries invalid without deleting or relocating them', async () => {
  const f = await fixture('prose')
  await promote(f)
  const invalid = join(f.runDir, 'test_progress/shards', `${f.label}.usage.json`)
  await writeFile(invalid, '{"input_tokens":999}\n')
  await aggregateRunUsage({ runDir: f.runDir })
  await expect(readProgress(f.runDir, f.context)).rejects.toThrow('PROGRESS_DIRECTORY_INVALID')
  expect(await readFile(invalid, 'utf8')).toBe('{"input_tokens":999}\n')
})

it('harvests a reported staging sibling sidecar before promotion without changing its provenance or bytes', async () => {
  const f = await fixture('prose')
  const stagedSidecar = join(f.runDir, '.staging/test_progress', `${f.label}.usage.json`)
  const reported = '{"input_tokens":111,"output_tokens":222,"tokens_source":"agent_reported"}\n'
  await writeFile(stagedSidecar, reported)
  const harvested = await harvestPlannerShardUsage({ runDir: f.runDir, shardId: f.shard.id, stagedPath: f.outputFile })
  expect(harvested.harvested).toBe(true)
  expect(harvested.sidecarPath).toBe(join(f.runDir, `${f.label}.usage.json`))
  await promote(f)
  const result = await aggregateRunUsage({ runDir: f.runDir })
  expect(result.canonical.totals).toMatchObject({ input_tokens: 111, output_tokens: 222, total_tokens: 333 })
  expect(JSON.parse(await readFile(harvested.sidecarPath, 'utf8')).tokens_source).toBe('agent_reported')
  expect(await readFile(stagedSidecar, 'utf8')).toBe(reported)
  expect((await readProgress(f.runDir, f.context)).assembledText).toBe(f.progress.assembledText)
})

it.each(['../escape', '..', '.', 'bad\\label', 'bad/label', 'bad\0label'])('rejects unsafe accounting labels: %s', (label) => {
  expect(() => sidecarPathFor({ label, outputFile: '/run/test_progress/shards/library-01.md' })).toThrow('safe filename segment')
})
