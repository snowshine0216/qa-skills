import { afterEach, expect, it } from 'vitest'
import { mkdtemp, rm, readFile, realpath, writeFile, mkdir, cp, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { migrationFixture, writeJson } from './fixtures/checkpoint-presentation/migrationFixture.mjs'
import { previewCheckpointMigration, applyCheckpointMigration, recoverCheckpointMigration } from '../../lib/run-artifacts/checkpointMigration.mjs'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { readProgress } from '../../lib/progress-tracking/progressRepository.mjs'
import { mutateProgressUnit } from '../../lib/progress-tracking/progressStore.mjs'
import { updateCheckBoxById } from '../../lib/progress-tracking/progressMdWriter.mjs'
import { appendCheckEvent } from '../../lib/coverage-contract/checkJournal.mjs'
const roots = []
afterEach(async () => { await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))) })
async function fixture() {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'checkpoint-migration-')))
  roots.push(root)
  return migrationFixture(root)
}

it('previews a complete reviewed prose generation without changing the legacy source', async () => {
  const f = await fixture()
  const old = await readProgress(f.runDir)
  const source = await readFile(join(f.runDir, 'test_progress/shards/library-01.md'))
  const receipt = await previewCheckpointMigration(f.runDir, f)
  const candidate = await readProgress(f.output)
  expect(receipt.schema).toBe('qa-browser-checkpoint-migration/v1')
  expect(receipt.apply_ready).toBe(true)
  expect(candidate.parsed.scenarios.flatMap((s) => s.checks).map((c) => c.check_id)).toEqual(old.parsed.scenarios.flatMap((s) => s.checks).map((c) => c.check_id))
  expect(candidate.assembledText).toContain('Open Sort; the Sort panel appears.')
  expect(await readFile(join(f.runDir, 'test_progress/shards/library-01.md'))).toEqual(source)
  expect(receipt.comparison.check_ids_equal).toBe(true)
  expect(receipt.comparison.check_statuses_equal).toBe(true)
})

it.each(['source', 'live', 'history', 'candidate', 'review'])('rejects changed %s bytes after preview', async (kind) => {
  const f = await fixture()
  await previewCheckpointMigration(f.runDir, f)
  const paths = { source: join(f.runDir, 'context/qa_plan_input.md'), live: join(f.runDir, 'test_progress/shards/library-01.md'),
    history: join(f.runDir, 'events.jsonl'), candidate: join(f.output, 'test_progress/header.md'), review: f.reviewArtifact }
  await writeFile(paths[kind], 'Changed input, never authorized by a preview.\n')
  await expect(applyCheckpointMigration(f.runDir, { candidate: join(f.output, 'checkpoint-migration.json') })).rejects.toBeDefined()
  expect((await readFile(join(f.runDir, 'test_progress/manifest.json'), 'utf8')).includes('checkpoint_presentation')).toBe(false)
})

it.each(['in_progress', 'dispatch', 'authentication'])('refuses publication with an active %s owner', async (kind) => {
  const f = await fixture()
  if (kind === 'in_progress') await writeJson(join(f.runDir, 'task.json'), { stages: { review: { status: 'in_progress' } } })
  if (kind === 'dispatch') {
    await mkdir(join(f.runDir, 'dispatch'))
    await writeJson(join(f.runDir, 'dispatch/stage_pool_requests.json'), [{ unit_kind: 'scenario', unit_id: f.context.coverageManifest.execution_units[0].id, generation: 1 }])
  }
  if (kind === 'authentication') await writeJson(join(f.runDir, 'lane_auth_inflight.json'), { active: true })
  await previewCheckpointMigration(f.runDir, f)
  await expect(applyCheckpointMigration(f.runDir, { candidate: join(f.output, 'checkpoint-migration.json') })).rejects.toThrow('CHECKPOINT_MIGRATION_BUSY')
})

it.each(['intent', 'archived', 'swapped', 'snapshots', 'pointers', 'pointer:task.json'])('recovers migration interruption at %s and repeated recovery', async (faultPoint) => {
  const f = await fixture()
  await mkdir(join(f.runDir, 'scenarios/history'), { recursive: true })
  await writeFile(join(f.runDir, 'scenarios/history/evidence.txt'), 'Historical evidence bytes.\n')
  await previewCheckpointMigration(f.runDir, f)
  await expect(applyCheckpointMigration(f.runDir, { candidate: join(f.output, 'checkpoint-migration.json'), faultPoint })).rejects.toThrow('CHECKPOINT_FAULT')
  await expect(readProgress(f.runDir)).rejects.toThrow('CHECKPOINT_RECOVERY_REQUIRED')
  expect((await recoverCheckpointMigration(f.runDir)).recovered).toBe(true)
  expect((await recoverCheckpointMigration(f.runDir)).recovered).toBe(false)
  const progress = await readProgress(f.runDir)
  expect(!!progress.checkpointPresentation).toBe(!['intent', 'archived'].includes(faultPoint))
  expect(await readFile(join(f.runDir, 'scenarios/history/evidence.txt'), 'utf8')).toBe('Historical evidence bytes.\n')
  expect((await applyCheckpointMigration(f.runDir, { candidate: join(f.output, 'checkpoint-migration.json') })).publication_state).toBe(['intent', 'archived'].includes(faultPoint) ? 'published' : 'already_published')
})

