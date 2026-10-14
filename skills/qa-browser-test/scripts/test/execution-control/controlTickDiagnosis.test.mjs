import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { runControlTick } from '../../lib/execution-control/controlTick.mjs'
import { appendControllerEvent, readControllerEvents } from '../../lib/execution-control/controllerRepository.mjs'
import { evaluateScopedAdmission } from '../../lib/execution-control/scopedAdmission.mjs'
import { enablePolicy } from './controlTickFixtures.mjs'

describe('control tick diagnosis intents', () => {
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
      observedAt: '2026-09-23T00:00:30.000Z' })).auxiliary_requests).toEqual(first.auxiliary_requests)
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
