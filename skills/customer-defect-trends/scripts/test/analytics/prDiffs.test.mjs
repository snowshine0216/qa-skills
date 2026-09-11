import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { harvestReleaseDiffs } from '../../lib/analytics/prDiffs.mjs'
import {
  createFixtureGithubAdapter,
  createLiveGithubAdapter,
} from '../../lib/analytics/githubAdapter.mjs'

const pr = (owner, repo, number) => ({
  url: `https://github.com/${owner}/${repo}/pull/${number}`,
  owner,
  repo,
  number,
})

const sidecarOf = (features) => ({
  release: '25.12',
  cohortId: 'jira-release-25.12',
  features,
})

const INPUT = sidecarOf([
  {
    key: 'FEAT-1',
    storyKeys: ['STORY-1'],
    prs: [pr('mstr-kiai', 'web-dossier', 42), pr('mstr-kiai', 'web-dossier', 7)],
  },
  { key: 'FEAT-2', storyKeys: [], prs: [pr('mstr-kiai', 'web-dossier', 3)] },
])

const diffKey = (owner, repo, number) => `${owner}/${repo}#${number}`

describe('harvestReleaseDiffs', () => {
  it('returns the sidecar unchanged when fetchPullRequestDiff is missing', async () => {
    const github = { searchPullRequests: async () => [] }
    const harvested = await harvestReleaseDiffs({ github, sidecar: INPUT })
    expect(harvested).toBe(INPUT)
    expect(JSON.stringify(harvested)).not.toMatch(/"loc"/)
  })

  it('copies loc from planted diffs and omits loc when the plant is missing', async () => {
    const github = createFixtureGithubAdapter({
      diffs: {
        [diffKey('mstr-kiai', 'web-dossier', 42)]: { additions: 10, deletions: 2 },
        [diffKey('mstr-kiai', 'web-dossier', 7)]: {
          files: [{ path: 'src/a.js', additions: 3, deletions: 1 }],
        },
      },
    })
    const before = JSON.stringify(INPUT)
    const harvested = await harvestReleaseDiffs({ github, sidecar: INPUT })
    expect(JSON.stringify(INPUT)).toBe(before)
    expect(harvested).not.toBe(INPUT)
    const feat1 = harvested.features.find((row) => row.key === 'FEAT-1')
    const feat2 = harvested.features.find((row) => row.key === 'FEAT-2')
    expect(feat1.prs[0]).toMatchObject({ ...pr('mstr-kiai', 'web-dossier', 42), loc: 12 })
    expect(feat1.prs[1]).toMatchObject({ ...pr('mstr-kiai', 'web-dossier', 7), loc: 4 })
    expect(feat2.prs[0]).toEqual(pr('mstr-kiai', 'web-dossier', 3))
    expect(feat2.prs[0]).not.toHaveProperty('loc')
    expect(JSON.stringify(feat2.prs[0])).not.toMatch(/"loc"/)
  })

  it('treats measured 0 as captured loc and does not write loc 0 for a failed diff', async () => {
    const github = {
      fetchPullRequestDiff: async ({ number }) => {
        if (number === 42) return { additions: 0, deletions: 0, files: [] }
        throw new Error('gh missing')
      },
    }
    const harvested = await harvestReleaseDiffs({ github, sidecar: INPUT })
    expect(harvested.features[0].prs[0].loc).toBe(0)
    expect(harvested.features[0].prs[1]).not.toHaveProperty('loc')
    expect(harvested.features[1].prs[0]).not.toHaveProperty('loc')
  })

  it('throws diff-harvest-failed when every attempted diff throws', async () => {
    const github = {
      fetchPullRequestDiff: async () => {
        throw new Error('gh down')
      },
    }
    await expect(harvestReleaseDiffs({ github, sidecar: INPUT }))
      .rejects.toMatchObject({ message: 'diff-harvest-failed' })
  })

  it('does not treat an empty harvest as a total outage', async () => {
    const empty = sidecarOf([
      { key: 'FEAT-1', storyKeys: [], prs: [] },
      { key: 'FEAT-2', storyKeys: [], prs: [] },
    ])
    const harvested = await harvestReleaseDiffs({
      github: { fetchPullRequestDiff: async () => { throw new Error('should not run') } },
      sidecar: empty,
    })
    expect(harvested.features.map((row) => row.prs)).toEqual([[], []])
    expect(JSON.stringify(harvested)).not.toMatch(/"loc"/)
  })

  it('fetches diffs with fan-out 1', async () => {
    const pause = () => new Promise((resolve) => setTimeout(resolve, 20))
    const state = { live: 0, max: 0 }
    const github = {
      fetchPullRequestDiff: async () => {
        state.live += 1
        state.max = Math.max(state.max, state.live)
        await pause()
        state.live -= 1
        return { additions: 1, deletions: 0 }
      },
    }
    await harvestReleaseDiffs({ github, sidecar: INPUT })
    expect(state.max).toBe(1)
  })
})

