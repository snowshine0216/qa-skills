import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  createFixtureGithubAdapter,
  createLiveGithubAdapter,
} from '../../lib/analytics/githubAdapter.mjs'
import {
  fetchReleaseStories,
  harvestReleasePrs,
} from '../../lib/analytics/prHarvest.mjs'

const pr = (owner, repo, number) => ({
  url: `https://github.com/${owner}/${repo}/pull/${number}`,
  owner,
  repo,
  number,
})

const FEATURES = Object.freeze([
  Object.freeze({ key: 'FEAT-1', featureKey: 'FEAT-1', summary: 'One' }),
  Object.freeze({ key: 'FEAT-2', featureKey: 'FEAT-2', summary: 'Two' }),
])

const STORY_ISSUES = Object.freeze([
  Object.freeze({
    key: 'STORY-1',
    fields: Object.freeze({
      issuetype: Object.freeze({ name: 'Story' }),
      parent: Object.freeze({ key: 'FEAT-1' }),
    }),
  }),
  Object.freeze({
    key: 'TASK-1',
    fields: Object.freeze({
      issuetype: Object.freeze({ name: 'Task' }),
      parent: Object.freeze({ key: 'FEAT-2' }),
    }),
  }),
])

describe('fetchReleaseStories', () => {
  it('skips Jira when featureKeys is empty', async () => {
    const calls = []
    const stories = await fetchReleaseStories({
      adapter: { searchJqlPages: async (_config, body) => { calls.push(body); return { issues: STORY_ISSUES } } },
      featureKeys: [],
    })
    expect(stories).toEqual([])
    expect(calls).toHaveLength(0)
  })

  it('searches parent-in Feature keys for Story and Task children', async () => {
    const calls = []
    const stories = await fetchReleaseStories({
      adapter: {
        searchJqlPages: async (_config, body) => {
          calls.push(body)
          return { issues: STORY_ISSUES, pageCount: 1 }
        },
      },
      featureKeys: ['FEAT-1', 'FEAT-2'],
      jiraConfig: { fixture: true },
    })
    expect(stories).toEqual([
      { key: 'STORY-1', parentKey: 'FEAT-1' },
      { key: 'TASK-1', parentKey: 'FEAT-2' },
    ])
    expect(calls).toHaveLength(1)
    expect(calls[0].jql).toBe('parent in (FEAT-1, FEAT-2) AND type IN (Story, Task)')
    expect(calls[0].fields).toEqual(['issuetype', 'parent'])
    expect(calls[0].maxResults).toBe(100)
  })

  it('fails closed when Jira story search does not return an issues array', async () => {
    await expect(fetchReleaseStories({
      adapter: { searchJqlPages: async () => ({ pageCount: 1 }) },
      featureKeys: ['FEAT-1'],
      jiraConfig: { fixture: true },
    })).rejects.toThrow('release story search did not return an issues array')
  })

  it('labels a story acquisition failure with a failed receipt', async () => {
    await expect(fetchReleaseStories({
      adapter: { searchJqlPages: async () => { throw new Error('offline') } }, featureKeys: ['FEAT-1'], jiraConfig: {},
    })).rejects.toMatchObject({ acquisitionReceipt: expect.objectContaining({ query: 'story', status: 'failed' }) })
  })
})

