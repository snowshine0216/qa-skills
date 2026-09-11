import { describe, expect, it } from 'vitest'
import {
  discoverFeaturePrs,
  extractPrsFromComments,
  filterSearchHits,
  releasePrsSidecar,
  titleMatchesIssueKey,
} from '../../lib/analytics/prDiscovery.mjs'

const pr = (owner, repo, number) => ({
  url: `https://github.com/${owner}/${repo}/pull/${number}`,
  owner,
  repo,
  number,
})

const searchHit = ({ title, owner = 'mstr-kiai', repo = 'web-dossier', number = 1 }) => ({
  title,
  owner,
  number,
  url: `https://github.com/${owner}/${repo}/pull/${number}`,
  repository: { nameWithOwner: `${owner}/${repo}` },
})

describe('titleMatchesIssueKey', () => {
  it('keeps KEY; and KEY: prefixes and drops substring or mid-title mentions', () => {
    expect(titleMatchesIssueKey('BCIN-157; foo', 'BCIN-157')).toBe(true)
    expect(titleMatchesIssueKey('BCIN-157: foo', 'BCIN-157')).toBe(true)
    expect(titleMatchesIssueKey('BCIN-9779; something', 'BCIN-157')).toBe(false)
    expect(titleMatchesIssueKey('fix BCIN-157; foo', 'BCIN-157')).toBe(false)
  })
})

describe('filterSearchHits', () => {
  it('A1 keeps BCIN-157; foo and drops BCIN-9779 for key BCIN-157, owner mstr-kiai', () => {
    const kept = filterSearchHits([
      searchHit({ title: 'BCIN-157; foo', number: 1 }),
      searchHit({ title: 'BCIN-9779; something', number: 2 }),
    ], { key: 'BCIN-157', owners: ['mstr-kiai'] })
    expect(kept).toHaveLength(1)
    expect(kept[0].title).toBe('BCIN-157; foo')
    expect(kept[0].owner).toBe('mstr-kiai')
    expect(kept[0].repository.nameWithOwner).toBe('mstr-kiai/web-dossier')
  })

  it('drops a search hit whose owner is not mstr-kiai', () => {
    const kept = filterSearchHits([
      searchHit({ title: 'FEAT-1; x', owner: 'other-org', number: 9 }),
      searchHit({ title: 'FEAT-1; y', owner: 'mstr-kiai', number: 10 }),
    ], { key: 'FEAT-1' })
    expect(kept).toHaveLength(1)
    expect(kept[0].owner).toBe('mstr-kiai')
    expect(kept[0].number).toBe(10)
  })
})

describe('extractPrsFromComments', () => {
  it('extracts a PR URL from a string comment and from an ADF link href', () => {
    const fromString = extractPrsFromComments([
      'see https://github.com/mstr-kiai/web-dossier/pull/42/?q=1#discussion',
    ])
    expect(fromString).toEqual([pr('mstr-kiai', 'web-dossier', 42)])

    const fromAdf = extractPrsFromComments([{
      body: {
        type: 'doc',
        version: 1,
        content: [{
          type: 'paragraph',
          content: [{
            type: 'text',
            text: 'web-dossier#42',
            marks: [{
              type: 'link',
              attrs: { href: 'https://github.com/mstr-kiai/web-dossier/pull/42' },
            }],
          }],
        }],
      },
    }])
    expect(fromAdf).toEqual([pr('mstr-kiai', 'web-dossier', 42)])
  })

  it('keeps comment-named orgs even when they are not mstr-kiai', () => {
    expect(extractPrsFromComments([
      { bodyText: 'https://github.com/other-org/repo/pull/9' },
    ])).toEqual([pr('other-org', 'repo', 9)])
  })
})

describe('discoverFeaturePrs', () => {
  it('A2 no comments → prs: [] and does not throw', () => {
    expect(discoverFeaturePrs({ comments: undefined, searchHits: undefined, key: 'FEAT-1' })).toEqual([])
    expect(discoverFeaturePrs({ comments: null, key: 'BCIN-157' })).toEqual([])
    expect(extractPrsFromComments(undefined)).toEqual([])
    expect(extractPrsFromComments(null)).toEqual([])
  })

  it('de-dupes the same repo+number from comments and search', () => {
    const prs = discoverFeaturePrs({
      comments: ['https://github.com/mstr-kiai/web-dossier/pull/1'],
      searchHits: [searchHit({ title: 'FEAT-1; foo', number: 1 })],
      key: 'FEAT-1',
      owners: ['mstr-kiai'],
    })
    expect(prs).toEqual([pr('mstr-kiai', 'web-dossier', 1)])
  })
})

describe('releasePrsSidecar', () => {
  it('sidecar lists all Feature keys with empty prs allowed', () => {
    const sidecar = releasePrsSidecar({
      release: '25.12',
      features: [{ key: 'FEAT-1' }, { key: 'FEAT-2' }],
      storiesByFeature: { 'FEAT-1': ['STORY-1', 'TASK-1'] },
      prsByFeature: {
        'FEAT-1': [pr('mstr-kiai', 'web-dossier', 1)],
      },
    })
    expect(sidecar).toEqual({
      release: '25.12',
      cohortId: 'jira-release-25.12',
      features: [
        {
          key: 'FEAT-1',
          storyKeys: ['STORY-1', 'TASK-1'],
          prs: [pr('mstr-kiai', 'web-dossier', 1)],
        },
        {
          key: 'FEAT-2',
          storyKeys: [],
          prs: [],
        },
      ],
    })
    expect(JSON.stringify(sidecar)).not.toMatch(/title/)
    expect(JSON.stringify(sidecar)).not.toMatch(/loc|churn/i)
  })
})
