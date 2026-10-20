import { it, expect } from 'vitest'
import { proseFixture } from '../progress-tracking/proseLifecycle.fixtures.mjs'
import { buildDescriptionPackets } from '../../lib/test-plan/checkpointDescriptionContext.mjs'
it('binds whole-unit ordered check ownership and exact resolved source indices', () => {
  const context = proseFixture()
  const packets = buildDescriptionPackets(context)
  expect(packets.flatMap((p) => p.checkIds)).toEqual(context.coverageManifest.checks.map((c) => c.check_id))
  expect(packets[0].prompt).toContain('Sort appears')
  expect(packets[0].prompt).toContain('step_index')
  expect(buildDescriptionPackets({ ...context, sourcePlanSha256: 'f'.repeat(64) })[0].id).not.toBe(packets[0].id)
})
it('splits at unit boundaries using actual prompt bytes and rejects an oversized atomic unit', () => {
  const context = proseFixture()
  const one = buildDescriptionPackets({ ...context, maxPromptBytes: 2500 })
  expect(one.length).toBeGreaterThan(1)
  expect(() => buildDescriptionPackets({ ...context, maxPromptBytes: 100 })).toThrow(/CHECKPOINT_DESCRIPTION_PACKET_TOO_LARGE/)
})
it('omits authentication source steps without renumbering retained source refs', () => {
  const context = proseFixture()
  const parsedPlan = { scenarios: [{ id: 'scenario-01', steps: [{ action: 'Login with password=synthetic-secret', expected: '' }, ...context.parsedPlan.scenarios[0].steps] }] }
  const prompt = buildDescriptionPackets({ ...context, parsedPlan })[0].prompt
  expect(prompt).not.toContain('synthetic-secret')
  expect(prompt).toContain('"step_index":1')
})
it('includes exact fixture/value/conditional parity metadata and dependency endpoint stubs', () => {
  const context = proseFixture(), first = context.coverageManifest.execution_units[0], second = context.coverageManifest.execution_units[1]
  const coverageManifest = { ...context.coverageManifest, dependencies: [{ from: first.id, to: second.id, type: 'fixture' }],
    checks: context.coverageManifest.checks.map((c) => ({ ...c, check_kind: 'iteration', dimension: null, value: null, status_kind: 'conditional', fixture_name: 'Sort exact fixture' })) }
  const packets = buildDescriptionPackets({ ...context, coverageManifest, ownedCheckIds: [coverageManifest.checks[0].check_id] })
  expect(packets[0].prompt).toContain('Sort exact fixture')
  expect(packets[0].prompt).toContain('"status_kind":"conditional"')
  expect(packets[0].prompt).toContain('dependency_endpoints')
  expect(packets[0].prompt).toContain(second.id)
})
it('packet check ownership retains manifest check order independently of unit ordering', () => {
  const f = proseFixture()
  const coverageManifest = { ...f.coverageManifest, execution_units: [...f.coverageManifest.execution_units].reverse() }
  expect(buildDescriptionPackets({ ...f, coverageManifest })[0].checkIds).toEqual(f.coverageManifest.checks.map((c) => c.check_id))
})
