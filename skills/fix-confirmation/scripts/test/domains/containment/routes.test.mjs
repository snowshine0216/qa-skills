import { expect, test } from 'vitest'
import { runContainmentConfirmation } from '../../../lib/domains/containment/workflow.mjs'
import { input, setup, supplied } from './fixtures.mjs'
import { otherResolved } from './routeFixtures.mjs'

test('actual package and MojoJS owning resolver results retain their distinct correlations on one work', async () => {
  const deps = setup(), fixes = await Promise.all([otherResolved('package'), otherResolved('mojo')])
  const request = { ...input(), trackedFixes: fixes.map(fix => fix.id) }
  const result = await runContainmentConfirmation(request, { ...deps, containmentSource: { read: async () => supplied(fixes) } })
  expect(result.containment.fixes.map(fix => fix.delivery.state)).toEqual(['built', 'built'])
  const saved = await deps.store.read(result.workId)
  expect(saved.snapshot.containment.fixes[0].resolved.propagation.terminal_source.commit).toBe('wd-fix')
  expect(saved.snapshot.containment.fixes[1].resolved.terminal.targets[1].matches[0].evidence.verified_upstream_war)
    .toMatchObject({ kind: 'artifact-manifest-chain', war_version: 'war-7', mojojs_commit: 'fix' })
  expect(saved.snapshot.containment.fixes[1].resolved.terminal.targets[1].matches[0].version).toBe('image-99')
  expect(saved.snapshot.jiraKey).toBe('TEST-1')
  expect(result.attemptCount).toBe(1)
})
