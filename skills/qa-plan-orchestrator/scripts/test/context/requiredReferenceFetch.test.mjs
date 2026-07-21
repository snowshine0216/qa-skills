import { describe, it, expect } from 'vitest'
import {
  extractIssueKeysFromText,
  collectRequiredIssueKeys,
  evaluateIssueFetch,
  extractGithubUrlsFromText,
  collectRequiredGithubUrls,
  evaluateGithubFetch,
} from '../../lib/context/requiredReferenceFetch.mjs'

describe('extractIssueKeysFromText / collectRequiredIssueKeys', () => {
  it('extracts and dedupes issue keys, optionally filtered by project prefix', () => {
    expect(extractIssueKeysFromText('see BCIN-1 and bcin-1 and QA-2')).toEqual(['BCIN-1', 'QA-2'])
    expect(extractIssueKeysFromText('see BCIN-1 and QA-2', ['bcin'])).toEqual(['BCIN-1'])
  })

  it('collects the main key, linked-issue keys, and comment-mentioned keys (excluding the main key)', () => {
    const keys = collectRequiredIssueKeys({
      mainIssueKey: 'BCIN-1',
      linkedIssues: [{ inwardIssue: { key: 'BCIN-2' } }, { outwardIssue: { key: 'BCIN-3' } }],
      comments: ['relates to BCIN-4', { body: 'also BCIN-1 (self, excluded)' }],
    })
    expect(keys.sort()).toEqual(['BCIN-1', 'BCIN-2', 'BCIN-3', 'BCIN-4'])
  })
})

describe('evaluateIssueFetch', () => {
  it('passes when every required key is fetched with a non-empty summary/description', () => {
    const result = evaluateIssueFetch({
      requiredIssueKeys: ['BCIN-1'],
      fetchedIssues: [{ key: 'BCIN-1', summary: 'S', description: 'D' }],
    })
    expect(result).toEqual({ ok: true, missing: [], invalid: [] })
  })

  it('reports missing keys and invalid (empty summary/description) keys separately', () => {
    const result = evaluateIssueFetch({
      requiredIssueKeys: ['BCIN-1', 'BCIN-2'],
      fetchedIssues: [{ key: 'BCIN-1', summary: '', description: 'D' }],
    })
    expect(result.ok).toBe(false)
    expect(result.missing).toEqual(['BCIN-2'])
    expect(result.invalid).toEqual(['BCIN-1'])
  })
})

describe('extractGithubUrlsFromText / collectRequiredGithubUrls', () => {
  it('extracts and dedupes GitHub URLs', () => {
    const text = 'see https://github.com/org/repo/pull/1 and https://github.com/org/repo/pull/1'
    expect(extractGithubUrlsFromText(text)).toEqual(['https://github.com/org/repo/pull/1'])
  })

  it('merges provided urls with those found in issue bodies and comments', () => {
    const urls = collectRequiredGithubUrls({
      providedUrls: ['https://github.com/org/repo/pull/1'],
      issueBodies: ['see https://github.com/org/repo/pull/2'],
      comments: [{ body: 'see https://github.com/org/repo/pull/3' }],
    })
    expect(urls.sort()).toEqual([
      'https://github.com/org/repo/pull/1',
      'https://github.com/org/repo/pull/2',
      'https://github.com/org/repo/pull/3',
    ])
  })
})

describe('evaluateGithubFetch', () => {
  it('reports urls not present among fetchedDiffs', () => {
    const result = evaluateGithubFetch({
      requiredUrls: ['https://github.com/org/repo/pull/1', 'https://github.com/org/repo/pull/2'],
      fetchedDiffs: [{ url: 'https://github.com/org/repo/pull/1' }],
    })
    expect(result).toEqual({ ok: false, missing: ['https://github.com/org/repo/pull/2'] })
  })
})