describe('harvestReleasePrs', () => {
  it('treats a missing getAllIssueComments method as no comments, not a throw', async () => {
    const sidecar = await harvestReleasePrs({
      adapter: {},
      github: { searchPullRequests: async () => [] },
      features: FEATURES,
      stories: [{ key: 'STORY-1', parentKey: 'FEAT-1' }],
      release: '25.12',
      config: { githubOwners: ['mstr-kiai'] },
    })
    expect(sidecar.features).toEqual([
      { key: 'FEAT-1', storyKeys: ['STORY-1'], prs: [] },
      { key: 'FEAT-2', storyKeys: [], prs: [] },
    ])
  })

  it('merges Feature comments and title-filtered search hits, dropping noise keys', async () => {
    const searched = []
    const sidecar = await harvestReleasePrs({
      adapter: {
        getAllIssueComments: async (_config, key) => (
          key === 'FEAT-1' ? ['https://github.com/mstr-kiai/web-dossier/pull/42'] : []
        ),
      },
      github: {
        searchPullRequests: async ({ query, owner }) => {
          searched.push({ query, owner })
          return [
            {
              title: `${query}; hit`,
              url: `https://github.com/mstr-kiai/web-dossier/pull/7`,
              number: 7,
              repository: { nameWithOwner: 'mstr-kiai/web-dossier' },
            },
            {
              title: 'BCIN-9779; noise',
              url: 'https://github.com/mstr-kiai/web-dossier/pull/9',
              number: 9,
              repository: { nameWithOwner: 'mstr-kiai/web-dossier' },
            },
          ]
        },
      },
      features: FEATURES,
      stories: [{ key: 'STORY-1', parentKey: 'FEAT-1' }],
      release: '25.12',
      config: { githubOwners: ['mstr-kiai'] },
    })
    const feat1 = sidecar.features.find((row) => row.key === 'FEAT-1')
    const feat2 = sidecar.features.find((row) => row.key === 'FEAT-2')
    expect(feat1.storyKeys).toEqual(['STORY-1'])
    expect(feat1.prs).toEqual([
      pr('mstr-kiai', 'web-dossier', 42),
      pr('mstr-kiai', 'web-dossier', 7),
    ])
    expect(feat2.prs).toEqual([pr('mstr-kiai', 'web-dossier', 7)])
    expect(sidecar.features.flatMap((row) => row.prs).map((row) => row.number)).not.toContain(9)
    expect(searched.every((row) => row.owner === 'mstr-kiai')).toBe(true)
    expect(searched.map((row) => row.query).sort()).toEqual(['FEAT-1', 'FEAT-2', 'STORY-1'])
  })

  it('lets a github search failure for one key contribute [] without aborting', async () => {
    const sidecar = await harvestReleasePrs({
      adapter: { getAllIssueComments: async () => [] },
      github: {
        searchPullRequests: async ({ query }) => {
          if (query === 'FEAT-1') throw new Error('gh missing')
          return [{
            title: 'FEAT-2; ok',
            url: 'https://github.com/mstr-kiai/web-dossier/pull/3',
            number: 3,
            repository: { nameWithOwner: 'mstr-kiai/web-dossier' },
          }]
        },
      },
      features: FEATURES,
      stories: [],
      release: '25.12',
      config: { githubOwners: ['mstr-kiai'] },
    })
    expect(sidecar.features.find((row) => row.key === 'FEAT-1').prs).toEqual([])
    expect(sidecar.features.find((row) => row.key === 'FEAT-2').prs).toEqual([
      pr('mstr-kiai', 'web-dossier', 3),
    ])
    expect(sidecar.acquisition).toMatchObject({
      status: 'partial',
      failures: [expect.objectContaining({ source: 'github-search', key: 'FEAT-1' })],
    })
    expect(sidecar.acquisition.receipts).toContainEqual(expect.objectContaining({
      source: 'github-pr-search', query: 'FEAT-1@mstr-kiai', status: 'failed', itemCount: 0,
    }))
  })

  it('writes a complete GitHub receipt for a known-zero search', async () => {
    const sidecar = await harvestReleasePrs({
      adapter: { getAllIssueComments: async () => [] },
      github: { searchPullRequests: async () => [] },
      features: [FEATURES[0]],
      stories: [],
      release: '25.12',
      config: { githubOwners: ['mstr-kiai'] },
    })
    expect(sidecar.acquisition.receipts).toContainEqual(expect.objectContaining({
      source: 'github-pr-search', query: 'FEAT-1@mstr-kiai', pageCount: 1, itemCount: 0, status: 'complete',
      pagination: 'gh-search-limit-1000',
    }))
  })

  it('lets a comment fetch failure for one key contribute [] without aborting', async () => {
    const sidecar = await harvestReleasePrs({
      adapter: {
        getAllIssueComments: async (_config, key) => {
          if (key === 'FEAT-1') throw new Error('jira comments down')
          if (key === 'FEAT-2') return ['https://github.com/mstr-kiai/web-dossier/pull/5']
          return []
        },
      },
      github: { searchPullRequests: async () => [] },
      features: FEATURES,
      stories: [],
      release: '25.12',
      config: { githubOwners: ['mstr-kiai'] },
    })
    expect(sidecar.features.find((row) => row.key === 'FEAT-1').prs).toEqual([])
    expect(sidecar.features.find((row) => row.key === 'FEAT-2').prs).toEqual([
      pr('mstr-kiai', 'web-dossier', 5),
    ])
    expect(sidecar.acquisition).toMatchObject({
      status: 'partial',
      failures: [expect.objectContaining({ source: 'jira-comments', key: 'FEAT-1' })],
    })
  })

  it.each([null, {}, 'not-an-array'])('fails acquisition when Jira comments returns %j', async (payload) => {
    const sidecar = await harvestReleasePrs({
      adapter: { getAllIssueComments: async () => payload },
      github: { searchPullRequests: async () => [] },
      features: [FEATURES[0]],
      stories: [],
      release: '25.12',
      config: { githubOwners: ['mstr-kiai'] },
    })
    expect(sidecar.acquisition).toMatchObject({
      status: 'partial',
      failures: [expect.objectContaining({ source: 'jira-comments', key: 'FEAT-1' })],
    })
    expect(sidecar.features[0].prs).toEqual([])
  })

  it('searches GitHub with fan-out 1 while comments stay concurrent', async () => {
    const pause = () => new Promise((resolve) => setTimeout(resolve, 20))
    const track = (state, result) => async () => {
      state.live += 1
      state.max = Math.max(state.max, state.live)
      await pause()
      state.live -= 1
      return result
    }
    const comments = { live: 0, max: 0 }
    const searches = { live: 0, max: 0 }
    await harvestReleasePrs({
      adapter: { getAllIssueComments: track(comments, []) },
      github: { searchPullRequests: track(searches, []) },
      features: FEATURES,
      stories: [
        { key: 'STORY-1', parentKey: 'FEAT-1' },
        { key: 'TASK-1', parentKey: 'FEAT-2' },
      ],
      release: '25.12',
      config: { githubOwners: ['mstr-kiai'] },
    })
    expect(searches.max).toBe(1)
    expect(comments.max).toBeGreaterThan(1)
  })
})

