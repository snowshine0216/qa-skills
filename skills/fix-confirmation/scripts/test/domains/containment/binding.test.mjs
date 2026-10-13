import { expect, test } from 'vitest'
import { runContainmentConfirmation } from '../../../lib/domains/containment/workflow.mjs'
import { input, setup, resolvedFix, supplied } from './fixtures.mjs'

test('root, Jira, route, target and scope mismatches remain inspectable and supply no work containment', async () => {
  const changes = [fix => { fix.id = 'mstr-kiai/web-dossier#2' },
    fix => { fix.applicability.jiraKey = 'TEST-OTHER' },
    fix => { fix.applicability.target.environment = 'other-library' },
    fix => { fix.applicability.releaseLine = 'm2609' },
    fix => { fix.applicability.scope = 'other-scope' },
    fix => { fix.applicability.matchNumber = 1000 }]
  for (const change of changes) {
    const deps = setup(), fix = structuredClone(await resolvedFix(1)); change(fix)
    const result = await runContainmentConfirmation(input(), { ...deps, containmentSource: { read: async () => supplied([fix]) } })
    expect(result.containment.fixes[0].binding.state).toBe('conflict')
    expect(result.containment.fixes[0].delivery.state).toBe('unknown')
    expect((await deps.store.read(result.workId)).snapshot.containment.fixes[0].applicability).toEqual(fix.applicability)
  }
})

test('not-applicable requires a sourced rationale bound to this work rather than another Jira grouping', async () => {
  const fix = await resolvedFix(1); fix.applicability.state = 'not-applicable'; fix.applicability.reason = 'Route does not apply to this scope'
  const deps = setup(), result = await runContainmentConfirmation(input(), { ...deps, containmentSource: { read: async () => supplied([fix]) } })
  expect(result.containment.fixes[0].binding.state).toBe('not-applicable')
  const other = structuredClone(fix); other.applicability.jiraKey = 'TEST-OTHER'
  const next = setup(), mismatch = await runContainmentConfirmation(input(), { ...next, containmentSource: { read: async () => supplied([other]) } })
  expect(mismatch.containment.fixes[0].binding.state).toBe('conflict')
  expect(mismatch.containment.fixes[0].delivery.state).toBe('unknown')
})