describe('github adapters fetchPullRequestDiff', () => {
  it('createFixtureGithubAdapter returns planted diffs and never shells out', async () => {
    const calls = []
    const github = createFixtureGithubAdapter({
      diffs: {
        [diffKey('mstr-kiai', 'web-dossier', 42)]: { additions: 4, deletions: 1 },
      },
    })
    github.execFile = async (...args) => { calls.push(args); return { stdout: '{}' } }
    expect(await github.fetchPullRequestDiff({ owner: 'mstr-kiai', repo: 'web-dossier', number: 42 }))
      .toEqual({ additions: 4, deletions: 1 })
    expect(await github.fetchPullRequestDiff({ owner: 'mstr-kiai', repo: 'web-dossier', number: 7 }))
      .toBeNull()
    expect(calls).toEqual([])
    expect(await github.searchPullRequests({ query: 'FEAT-1', owner: 'mstr-kiai' })).toEqual([])
  })

  it('createLiveGithubAdapter views PR files through the serialized throttler', async () => {
    const calls = []
    const github = createLiveGithubAdapter({
      minIntervalMs: 0,
      execFile: async (command, args, options) => {
        calls.push({ command, args, options })
        return {
          stdout: JSON.stringify({
            additions: 10,
            deletions: 2,
            files: [
              { path: 'src/a.js', additions: 8, deletions: 1 },
              { path: 'src/b.js', additions: 2, deletions: 1 },
            ],
          }),
        }
      },
    })
    const diff = await github.fetchPullRequestDiff({
      owner: 'mstr-kiai',
      repo: 'web-dossier',
      number: 42,
    })
    expect(diff.files).toEqual([
      { path: 'src/a.js', kind: 'source', additions: 8, deletions: 1 },
      { path: 'src/b.js', kind: 'source', additions: 2, deletions: 1 },
    ])
    expect(calls).toHaveLength(1)
    expect(calls[0].command).toBe('gh')
    expect(calls[0].args).toEqual([
      'pr', 'view', '42',
      '--repo', 'mstr-kiai/web-dossier',
      '--json', 'files,additions,deletions',
    ])
    expect(calls[0].options.timeout).toBe(30_000)
    expect(Number.isInteger(calls[0].options.timeout)).toBe(true)
  })

  it('synthesizes one source file when gh files are missing or empty', async () => {
    const github = createLiveGithubAdapter({
      minIntervalMs: 0,
      execFile: async () => ({
        stdout: JSON.stringify({ additions: 6, deletions: 1, files: [] }),
      }),
    })
    const diff = await github.fetchPullRequestDiff({
      owner: 'mstr-kiai',
      repo: 'web-dossier',
      number: 7,
    })
    expect(diff.files).toEqual([
      { path: 'pr', kind: 'source', additions: 6, deletions: 1 },
    ])
  })

  it('does not swallow live diff errors the way searchPullRequests returns []', async () => {
    const github = createLiveGithubAdapter({
      minIntervalMs: 0,
      execFile: async () => {
        throw Object.assign(new Error('not found'), { code: 'ENOENT' })
      },
    })
    await expect(github.fetchPullRequestDiff({
      owner: 'mstr-kiai',
      repo: 'web-dossier',
      number: 42,
    })).rejects.toMatchObject({ code: 'ENOENT' })
    expect(await github.searchPullRequests({ query: 'FEAT-1', owner: 'mstr-kiai' })).toEqual([])
  })

  it('does not mention gh pr diff and keeps minIntervalMs 2100', () => {
    const dir = join(dirname(fileURLToPath(import.meta.url)), '../../lib/analytics')
    const harvest = readFileSync(join(dir, 'prHarvest.mjs'), 'utf8')
    const adapter = readFileSync(join(dir, 'githubAdapter.mjs'), 'utf8')
    const diffs = readFileSync(join(dir, 'prDiffs.mjs'), 'utf8')
    expect(harvest).not.toMatch(/gh pr diff/)
    expect(adapter).not.toMatch(/gh pr diff/)
    expect(diffs).not.toMatch(/gh pr diff/)
    expect(adapter).toMatch(/minIntervalMs\s*=\s*2100/)
    expect(adapter).toMatch(/pr', 'view'/)
  })
})
