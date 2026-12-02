import { describe, it, expect } from 'vitest'
import { evaluateServerStages } from '../../lib/find/server.mjs'

const MERGE = { mergeSha: '1111111' }
const github = {
  compare: (_repo, _base, head) => ({ status: head === '3333333' ? 'ahead' : 'behind', aheadBy: 1, behindBy: 0 }),
  fileAtRef: () => JSON.stringify({
    dependencies: {
      Server: {
        git_repo: 'mstr-kiai/server',
        nexus_info: { artifact_id: 'BIN_linux_release', version: '11.7.0100.00174', commit_hash: '3333333' },
      },
    },
  }),
}

describe('evaluateServerStages', () => {
  it('reports the latest binary and image independently with exact build identities', async () => {
    const jenkins = {
      latestBuild: (job) => job.startsWith('server-')
        ? { number: 12134, version: '11.7.0100.00174', commit: '3333333', url: 'server-url' }
        : { number: 11885, version: '11.7.0100.00206', imageTag: 'ubi-m2021-.-11.7.0100.00206', commit: '4444444', url: 'image-url' },
    }
    const stages = await evaluateServerStages({ merge: MERGE, branch: 'm2021', github, jenkins })
    expect(stages.serverBuild).toMatchObject({ verdict: 'included', evidence: { buildNumber: 12134, buildVersion: '11.7.0100.00174' } })
    expect(stages.iserverImage).toMatchObject({
      verdict: 'included',
      evidence: {
        buildNumber: 11885,
        imageTag: 'ubi-m2021-.-11.7.0100.00206',
        embeddedServerVersion: '11.7.0100.00174',
        containerSourceCommit: '4444444',
      },
    })
  })
  it('keeps the binary result when the image evidence fails', async () => {
    const jenkins = {
      latestBuild: (job) => {
        if (job.startsWith('server-')) return { number: 12134, version: '11.7.0100.00174', commit: '3333333' }
        throw new Error('image Jenkins unavailable')
      },
    }
    const stages = await evaluateServerStages({ merge: MERGE, branch: 'm2021', github, jenkins })
    expect(stages.serverBuild.verdict).toBe('included')
    expect(stages.iserverImage).toMatchObject({ verdict: 'unknown', error: 'image Jenkins unavailable' })
  })
  it('rejects an image manifest without the authoritative server source', async () => {
    const badGithub = { ...github, fileAtRef: () => '{"dependencies":{}}' }
    const jenkins = { latestBuild: () => ({ number: 1, version: 'v', imageTag: 'tag', commit: '4444444' }) }
    const stages = await evaluateServerStages({ merge: MERGE, branch: 'm2021', github: badGithub, jenkins })
    expect(stages.iserverImage).toMatchObject({ verdict: 'unknown', reason: expect.stringMatching(/Server.*BIN_linux_release/) })
  })
  it('rejects a mutable embedded server ref before comparing it', async () => {
    const guardedGithub = {
      ...github,
      compare: () => { throw new Error('must not compare a mutable ref') },
      fileAtRef: () => JSON.stringify({ dependencies: { Server: {
        git_repo: 'mstr-kiai/server',
        nexus_info: { artifact_id: 'BIN_linux_release', version: 'v', commit_hash: 'm2021' },
      } } }),
    }
    const jenkins = { latestBuild: (job) => job.startsWith('server-')
      ? { number: 1, version: 'v', commit: '3333333' }
      : { number: 2, version: 'v', imageTag: 'tag', commit: '4444444' } }
    const stages = await evaluateServerStages({ merge: MERGE, branch: 'm2021', github: guardedGithub, jenkins })
    expect(stages.iserverImage).toMatchObject({ verdict: 'unknown', reason: expect.stringMatching(/commit_hash.*commit SHA/) })
  })
  it('rejects a mutable image checkout ref before reading its manifest', async () => {
    const guardedGithub = { ...github, fileAtRef: () => { throw new Error('must not read a mutable ref') } }
    const jenkins = { latestBuild: (job) => job.startsWith('server-')
      ? { number: 1, version: 'v', commit: '3333333' }
      : { number: 2, version: 'v', imageTag: 'tag', commit: 'm2021' } }
    const stages = await evaluateServerStages({ merge: MERGE, branch: 'm2021', github: guardedGithub, jenkins })
    expect(stages.iserverImage).toMatchObject({ verdict: 'unknown', reason: expect.stringMatching(/commit SHA/) })
  })
})
