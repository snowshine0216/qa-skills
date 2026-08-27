import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  acknowledgeTransitionOutcomes, appendCommitPending, pendingTerminalRecords,
} from '../../lib/dispatch-control/dispatchTransitionRecovery.mjs'
import { appendEvent, readEvents } from '../../lib/unit-commit/eventsLogger.mjs'

const dirs = []
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})
const record = (unitKind, generation) => ({
  stage: unitKind === 'scenario' ? 'execution' : 'object_creation',
  unit_kind: unitKind, unit_id: 'shared', generation,
})
const endEvent = (unitKind, generation) => ({
  kind: unitKind === 'scenario' ? 'scenario_end' : 'object_end',
  stage: unitKind === 'scenario' ? 'execution' : 'object_creation',
  id: 'shared', [unitKind === 'scenario' ? 'scenario_id' : 'object_name']: 'shared',
  unit_kind: unitKind, attempt: generation, timestamp: '2026-08-26T00:00:02.000Z',
})

describe('dispatch transition recovery coordinates', () => {
  it('acknowledges only the exact stage, kind, id, and generation', async () => {
    const runDir = mkdtempSync(join(tmpdir(), 'transition-coordinates-'))
    dirs.push(runDir)
    const scenario1 = record('scenario', 1)
    const scenario2 = record('scenario', 2)
    const object1 = record('object', 1)
    for (const exact of [scenario1, scenario2, object1]) {
      await appendCommitPending(runDir, exact, '2026-08-26T00:00:01.000Z')
      await appendEvent(runDir, endEvent(exact.unit_kind, exact.generation))
    }

    await acknowledgeTransitionOutcomes(runDir, {
      commits: ['shared'], retries: [], exhausted: [],
      transition_coordinates: [{
        stage: 'execution', unit_kind: 'scenario', unit_id: 'shared', generation: 1,
        transition_kind: 'commit',
      }],
    })

    expect(pendingTerminalRecords([scenario1, scenario2, object1], await readEvents(runDir)))
      .toEqual([scenario2, object1])
    const acknowledgements = (await readEvents(runDir))
      .filter((event) => event.kind === 'dispatch_slot_release_resumed')
    expect(acknowledgements).toEqual([expect.objectContaining({
      stage: 'execution', unit_kind: 'scenario', id: 'shared', attempt: 1,
    })])
  })
})
