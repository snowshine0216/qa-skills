import { expect, test } from 'vitest'
import { summarizeConcernScope } from '../../communication/workflow.mjs'
import { scenario, sourced, later } from './fixtures/bundle.mjs'

test('no-risk wording is bounded to an evidenced checked scope and cannot hide source gaps', async () => {
  const state = await scenario()
  try {
    const facts = { scope: 'Explicit selected fixture issue scope', asOf: later, concernIds: [],
      membershipComplete: true, gaps: ['FC/customer recovery sources not checked'] }
    const result = await summarizeConcernScope({ ...facts, source: sourced(facts, 'checked-concern-scope') }, state.dependencies)
    expect(result).toMatchObject({ state: 'no-qualifying-risk', scope: facts.scope, asOf: later, gaps: facts.gaps })
    expect(result.text).toContain(facts.scope)
    const partial = { ...sourced(facts, 'checked-concern-scope'), status: 'partial' }
    expect(await summarizeConcernScope({ ...facts, source: partial }, state.dependencies)).toMatchObject({ state: 'unknown' })
    const selected = { ...facts, concernIds: ['concern-11'] }
    expect(await summarizeConcernScope({ ...selected, source: sourced(selected, 'checked-concern-scope') }, state.dependencies))
      .toMatchObject({ state: 'open-concerns' })
  } finally { state.dispose() }
})
