import { chmod, mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'
import { enqueueFindingsSync, retryFindingsSyncIntent, serviceFindingsSyncIntents } from '../../lib/execution-control/findingsSyncQueue.mjs'
import { runFindingsSyncAsync } from '../../lib/unit-commit/findingsSyncRunner.mjs'
const RUNSTAGE = fileURLToPath(new URL('../../lib/pipeline/runStage.mjs', import.meta.url)), QUEUE_NAME = 'control/findings_sync_queue.json'
const readQueue = async (runDir) => JSON.parse(await readFile(join(runDir, QUEUE_NAME), 'utf8'))
const runDispatchCli = (runDir, repoRoot, extraEnv = {}) => spawnSync(process.execPath,
  [RUNSTAGE, 'advance-dispatch-pool', runDir], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS,
    env: { ...process.env, QA_STRATEGY_TEST_REPO_ROOT: repoRoot, ...extraEnv } })
async function waitForIntent(runDir, predicate, timeout = 4_000) {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    const intent = (await readQueue(runDir)).intents.at(-1)
    if (await predicate(intent)) return intent
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  throw new Error(`timed out waiting for findings sync intent in ${runDir}`)
}
async function createCliFixture(script) {
  const repoRoot = await mkdtemp(join(tmpdir(), 'qbt-sync-repo-'))
  const cli = join(repoRoot, 'bin', 'strategy-test-run')
  await mkdir(join(repoRoot, 'bin'), { recursive: true })
  await writeFile(cli, `#!/bin/sh\n${script}\n`); await chmod(cli, 0o755)
  return repoRoot
}
async function enqueueCliIntent(runDir, repoRoot, digest = 'c', suffix = '') {
  const strategyTestRunDir = join(runDir, `.strategy-test-run${suffix}`)
  await mkdir(strategyTestRunDir, { recursive: true }); return enqueueFindingsSync(runDir, {
    source_digest: digest.repeat(64), unit_id: `unit-${digest}`, generation: 1,
    strategy_test_run_dir: strategyTestRunDir, repo_root: repoRoot,
  })
}
describe('findings sync isolation', () => {
  it('skips an empty queue and drains two slow findings sync intents after the public dispatch CLI exits', { timeout: 45_000 }, async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'qbt-sync-cli-'))
    const repoRoot = await createCliFixture('sleep 0.3\nprintf \'{"ok":true,"applied_files":["slow.md"]}\\n\'')
    expect(runDispatchCli(runDir, repoRoot).status).toBe(0); await new Promise((resolve) => setTimeout(resolve, 100)); await expect(readFile(join(runDir, QUEUE_NAME))).rejects.toMatchObject({ code: 'ENOENT' })
    await enqueueCliIntent(runDir, repoRoot, 'c', '-one'); await enqueueCliIntent(runDir, repoRoot, '5', '-two')
    const startedAt = Date.now(); const result = runDispatchCli(runDir, repoRoot)
    expect(result.status).toBe(0)
    expect(Date.now() - startedAt).toBeLessThan(1_500)
    await waitForIntent(runDir, (intent) => intent?.status === 'completed')
    const records = (await readQueue(runDir)).intents
    expect(records.map(({ status }) => status)).toEqual(['completed', 'completed'])
    expect(records.map(({ completed_source_digest: digest }) => digest)).toEqual(['c'.repeat(64), '5'.repeat(64)])
  })
  it.each([
    ['spawn failure', null, /SYNC_FINDINGS_SPAWN_ERROR/],
    ['ok:false', 'printf \'{"ok":false,"error":"rejected"}\\n\'', /SYNC_FINDINGS_REPORTED_FAILURE.*rejected/],
    ['malformed success', 'printf \'{}\\n\'', /SYNC_FINDINGS_MALFORMED_RESULT/],
    ['output read failure', 'rm "$2/.findings-sync-$QBT_FINDINGS_SYNC_TOKEN.out"\nprintf \'{"ok":true}\\n\'', /SYNC_FINDINGS_OUTPUT_READ_ERROR/],
  ])('persists %s as needs_attention after dispatch exits', async (_label, script, warning) => {
    const runDir = await mkdtemp(join(tmpdir(), 'qbt-sync-failure-'))
    const repoRoot = script ? await createCliFixture(script)
      : await mkdtemp(join(tmpdir(), 'qbt-sync-missing-cli-'))
    await enqueueCliIntent(runDir, repoRoot, 'd')
    expect(runDispatchCli(runDir, repoRoot).status).toBe(0)
    const failed = await waitForIntent(runDir, (intent) => intent?.status === 'needs_attention')
    expect(failed.warning).toMatch(warning)
    expect(failed.process_identity).toMatchObject({ supervisor_pid: expect.any(Number),
      supervisor_token: expect.any(String), child_token: expect.any(String) })
  })
  it.each(['ENOENT', 'EACCES'])('marks pre-spawn output %s as a proven no-child failure', async (kind) => {
    const runDir = await mkdtemp(join(tmpdir(), 'qbt-sync-output-open-'))
    const strategyTestRunDir = join(runDir, '.strategy-test-run')
    const repoRoot = await createCliFixture('printf \'{"ok":true}\\n\'')
    if (kind === 'EACCES') { await mkdir(strategyTestRunDir); await chmod(strategyTestRunDir, 0o000) }
    const intent = await enqueueFindingsSync(runDir, { source_digest: '4'.repeat(64),
      unit_id: kind, generation: 1, strategy_test_run_dir: strategyTestRunDir, repo_root: repoRoot })
    expect(runDispatchCli(runDir, repoRoot).status).toBe(0)
    const failed = await waitForIntent(runDir, (item) => item?.status === 'needs_attention')
    await (kind === 'EACCES' ? chmod(strategyTestRunDir, 0o700) : mkdir(strategyTestRunDir))
    expect(failed).toMatchObject({ warning: expect.stringMatching(/SYNC_FINDINGS_OUTPUT_OPEN_ERROR/), process_identity: { child_started: false } })
    await waitForIntent(runDir, async () => (await retryFindingsSyncIntent(runDir, intent.intent_id)).status === 'pending')
    expect(await retryFindingsSyncIntent(runDir, intent.intent_id)).toMatchObject({ status: 'pending', attempt: 2 })
  })
  it('persists an async timeout after terminating the exact child', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'qbt-sync-timeout-'))
    const repoRoot = await createCliFixture('trap \'\' TERM\nsleep 5')
    await enqueueCliIntent(runDir, repoRoot, 'f')
    expect(runDispatchCli(runDir, repoRoot, { QBT_FINDINGS_SYNC_TIMEOUT_MS: '100' }).status).toBe(0)
    const failed = await waitForIntent(runDir, (intent) => intent?.status === 'needs_attention')
    expect(failed.warning).toMatch(/SYNC_FINDINGS_TIMEOUT/)
    expect(failed.process_identity).toMatchObject({ child_pid: expect.any(Number), child_token: expect.any(String) })
  })
  it('keeps one shared-source child and blocks retry while an orphan is live', { timeout: 45_000 }, async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'qbt-sync-orphan-'))
    const repoRoot = await createCliFixture('sleep 0.8\nprintf \'{"ok":true}\\n\'')
    const original = await enqueueCliIntent(runDir, repoRoot, 'e')
    expect(runDispatchCli(runDir, repoRoot).status).toBe(0)
    const running = await waitForIntent(runDir, (intent) => intent?.process_identity?.child_pid)
    process.kill(running.process_identity.supervisor_pid, 'SIGKILL')
    expect(runDispatchCli(runDir, repoRoot).status).toBe(0)
    const orphan = await waitForIntent(runDir, (intent) =>
      intent?.warning === 'FINDINGS_SYNC_ORPHAN_CHILD_LIVE')
    expect(orphan).toMatchObject({ intent_id: original.intent_id, status: 'running' })
    expect((await readQueue(runDir)).intents).toHaveLength(1)
    expect(await retryFindingsSyncIntent(runDir, original.intent_id))
      .toMatchObject({ intent_id: original.intent_id, status: 'running' })
    await waitForIntent(runDir, async () => {
      const settled = await serviceFindingsSyncIntents(runDir, {
        workerIdentity: { pid: process.pid, token: 'reconciler' }, launch: async () => ({ ok: true }) })
      return settled.status === 'needs_attention'
    })
    const stopped = (await readQueue(runDir)).intents[0]
    expect(stopped).toMatchObject({ status: 'needs_attention' })
    const retry = await retryFindingsSyncIntent(runDir, original.intent_id)
    expect(retry).toMatchObject({ status: 'pending', attempt: 2 })
  })
  it('reconciles a dead owner and fences its stale completion after the pending retry', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'qbt-sync-dead-owner-'))
    const strategyTestRunDir = join(runDir, '.strategy-test-run')
    const first = await enqueueFindingsSync(runDir, {
      source_digest: '1'.repeat(64), unit_id: 'first', generation: 1, strategy_test_run_dir: strategyTestRunDir })
    let release
    const waiting = new Promise((resolve) => { release = resolve })
    waiting.identity = { token: 'set-by-claim', pid: 99_999_998 }
    const owner = serviceFindingsSyncIntents(runDir, {
      workerIdentity: { pid: 99_999_999, token: 'dead-owner' },
      launch: ({ child_token: token }) => {
        waiting.identity = { ...waiting.identity, token }
        return waiting },
    })
    await waitForIntent(runDir, (intent) => intent?.process_identity?.child_pid)
    await enqueueFindingsSync(runDir, {
      source_digest: '2'.repeat(64), unit_id: 'second', generation: 1, strategy_test_run_dir: strategyTestRunDir })
    const reconciled = await serviceFindingsSyncIntents(runDir, {
      workerIdentity: { pid: process.pid, token: 'next-owner' },
      launch: async () => ({ ok: true }) })
    expect(reconciled).toMatchObject({ intent_id: first.intent_id, status: 'needs_attention',
      warning: 'FINDINGS_SYNC_SUPERVISOR_EXITED' })
    const retry = await retryFindingsSyncIntent(runDir, first.intent_id)
    expect(retry).toMatchObject({ root_intent_id: first.root_intent_id, previous_intent_id: first.intent_id, attempt: 2, status: 'pending' })
    const serviceNext = () => serviceFindingsSyncIntents(runDir, {
      workerIdentity: { pid: process.pid, token: 'next-owner' }, launch: async (intent) => ({ ok: true, marker: `${intent.unit_id}-${intent.attempt}` }) })
    expect(await serviceNext()).toMatchObject({ unit_id: 'second', status: 'completed' })
    const completedRetry = await serviceNext()
    expect(completedRetry).toMatchObject({ intent_id: retry.intent_id, status: 'completed', result: { marker: 'first-2' } })
    release({ ok: true }); expect(await owner).toMatchObject({ intent_id: first.intent_id, status: 'needs_attention' })
    const [oldAttempt, otherIntent, currentAttempt] = (await readQueue(runDir)).intents
    expect(oldAttempt).toMatchObject({ root_intent_id: first.root_intent_id, attempt: 1, status: 'needs_attention' })
    expect(otherIntent).toMatchObject({ unit_id: 'second', status: 'completed' })
    expect(currentAttempt).toMatchObject({ root_intent_id: first.root_intent_id, attempt: 2, previous_intent_id: first.intent_id, status: 'completed', result: { marker: 'first-2' } })
  })
  it('blocks retry when the supervisor dies before publishing a spawned child PID', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'qbt-sync-launch-window-'))
    const intent = await enqueueFindingsSync(runDir, {
      source_digest: '3'.repeat(64), unit_id: 'launch-window', generation: 1 })
    const child = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 1000)'], { stdio: 'ignore', timeout: NODE_TIMEOUT_MS })
    const operation = new Promise((resolve) => child.once('close', () => resolve({ ok: true })))
    const owner = serviceFindingsSyncIntents(runDir, {
      workerIdentity: { pid: 99_999_999, token: 'crashed-before-pid' },
      launch: () => operation })
    const claimed = await waitForIntent(runDir, (item) => item?.status === 'running')
    expect(claimed.process_identity.child_started).toBeNull()
    const uncertain = await serviceFindingsSyncIntents(runDir, {
      workerIdentity: { pid: process.pid, token: 'reconciler' }, launch: async () => ({ ok: true }) })
    expect(uncertain).toMatchObject({ intent_id: intent.intent_id, status: 'running',
      warning: 'FINDINGS_SYNC_OWNERSHIP_UNCERTAIN' })
    expect(await retryFindingsSyncIntent(runDir, intent.intent_id))
      .toMatchObject({ intent_id: intent.intent_id, status: 'running' })
    child.kill('SIGKILL')
    await owner
  })
  it('launches a bounded detached child with the exact persisted token', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'qbt-sync-child-'))
    const cli = join(runDir, 'sync-cli')
    await writeFile(cli, '#!/bin/sh\nprintf \'{"ok":true,"applied_files":[]}\\n\'\n')
    await chmod(cli, 0o755)
    const operation = runFindingsSyncAsync({ cli, strategyTestRunDir: runDir,
      repoRoot: runDir, childToken: 'exact-child-token', timeout: 2_000 })
    expect(operation.identity).toMatchObject({ token: 'exact-child-token' })
    expect(operation.identity.pid).toBeGreaterThan(0)
    await expect(operation).resolves.toMatchObject({ ok: true })
  })
  it('keeps a warning-only failure durable and never auto-retries it', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'qbt-sync-retry-'))
    const intent = await enqueueFindingsSync(runDir, { source_digest: 'b'.repeat(64), unit_id: 'B', generation: 2 })
    const failed = await serviceFindingsSyncIntents(runDir, {
      workerIdentity: { pid: 99_999_999, token: 'exited-supervisor' },
      launch: async () => { throw new Error('SYNC_FINDINGS_SPAWN_ERROR: fixture') } })
    expect(failed).toMatchObject({ status: 'needs_attention', warning: 'SYNC_FINDINGS_SPAWN_ERROR: fixture' })
    let launches = 0
    const unchanged = await serviceFindingsSyncIntents(runDir, {
      launch: async () => { launches += 1; return { ok: true } } })
    expect(unchanged).toMatchObject({ intent_id: intent.intent_id, status: 'needs_attention' })
    expect(launches).toBe(0)
    const retry = await retryFindingsSyncIntent(runDir, intent.intent_id)
    expect(retry).toMatchObject({ status: 'pending', attempt: 2, source_digest: 'b'.repeat(64), generation: 2 })
    expect(retry.intent_id).not.toBe(intent.intent_id)
  })
})
