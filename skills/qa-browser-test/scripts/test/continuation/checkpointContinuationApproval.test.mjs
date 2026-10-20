import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { freezeCheckpointAttemptAuthority } from '../../lib/unit-commit/checkpointAttemptAuthority.mjs'
import { readCheckpointAttemptAuthority } from '../../lib/unit-commit/checkpointAttemptAuthority.mjs'
import { readProgress } from '../../lib/progress-tracking/progressRepository.mjs'
import { prepareContinuationApproval, changeObject } from './helpers/checkpointContinuationApproval.mjs'
import { CLONE, ENVS, UNIT_02, shaMap } from './helpers/seedCompletedV2Run.mjs'

let tmpRoot
const previousExit = process.exitCode
beforeEach(() => {
  tmpRoot = mkdtempSync(join(tmpdir(), 'qbt-continuation-approval-'))
  process.exitCode = undefined
  vi.stubEnv('QA_BROWSER_ENVS_JSON', JSON.stringify(ENVS))
  vi.stubEnv('QA_LIBRARY_DEFAULT_USER', 'qa')
  vi.stubEnv('QA_LIBRARY_DEFAULT_PASS', 'synthetic-test-password')
  vi.stubEnv('QA_BROWSER_DISABLE_RUN_USAGE_AGGREGATE', '')
})
afterEach(() => {
  rmSync(tmpRoot, { recursive: true, force: true })
  vi.unstubAllEnvs()
  process.exitCode = previousExit
})
const admission = (runDir) => ({ runDir, unitId: UNIT_02, attempt: 1, generation: 1 })

it('admits authorized clone provisioning and continuation progress without refreshing review or segment-1 history', async () => {
  const f = await prepareContinuationApproval(tmpRoot)
  const reviews = shaMap(join(f.runDir, 'reviews'))
  const approvalFields = () => Object.fromEntries(Object.entries(JSON.parse(readFileSync(join(f.runDir, 'task.json')))).filter(([key]) => key.startsWith('user_plan_approved')))
  const approval = approvalFields()
  const approved = shaMap(join(f.runDir, 'derived'))
  const history = shaMap(join(f.runDir, 'scenarios'))
  const presentation = (await readProgress(f.runDir)).checkpointPresentationSha256
  await f.provision()
  await f.execute()
  expect(shaMap(join(f.runDir, 'reviews'))).toEqual(reviews)
  expect(approvalFields()).toEqual(approval)
  const afterDerived = shaMap(join(f.runDir, 'derived'))
  for (const [path, hash] of Object.entries(approved)) expect(afterDerived[path], path).toBe(hash)
  const after = shaMap(join(f.runDir, 'scenarios'))
  for (const [path, hash] of Object.entries(history)) expect(after[path], path).toBe(hash)
  expect((await readProgress(f.runDir)).checkpointPresentationSha256).toBe(presentation)
  if (process.env.QBT_T12_HISTORY_EVIDENCE) writeFileSync(process.env.QBT_T12_HISTORY_EVIDENCE, JSON.stringify({ approval_before: approval, approval_after: approvalFields(), reviews_before: reviews, reviews_after: shaMap(join(f.runDir, 'reviews')), segment1_before: history, scenarios_after: after, snapshots_before: approved, snapshots_after: afterDerived }, null, 2))
  await expect(readCheckpointAttemptAuthority(admission(f.runDir))).resolves.toMatchObject({ unit_id: UNIT_02 })
})

it.each([
  ['existing fixture identity', 'RPT_A', { object_id: 'cccccccccccccccccccccccccccccccc' }],
  ['creation definition', CLONE, { creation_definition: { filter: 'different intended data' } }],
  ['creation instructions', CLONE, { creation_steps: 'Create a different report' }],
  ['target location', CLONE, { target_location: '\\Different\\Fixtures' }],
  ['reuse intent', CLONE, { reused_from_inventory: true }],
  ['clone route', CLONE, { clone_route: 'independent' }],
  ['typed payload', CLONE, { typed_payload: { filter: 'changed' } }],
  ['invariant', CLONE, { creation_invariants: ['changed intent'] }],
  ['unknown declaration', CLONE, { new_static_intent: 'changed' }],
])('rejects static %s drift after review/approval and runtime provisioning', async (_label, name, fields) => {
  const f = await prepareContinuationApproval(tmpRoot)
  await f.provision()
  await expect(freezeCheckpointAttemptAuthority(admission(f.runDir))).resolves.toMatchObject({ unit_id: UNIT_02 })
  await changeObject(f.runDir, name, fields)
  await expect(freezeCheckpointAttemptAuthority(admission(f.runDir))).rejects.toThrow()
})

it('rejects exact source drift after runtime provisioning without touching historical evidence', async () => {
  const f = await prepareContinuationApproval(tmpRoot)
  await f.provision()
  const history = shaMap(join(f.runDir, 'scenarios'))
  const source = join(f.runDir, 'context/qa_plan_input.md')
  writeFileSync(source, `${readFileSync(source, 'utf8')}\nChanged source contract\n`)
  await expect(freezeCheckpointAttemptAuthority(admission(f.runDir))).rejects.toThrow('CHECKPOINT_PRESENTATION_SOURCE_MISMATCH')
  expect(shaMap(join(f.runDir, 'scenarios'))).toEqual(history)
})
