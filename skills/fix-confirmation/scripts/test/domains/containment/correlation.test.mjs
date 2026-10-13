import { expect, test } from 'vitest'
import { runContainmentConfirmation } from '../../../lib/domains/containment/workflow.mjs'
import { input, setup, resolvedFix, supplied } from './fixtures.mjs'

test('tag-only, legacy and altered required-target records cannot claim Built', async () => {
  const tagOnly = await resolvedFix(1)
  delete tagOnly.resolved.terminal.targets[1].matches[0].evidence
  const legacy = await resolvedFix(1)
  legacy.resolved.terminal = { war: { result: 'SUCCESS', warVersion: 'same-tag' },
    image: { result: 'SUCCESS', dockerTag: 'same-tag' }, seen: true }
  const alteredRoute = await resolvedFix(1, { missingImage: true })
  alteredRoute.resolved.terminal.targets[1].required = false
  for (const fix of [tagOnly, legacy, alteredRoute]) {
    const deps = setup()
    const result = await runContainmentConfirmation({ ...input(), trackedFixes: [fix.id] },
      { ...deps, containmentSource: { read: async () => supplied([fix]) } })
    expect(result.containment.fixes[0].delivery.state).toBe('unknown')
    expect(result.containment.fixes[0].delivery.reason).toBe('Unverified owning route correlation')
    expect((await deps.store.read(result.workId)).snapshot.containment.fixes[0].resolved).toEqual(fix.resolved)
  }
})

test('missing root hops and a terminal source from another repository cannot supply owning proof', async () => {
  const noHops = await resolvedFix(1); delete noHops.resolved.hops
  const otherSource = await resolvedFix(1); otherSource.resolved.propagation.terminal_source.repository = 'other/repository'
  otherSource.resolved.terminal.targets[1].matches[0].evidence.repository = 'other/repository'
  for (const fix of [noHops, otherSource]) {
    const deps = setup(), result = await runContainmentConfirmation(input(),
      { ...deps, containmentSource: { read: async () => supplied([fix]) } })
    expect(result.containment.fixes[0].delivery.state).toBe('unknown')
  }
})

test('malformed terminal target and match rows retain unknown delivery without escaping the public boundary', async () => {
  const targetRow = await resolvedFix(1); targetRow.resolved.terminal.targets = [null]
  const matchRow = await resolvedFix(1); matchRow.resolved.terminal.targets[1].matches = [null]
  for (const fix of [targetRow, matchRow]) {
    const deps = setup(), result = await runContainmentConfirmation(input(),
      { ...deps, containmentSource: { read: async () => supplied([fix]) } })
    expect(result.containment.fixes[0].delivery.state).toBe('unknown')
    expect((await deps.store.read(result.workId)).snapshot.containment.fixes[0].resolved).toEqual(fix.resolved)
  }
})

test('unsupported prototype release keys cannot qualify a retained owning route', async () => {
  for (const releaseLine of ['constructor', 'toString', '__proto__']) {
    const fix = await resolvedFix(1); fix.resolved.release_line = releaseLine; fix.applicability.releaseLine = releaseLine
    const deps = setup(), result = await runContainmentConfirmation(input(),
      { ...deps, containmentSource: { read: async () => supplied([fix]) } })
    expect(result).toMatchObject({ exitCode: 0, verdict: 'confirmed' })
    expect(result.containment.fixes[0].delivery.state).toBe('unknown')
    expect((await deps.store.read(result.workId)).snapshot.containment.fixes[0].resolved.release_line).toBe(releaseLine)
  }
})
