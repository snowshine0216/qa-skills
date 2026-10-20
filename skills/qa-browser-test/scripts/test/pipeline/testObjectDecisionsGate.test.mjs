// Stage 4.5 test-object decisions gate — S1.4 of
// docs/plans/qbt-object-manifest-continuation/s1-work-items.json.
// The gate runs first in runUserPlanApprovalStage (even under skip_confirm),
// never changes approval status, and fails closed on unresolved or stale
// decisions. Absence of a manifest is a no-op so existing approval tests stay
// byte-identical.
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { evaluateDecisionsGate } from '../../lib/pipeline/testObjectDecisionsGate.mjs'
import { runUserPlanApprovalStage } from '../../lib/pipeline/userPlanApprovalStage.mjs'
import { isSpawnSignal } from '../../lib/pipeline/spawnSignal.mjs'
import { renderTestObjectManifestMd } from '../../lib/object-provisioning/testObjectManifestMd.mjs'
import { checkpointPresentationSha256 } from '../../lib/test-plan/checkpointPresentation.mjs'
import { ALIAS, STALE_SHA, fixtureManifest, withUnresolvedPrompt, withCompleted,
  swapDecision, writeJson, approvalTask, persistState, seedReviewedApproval } from './fixtures/decisionsGate.fixtures.mjs'

const spawnPath = (runDir) => join(runDir, 'spawn_manifest_test_objects.json')
const readTask = (runDir) => JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))

