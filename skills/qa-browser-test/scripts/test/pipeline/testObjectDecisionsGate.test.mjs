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
import { defaultTask } from '../../lib/run-context/workflowState.mjs'
import { defaultRun } from '../../lib/run-context/runIdentity.mjs'
import { buildTestObjectManifest, testObjectManifestDigest } from '../../lib/object-provisioning/testObjectManifest.mjs'
import { renderTestObjectManifestMd } from '../../lib/object-provisioning/testObjectManifestMd.mjs'
import { applyExclusiveClones } from '../../lib/object-provisioning/exclusiveCloneApply.mjs'
import { buildCloneCreationSteps } from '../../lib/object-provisioning/cloneSteps.mjs'

const FIXTURE_DIR = new URL('../fixtures/bcin9446-shared-fixture/', import.meta.url)
const ALIAS = 'RPT_NormalObjectPrompt'
const STALE_SHA = '0'.repeat(64)
const readFixture = (name) => JSON.parse(readFileSync(new URL(name, FIXTURE_DIR), 'utf8'))

const fixtureManifest = () => buildTestObjectManifest({
  aggregate: readFixture('objects_aggregate.json'),
  inventoryManifest: readFixture('inventory_reuse_manifest.json'),
  scenarios: readFixture('scenarios.json'),
  runId: 'BCIN-9446',
  generatedAt: '2026-09-16T00:00:00.000Z',
})

const withUnresolvedPrompt = (manifest) => ({
  ...manifest,
  rows: manifest.rows.map((row) => (row.alias === ALIAS
    ? { ...row, decision: 'unresolved', default_decision: 'unresolved' }
    : row)),
})

const withCompleted = (task, keys) => ({
  ...task,
  stages: Object.fromEntries(Object.entries(task.stages).map(([key, stage]) => [key,
    keys.includes(key) ? { ...stage, status: 'completed', completed_at: '2026-09-16T00:00:00.000Z' } : stage])),
})

const swapDecision = (markdown, alias, token) => markdown.split('\n')
  .map((line) => (line.startsWith(`| ${alias} |`) ? line.replace(/`[a-z_]+`/, `\`${token}\``) : line))
  .join('\n')

