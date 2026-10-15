import { expect, test } from 'vitest'
import { draftRiskCommunication, readCommunication } from '../../communication/workflow.mjs'
import { scenario, draftInput, at } from './fixtures/bundle.mjs'

test('a selected concern becomes an evidence-bound draft with independent unknown communication facts', async () => {
  const state = await scenario()
  try {
    const request = draftInput(state.concern), before = structuredClone(request)
    const result = await draftRiskCommunication(request, state.dependencies)
    expect(result).toMatchObject({ exitCode: 0, review: { state: 'pending' },
      save: { status: 'saved', verified: true }, communication: { delivery: { state: 'unknown' },
        acknowledgment: { state: 'unknown' }, usefulness: { state: 'unknown' } } })
    expect(result.snapshot.draft).toMatchObject({ createdAt: at, concern: request.concern,
      recipients: { state: 'unknown' }, owner: { state: 'proposed', value: 'Engineering' }, deadline: { state: 'unknown' } })
    expect(result.snapshot.draft.text).toContain('Required verification is blocked')
    expect(result.snapshot.gaps).toContain('Customer recovery unknown')
    expect(result.snapshot.evidence).toEqual(state.concern.snapshot.source.evidence)
    expect((await readCommunication(result.id, state.dependencies)).snapshot).toEqual(result.snapshot)
    expect(request).toEqual(before)
  } finally { state.dispose() }
})
