import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { freezeManifest } from '../../lib/coverage-contract/manifestFreeze.mjs'
import { runV3ApprovalStage } from '../../lib/pipeline/v3ApprovalStage.mjs'
import { runStageTraced } from '../../lib/trace/stageTrace.mjs'

const dirs = []
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('runV3ApprovalStage --skip-confirm', () => {
  it('skips the operator gate and feedback artifact while recording the accepted snapshot digest', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'v3-approval-stage-'))
    dirs.push(runDir)
    const manifest = freezeManifest({
      coverage_contract_version: 3,
      campaigns: [], execution_units: [], checks: [],
      expected_counts: { campaigns: 0, units: 0, checks: 0 },
    })
    writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(manifest))
    const state = {
      task: {
        flags: { skip_confirm: true },
        stages: { user_plan_approval: { status: 'pending' } },
      },
      run: {},
    }

    const result = await runV3ApprovalStage(state, { runDir })

    expect(result.task.user_plan_approved_snapshot_sha256).toBe(manifest.content_hash)
    expect(result.task.stages.user_plan_approval).toMatchObject({
      status: 'skipped',
      skipped_reason: '--skip-confirm accepted the frozen coverage-contract v3 manifest without soliciting feedback',
      execution_mode: 'operator_gate_skipped',
      accepted_snapshot_sha256: manifest.content_hash,
      expected_llm_calls: 0,
    })
    const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
    expect(events.map((event) => event.kind)).toEqual(['start', 'end'])
    expect(Date.parse(events[0].timestamp)).toBeLessThanOrEqual(Date.parse(events[1].timestamp))
  })

  it('records skip-confirm durably and ignores a stale rejection feedback file', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'v3-approval-stage-'))
    dirs.push(runDir)
    const manifest = freezeManifest({
      coverage_contract_version: 3,
      campaigns: [], execution_units: [], checks: [],
      expected_counts: { campaigns: 0, units: 0, checks: 0 },
    })
    const task = {
      flags: { skip_confirm: true },
      stages: { user_plan_approval: { status: 'pending' } },
    }
    writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(manifest))
    writeFileSync(join(runDir, 'v3_user_feedback.md'), 'stale rejection from an earlier decision')
    writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
    writeFileSync(join(runDir, 'run.json'), '{}')
    const state = {
      taskPath: join(runDir, 'task.json'), runPath: join(runDir, 'run.json'), task, run: {},
    }

    await runStageTraced({
      handler: runV3ApprovalStage, state, stageOpts: { runDir },
      opts: { runDir, stage: 'user_plan_approval' },
    })

    const saved = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    const records = readFileSync(join(runDir, 'trace.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
    const feedback = records.find((record) => record.kind === 'io'
      && record.direction === 'out' && record.path.endsWith('v3_user_feedback.md'))
    expect(saved.stages.user_plan_approval.approval_outcome).toBe('skipped')
    expect(feedback).toMatchObject({ artifact_state: 'skipped', declared: false })
  })

  it('records an ordered terminal envelope when snapshot validation fails', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'v3-approval-stage-'))
    dirs.push(runDir)
    writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify({ coverage_contract_version: 3 }))
    const state = {
      task: { flags: { skip_confirm: true }, stages: { user_plan_approval: { status: 'pending' } } },
      run: {},
    }

    await expect(runV3ApprovalStage(state, { runDir })).rejects.toThrow(/integrity/)

    const events = readFileSync(join(runDir, 'events.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
    expect(events.map((event) => event.kind)).toEqual(['start', 'end'])
    expect(Date.parse(events[0].timestamp)).toBeLessThanOrEqual(Date.parse(events[1].timestamp))
  })

  it('persists an explicit interactive operator-gate mode before pausing', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'v3-approval-stage-'))
    dirs.push(runDir)
    const manifest = freezeManifest({
      coverage_contract_version: 3,
      campaigns: [], execution_units: [], checks: [],
      expected_counts: { campaigns: 0, units: 0, checks: 0 },
    })
    writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(manifest))
    writeFileSync(join(runDir, 'task.json'), '{}')
    writeFileSync(join(runDir, 'run.json'), '{}')
    const state = {
      taskPath: join(runDir, 'task.json'), runPath: join(runDir, 'run.json'),
      task: {
        flags: { skip_confirm: false },
        stages: {
          test_plan: { status: 'completed' }, review: { status: 'completed' },
          user_plan_approval: { status: 'pending' },
        },
      },
      run: {},
    }

    const error = await runV3ApprovalStage(state, { runDir }).then(() => null, (caught) => caught)

    expect(error?.type).toBe('SpawnSignal')
    expect(existsSync(join(runDir, 'spawn_manifest_user_approval.json'))).toBe(true)
    expect(JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8')).stages.user_plan_approval).toMatchObject({
      execution_mode: 'operator_gate',
      expected_llm_calls: 0,
    })
  })

  it('records approval durably and does not reactivate stale rejection feedback', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'v3-approval-stage-'))
    dirs.push(runDir)
    const manifest = freezeManifest({
      coverage_contract_version: 3,
      campaigns: [], execution_units: [], checks: [],
      expected_counts: { campaigns: 0, units: 0, checks: 0 },
    })
    const task = {
      flags: { skip_confirm: false },
      stages: {
        test_plan: { status: 'completed' }, review: { status: 'completed' },
        user_plan_approval: { status: 'in_progress', started_at: new Date().toISOString() },
      },
    }
    writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(manifest))
    writeFileSync(join(runDir, 'spawn_manifest_user_approval.json'), JSON.stringify({ snapshot_sha256: manifest.content_hash }))
    writeFileSync(join(runDir, 'user_approval_result.json'), JSON.stringify({ approved: true }))
    writeFileSync(join(runDir, 'v3_user_feedback.md'), 'stale rejection from an earlier decision')
    writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
    writeFileSync(join(runDir, 'run.json'), '{}')
    const state = {
      taskPath: join(runDir, 'task.json'), runPath: join(runDir, 'run.json'), task, run: {},
    }

    await runStageTraced({
      handler: runV3ApprovalStage, state, stageOpts: { runDir },
      opts: { runDir, stage: 'user_plan_approval' },
    })

    const saved = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    const records = readFileSync(join(runDir, 'trace.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
    const feedback = records.find((record) => record.kind === 'io'
      && record.direction === 'out' && record.path.endsWith('v3_user_feedback.md'))
    expect(saved.stages.user_plan_approval.approval_outcome).toBe('approved')
    expect(feedback).toMatchObject({ artifact_state: 'not_supplied', declared: false })
  })

  it('emits structured missing-required feedback from a real rejected approval trace', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'v3-approval-stage-'))
    dirs.push(runDir)
    const manifest = freezeManifest({
      coverage_contract_version: 3,
      campaigns: [], execution_units: [], checks: [],
      expected_counts: { campaigns: 0, units: 0, checks: 0 },
    })
    const task = {
      flags: { skip_confirm: false },
      stages: {
        test_plan: { status: 'completed' }, review: { status: 'completed' },
        user_plan_approval: { status: 'in_progress', started_at: new Date().toISOString() },
      },
    }
    writeFileSync(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(manifest))
    writeFileSync(join(runDir, 'spawn_manifest_user_approval.json'), JSON.stringify({ snapshot_sha256: manifest.content_hash }))
    writeFileSync(join(runDir, 'user_approval_result.json'), JSON.stringify({ approved: false, feedback: 'revise coverage' }))
    writeFileSync(join(runDir, 'task.json'), JSON.stringify(task))
    writeFileSync(join(runDir, 'run.json'), '{}')
    const state = {
      taskPath: join(runDir, 'task.json'), runPath: join(runDir, 'run.json'), task, run: {},
    }

    await expect(runStageTraced({
      handler: runV3ApprovalStage,
      state,
      stageOpts: { runDir },
      opts: { runDir, stage: 'user_plan_approval' },
    })).rejects.toMatchObject({ code: 'V3_APPROVAL_REJECTED_REGENERATION_REQUIRED' })

    const saved = JSON.parse(readFileSync(join(runDir, 'task.json'), 'utf8'))
    const records = readFileSync(join(runDir, 'trace.jsonl'), 'utf8').trim().split('\n').map(JSON.parse)
    const feedback = records.find((record) => record.kind === 'io'
      && record.direction === 'out' && record.path.endsWith('v3_user_feedback.md'))
    expect(saved.stages.user_plan_approval.approval_outcome).toBe('rejected')
    expect(feedback).toMatchObject({
      artifact_state: 'missing_required', declared: true, present: true,
      applicability_reason: 'operator rejection activated the required v3 feedback artifact',
    })
  })
})
