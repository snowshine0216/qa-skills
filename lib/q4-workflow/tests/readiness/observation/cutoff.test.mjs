import { expect, test } from 'vitest'
import { recordObservationEvent, readObservation } from '../../../readiness/workflow/api.mjs'
import { setup } from '../workflow/fixtures/register.mjs'
import { eventRequest, admission, started } from '../workflow/fixtures/observation.mjs'

test.each([0, 2])('exact two weeks closes %i works with boundary time and immutable later results', async count => {
  const deps = setup()
  try {
    let detail = await started(deps)
    for (let i = 1; i <= count; i++) detail = await recordObservationEvent(eventRequest(detail, admission('unit-' + i, i), i + 1), deps)
    const actualAt = '2026-10-30T11:00:00+08:00'
    const closed = await recordObservationEvent(eventRequest(detail, { type: 'cutoff', actualAt }, 9), { ...deps, clock: () => actualAt })
    expect(closed).toMatchObject({ exitCode: 0, observation: { cutoff: { cause: 'two-weeks', actualAt: '2026-10-30T03:00:00.000Z' } } })
    expect(closed.snapshot.cutoffSnapshot.census).toHaveLength(count)
    if (count) {
      const later = await recordObservationEvent(eventRequest(closed, { type: 'later-result', unitId: 'unit-1', sourceId: 'register',
        actualAt: '2026-10-31T11:00:00+08:00', disposition: 'failed', resultRef: { id: 'supplied-result', revisionId: 'r2', digest: 'a'.repeat(64) },
        attempts: [], resources: [], rootPRs: [], omissions: [], outstanding: [] }, 10), deps)
      expect(later).toMatchObject({ exitCode: 0, observation: { census: [expect.objectContaining({ disposition: 'failed' }), expect.anything()] } })
      expect(later.snapshot.cutoffSnapshot).toEqual(closed.snapshot.cutoffSnapshot)
      const historical = await readObservation({ id: closed.id, revision: closed.headRevisionId }, deps)
      expect(historical.digest).toBe(closed.digest)
      expect(historical.observation.census[0].disposition).toBe('blocked')
    }
  } finally { deps.cleanup() }
})
test('calendar cutoff requires injected clock and cannot be recorded early or from a promise', async () => {
  const deps = setup()
  try {
    const detail = await started(deps)
    const event = { type: 'cutoff', actualAt: '2026-10-30T11:00:00+08:00' }
    expect(await recordObservationEvent(eventRequest(detail, event, 9), deps)).toMatchObject({ exitCode: 1 })
  } finally { deps.cleanup() }
})

test.each(['2026-10-30T10:59:59+08:00', '2026-10-30T11:00:01+08:00'])('before/after calendar boundary %s retains exact cutoff truth', async actualAt => {
  const deps = setup()
  try {
    const detail = await started(deps)
    const result = await recordObservationEvent(eventRequest(detail, { type: 'cutoff', actualAt }, 9), { ...deps, clock: () => actualAt })
    if (actualAt === '2026-10-30T10:59:59+08:00') expect(result.exitCode).toBe(1)
    else expect(result).toMatchObject({ exitCode: 0, observation: { cutoff: { actualAt: '2026-10-30T03:00:00.000Z', cause: 'two-weeks' } } })
  } finally { deps.cleanup() }
})
test('late fifth admission cannot extend two weeks; simultaneous fifth retains both causes', async () => {
  const deps = setup()
  try {
    let detail = await started(deps)
    for (let i = 1; i <= 4; i++) detail = await recordObservationEvent(eventRequest(detail, admission('unit-' + i, i), i + 1), deps)
    const late = { ...admission('unit-5', 5), actualAt: '2026-10-30T11:00:01+08:00' }
    expect(await recordObservationEvent(eventRequest(detail, late, 6), deps)).toMatchObject({ exitCode: 1 })
    const simultaneous = await recordObservationEvent(eventRequest(detail, { ...late, actualAt: '2026-10-30T11:00:00+08:00' }, 7), deps)
    expect(simultaneous).toMatchObject({ exitCode: 0, observation: { cutoff: { cause: 'fifth-admission-and-two-weeks', actualAt: '2026-10-30T11:00:00+08:00' } } })
  } finally { deps.cleanup() }
})