it.each(['sync_plan_recovery.json', 'checkpoint_generation_recovery.json'])('keeps unresolved %s visible before preview', async (name) => {
  const f = await fixture()
  await writeJson(join(f.runDir, name), {})
  await expect(previewCheckpointMigration(f.runDir, f)).rejects.toThrow('RECOVERY_REQUIRED')
})

it.each(['occupied', 'symlink', 'traversal', 'inside'])('rejects %s destination without touching foreign bytes', async (kind) => {
  const f = await fixture()
  const foreign = join(f.runDir, 'foreign.txt')
  await writeFile(foreign, 'Retain foreign bytes.\n')
  if (kind === 'occupied') await mkdir(f.output)
  if (kind === 'symlink') await symlink(f.runDir, f.output)
  const output = kind === 'traversal' ? `${f.output}/../preview2` : kind === 'inside' ? join(f.runDir, 'preview') : f.output
  await expect(previewCheckpointMigration(f.runDir, { ...f, output })).rejects.toThrow('CHECKPOINT_MIGRATION_')
  expect(await readFile(foreign, 'utf8')).toBe('Retain foreign bytes.\n')
})

it('keeps structural drift separate from the verified historical identity replay', async () => {
  const f = await fixture()
  const work = join(f.runDir, 'work')
  await mkdir(join(work, 'originals'), { recursive: true })
  const descriptor = JSON.parse(await readFile(join(f.runDir, 'test_progress/manifest.json'), 'utf8'))
  const originals = await Promise.all(descriptor.shards.map(async (shard) => {
    const path = join(f.runDir, 'test_progress/shards', shard.file)
    const bytes = await readFile(path)
    await cp(path, join(work, 'originals', shard.file))
    return { file: shard.file, bytes: bytes.length, sha256: sha256Bytes(bytes) }
  }))
  const historicalOriginals = join(work, 'originals.json')
  await writeJson(historicalOriginals, { run: f.runDir, originals })
  const path = join(f.runDir, 'test_progress/shards/library-01.md')
  const drift = (await readFile(path, 'utf8')).replace(/^<!-- unit: .* -->\n/gm, '').replace(/^- \[[^\]]\] `[^`]+`.*\n/gm, '').replaceAll('**Status:** pending', '**Status:** skipped')
  await writeFile(path, drift)
  const receipt = await previewCheckpointMigration(f.runDir, { ...f, historicalOriginals })
  expect(receipt.baseline).toBe('verified_historical_originals')
  expect(receipt.apply_ready).toBe(false)
  expect(receipt.counts.checks).toBe(2)
  expect((await readProgress(f.output)).parsed.scenarios.flatMap((s) => s.checks)).toHaveLength(2)
  await expect(applyCheckpointMigration(f.runDir, { candidate: join(f.output, 'checkpoint-migration.json') })).rejects.toThrow('CHECKPOINT_MIGRATION_ADOPTION_BLOCKED')
  expect(await readFile(path, 'utf8')).toBe(drift)
})

it.each(['header', 'manifest', 'schema'])('refuses unsupported %s changes without normalizing the source', async (kind) => {
  const f = await fixture()
  if (kind === 'header') await writeFile(join(f.runDir, 'test_progress/header.md'), 'Unreviewed header.\n')
  if (kind === 'manifest') await writeJson(join(f.runDir, 'coverage_execution_manifest.json'), { ...f.context.coverageManifest, dependencies: [{ changed: true }] })
  if (kind === 'schema') await writeJson(f.presentation, { ...f.context.checkpointPresentation, schema: 'qa-browser-checkpoint-prose-revision/v1', runtime_supported: false })
  await expect(previewCheckpointMigration(f.runDir, f)).rejects.toBeDefined()
})

it('refuses to manufacture history when saved journal outcomes disagree with glyphs', async () => {
  const f = await fixture()
  const unit = f.context.coverageManifest.execution_units[0]
  await mkdir(join(f.runDir, 'scenarios', unit.id), { recursive: true })
  await writeJson(join(f.runDir, 'scenarios', unit.id, 'check_journal.json'), [{ check_id: f.context.coverageManifest.checks[0].check_id,
    status: 'pass', attempt: 1, generation: 1, evidence: 'Recorded historical result.', timestamp: '2026-01-01T00:00:00Z' }])
  await expect(previewCheckpointMigration(f.runDir, f)).rejects.toThrow('CHECKPOINT_MIGRATION_HISTORY_CONFLICT')
})

it.each(['archived', 'swapped'])('rejects source drift while recovering a %s interruption', async (faultPoint) => {
  const f = await fixture()
  await previewCheckpointMigration(f.runDir, f)
  await expect(applyCheckpointMigration(f.runDir, { candidate: join(f.output, 'checkpoint-migration.json'), faultPoint })).rejects.toThrow('CHECKPOINT_FAULT')
  await writeFile(join(f.runDir, 'context/qa_plan_input.md'), `${f.context.sourcePlanBytes}\nChanged source.\n`)
  await expect(recoverCheckpointMigration(f.runDir)).rejects.toBeDefined()
  await writeFile(join(f.runDir, 'context/qa_plan_input.md'), f.context.sourcePlanBytes)
  expect((await recoverCheckpointMigration(f.runDir)).recovered).toBe(true)
})

it('renders every known checkpoint reference in human Setup and comments as unit-qualified prose', async () => {
  const f = await fixture()
  const path = join(f.runDir, 'test_progress/shards/library-01.md')
  const [first, second] = f.context.coverageManifest.checks
  const productId = 'deadbeef'.repeat(8)
  const reference = `1. [ ] For \`${first.check_id}\`, retain product object ${productId}; compare the case ${second.check_id}.\n<!-- Reference ${first.check_id} -->\n`
  await writeFile(path, (await readFile(path, 'utf8')).replace('**Setup:**\n', `**Setup:**\n${reference}`))
  const original = await readFile(path)
  const receipt = await previewCheckpointMigration(f.runDir, f)
  const candidate = await readProgress(f.output)
  for (const check of f.context.coverageManifest.checks) expect(candidate.assembledText).not.toContain(check.check_id)
  expect(candidate.assembledText).toContain(productId)
  expect(candidate.assembledText).toContain(`(${second.unit_id})`)
  expect(candidate.assembledText).toContain(f.context.checkpointPresentation.entries[1].text)
  expect(receipt.human_references.replaced).toBe(3)
  expect(receipt.human_references.remaining_known_ids).toBe(0)
  expect(await readFile(path)).toEqual(original)
})

