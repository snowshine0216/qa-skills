import { expect, it } from 'vitest'
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { sha256Bytes } from '../../../../../lib/canonical-json.mjs'
import { seedCompletedProseFixture, approveProseFixture } from '../progress-tracking/proseLifecycle.fixtures.mjs'
import { initializeProgressStore } from '../../lib/progress-tracking/progressStore.mjs'
import { checkpointGenerationFingerprint, publishCheckpointGeneration } from '../../lib/progress-tracking/presentationPublication.mjs'
import { NODE_TIMEOUT_MS } from '../../../../../test-support/childTimeouts.mjs'

const SETUP_HEADROOM_MS = 5000
const LIFECYCLE_SPAWN_COUNT = 6
const LIFECYCLE_TEST_TIMEOUT_MS = NODE_TIMEOUT_MS * LIFECYCLE_SPAWN_COUNT + SETUP_HEADROOM_MS

const CLI = fileURLToPath(new URL('../../lib/pipeline/runStage.mjs', import.meta.url))
const stage = (name, runDir, env = {}) => spawnSync(process.execPath, [CLI, name, runDir], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS, cwd: runDir, env: { PATH: process.env.PATH, HOME: runDir, ...env } })
const read = async (path) => JSON.parse(await readFile(path, 'utf8'))

it.each([{ status: 'completed', format: 'prose' }, { status: 'skipped', format: 'prose' }, { status: 'completed', format: 'legacy' }])('public stages replay finalized $status A into $format', { timeout: LIFECYCLE_TEST_TIMEOUT_MS }, async ({ status, format }) => {
  const root = await mkdtemp(join(tmpdir(), 'prose-stage-reopen-')), live = join(root, 'live'), candidate = join(root, 'candidate')
  try {
    const { A, history } = await seedCompletedProseFixture(live, status)
    const B = { ...A, checkpointPresentation: format === 'legacy' ? null : { ...A.checkpointPresentation, entries: A.checkpointPresentation.entries.map((e) => ({ ...e, text: `${e.text} Confirm once.` })) } }
    await initializeProgressStore(candidate, B)
    await publishCheckpointGeneration(live, { stagedDirectory: join(candidate, 'test_progress'), expectedCurrentGeneration: await checkpointGenerationFingerprint(join(live, 'test_progress')), validationContext: B, archiveDirectory: join(live, 'archive/B') })
    const reviewed = stage('review', live)
    expect(reviewed.status, reviewed.stderr).toBe(0)
    expect(reviewed.stdout).toContain('SPAWN_MANIFEST:')
    const task = await read(join(live, 'task.json'))
    expect(task.stages.review.status).toBe('in_progress')
    expect(task.stages.final_report.status).toBe('pending')
    expect(task.stages.execution.status).toBe('pending')
    await approveProseFixture(live, B, {}, { stageOnly: true })
    const settled = stage('review', live)
    expect(settled.status, settled.stderr).toBe(0)
    expect((await read(join(live, 'task.json'))).stages.review.status).toBe('completed')
    const approval = stage('user_plan_approval', live)
    expect(approval.status, approval.stderr).toBe(0)
    expect(approval.stdout).toContain('SPAWN_MANIFEST:')
    const request = await read(join(live, 'spawn_manifest_user_approval.json'))
    await writeFile(join(live, 'user_approval_result.json'), JSON.stringify({ approved: true, snapshot_sha256: request.snapshot_sha256 }))
    const approved = stage('user_plan_approval', live)
    expect(approved.status, approved.stderr).toBe(0)
    const approvedTask = await read(join(live, 'task.json'))
    expect(approvedTask.user_plan_approved_checkpoint_presentation_sha256).toBe(request.checkpoint_presentation?.sha256)
    const execution = stage('execution', live, { QA_BROWSER_PARALLEL: 'false', QA_APP_URL: 'https://synthetic.example.invalid/MicroStrategyLibrary', QA_LIBRARY_DEFAULT_USER: process.env.QA_LIBRARY_DEFAULT_USER, QA_LIBRARY_DEFAULT_PASS: process.env.QA_LIBRARY_DEFAULT_PASS })
    expect(execution.status, execution.stderr).toBe(0)
    expect(execution.stdout).toContain('SPAWN_MANIFEST:')
    const manifestPath = execution.stdout.match(/SPAWN_MANIFEST: (.+)/)[1].trim()
    const manifest = await read(manifestPath)
    expect(manifest.requests[0].generation).toBe(2)
    expect(manifest.requests[0].dispatch.args.task).toContain(B.checkpointPresentation?.entries[0].text ?? A.coverageManifest.checks[0].check_id)
    const unitId = manifest.requests[0].dispatch.env.QA_BROWSER_UNIT_ID
    const marked = spawnSync(process.execPath, [CLI, 'mark-scenario-dispatched', live, unitId, '--subagent', 'qa-scenario-executor', '--manifest-path', manifestPath, '--attempt', '2'], { encoding: 'utf8', timeout: NODE_TIMEOUT_MS, cwd: live, env: { PATH: process.env.PATH, HOME: live } })
    expect(marked.status, marked.stderr).toBe(0)
    if (B.checkpointPresentation) expect((await read(join(live, 'scenarios', unitId, 'attempts/2/checkpoint_authority.json'))).checkpoint_presentation_sha256).toBe(request.checkpoint_presentation.sha256)
    for (const [path, digest] of Object.entries(history)) expect(sha256Bytes(await readFile(path))).toBe(digest)
  } finally { await rm(root, { recursive: true, force: true }) }
})
