import { expect, test } from 'vitest'
import { request, setup, names } from './fixtures/inventory.mjs'

test('explicit independent six-goal inventory persists uncaptured adverse units and one shared resource identity', async () => {
  const { store, cleanup } = setup()
  try {
    const api = await import('../../goals/api.mjs')
    const input = request(), original = structuredClone(input)
    const saved = await api.importGoalEvidence(input, { store })
    expect(saved).toMatchObject({ exitCode: 0, status: 'imported', save: { verified: true } })
    const detail = await api.readGoalEvidence({ id: input.append.id }, { store })
    expect(detail.goals.map(goal => goal.name)).toEqual(names)
    expect(detail.goals.flatMap(goal => goal.units).map(unit => unit.disposition))
      .toEqual(['uncaptured', 'failed', 'blocked', 'pending', 'rejected', 'interrupted'])
    expect(detail.identities).toMatchObject({ workIds: ['shared-work'], resourceIds: ['shared-call'] })
    expect(detail.attainment).toMatchObject({ state: 'not-evaluated' })
    expect(detail.snapshot).toEqual(input.append.payload)
    expect(input).toEqual(original)
    const replay = await api.importGoalEvidence(input, { store })
    expect(replay).toMatchObject({ exitCode: 0, status: 'replay', save: { replay: true } })
    expect((await store.read(input.append.id)).history).toHaveLength(1)
  } finally { cleanup() }
})