function writeJson(path, value) {
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`)
}

function approvalTask(overrides = {}) {
  const base = withCompleted(defaultTask('BCIN-9446', 'plan.md', null, { skip_confirm: true }), ['review'])
  return { ...base, ...overrides, flags: { ...base.flags, ...(overrides.flags ?? {}) }, stages: overrides.stages ?? base.stages }
}

function persistState(runDir, task) {
  const run = defaultRun('BCIN-9446')
  writeJson(join(runDir, 'task.json'), task)
  writeJson(join(runDir, 'run.json'), run)
  return { taskPath: join(runDir, 'task.json'), runPath: join(runDir, 'run.json'), task, run }
}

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

  it('rejects a current JSON document that omits a selected unresolved manifest row', () => {
    const manifest = {
      schema_version: 1,
      rows: [{
        alias: ALIAS,
        kind: 'strategy_object',
        scope: 'selected',
        decision: 'unresolved',
        default_decision: 'unresolved',
      }],
    }
    const decisions = {
      schema_version: 1,
      manifest_sha256: testObjectManifestDigest(manifest),
      decided_by: 'operator',
      decisions: [],
    }

    expect(() => evaluateDecisionsGate({ manifest, decisionsJson: decisions })).toThrow(ALIAS)
  })

  it('rejects operator_provided without a valid object id and accepts a valid operator-provided decision', () => {
    const manifest = fixtureManifest()
    const decisionsForRows = (entry) => ({
      schema_version: 1,
      manifest_sha256: testObjectManifestDigest(manifest),
      decided_by: 'operator',
      decisions: manifest.rows.map((row) => (row.alias === ALIAS ? entry : {
        alias: row.alias,
        decision: row.decision,
      })),
    })

    expect(() => evaluateDecisionsGate({
      manifest,
      decisionsJson: decisionsForRows({ alias: ALIAS, decision: 'operator_provided' }),
    })).toThrow(ALIAS)

    expect(() => evaluateDecisionsGate({
      manifest,
      decisionsJson: decisionsForRows({
        alias: ALIAS,
        decision: 'operator_provided',
        object_id: 'ABC123',
      }),
    })).toThrow(ALIAS)

    expect(evaluateDecisionsGate({
      manifest,
      decisionsJson: decisionsForRows({
        alias: ALIAS,
        decision: 'operator_provided',
        object_id: 'ABCDEF0123456789ABCDEF0123456789',
      }),
    })).toMatchObject({ gate: 'resolved' })
  })

  it('requires every selected JSON row, permits omitted deferred rows, and validates supplied rows', () => {
    const manifest = {
      schema_version: 1,
      rows: [
        { alias: 'RPT_A', kind: 'strategy_object', scope: 'selected', decision: 'reuse_inventory' },
        { alias: 'RPT_B', kind: 'strategy_object', scope: 'selected', decision: 'create_new' },
        { alias: 'RPT_C__x01', kind: 'clone', scope: 'deferred', decision: 'unresolved' },
      ],
    }
    const document = (decisions) => ({
      schema_version: 1,
      manifest_sha256: testObjectManifestDigest(manifest),
      decisions,
    })
    const selected = [
      { alias: 'RPT_A', decision: 'reuse_inventory' },
      { alias: 'RPT_B', decision: 'create_new' },
    ]

    expect(() => evaluateDecisionsGate({
      manifest, decisionsJson: document(selected.slice(0, 1)), requiredAliases: ['RPT_A', 'RPT_B'],
    })).toThrow('RPT_B')
    expect(evaluateDecisionsGate({
      manifest, decisionsJson: document(selected), requiredAliases: ['RPT_A', 'RPT_B'],
    })).toMatchObject({ gate: 'resolved' })
    expect(() => evaluateDecisionsGate({ manifest, decisionsJson: document(selected) })).toThrow('RPT_C__x01')
    expect(evaluateDecisionsGate({
      manifest,
      decisionsJson: document([...selected, { alias: 'RPT_C__x01', decision: 'unresolved' }]),
      requiredAliases: ['RPT_A', 'RPT_B'],
    })).toMatchObject({ gate: 'resolved' })

    expect(() => evaluateDecisionsGate({
      manifest,
      decisionsJson: document([...selected, { alias: 'RPT_C__x01', decision: 'reuse_inventory' }]),
      requiredAliases: ['RPT_A', 'RPT_B'],
    })).toThrow('RPT_C__x01')
    expect(() => evaluateDecisionsGate({
      manifest,
      decisionsJson: document([...selected, { alias: 'RPT_A', decision: 'reuse_inventory' }]),
      requiredAliases: ['RPT_A', 'RPT_B'],
    })).toThrow('RPT_A')
    expect(() => evaluateDecisionsGate({
      manifest,
      decisionsJson: document([...selected, { alias: 'RPT_Unknown', decision: 'create_new' }]),
      requiredAliases: ['RPT_A', 'RPT_B'],
    })).toThrow('RPT_Unknown')
  })

  it('returns stale before validating JSON row completeness or operator metadata', () => {
    const manifest = fixtureManifest()
    expect(evaluateDecisionsGate({
      manifest,
      decisionsJson: {
        schema_version: 1,
        manifest_sha256: STALE_SHA,
        decisions: [{ alias: ALIAS, decision: 'operator_provided' }],
      },
      requiredAliases: [ALIAS],
    })).toMatchObject({ gate: 'blocked', code: 'TEST_OBJECTS_DECISIONS_STALE' })
  })

  it('parses an operator-edited manifest md that differs from defaults, persists decisions json and proceeds', async () => {
    const manifest = fixtureManifest()
    writeJson(join(runDir, 'test_objects_manifest.json'), manifest)
    writeFileSync(join(runDir, 'test_objects_manifest.md'), swapDecision(renderTestObjectManifestMd(manifest), ALIAS, 'create_new'))
    const state = persistState(runDir, approvalTask())

    const result = await runUserPlanApprovalStage(state, { runDir })

    const decisionsPath = join(runDir, 'test_objects_decisions.json')
    expect(existsSync(decisionsPath)).toBe(true)
    const persisted = JSON.parse(readFileSync(decisionsPath, 'utf8'))
    expect(persisted.decided_by).toBe('operator')
    expect(persisted.decisions.find((entry) => entry.alias === ALIAS).decision).toBe('create_new')
    expect(result.task.stages.user_plan_approval.status).toBe('completed')
    expect(existsSync(spawnPath(runDir))).toBe(false)
  })

  it('does not persist a decisions file when the md equals the defaults', async () => {
    const manifest = fixtureManifest()
    writeJson(join(runDir, 'test_objects_manifest.json'), manifest)
    writeFileSync(join(runDir, 'test_objects_manifest.md'), renderTestObjectManifestMd(manifest))
    const state = persistState(runDir, approvalTask())

    const result = await runUserPlanApprovalStage(state, { runDir })

    expect(existsSync(join(runDir, 'test_objects_decisions.json'))).toBe(false)
    expect(result.task.stages.user_plan_approval.status).toBe('completed')
  })

  it('leaves approval untouched when no test_objects_manifest exists', async () => {
    expect(evaluateDecisionsGate({ manifest: null })).toEqual({ gate: 'absent' })
    const state = persistState(runDir, approvalTask())

    const result = await runUserPlanApprovalStage(state, { runDir })

    expect(existsSync(spawnPath(runDir))).toBe(false)
    expect(existsSync(join(runDir, 'test_objects_decisions.json'))).toBe(false)
    expect(result.task.stages.user_plan_approval.status).toBe('completed')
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

  it('decisions gate stays green when clone rows carry their default decision', () => {
    const scenarios = readFixture('scenarios.json')
    const manifest = buildTestObjectManifest({
      aggregate: applyExclusiveClones({
        aggregate: readFixture('objects_aggregate.json'),
        scenarios,
        buildCreationSteps: buildCloneCreationSteps,
      }).aggregate,
      inventoryManifest: readFixture('inventory_reuse_manifest.json'),
      scenarios,
      runId: 'BCIN-9446',
      generatedAt: '2026-09-16T00:00:00.000Z',
    })
    const clones = manifest.rows.filter((row) => row.kind === 'clone')
    expect(clones).toHaveLength(33)
    expect(clones.every((row) => row.decision === 'clone_from_inventory')).toBe(true)
    expect(evaluateDecisionsGate({ manifest })).toMatchObject({ gate: 'resolved' })
    expect(evaluateDecisionsGate({
      manifest, manifestMd: renderTestObjectManifestMd(manifest),
    })).toMatchObject({ gate: 'resolved', persist: false })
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
