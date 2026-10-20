import { expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtemp, realpath, rm, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { repoRoot } from '../../../../../test-support/testRoots.mjs'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { migrationFixture } from './fixtures/checkpoint-presentation/migrationFixture.mjs'
import { applyCheckpointMigration, previewCheckpointMigration, recoverCheckpointMigration } from '../../lib/run-artifacts/checkpointMigration.mjs'
const REPO_ROOT = repoRoot()
const cli = resolve(REPO_ROOT, 'skills/qa-browser-test/scripts/migrate-checkpoint-presentation.mjs')
const SETUP_HEADROOM_MS = 5000
const FOUR_SPAWN_TEST_TIMEOUT_MS = NODE_TIMEOUT_MS * 4 + SETUP_HEADROOM_MS
const run = (...args) => spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })

it('runs preview, apply, repeated apply and recover through the public executable', { timeout: FOUR_SPAWN_TEST_TIMEOUT_MS }, async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'checkpoint-cli-')))
  try {
    const f = await migrationFixture(root)
    const preview = run('preview', f.runDir, '--presentation', f.presentation, '--review-artifact', f.reviewArtifact, '--output', f.output)
    expect(preview.status, preview.stderr).toBe(0)
    expect(JSON.parse(preview.stdout).apply_ready).toBe(true)
    const apply = run('apply', f.runDir, '--candidate', join(f.output, 'checkpoint-migration.json'))
    expect(apply.status, apply.stderr).toBe(0)
    expect(JSON.parse(apply.stdout).publication_state).toBe('published')
    expect(JSON.parse(run('apply', f.runDir, '--candidate', join(f.output, 'checkpoint-migration.json')).stdout).publication_state).toBe('already_published')
    expect(JSON.parse(run('recover', f.runDir).stdout)).toMatchObject({ recovered: false })
  } finally { await rm(root, { recursive: true, force: true }) }
})

async function alterReview(f, change) {
  const directory = dirname(f.reviewArtifact)
  const names = ['review-input', 'review', 'source', 'primary', 'corrected', 'presentation']
  const documents = Object.fromEntries(await Promise.all(names.map(async (name) => [name, JSON.parse(await readFile(join(directory, `${name}.json`), 'utf8'))])))
  change(documents)
  for (const name of ['source', 'primary', 'corrected', 'presentation']) await writeFile(join(directory, `${name}.json`), canonicalLeanJson(documents[name]))
  for (const ref of documents.review.evidence) ref.sha256 = sha256Bytes(await readFile(join(directory, ref.file)))
  await writeFile(join(directory, 'review.json'), canonicalLeanJson(documents.review))
  for (const ref of [documents['review-input'].review_manifest, documents['review-input'].source_draft]) {
    if (!ref.file.includes('/')) ref.sha256 = sha256Bytes(await readFile(join(directory, ref.file)))
  }
  await writeFile(f.reviewArtifact, canonicalLeanJson(documents['review-input']))
}

const corruptions = {
  'missing primary ID': (d) => { d.primary.entries.pop() },
  'duplicate primary ID': (d) => { d.primary.entries.push(d.primary.entries[0]) },
  'unconfirmed correction': (d) => { d.corrected.entries = [] },
  'unsupported disposition': (d) => { d.corrected.entries[0].disposition = 'PASS' },
  'stale final wording': (d) => { d.corrected.entries[0].text += ' Stale wording.' },
  'stale final source refs': (d) => { d.corrected.entries[0].source_refs = [] },
  'stale source binding': (d) => { d.review.source_plan_sha256 = '0'.repeat(64) },
  'wrong digest encoding': (d) => { d.review.description_entries_sha256 = sha256Bytes(canonicalLeanJson(d.source.entries)) },
  'unreviewed blocker loss': (d) => { d.source.readiness_blockers = [{ unit_id: d.source.entries[0].unit_id, check_id: d.source.entries[0].check_id, kind: 'fixture_mapping_unresolved' }] },
  'generic review bypass': (d) => { d['review-input'].schema = 'review/v1'; d['review-input'].verdict = 'PASS' },
  'foreign evidence path': (d) => { d['review-input'].review_manifest.file = '../review.json' },
}
it.each(Object.entries(corruptions))('fails closed through the CLI for %s', async (_name, change) => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'checkpoint-review-cli-')))
  try {
    const f = await migrationFixture(root)
    await alterReview(f, change)
    const result = run('preview', f.runDir, '--presentation', f.presentation, '--review-artifact', f.reviewArtifact, '--output', f.output)
    expect(result.status).toBe(3)
    expect(JSON.parse(result.stderr).code).toMatch(/^CHECKPOINT_(REVIEW_REQUIRED|MIGRATION_PATH_INVALID)$/)
    expect(result.stdout).toBe('')
  } finally { await rm(root, { recursive: true, force: true }) }
})

