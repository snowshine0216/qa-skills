import { expect, test } from 'vitest'
import { recordObservation, recordObservationEvent, readObservation } from '../../../readiness/workflow/api.mjs'
import { setup } from '../workflow/fixtures/register.mjs'
import { eventRequest, admission, started } from '../workflow/fixtures/observation.mjs'

test('fifth consecutive unique admission closes before completion with the whole adverse census', async () => {
  const deps = setup()
  try {
    let detail = await started(deps)
    for (let i = 1; i <= 5; i++) detail = await recordObservationEvent(eventRequest(detail, admission('unit-' + i, i), i + 1), deps)
    expect(detail).toMatchObject({ exitCode: 0, observation: { state: 'hypothetical-cutoff', cutoff: { actualAt: '2026-10-16T16:00:00+08:00', cause: 'fifth-admission' } } })
    expect(detail.observation.admitted.map(item => item.workId)).toEqual(['W1', 'W2', 'W3', 'W4', 'W5'])
    expect(detail.observation.census.map(item => item.disposition)).toEqual(['blocked', 'failed', 'interrupted', 'no-output', 'uncaptured'])
    expect(detail.observation.census[0].attempts).toHaveLength(2)
    expect(detail.snapshot.cutoffSnapshot.census[4].outstanding).toEqual(['No saved FC outcome'])
    const sixth = await recordObservationEvent(eventRequest(detail, admission('unit-6', 6), 7), deps)
    expect(sixth.exitCode).toBe(1)
    expect((await readObservation({ id: detail.id }, deps)).digest).toBe(detail.digest)
  } finally { deps.cleanup() }
})
test('later eligible work cannot skip an earlier eligible inventory unit', async () => {
  const deps = setup()
  try {
    const detail = await started(deps)
    expect(await recordObservationEvent(eventRequest(detail, admission('unit-2', 1), 2), deps)).toMatchObject({ exitCode: 1 })
  } finally { deps.cleanup() }
})

test('repeat attempts use one slot and cohort cannot be reset after start', async () => {
  const { recordObservation, recordObservationEvent } = await import('../../../readiness/workflow/api.mjs')
  const { observationRequest } = await import('../workflow/fixtures/observation.mjs')
  const deps = setup()
  try {
    let detail = await started(deps)
    detail = await recordObservationEvent(eventRequest(detail, admission('unit-1', 1), 2), deps)
    const repeated = await recordObservationEvent(eventRequest(detail, admission('unit-1', 1), 3), deps)
    expect(repeated.observation.admitted).toHaveLength(1)
    expect(repeated.observation.census[0].attempts).toHaveLength(2)
    const malicious = { ...repeated.snapshot, declaration: { ...repeated.snapshot.declaration, orderedUnitIds: [...repeated.snapshot.declaration.orderedUnitIds].reverse() }, events: [] }
    const reset = observationRequest(malicious); reset.append.expectedRevision = repeated.headRevisionId; reset.append.sourceKey = 'retune'
    expect(await recordObservation(reset, deps)).toMatchObject({ exitCode: 1 })
  } finally { deps.cleanup() }
})

test('exact same-source event replay is a no-op and altered source content conflicts', async () => {
  const deps = setup()
  try {
    const detail = await started(deps)
    const input = eventRequest(detail, admission('unit-1', 1), 2)
    const first = await recordObservationEvent(input, deps)
    const replay = await recordObservationEvent(input, deps)
    expect(replay).toMatchObject({ exitCode: 0, save: { replay: true } })
    expect(replay.digest).toBe(first.digest)
    expect(replay.observation.admitted).toHaveLength(1)
    expect(await recordObservationEvent({ ...input, event: { ...input.event, reason: 'Changed' } }, deps)).toMatchObject({ exitCode: 1, error: 'SOURCE_CONFLICT' })
  } finally { deps.cleanup() }
})

test('ineligible audit entries consume no extra slot', async () => {
  const { recordObservation } = await import('../../../readiness/workflow/api.mjs')
  const { observation, observationRequest, startEvent } = await import('../workflow/fixtures/observation.mjs')
  const deps = setup()
  try {
    const frozen = await recordObservation(observationRequest(await observation(deps, { state: 'known', value: false, provenance: 'fixture' })), deps)
    const start = await recordObservationEvent(eventRequest(frozen, startEvent(frozen)), deps)
    const excluded = await recordObservationEvent(eventRequest(start, admission('unit-1', 1), 2), deps)
    expect(excluded.observation.admitted).toHaveLength(0)
    expect(excluded.observation.exclusions).toEqual([expect.objectContaining({ unitId: 'unit-1', eligible: false })])
    const first = await recordObservationEvent(eventRequest(excluded, admission('unit-2', 2), 3), deps)
    expect(first.observation.admitted.map(entry => entry.workId)).toEqual(['W2'])
  } finally { deps.cleanup() }
})