it('retains a prior PASS journal and glyph as history while withholding prose execution credit', async () => {
  const f = await fixture()
  const check = f.context.coverageManifest.checks[0]
  await mutateProgressUnit(f.runDir, check.unit_id, 'runtime', (text) => updateCheckBoxById(text, check.check_id, 'pass'))
  const directory = join(f.runDir, 'scenarios', check.unit_id)
  await mkdir(directory, { recursive: true })
  await writeJson(join(directory, 'check_journal.json'), appendCheckEvent([], { check_id: check.check_id, status: 'pass', evidence: 'Synthetic historical observation.', ts: '2026-01-01T00:00:00Z' }))
  await writeJson(join(directory, 'result.json'), { status: 'pending', check_results: [{ check_id: check.check_id, status: 'pass' }] })
  const history = await readFile(join(directory, 'check_journal.json'))
  const result = await readFile(join(directory, 'result.json'))
  await previewCheckpointMigration(f.runDir, f)
  await applyCheckpointMigration(f.runDir, { candidate: join(f.output, 'checkpoint-migration.json') })
  const row = (await readProgress(f.runDir)).parsed.scenarios.flatMap((s) => s.checks).find((row) => row.check_id === check.check_id)
  expect(row).toMatchObject({ status: 'pass', credit_status: 'pending', presentation_compatibility: 'unknown' })
  expect(await readFile(join(directory, 'check_journal.json'))).toEqual(history)
  expect(await readFile(join(directory, 'result.json'))).toEqual(result)
})

it('publishes a whole reviewed generation and invalidates approval without rewriting history', async () => {
  const f = await fixture()
  await previewCheckpointMigration(f.runDir, f)
  const result = await applyCheckpointMigration(f.runDir, { candidate: join(f.output, 'checkpoint-migration.json') })
  expect(result.publication_state).toBe('published')
  const progress = await readProgress(f.runDir)
  expect(progress.checkpointPresentation.entries).toHaveLength(2)
  const task = JSON.parse(await readFile(join(f.runDir, 'task.json'), 'utf8'))
  expect(task.stages.review.status).toBe('pending')
  expect(task.stages.user_plan_approval.status).toBe('pending')
  expect(task.user_plan_approved_snapshot_sha256).toBeUndefined()
  expect(progress.parsed.scenarios.flatMap((s) => s.checks).map((c) => c.status)).toEqual(['pending', 'pending'])
  expect((await applyCheckpointMigration(f.runDir, { candidate: join(f.output, 'checkpoint-migration.json') })).publication_state).toBe('already_published')
})
