import { describe, it, expect } from 'vitest'
import { runFind } from '../../lib/find/run.mjs'

const SERVER = 'https://github.com/mstr-kiai/server/pull/15559'
const RRE = 'https://github.com/mstr-modules/react-report-editor/pull/1921'
const commits = {
  'mstr-kiai/server': '3333333',
  'mstr-kiai/web-dossier': '5555555',
}

function deps(overrides = {}) {
  return {
    now: () => new Date('2026-12-02T03:00:00Z'),
    github: {
      pull: (repo) => ({ merged: true, mergeSha: repo === 'mstr-kiai/server' ? '1111111' : '2222222', baseRef: 'm2021' }),
      compare: () => ({ status: 'ahead', aheadBy: 1, behindBy: 0 }),
      fileAtRef: (repo) => repo === 'mstr-kiai/web-dossier'
        ? JSON.stringify({ dependencies: { '@mstr/react-report-editor': '1.2701.45' } })
        : JSON.stringify({ dependencies: { Server: { git_repo: 'mstr-kiai/server', nexus_info: { artifact_id: 'BIN_linux_release', version: '11.7.0100.00174', commit_hash: '3333333' } } } }),
    },
    devops: {
      latest: async () => ({ latest_container_version: '11.7.0100.0025' }),
      dockerTagsUrl: (version) => `tags/${version}`,
      dockerTags: async () => ({ images: [
        { name: 'iserver', tag: 'm2021-.-11.7.0100.00205', components: { BIN: { git_repo: 'mstr-kiai/server', commit_hash: commits['mstr-kiai/server'], version: '11.7.0100.00171' } } },
        { name: 'web-dossier', tag: 'm2021-.-11.7.0100.00307', components: { web: { git_repo: 'mstr-kiai/web-dossier', commit_hash: commits['mstr-kiai/web-dossier'] } } },
      ] }),
    },
    jenkins: {
      latestBuild: (job) => job.startsWith('server-')
        ? { number: 12134, version: '11.7.0100.00174', commit: '3333333' }
        : { number: 11885, version: '11.7.0100.00206', imageTag: 'ubi-m2021-.-11.7.0100.00206', commit: '4444444' },
    },
    ...overrides,
  }
}

describe('runFind', () => {
  it('finds server binary, image, and containing published container evidence', async () => {
    const { result, exitCode } = await runFind({ prs: [SERVER], branch: null, json: true }, deps())
    expect(exitCode).toBe(0)
    expect(result.prs[0]).toMatchObject({
      branch: 'm2021',
      verdict: 'included',
      serverBuild: { verdict: 'included' },
      iserverImage: { verdict: 'included' },
      publishedContainer: {
        verdict: 'included',
        evidence: {
          componentVersion: '11.7.0100.00171',
          tag: 'm2021-.-11.7.0100.00205',
          containerVersion: '11.7.0100.0025',
        },
      },
    })
  })
  it('uses the existing Report Editor pin route without Jenkins', async () => {
    const noJenkins = { latestBuild: () => { throw new Error('must not call Jenkins') } }
    const { result } = await runFind({ prs: [RRE], branch: null, json: true }, deps({ jenkins: noJenkins }))
    expect(result.prs[0]).toMatchObject({
      branch: 'm2021',
      verdict: 'included',
      publishedContainer: { verdict: 'included', evidence: { rreVersion: '1.2701.45', deployed: 'v1.2701.45' } },
    })
    expect(result.prs[0]).not.toHaveProperty('serverBuild')
  })
  it('preserves independent server stages when published-container lookup fails', async () => {
    const brokenDevops = { ...deps().devops, latest: async () => { throw new Error('devops unavailable') } }
    const { result, exitCode } = await runFind({ prs: [SERVER], branch: null, json: true }, deps({ devops: brokenDevops }))
    expect(exitCode).toBe(3)
    expect(result.prs[0]).toMatchObject({
      serverBuild: { verdict: 'included' },
      iserverImage: { verdict: 'included' },
      publishedContainer: { verdict: 'unknown', error: 'devops unavailable' },
    })
  })
  it('reports unmerged PRs without reading build systems', async () => {
    const never = () => { throw new Error('must not read') }
    const input = deps({
      github: { pull: () => ({ merged: false, mergeSha: null, baseRef: 'm2021' }) },
      devops: { latest: never },
      jenkins: { latestBuild: never },
    })
    const { result } = await runFind({ prs: [SERVER], branch: null, json: true }, input)
    expect(result.prs[0]).toMatchObject({ verdict: 'unknown', reason: 'PR not merged' })
  })
})
