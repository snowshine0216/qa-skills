import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { filesFromDiff, harvestReleaseDiffs } from '../../lib/analytics/prDiffs.mjs'
import {
  createFixtureGithubAdapter,
  createLiveGithubAdapter,
  filesFromView,
} from '../../lib/analytics/githubAdapter.mjs'
import { measureChangeSpread, measureRepeatedModification } from '../../lib/delivery/churn.mjs'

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

  it('retains typed failure receipts when every attempted diff throws', async () => {
    const github = {
      fetchPullRequestDiff: async () => {
        throw new Error('gh down')
      },
    }
    await expect(harvestReleaseDiffs({ github, sidecar: INPUT })).resolves.toMatchObject({
      evidenceReceipts: expect.arrayContaining([expect.objectContaining({
        capture: expect.objectContaining({ status: 'failed', reason: 'diff-fetch-failed' }),
        completeness: expect.objectContaining({ status: 'failed' }),
      })]),
    })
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

  it('fetches a shared PR once while retaining it for every Feature', async () => {
    const shared = pr('mstr-kiai', 'web-dossier', 42)
    const calls = []
    const harvested = await harvestReleaseDiffs({
      github: { fetchPullRequestDiff: async (value) => { calls.push(value); return { additions: 2, deletions: 1 } } },
      sidecar: sidecarOf([{ key: 'FEAT-1', prs: [shared] }, { key: 'FEAT-2', prs: [shared] }]),
    })
    expect(calls).toHaveLength(1)
    expect(harvested.features.map((feature) => feature.prs[0].loc)).toEqual([3, 3])
  })

  it('retains immutable PR receipts with explicit unknown revision, role, artifact, and predecessor gates', async () => {
    const harvested = await harvestReleaseDiffs({
      github: { fetchPullRequestDiff: async () => ({ additions: 2, deletions: 1, files: [{ path: 'src/a.js', additions: 2, deletions: 1 }] }) },
      sidecar: sidecarOf([{ key: 'FEAT-1', prs: [pr('mstr-kiai', 'web-dossier', 20507)] }]),
    })
    expect(harvested.evidenceReceipts).toEqual([expect.objectContaining({
      pr: expect.objectContaining({ number: 20507 }),
      capture: expect.objectContaining({ status: 'captured', additions: 2, deletions: 1 }),
      revisions: expect.objectContaining({ status: 'unknown', reason: 'revision-not-captured' }),
      role: expect.objectContaining({ role: 'unknown', reason: 'role-not-captured' }),
      artifact: expect.objectContaining({ status: 'unknown', reason: 'artifact-not-captured' }),
      predecessor: expect.objectContaining({ status: 'unknown', reason: 'predecessor-not-captured' }),
    })])
    expect(Object.isFrozen(harvested.evidenceReceipts[0])).toBe(true)
  })

  it('retains captured revision/file completeness and injected retrieval time', async () => {
    const harvested = await harvestReleaseDiffs({
      retrievedAt: '2026-09-11T00:00:00.000Z',
      github: { fetchPullRequestDiff: async () => ({
        additions: 2, deletions: 1,
        files: [{ path: 'src/new.js', previousPath: 'src/old.js', status: 'renamed', sha: 'file-sha', additions: 2, deletions: 1, changes: 3 }],
        revisions: { base: 'base', head: 'head', merge: 'merge', mergedAt: '2026-09-01T00:00:00.000Z', state: 'MERGED' },
        completeness: { status: 'complete', reason: null, pagination: 'fixture' },
      }) },
      sidecar: sidecarOf([{ key: 'FEAT-1', prs: [pr('mstr-kiai', 'web-dossier', 20507)] }]),
    })
    expect(harvested.evidenceReceipts[0]).toMatchObject({
      retrievedAt: '2026-09-11T00:00:00.000Z',
      revisions: { status: 'captured', base: 'base', head: 'head', merge: 'merge' },
      completeness: { status: 'complete', pagination: 'fixture' },
      capture: { files: [expect.objectContaining({ path: 'src/new.js', previousPath: 'src/old.js', status: 'renamed', sha: 'file-sha', changes: 3 })] },
    })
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

  it('createLiveGithubAdapter retains revision and paginated file evidence through the serialized throttler', async () => {
    const calls = []
    const github = createLiveGithubAdapter({
      minIntervalMs: 0,
      execFile: async (command, args, options) => {
        calls.push({ command, args, options })
        if (args[0] === 'api') return { stdout: JSON.stringify([[{
          filename: 'src/renamed.js', previous_filename: 'src/old.js', status: 'renamed', sha: 'file-sha',
          additions: 8, deletions: 1, changes: 9,
        }]]) }
        return {
          stdout: JSON.stringify({
            additions: 10,
            deletions: 2,
            baseRefOid: 'base-sha', headRefOid: 'head-sha', mergeCommit: { oid: 'merge-sha' },
            mergedAt: '2026-09-01T00:00:00.000Z', state: 'MERGED', url: 'https://github.test/pr/42',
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
    expect(diff.files).toEqual([{ path: 'src/renamed.js', previousPath: 'src/old.js', status: 'renamed', sha: 'file-sha', kind: 'source', additions: 8, deletions: 1, changes: 9 }])
    expect(diff.revisions).toEqual({ base: 'base-sha', head: 'head-sha', merge: 'merge-sha', mergedAt: '2026-09-01T00:00:00.000Z', state: 'MERGED' })
    expect(diff.completeness).toEqual({ status: 'complete', reason: null, pagination: 'gh-api-paginate' })
    expect(calls).toHaveLength(2)
    expect(calls[0].command).toBe('gh')
    expect(calls[0].args).toEqual([
      'pr', 'view', '42',
      '--repo', 'mstr-kiai/web-dossier',
      '--json', 'baseRefOid,headRefOid,mergeCommit,mergedAt,state,url,files,additions,deletions',
    ])
    expect(calls[1].args).toEqual(['api', '--paginate', '--slurp', 'repos/mstr-kiai/web-dossier/pulls/42/files?per_page=100'])
    expect(calls[0].options.timeout).toBe(30_000)
    expect(Number.isInteger(calls[0].options.timeout)).toBe(true)
  })

  it('PR aggregate fallback retains LOC without fabricating a source file', async () => {
    const github = createLiveGithubAdapter({
      minIntervalMs: 0,
      execFile: async (_command, args) => {
        if (args[0] === 'api') throw Object.assign(new Error('files unavailable'), { code: 'ECONNRESET' })
        return { stdout: JSON.stringify({ additions: 6, deletions: 1, files: [] }) }
      },
    })
    const diff = await github.fetchPullRequestDiff({
      owner: 'mstr-kiai',
      repo: 'web-dossier',
      number: 7,
    })
    expect(filesFromView({ additions: 6, deletions: 1, files: [] })).toEqual([])
    expect(filesFromDiff(diff)).toEqual([])
    expect(diff.files).toEqual([])
    expect(diff.measurementKind).toBe('captured-pr-sum')
    expect(diff.fileInventoryStatus).toMatchObject({ status: 'unknown' })
    const harvested = await harvestReleaseDiffs({
      github: { fetchPullRequestDiff: async () => diff },
      sidecar: sidecarOf([{ key: 'FEAT-1', prs: [pr('mstr-kiai', 'web-dossier', 7)] }]),
    })
    expect(harvested.features[0].prs[0].loc).toBe(7)
    expect(harvested.evidenceReceipts[0].capture.files).toEqual([])
    expect(harvested.evidenceReceipts[0].measurementKind).toBe('captured-pr-sum')
    expect(harvested.evidenceReceipts[0].fileInventoryStatus.status).toBe('unknown')
    const legacy = [{ path: 'pr', kind: 'source', additions: 6, deletions: 1, added: 6, deleted: 1 }]
    expect(measureChangeSpread({ files: legacy }).fileCount).toBe(0)
    expect(measureChangeSpread({
      files: diff.files,
      fileInventoryStatus: diff.fileInventoryStatus,
    }).fileCount).toBeNull()
    expect(measureRepeatedModification({
      files: legacy,
      canonicalChangeIdsByFile: { pr: ['c1', 'c2'] },
    }).eligibleCount).toBe(0)
    expect(measureChangeSpread({
      files: [{ path: 'pr', kind: 'source', sha: 'real-sha', status: 'added', additions: 1, deletions: 0 }],
    }).fileCount).toBe(1)
  })

  it('complete zero file response differs from unavailable file inventory', async () => {
    const harvested = await harvestReleaseDiffs({
      github: {
        fetchPullRequestDiff: async ({ number }) => (
          number === 1
            ? {
              additions: 0,
              deletions: 0,
              files: [],
              completeness: { status: 'complete', reason: null, pagination: 'fixture' },
            }
            : {
              additions: 6,
              deletions: 1,
              files: [],
              completeness: { status: 'failed', reason: 'file-pagination-failed', pagination: 'gh-api-paginate' },
            }
        ),
      },
      sidecar: sidecarOf([{
        key: 'FEAT-1',
        prs: [pr('mstr-kiai', 'web-dossier', 1), pr('mstr-kiai', 'web-dossier', 2)],
      }]),
    })
    const zero = harvested.evidenceReceipts.find((row) => row.pr.number === 1)
    const unavailable = harvested.evidenceReceipts.find((row) => row.pr.number === 2)
    expect(zero.measurementKind).toBe('captured-file-sum')
    expect(zero.fileInventoryStatus).toMatchObject({ status: 'complete', itemCount: 0 })
    expect(measureChangeSpread({
      files: zero.capture.files,
      fileInventoryStatus: zero.fileInventoryStatus,
    }).fileCount).toBe(0)
    expect(unavailable.measurementKind).toBe('captured-pr-sum')
    expect(unavailable.fileInventoryStatus.status).toBe('unknown')
    expect(measureChangeSpread({
      files: unavailable.capture.files,
      fileInventoryStatus: unavailable.fileInventoryStatus,
    }).fileCount).toBeNull()
    expect(harvested.features[0].prs[0].loc).toBe(0)
    expect(harvested.features[0].prs[1].loc).toBe(7)
  })

  it('keeps PR revisions when paginated file capture fails and marks completeness failed', async () => {
    let call = 0
    const github = createLiveGithubAdapter({
      minIntervalMs: 0,
      execFile: async () => {
        call += 1
        if (call === 2) throw Object.assign(new Error('api down'), { code: 'ECONNRESET' })
        return { stdout: JSON.stringify({ additions: 2, deletions: 1, baseRefOid: 'base', headRefOid: 'head', files: [{ path: 'a.js', additions: 2, deletions: 1 }] }) }
      },
    })
    await expect(github.fetchPullRequestDiff({ owner: 'o', repo: 'r', number: 1 })).resolves.toMatchObject({
      revisions: { base: 'base', head: 'head' },
      completeness: { status: 'failed', reason: 'file-pagination-failed' },
    })
  })

  it('fails closed when gh pr view does not return an object', async () => {
    for (const stdout of ['null', '[]', '"scalar"']) {
      const github = createLiveGithubAdapter({
        minIntervalMs: 0,
        execFile: async () => ({ stdout }),
      })
      await expect(github.fetchPullRequestDiff({ owner: 'o', repo: 'r', number: 1 }))
        .rejects.toThrow('GitHub PR view returned a non-object result')
    }
  })

  it('marks file capture incomplete when slurped pagination has malformed outer or page shapes', async () => {
    for (const stdout of [JSON.stringify({ files: [] }), JSON.stringify([[{ filename: 'a.js' }], { filename: 'b.js' }])]) {
      const github = createLiveGithubAdapter({
        minIntervalMs: 0,
        execFile: async (_command, args) => args[0] === 'api'
          ? { stdout }
          : { stdout: JSON.stringify({ additions: 2, deletions: 1, files: [{ path: 'view.js', additions: 2, deletions: 1 }] }) },
      })
      await expect(github.fetchPullRequestDiff({ owner: 'o', repo: 'r', number: 1 })).resolves.toMatchObject({
        completeness: { status: 'failed', reason: 'file-pagination-malformed' },
      })
    }
  })

  it('flattens two paginated file pages deterministically', async () => {
    const github = createLiveGithubAdapter({
      minIntervalMs: 0,
      execFile: async (_command, args) => args[0] === 'api'
        ? { stdout: JSON.stringify([[{ filename: 'a.js', additions: 1, deletions: 0 }], [{ filename: 'b.js', additions: 2, deletions: 1 }]]) }
        : { stdout: JSON.stringify({ additions: 3, deletions: 1 }) },
    })
    await expect(github.fetchPullRequestDiff({ owner: 'o', repo: 'r', number: 1 })).resolves.toMatchObject({
      files: [expect.objectContaining({ path: 'a.js' }), expect.objectContaining({ path: 'b.js' })],
    })
  })

  it('propagates live search and diff errors to the acquisition boundary', async () => {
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
    await expect(github.searchPullRequests({ query: 'FEAT-1', owner: 'mstr-kiai' }))
      .rejects.toMatchObject({ code: 'ENOENT' })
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