it('converts original description ordering independently into canonical manifest order', async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'checkpoint-order-cli-')))
  try {
    const f = await migrationFixture(root)
    await alterReview(f, (d) => { d.source.entries.reverse(); d.review.description_entries_sha256 = sha256Bytes(JSON.stringify(d.source.entries)) })
    const result = run('preview', f.runDir, '--presentation', f.presentation, '--review-artifact', f.reviewArtifact, '--output', f.output)
    expect(result.status, result.stderr).toBe(0)
    const converted = JSON.parse(await readFile(join(f.output, 'semantic-review-conversion.json'), 'utf8'))
    expect(converted.entries.map((entry) => entry.corrected_and_confirmed)).toEqual([false, true])
    expect(converted.confers_execution_credit).toBe(false)
    expect(converted.confers_user_approval).toBe(false)
  } finally { await rm(root, { recursive: true, force: true }) }
})

it('preserves differing recorded fixture-blocker classifications without granting readiness', async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'checkpoint-blockers-cli-')))
  try {
    const f = await migrationFixture(root)
    await alterReview(f, (d) => {
      const { unit_id, check_id } = d.source.entries[1]
      const blocker = { unit_id, check_id, kind: 'fixture_mapping_unresolved' }
      d.source.readiness_blockers = [blocker]
      d.review.readiness_blockers = [blocker]
      d.primary.readiness_blockers = [blocker]
      d.corrected.readiness_blockers = [{ ...blocker, kind: 'source_manifest_fixture_mismatch' }]
    })
    const result = run('preview', f.runDir, '--presentation', f.presentation, '--review-artifact', f.reviewArtifact, '--output', f.output)
    expect(result.status, result.stderr).toBe(0)
    expect(JSON.parse(result.stdout)).toMatchObject({ apply_ready: true, readiness_blockers: 1, executable_ready: false })
    const converted = JSON.parse(await readFile(join(f.output, 'semantic-review-conversion.json'), 'utf8'))
    expect(converted.readiness_blockers[0].recorded_kinds).toEqual(['fixture_mapping_unresolved', 'source_manifest_fixture_mismatch'])
  } finally { await rm(root, { recursive: true, force: true }) }
})

it('reports a typed dependency failure when the required display context is unavailable', async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'checkpoint-display-cli-')))
  try {
    const f = await migrationFixture(root)
    await writeFile(join(f.runDir, 'context/environment.json'), JSON.stringify({ library_execution_policy: 'required-five-ai-admin-v1' }))
    const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^QA_(LANE_|LIBRARY_|APP_)/.test(name)))
    const result = spawnSync(process.execPath, [cli, 'preview', f.runDir, '--presentation', f.presentation, '--review-artifact', f.reviewArtifact, '--output', f.output, '--config-root', root], { encoding: 'utf8', env, timeout: NODE_TIMEOUT_MS })
    expect(result.status).toBe(3)
    expect(JSON.parse(result.stderr).code).toBe('CHECKPOINT_MIGRATION_DISPLAY_CONTEXT_REQUIRED')
  } finally { await rm(root, { recursive: true, force: true }) }
})

it('revalidates the recorded review evidence bytes during crash recovery', async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'checkpoint-review-recovery-')))
  try {
    const f = await migrationFixture(root)
    await previewCheckpointMigration(f.runDir, f)
    await expect(applyCheckpointMigration(f.runDir, { candidate: join(f.output, 'checkpoint-migration.json'), faultPoint: 'archived' })).rejects.toThrow('CHECKPOINT_FAULT')
    const path = join(dirname(f.reviewArtifact), 'primary.json')
    const bytes = await readFile(path)
    await writeFile(path, 'Changed review evidence.\n')
    await expect(recoverCheckpointMigration(f.runDir)).rejects.toThrow('CHECKPOINT_GENERATION_STALE')
    await writeFile(path, bytes)
    expect((await recoverCheckpointMigration(f.runDir)).recovered).toBe(true)
  } finally { await rm(root, { recursive: true, force: true }) }
})
