import { expect, test } from 'vitest'
import { draftRiskCommunication, importCommunicationEvent, assessCommunicationTiming } from '../../communication/workflow.mjs'
import { scenario, draftInput, eventInput, sourced, at, later, unknown } from './fixtures/bundle.mjs'

test('case-specific compatible proof controls notification timing without a universal target', async () => {
  const state = await scenario()
  try {
    const draft = await draftRiskCommunication(draftInput(state.concern), state.dependencies)
    const discovery = await importCommunicationEvent(eventInput(draft, draft, 'discovery', { actualAt: at }), state.dependencies)
    const facts = { type: 'commitment', explicit: true, concern: draft.snapshot.draft.concern,
      owner: 'Engineering', recipients: 'Release reviewer', deadline: later }
    const basis = { ...facts, source: sourced(facts, 'explicit-commitment') }
    expect(await assessCommunicationTiming(draft.id, basis, { ...state.dependencies, now: later }))
      .toMatchObject({ state: 'unknown', delivery: 'unverified' })
    const sent = await importCommunicationEvent(eventInput(discovery, draft, 'human-send', { recipients: 'Release reviewer' }), state.dependencies)
    expect(await assessCommunicationTiming(sent.id, basis, state.dependencies))
      .toMatchObject({ state: 'known', notificationLagMinutes: 60, commitment: 'met' })
    const incompatible = { ...facts, concern: { ...facts.concern, id: 'another-concern' } }
    expect(await assessCommunicationTiming(sent.id, { ...incompatible, source: sourced(incompatible, 'explicit-commitment') }, state.dependencies))
      .toMatchObject({ state: 'unknown' })
    const absent = { ...facts, deadline: unknown('No evidenced deadline') }
    expect(await assessCommunicationTiming(sent.id, { ...absent, source: sourced(absent, 'explicit-commitment') }, state.dependencies))
      .toMatchObject({ state: 'unknown' })
    const earlier = { ...facts, deadline: '2026-10-12T10:30:00+08:00' }
    expect(await assessCommunicationTiming(sent.id, { ...earlier, source: sourced(earlier, 'explicit-commitment') }, state.dependencies))
      .toMatchObject({ state: 'known', commitment: 'late' })
    const procedure = { ...facts, type: 'procedure', explicit: false, verified: false }
    expect(await assessCommunicationTiming(sent.id, { ...procedure, source: sourced(procedure, 'existing-procedure') }, state.dependencies))
      .toMatchObject({ state: 'unknown' })
  } finally { state.dispose() }
})
