import { describe, expect, it } from 'vitest'
import { resolveContainment } from '../../lib/containment/resolveContainment.mjs'

describe('resolveContainment', () => {
  it('returns all source-ancestry and embedded-reference matches without tag/version equality', async () => {
    const targets = [
      { id: 'war', kind: 'build', required: true, job: 'war', source_repository: 'wd', containment: { kind: 'source-ancestry' } },
      { id: 'image', kind: 'image', required: true, job: 'image', source_repository: 'container', artifact_id: 'web-dossier', containment: { kind: 'embedded-artifact-reference' } },
    ]
    const jenkins = { listBuildRows: (job) => job === 'war'
      ? [{ number: 1, result: 'SUCCESS', version: 'war-7', checkoutSha: 'wd-7' }]
      : [{ number: 9, result: 'SUCCESS', version: 'image-99', checkoutSha: 'container-9' }] }
    const github = { commitContains: (_repo, ancestor, descendant) => ancestor === 'fix' && descendant === 'wd-7' }
    const artifacts = { embeddedArtifact: () => ({ version: 'war-7', commit_hash: 'not-used' }) }
    const resolved = await resolveContainment({ source: { commit: 'fix', repository: 'wd', containingWarVersions: ['war-7'] }, targets, deps: { jenkins, github, artifacts } })
    expect(resolved.targets.map((target) => [target.id, target.matches.map((match) => match.number)])).toEqual([['war', [1]], ['image', [9]]])
  })

  it('passes each target CI to the Jenkins adapter', async () => {
    const calls = []
    const targets = [{ id: 'war', kind: 'build', required: true, job: 'war', ci: 'declared-ci', repository: 'wd', source_repository: 'wd', containment: { kind: 'source-ancestry' } }]
    const jenkins = { listBuildRows: (job, _window, _run, _docker, ci) => { calls.push({ job, ci }); return [] } }

    await resolveContainment({ source: { commit: 'fix', repository: 'wd' }, targets, deps: { jenkins, github: {} } })
    expect(calls).toEqual([{ job: 'war', ci: 'declared-ci' }])
  })
})