describe('github adapters', () => {
  it('createFixtureGithubAdapter returns pullRequests or []', async () => {
    expect(await createFixtureGithubAdapter({}).searchPullRequests({ query: 'FEAT-1', owner: 'mstr-kiai' }))
      .toEqual([])
    const hits = await createFixtureGithubAdapter({
      pullRequests: [{ title: 'FEAT-1; x', number: 7 }],
    }).searchPullRequests({ query: 'FEAT-1', owner: 'mstr-kiai' })
    expect(hits).toEqual([{ title: 'FEAT-1; x', number: 7 }])
  })

  it('createLiveGithubAdapter execFile uses a numeric timeout and maps gh JSON', async () => {
    const calls = []
    const github = createLiveGithubAdapter({
      minIntervalMs: 0,
      execFile: async (command, args, options) => {
        calls.push({ command, args, options })
        return {
          stdout: JSON.stringify([{
            title: 'FEAT-1; x',
            url: 'https://github.com/mstr-kiai/web-dossier/pull/7',
            number: 7,
            repository: { nameWithOwner: 'mstr-kiai/web-dossier' },
          }]),
        }
      },
    })
    const hits = await github.searchPullRequests({ query: 'FEAT-1', owner: 'mstr-kiai' })
    expect(hits).toHaveLength(1)
    expect(hits[0].number).toBe(7)
    expect(calls).toHaveLength(1)
    expect(calls[0].command).toBe('gh')
    expect(calls[0].args).toEqual([
      'search', 'prs', 'FEAT-1',
      '--owner', 'mstr-kiai',
      '--limit', '1000',
      '--json', 'url,title,number,repository',
    ])
    expect(calls[0].options.timeout).toBe(30_000)
    expect(Number.isInteger(calls[0].options.timeout)).toBe(true)
    const failing = createLiveGithubAdapter({
      minIntervalMs: 0,
      execFile: async () => {
        throw Object.assign(new Error('not found'), { code: 'ENOENT' })
      },
    })
    await expect(failing.searchPullRequests({ query: 'FEAT-1', owner: 'mstr-kiai' })).rejects.toThrow('not found')
  })

  it('fails closed when GitHub search returns non-array JSON', async () => {
    const github = createLiveGithubAdapter({
      minIntervalMs: 0,
      execFile: async () => ({ stdout: JSON.stringify({ items: [] }) }),
    })
    await expect(github.searchPullRequests({ query: 'FEAT-1', owner: 'mstr-kiai' }))
      .rejects.toThrow('GitHub PR search returned a non-array result')
  })

  it('fails closed at the GitHub search API result ceiling', async () => {
    const github = createLiveGithubAdapter({
      minIntervalMs: 0,
      execFile: async () => ({ stdout: JSON.stringify(Array.from({ length: 1000 }, (_, number) => ({ number }))) }),
    })
    await expect(github.searchPullRequests({ query: 'FEAT-1', owner: 'mstr-kiai' }))
      .rejects.toThrow('GitHub PR search reached the 1000-result ceiling')
  })

  it('spaces concurrent live searches by minIntervalMs before the second execFile', async () => {
    const events = []
    let t = 1000
    const github = createLiveGithubAdapter({
      minIntervalMs: 25,
      now: () => t,
      sleep: async (ms) => {
        events.push({ type: 'sleep', ms, t })
        t += ms
      },
      execFile: async (_command, args) => {
        events.push({ type: 'exec', query: args[2], t })
        return { stdout: '[]' }
      },
    })
    await Promise.all([
      github.searchPullRequests({ query: 'FEAT-1', owner: 'mstr-kiai' }),
      github.searchPullRequests({ query: 'FEAT-2', owner: 'mstr-kiai' }),
    ])
    const execs = events.filter((row) => row.type === 'exec')
    const sleeps = events.filter((row) => row.type === 'sleep' && row.ms >= 25)
    expect(execs).toHaveLength(2)
    expect(sleeps).toHaveLength(1)
    expect(events.indexOf(sleeps[0])).toBeLessThan(events.indexOf(execs[1]))
    expect(execs[1].t - execs[0].t).toBeGreaterThanOrEqual(25)
  })

  it('does not mention gh pr diff in harvest source', () => {
    const dir = join(dirname(fileURLToPath(import.meta.url)), '../../lib/analytics')
    const harvest = readFileSync(join(dir, 'prHarvest.mjs'), 'utf8')
    const adapter = readFileSync(join(dir, 'githubAdapter.mjs'), 'utf8')
    expect(harvest).not.toMatch(/gh pr diff/)
    expect(adapter).not.toMatch(/gh pr diff/)
    expect(adapter).toMatch(/minIntervalMs\s*=\s*2100/)
  })
})
