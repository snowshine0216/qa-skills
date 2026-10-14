import { mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { runControlTick } from '../../lib/execution-control/controlTick.mjs'
import { commitExecutionPolicy } from '../../lib/execution-control/policyRepository.mjs'
import { recordCheckpoint, recordControlAck } from '../../lib/execution-control/checkpoints.mjs'
import { appendControllerEvent, drainCheckpoints,
  readControllerEvents } from '../../lib/execution-control/controllerRepository.mjs'
import { evaluateScopedAdmission } from '../../lib/execution-control/scopedAdmission.mjs'
import { canonicalLeanJson, sha256Bytes } from '../../../../../lib/canonical-json.mjs'

async function enablePolicy(runDir, unitId, requires = []) {
  const manifest = { coverage_contract_version: 3, plan_sha256: 'plan', units: [{ unit_id: unitId }] }
  const manifestDigest = sha256Bytes(canonicalLeanJson(manifest))
  await writeFile(join(runDir, 'coverage_execution_manifest.json'), JSON.stringify(manifest))
  await writeFile(join(runDir, 'run.json'), JSON.stringify({ run_id: 'r' }))
  await commitExecutionPolicy({ runDir,
    policy: { schema_version: 'qbt-execution-policy/v1', mode: 'enforce', plan_digest: 'plan', manifest_digest: manifestDigest },
    bindings: { schema_version: 'qbt-prerequisite-bindings/v1', plan_digest: 'plan', manifest_digest: manifestDigest,
      bindings: [{ unit_id: unitId, requires }] } })
  return manifestDigest
}

describe('control tick', () => {
  it('drains checkpoint-only ticks and requests termination after two unacknowledged decisions', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'qbt-tick-'))
    const dir = join(runDir, 'scenarios', 'A', 'attempts', '1', 'checkpoints')
    await mkdir(dir, { recursive: true })
    await writeFile(join(runDir, 'run.json'), JSON.stringify({ run_id: 'r' }))
    await writeFile(join(runDir, 'events.jsonl'), `${JSON.stringify({ kind: 'scenario_start', stage: 'execution', id: 'A', scenario_id: 'A', attempt: 1 })}\n`)
    await writeFile(join(dir, '1.json'), `${JSON.stringify({ schema_version: 'qbt-observation/v1', run_id: 'r', unit_id: 'A', kind: 'scenario', generation: 1, sequence: 1, step_or_check_id: 'x', observation_kind: 'heartbeat', observed_at: '2026-09-22T12:00:00.000Z', summary: 'alive', evidence_refs: [] })}\n`)
    expect((await runControlTick({ runDir, observedAt: '2026-09-22T12:00:01.000Z' })).termination_required).toEqual([])
    const second = await runControlTick({ runDir, observedAt: '2026-09-22T12:00:31.000Z' })
    expect(second.termination_required).toEqual([{ kind: 'scenario', unit_id: 'A', generation: 1, reason: 'control_ack_missing' }])
  })

  it('accepts only the exact current decision acknowledgement', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'qbt-tick-ack-'))
    const attemptDir = join(runDir, 'scenarios', 'A', 'attempts', '1')
    await mkdir(join(attemptDir, 'checkpoints'), { recursive: true })
    await writeFile(join(runDir, 'run.json'), JSON.stringify({ run_id: 'r' }))
    await writeFile(join(runDir, 'events.jsonl'), `${JSON.stringify({ kind: 'scenario_start', stage: 'execution', id: 'A', scenario_id: 'A', attempt: 1 })}\n`)
    await writeFile(join(attemptDir, 'checkpoints', '1.json'), `${JSON.stringify({ schema_version: 'qbt-observation/v1', run_id: 'r', unit_id: 'A', kind: 'scenario', generation: 1, sequence: 1, step_or_check_id: 'x', observation_kind: 'heartbeat', observed_at: '2026-09-22T12:00:00.000Z', summary: 'alive', evidence_refs: [] })}\n`)
    await runControlTick({ runDir })
    const response = JSON.parse(await readFile(join(attemptDir, 'control_response.json'), 'utf8'))
    await writeFile(join(attemptDir, 'control_ack.json'), `${JSON.stringify({
      unit_id: 'A', kind: 'scenario', generation: 1, decision_id: response.decision_id,
      decision_sequence: response.decision_sequence, safe_stop: false,
    })}\n`)
    expect((await runControlTick({ runDir })).termination_required).toEqual([])
  })

  it('acknowledges the prior active-policy decision before publishing the next response', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'qbt-tick-policy-ack-'))
    await enablePolicy(runDir, 'A')
    await writeFile(join(runDir, 'events.jsonl'), `${JSON.stringify({
      kind: 'scenario_start', stage: 'execution', id: 'A', scenario_id: 'A', attempt: 1,
    })}\n`)
    const first = await runControlTick({ runDir, observedAt: '2026-09-22T12:00:01.000Z' })
    const decision = first.decisions[0]
    await recordControlAck(runDir, { run_id: 'r', unit_id: 'A', kind: 'scenario', generation: 1,
      decision_id: decision.decision_id, decision_sequence: decision.decision_sequence,
      safe_stop: false })

    const second = await runControlTick({ runDir, observedAt: '2026-09-22T12:00:31.000Z' })

    expect(second.termination_required).toEqual([])
    expect(second.decisions[0].decision_sequence).toBe(2)
    expect(JSON.parse(await readFile(join(runDir, 'scenarios', 'A', 'attempts', '1',
      'control_acks', '1.json'), 'utf8')).decision_id).toBe(decision.decision_id)
  })

  it('warns at five minutes and emits one bounded diagnosis after ten meaningful minutes', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'qbt-tick-liveness-'))
    const digest = await enablePolicy(runDir, 'A')
    const checkpointDir = join(runDir, 'scenarios', 'A', 'attempts', '1', 'checkpoints')
    await mkdir(checkpointDir, { recursive: true })
    await mkdir(join(runDir, 'evidence'), { recursive: true })
    await writeFile(join(runDir, 'evidence', 'progress.json'), '{}\n')
    await writeFile(join(runDir, 'events.jsonl'), `${JSON.stringify({
      kind: 'scenario_start', stage: 'execution', id: 'A', scenario_id: 'A', attempt: 1,
      timestamp: '2026-09-22T12:00:00.000Z',
    })}\n`)
    const checkpoint = (sequence, observationKind, observedAt) => ({
      schema_version: 'qbt-observation/v1', run_id: 'r', unit_id: 'A', kind: 'scenario',
      generation: 1, sequence, step_or_check_id: 'x', observation_kind: observationKind,
      observed_at: observedAt, summary: observationKind,
      evidence_refs: observationKind === 'heartbeat' ? [] : ['evidence/progress.json'],
      source_fingerprint: digest,
    })
    await writeFile(join(checkpointDir, '1.json'), `${JSON.stringify(
      checkpoint(1, 'progress', '2026-09-22T12:00:30.000Z'))}\n`)
    await writeFile(join(checkpointDir, '2.json'), `${JSON.stringify(
      checkpoint(2, 'heartbeat', '2026-09-22T12:05:00.000Z'))}\n`)

    const first = await runControlTick({ runDir, observedAt: '2026-09-22T12:11:00.000Z' })
    expect(first.liveness_warnings).toEqual([expect.objectContaining({
      unit_id: 'A', generation: 1, reason: 'child_liveness_stale',
      last_observed_at: '2026-09-22T12:05:00.000Z',
    })])
    expect(first.decisions[0]).toMatchObject({ decision: 'await', reason: 'meaningful_progress_stalled' })
    expect(first.auxiliary_requests).toEqual([expect.objectContaining({
      subtype: 'diagnosis', parent_planned_ids: ['A'], reason: 'meaningful_progress_stalled',
      budgets: { max_active_seconds: 300, max_attempts: 2 },
    })])
    expect(first.auxiliary_requests[0].proposal_digest).toMatch(/^[a-f0-9]{64}$/)
    const second = await runControlTick({ runDir, observedAt: '2026-09-22T12:11:30.000Z' })
    expect(second.auxiliary_requests).toEqual([])
  })

  it('emits one frozen readiness request for an unverified prerequisite binding', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'qbt-tick-readiness-'))
    const scope = { environment_build: 'env@1', surface: 'library', fixture_id: 'F' }
    await enablePolicy(runDir, 'A', [{ prerequisite_id: 'fixture-F', scope,
      readiness_probe: { steps: ['Open F'], oracle: { kind: 'exists', expected: true },
        required_evidence: ['evidence/f.json'], reset_recipe: ['close'] },
      reset_epoch: 'epoch-1', lease_requirements: { lane: 1 } }])

    const first = await runControlTick({ runDir, observedAt: '2026-09-22T12:00:00.000Z' })
    expect(first.auxiliary_requests).toEqual([expect.objectContaining({ subtype: 'readiness',
      scope, reset_epoch: 'epoch-1', parent_planned_ids: ['A'], reason: 'prerequisite_unverified' })])
    expect(first.auxiliary_requests[0].body.oracle).toEqual({ kind: 'exists', expected: true })
    expect(first.auxiliary_requests[0].proposal_digest).toMatch(/^[a-f0-9]{64}$/)
    expect((await runControlTick({ runDir, observedAt: '2026-09-22T12:00:30.000Z' }))
      .auxiliary_requests[0].request_id).toBe(first.auxiliary_requests[0].request_id)
  })

  it.each(['missing', 'wrong-subtype'])(
    'stops booked exploration when charter authority is %s', async (manifestState) => {
      const runDir = await mkdtemp(join(tmpdir(), 'qbt-tick-exploration-authority-'))
      const auxId = 'aux-booked'
      await enablePolicy(runDir, 'A')
      await writeFile(join(runDir, 'events.jsonl'), `${JSON.stringify({
        kind: 'object_start', stage: 'execution', unit_kind: 'auxiliary',
        object_name: auxId, attempt: 1,
      })}\n`)
      await mkdir(join(runDir, 'exploration', 'commits'), { recursive: true })
      await writeFile(join(runDir, 'exploration', 'commits', `${auxId}.json`), '{}')
      if (manifestState === 'wrong-subtype') {
        await mkdir(join(runDir, 'auxiliary', auxId), { recursive: true })
        await writeFile(join(runDir, 'auxiliary', auxId, 'manifest.json'),
          JSON.stringify({ subtype: 'diagnosis' }))
      }

      const tick = await runControlTick({ runDir })

      expect(tick.decisions).toContainEqual(expect.objectContaining({
        unit_id: auxId, decision: 'stop_safe', reason: 'authority_invalid',
      }))
    },
  )

  it('records controller journal cursor and durable rejection receipt per attempt sequence', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'qbt-controller-cursor-'))
    await writeFile(join(runDir, 'run.json'), JSON.stringify({ run_id: 'r' }))
    await mkdir(join(runDir, 'evidence'), { recursive: true })
    await writeFile(join(runDir, 'evidence', 'p.json'), '{}\n')
    await writeFile(join(runDir, 'events.jsonl'), ['A', 'B'].map((id) => JSON.stringify({
      kind: 'scenario_start', stage: 'execution', id, scenario_id: id, attempt: 1,
    })).join('\n') + '\n')
    const checkpoint = (unitId, sequence, summary = 'progress') => ({
      schema_version: 'qbt-observation/v1', run_id: 'r', unit_id: unitId, kind: 'scenario',
      generation: 1, sequence, step_or_check_id: 'x', observation_kind: 'progress',
      observed_at: '2026-09-23T00:00:00.000Z', summary, evidence_refs: ['evidence/p.json'],
    })
    await recordCheckpoint(runDir, checkpoint('A', 1))
    await recordCheckpoint(runDir, checkpoint('B', 1))
    await recordCheckpoint(runDir, checkpoint('A', 3))
    await expect(recordCheckpoint(runDir, checkpoint('A', 1, 'conflict')))
      .rejects.toThrow('CHECKPOINT_SEQUENCE_CONFLICT')
    await expect(recordCheckpoint(runDir, { ...checkpoint('A', 4), generation: 2 }))
      .rejects.toThrow('CHECKPOINT_GENERATION_STALE')
    expect(JSON.parse(await readFile(join(runDir, 'scenarios', 'A', 'attempts', '2',
      'checkpoint_rejections', '4.json'), 'utf8')).code).toBe('CHECKPOINT_GENERATION_STALE')
    await drainCheckpoints(runDir)
    const receipt = JSON.parse(await readFile(join(runDir, 'scenarios', 'A', 'attempts', '1',
      'checkpoint_receipt.json'), 'utf8'))
    expect(receipt.event_cursor).toBe(3)
    expect(receipt.rejected_sequences).toContainEqual(expect.objectContaining({ sequence: 2,
      reason: 'sequence_gap', code: 'CHECKPOINT_SEQUENCE_GAP' }))
    expect(receipt.rejected_sequences).toContainEqual(expect.objectContaining({
      sequence: 1, reason: 'sequence_conflict', code: 'CHECKPOINT_SEQUENCE_CONFLICT' }))
  })

  it('emits one bounded diagnosis for an accepted uncertain blocker without resolving it', async () => {
    const runDir = await mkdtemp(join(tmpdir(), 'qbt-tick-blocker-diagnosis-'))
    const scope = { environment_build: 'env@1', surface: 'library', fixture_id: 'F' }
    const requirement = { prerequisite_id: 'fixture-F', scope, reset_epoch: 'epoch-1',
      cause_class: 'unresolved' }
    await enablePolicy(runDir, 'A', [requirement])
    await appendControllerEvent(runDir, { schema_version: 'qbt-controller-event/v1',
      type: 'checkpoint', run_id: 'r', unit_id: 'A', kind: 'scenario', generation: 1,
      sequence: 1, observation_kind: 'prerequisite_failure', evidence_refs: ['evidence/f.json'],
      blocker_candidate: { prerequisite_id: 'fixture-F', scope, reset_epoch: 'epoch-1',
        cause_class: 'unresolved' } })
    const first = await runControlTick({ runDir, observedAt: '2026-09-23T00:00:00.000Z' })
    expect(first.auxiliary_requests).toEqual([expect.objectContaining({ subtype: 'diagnosis',
      scope, reset_epoch: 'epoch-1', parent_planned_ids: ['A'], reason: 'uncertain_blocker' })])
    expect((await runControlTick({ runDir,
      observedAt: '2026-09-23T00:00:30.000Z' })).auxiliary_requests).toEqual([])
    await appendControllerEvent(runDir, { type: 'diagnosis_observed', state: 'uncertain',
      scope, reset_epoch: 'epoch-1', observations: [{ cause_class: 'unresolved' }] })
    const events = await readControllerEvents(runDir)
    const decision = evaluateScopedAdmission({ units: [{ id: 'A', requires: [requirement] }],
      events, policyMode: 'enforce' })
    expect(decision.blockers[0].state).toBe('diagnosing')
    expect(decision.held.map((unit) => unit.id)).toEqual(['A'])
    expect((await runControlTick({ runDir,
      observedAt: '2026-09-23T00:01:00.000Z' })).auxiliary_requests).toEqual([])
  })
})
