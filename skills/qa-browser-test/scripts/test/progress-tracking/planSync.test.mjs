import { afterEach, describe, expect, it } from 'vitest'
import { readFile, writeFile, rm, mkdir, symlink } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { BASH_TIMEOUT_MS, NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { syncPlan } from '../../lib/progress-tracking/planSync.mjs'
import { readProgress } from '../../lib/progress-tracking/progressRepository.mjs'
import { fixture, tree, json } from './planSync.fixtures.mjs'

const dirs = []
afterEach(async () => { await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true }))) })
async function setup() { const value = await fixture(); dirs.push(value.runDir); return value }

describe('preparation-only plan synchronization', () => {
  it('inserts only exact missing anchors and archives known sidecar bytes; no-op is idempotent', async () => {
    const f = await setup()
    const original = await readFile(f.path, 'utf8')
    const authored = original.replace(/^<!-- unit: .* -->\n/gm, '').replace('<natural language instruction — navigate to the fixture and prepare for checks>', 'Keep my manually selected filter')
    await writeFile(f.path, authored)
    const sidecar = `test_progress/shards/test-plan-shard-${f.progress.shards[0].id}.usage.json`
    const usage = json({ input_tokens: 12, output_tokens: 8, tokens_source: 'agent_reported' })
    await writeFile(join(f.runDir, sidecar), usage)
    const accountingSidecar = `test-plan-shard-${f.progress.shards[0].id}.usage.json`
    const accountingUsage = json({ input_tokens: 18, output_tokens: 9, tokens_source: 'agent_reported' })
    await writeFile(join(f.runDir, accountingSidecar), accountingUsage)
    const before = await tree(f.runDir)
    const dry = await syncPlan(f.runDir, { dryRun: true })
    expect(dry).toMatchObject({ status: 'valid', counts: { anchors: 4, sidecars: 1 } })
    expect(await tree(f.runDir)).toEqual(before)
    const result = await syncPlan(f.runDir)
    const actual = await readFile(f.path, 'utf8')
    expect(actual.replace(/^<!-- unit: .* -->\n/gm, '')).toBe(authored)
    expect(await readFile(join(result.archive_path, sidecar), 'utf8')).toBe(usage)
    await expect(readFile(join(f.runDir, sidecar))).rejects.toMatchObject({ code: 'ENOENT' })
    expect(await readFile(join(f.runDir, accountingSidecar), 'utf8')).toBe(accountingUsage)
    await expect(readFile(join(result.archive_path, accountingSidecar))).rejects.toMatchObject({ code: 'ENOENT' })
    expect((await readProgress(f.runDir)).parsed.scenarios).toHaveLength(f.manifest.expected_counts.browser_units)
    const after = await tree(f.runDir)
    expect(await syncPlan(f.runDir)).toMatchObject({ status: 'unchanged' })
    expect(await tree(f.runDir)).toEqual(after)
  })

  it.each(['duplicate', 'fenced', 'preamble', 'footer', 'unknown', 'oracle', 'idless'])('rejects %s safely without canonical writes', async (kind) => {
    const f = await setup()
    const text = await readFile(f.path, 'utf8')
    const changes = {
      duplicate: text + text,
      fenced: '```md\n' + text + '```\n',
      preamble: 'authored-secret-canary\n' + text,
      footer: text + '\n---\nDone\n',
      unknown: text.replaceAll(f.progress.shards[0].unit_ids[0], 'scenario-99--Library-Report--authoring'),
      oracle: text.replace('metric-data-type = Date', 'metric-data-type = authored-secret-canary'),
      idless: text.replace(/`[a-f0-9]{64}`/, ''),
    }
    await writeFile(f.path, changes[kind])
    const before = await tree(f.runDir)
    await expect(syncPlan(f.runDir)).rejects.toMatchObject({ code: expect.stringMatching(/SYNC_|PROGRESS_/) })
    expect(await tree(f.runDir)).toEqual(before)
  })

  it.each(['unknown', 'symlink', 'invalid'])('refuses %s sidecar without writes', async (kind) => {
    const f = await setup()
    const name = `test-plan-shard-${kind === 'unknown' ? 'foreign' : f.progress.shards[0].id}.usage.json`
    const path = join(f.runDir, 'test_progress/shards', name)
    if (kind === 'symlink') await symlink(f.path, path)
    else await writeFile(path, kind === 'invalid' ? '{}' : json({ input_tokens: 1 }))
    await expect(syncPlan(f.runDir)).rejects.toMatchObject({ code: expect.stringMatching(/SYNC_/) })
  })

  it('blocks executed runs and incomplete journal reads', async () => {
    const f = await setup()
    const taskPath = join(f.runDir, 'task.json')
    const task = JSON.parse(await readFile(taskPath))
    await writeFile(taskPath, json({ ...task, stages: { ...task.stages, execution: { status: 'in_progress' } } }))
    await expect(syncPlan(f.runDir)).rejects.toMatchObject({ code: 'SYNC_EXECUTION_STARTED' })
    await writeFile(taskPath, json(task))
    await writeFile(join(f.runDir, 'sync_plan_recovery.json'), json({ status: 'publishing' }))
    await expect(syncPlan(f.runDir)).rejects.toMatchObject({ code: 'SYNC_RECOVERY_REQUIRED' })
    await expect(readProgress(f.runDir)).rejects.toMatchObject({ code: 'SYNC_RECOVERY_REQUIRED' })
    await writeFile(join(f.runDir, 'sync_plan_recovery.json'), 'null\n')
    await expect(readProgress(f.runDir)).rejects.toMatchObject({ code: 'SYNC_RECOVERY_REQUIRED' })
  })

  it('CLI routes ahead of initialization and emits only safe JSON', { timeout: 65000 }, async () => {
    const f = await setup()
    await writeFile(f.path, 'authored-secret-canary\n' + await readFile(f.path, 'utf8'))
    const before = await tree(f.runDir)
    const result = spawnSync('bash', ['skills/qa-browser-test/scripts/run.sh', 'sync-plan', f.runDir, '--dry-run'], {
      encoding: 'utf8', env: { ...process.env, QA_LANE_1_PASS: 'password-secret-canary' }, timeout: BASH_TIMEOUT_MS,
    })
    expect(result.status).toBe(3)
    expect(JSON.parse(result.stdout)).toMatchObject({ status: 'rejected' })
    expect(result.stdout + result.stderr).not.toMatch(/secret-canary|Stage 1|SPAWN_MANIFEST/)
    expect(await tree(f.runDir)).toEqual(before)
  })

  it('runs the actual CLI through a symlinked entry path', async () => {
    const f = await setup()
    const entry = join(f.runDir, 'sync-cli.mjs')
    await symlink(fileURLToPath(new URL('../../lib/progress-tracking/planSyncCli.mjs', import.meta.url)), entry)
    const result = spawnSync(process.execPath, [entry, f.runDir, '--dry-run'], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS })
    expect(result.status).toBe(0)
    expect(JSON.parse(result.stdout)).toMatchObject({ status: 'valid' })
  })
})
