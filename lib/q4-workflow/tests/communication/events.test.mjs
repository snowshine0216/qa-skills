import { expect, test } from 'vitest'
import { draftRiskCommunication, importCommunicationEvent, readCommunication } from '../../communication/workflow.mjs'
import { scenario, draftInput, eventInput, unknown, at, later } from './fixtures/bundle.mjs'

test('independent imported discovery, send, acknowledgment and feedback retain actual versus recording times', async () => {
  const state = await scenario()
  try {
    const original = await draftRiskCommunication(draftInput(state.concern), state.dependencies)
    let current = await importCommunicationEvent(eventInput(original, original, 'acknowledgment'), state.dependencies)
    expect(current).toMatchObject({ exitCode: 0, communication: { acknowledgment: { state: 'known' },
      delivery: { state: 'unknown' }, usefulness: { state: 'unknown' } } })
    for (const type of ['discovery', 'human-send', 'feedback', 'action', 'decision']) {
      const actualAt = type === 'discovery' ? unknown('Historical discovery not evidenced') : at
      const request = eventInput(current, original, type, { actualAt })
      current = await importCommunicationEvent(request, state.dependencies)
      expect(current.exitCode).toBe(0)
      const replay = await importCommunicationEvent(request, state.dependencies)
      expect(replay.save.replay).toBe(true)
    }
    expect(current.communication).toMatchObject({ delivery: { state: 'known', actualAt: at },
      discovery: { state: 'unknown' }, usefulness: { state: 'known' } })
    expect(current.snapshot.events).toHaveLength(6)
    expect(current.snapshot.events[1]).toMatchObject({ actualAt: { state: 'unknown' }, recordedAt: later })
    expect(current.snapshot.events.map(event => event.actor)).toContain('human-human-send')
    expect((await readCommunication(current.id, state.dependencies)).snapshot.events).toEqual(current.snapshot.events)
  } finally { state.dispose() }
})