describe('test-object decisions gate at user_plan_approval', () => {
  let runDir
  beforeEach(() => { runDir = mkdtempSync(join(tmpdir(), 'qbt-decisions-gate-')) })
  afterEach(() => rmSync(runDir, { recursive: true, force: true }))

  it('blocks user_plan_approval with TEST_OBJECTS_UNRESOLVED even under skip_confirm while a decision is unresolved', async () => {
    writeJson(join(runDir, 'test_objects_manifest.json'), withUnresolvedPrompt(fixtureManifest()))
    const state = persistState(runDir, approvalTask())

    const err = await runUserPlanApprovalStage(state, { runDir }).then(() => null, (caught) => caught)

    expect(isSpawnSignal(err)).toBe(true)
    expect(err.manifestPath).toBe(spawnPath(runDir))
    expect(JSON.parse(readFileSync(err.manifestPath, 'utf8'))).toMatchObject({
      type: 'test_objects_decision',
      code: 'TEST_OBJECTS_UNRESOLVED',
      unresolved_aliases: [ALIAS],
    })
    const saved = readTask(runDir)
    expect(saved.stages.user_plan_approval.block_code).toBe('TEST_OBJECTS_UNRESOLVED')
    expect(saved.stages.user_plan_approval.status).toBe('pending')
  })

  it('blocks with TEST_OBJECTS_DECISIONS_STALE when decisions were made against a different manifest digest', async () => {
    writeJson(join(runDir, 'test_objects_manifest.json'), fixtureManifest())
    writeJson(join(runDir, 'test_objects_decisions.json'), {
      schema_version: 1,
      manifest_sha256: STALE_SHA,
      decided_by: 'operator',
      decisions: [{ alias: ALIAS, decision: 'reuse_inventory' }],
    })
    const state = persistState(runDir, approvalTask())

    const err = await runUserPlanApprovalStage(state, { runDir }).then(() => null, (caught) => caught)

    expect(isSpawnSignal(err)).toBe(true)
    expect(JSON.parse(readFileSync(err.manifestPath, 'utf8'))).toMatchObject({
      type: 'test_objects_decision',
      code: 'TEST_OBJECTS_DECISIONS_STALE',
      unresolved_aliases: [],
    })
    const saved = readTask(runDir)
    expect(saved.stages.user_plan_approval.block_code).toBe('TEST_OBJECTS_DECISIONS_STALE')
    expect(saved.stages.user_plan_approval.status).toBe('pending')
  })

  it('parses an operator-edited manifest md that differs from defaults, persists decisions json and proceeds', async () => {
    const manifest = fixtureManifest()
    writeJson(join(runDir, 'test_objects_manifest.json'), manifest)
    writeFileSync(join(runDir, 'test_objects_manifest.md'), swapDecision(renderTestObjectManifestMd(manifest), ALIAS, 'create_new'))
    const { state, context, snapshot } = await seedReviewedApproval(runDir)

    const result = await runUserPlanApprovalStage(state, { runDir })

    const decisionsPath = join(runDir, 'test_objects_decisions.json')
    expect(existsSync(decisionsPath)).toBe(true)
    const persisted = JSON.parse(readFileSync(decisionsPath, 'utf8'))
    expect(persisted.decided_by).toBe('operator')
    expect(persisted.decisions.find((entry) => entry.alias === ALIAS).decision).toBe('create_new')
    expect(result.task.stages.user_plan_approval.status).toBe('completed')
    expect(result.task.user_plan_approved_checkpoint_presentation_sha256).toBe(checkpointPresentationSha256(context.checkpointPresentation))
    expect(result.task.user_plan_approved_snapshot_sha256).toBe(snapshot.sha256)
    expect(existsSync(spawnPath(runDir))).toBe(false)
  })

  it('does not persist a decisions file when the md equals the defaults', async () => {
    const manifest = fixtureManifest()
    writeJson(join(runDir, 'test_objects_manifest.json'), manifest)
    writeFileSync(join(runDir, 'test_objects_manifest.md'), renderTestObjectManifestMd(manifest))
    const { state, context, snapshot } = await seedReviewedApproval(runDir)

    const result = await runUserPlanApprovalStage(state, { runDir })

    expect(existsSync(join(runDir, 'test_objects_decisions.json'))).toBe(false)
    expect(result.task.stages.user_plan_approval.status).toBe('completed')
    expect(result.task.user_plan_approved_checkpoint_presentation_sha256).toBe(checkpointPresentationSha256(context.checkpointPresentation))
    expect(result.task.user_plan_approved_snapshot_sha256).toBe(snapshot.sha256)
  })

  it('leaves approval untouched when no test_objects_manifest exists', async () => {
    expect(evaluateDecisionsGate({ manifest: null })).toEqual({ gate: 'absent' })
    const { state, context, snapshot } = await seedReviewedApproval(runDir)

    const result = await runUserPlanApprovalStage(state, { runDir })

    expect(existsSync(spawnPath(runDir))).toBe(false)
    expect(existsSync(join(runDir, 'test_objects_decisions.json'))).toBe(false)
    expect(result.task.stages.user_plan_approval.status).toBe('completed')
    expect(result.task.user_plan_approved_checkpoint_presentation_sha256).toBe(checkpointPresentationSha256(context.checkpointPresentation))
    expect(result.task.user_plan_approved_snapshot_sha256).toBe(snapshot.sha256)
    expect(result.task.stages.user_plan_approval.block_code).toBeUndefined()
  })

  it('never re-gates an approval that is already completed', async () => {
    writeJson(join(runDir, 'test_objects_manifest.json'), withUnresolvedPrompt(fixtureManifest()))
    const task = withCompleted(approvalTask(), ['review', 'user_plan_approval'])
    const state = persistState(runDir, task)

    const result = await runUserPlanApprovalStage(state, { runDir })

    expect(result).toBe(state)
    expect(existsSync(spawnPath(runDir))).toBe(false)
    expect(readTask(runDir).stages.user_plan_approval.status).toBe('completed')
    expect(readTask(runDir).stages.user_plan_approval.block_code).toBeUndefined()
  })

  it('evaluateDecisionsGate ignores an unresolved deferred row and still blocks on an unresolved selected row', async () => {
    const deferredAlias = 'RPT_DeferredClone'
    const manifest = {
      ...withUnresolvedPrompt(fixtureManifest()),
      rows: [
        ...withUnresolvedPrompt(fixtureManifest()).rows.map((row) => ({ ...row, scope: 'selected' })),
        {
          alias: deferredAlias, kind: 'clone', decision: 'unresolved', default_decision: 'unresolved',
          scope: 'deferred', object_type: 'report', access: 'mutate', isolation: 'exclusive',
          bound_units: [], candidates: [], current: null,
        },
      ],
    }
    writeJson(join(runDir, 'test_objects_manifest.json'), manifest)
    writeFileSync(join(runDir, 'test_objects_manifest.md'), renderTestObjectManifestMd(manifest))
    const state = persistState(runDir, approvalTask())

    const err = await runUserPlanApprovalStage(state, { runDir }).then(() => null, (caught) => caught)

    expect(isSpawnSignal(err)).toBe(true)
    expect(JSON.parse(readFileSync(err.manifestPath, 'utf8'))).toMatchObject({
      type: 'test_objects_decision',
      code: 'TEST_OBJECTS_UNRESOLVED',
      unresolved_aliases: [ALIAS],
    })
    const selectedAliases = manifest.rows.filter((row) => row.scope !== 'deferred').map((row) => row.alias)
    expect(evaluateDecisionsGate({ manifest, requiredAliases: selectedAliases })).toMatchObject({
      gate: 'blocked', code: 'TEST_OBJECTS_UNRESOLVED', unresolved: [ALIAS],
    })
    const deferredOnly = {
      ...manifest,
      rows: manifest.rows.map((row) => (row.alias === ALIAS ? { ...row, decision: 'reuse_inventory' } : row)),
    }
    expect(evaluateDecisionsGate({
      manifest: deferredOnly,
      requiredAliases: deferredOnly.rows.filter((row) => row.scope !== 'deferred').map((row) => row.alias),
    })).toMatchObject({ gate: 'resolved' })
  })
})
