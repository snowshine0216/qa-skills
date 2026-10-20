import { it, expect } from 'vitest'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
const probe = fileURLToPath(new URL('./fixtures/proseApprovalProbe.mjs', import.meta.url))
const SPAWN_TIMEOUT_MS = 30000
const SETUP_HEADROOM_MS = 5000
const DEFECT_PROBE_COUNT = 7
const DEFECT_PROBE_TIMEOUT_MS = DEFECT_PROBE_COUNT * SPAWN_TIMEOUT_MS + SETUP_HEADROOM_MS
function run(mode, defect = 'none') {
  const { QA_SKILLS_MAIN_ROOT: _root, QA_BROWSER_SKIP_CONFIRM: _skip, ...env } = process.env
  const child = spawnSync(process.execPath, [probe, mode, defect], {
    env: { ...env, ...(mode === 'env' ? { QA_BROWSER_SKIP_CONFIRM: 'true' } : {}) }, encoding: 'utf8', timeout: SPAWN_TIMEOUT_MS,
  })
  expect(child.stderr).toBe('')
  expect(child.status).toBe(0)
  return JSON.parse(child.stdout)
}
it.each(['flag', 'env'])('%s skip-confirm binds reviewed prose and admits execution without a human prompt', (mode) => {
  expect(run(mode)).toMatchObject({ approval_status: 'completed', snapshot_bound: true, presentation_bound: true,
    dispatch_admission: 'accepted', approval_manifest_created: false })
})
it('normal approval retains immutable binding and execution admission', () => {
  expect(run('normal')).toMatchObject({ approval_status: 'completed', snapshot_bound: true, presentation_bound: true,
    dispatch_admission: 'accepted', approval_manifest_created: true })
})
it.each(['flag', 'env'])('%s skip-confirm preserves structural, semantic and stage gates', { timeout: DEFECT_PROBE_TIMEOUT_MS }, (mode) => {
  for (const defect of ['missing-review', 'stale-review', 'failed-review', 'malformed', 'pending-review', 'pending-plan', 'header-block']) {
    const result = run(mode, defect)
    expect(result.error, defect).toMatch(/CHECKPOINT_|PROGRESS_|requires test_plan|USER_FEEDBACK_HEADER_SOURCE_REQUIRED/)
    expect(result.approval_status, defect).toBeUndefined()
    expect(result.snapshot_bound, defect).toBe(false)
    expect(result.presentation_bound, defect).toBe(false)
  }
})
