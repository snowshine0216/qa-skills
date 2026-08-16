import { describe, expect, it } from 'vitest'
import {
  classifyGithubPullRequest,
  partitionGithubSearchKeys,
} from '../../lib/evidence/githubPrEligibility.mjs'

const DIGEST = 'a'.repeat(64)
const completeFetch = { status: 'complete', metadataDigest: DIGEST, diffDigest: DIGEST }

describe('partitionGithubSearchKeys', () => {
  it('searches only cutoff-valid non-defect Jira keys and records every other disposition', () => {
    const result = partitionGithubSearchKeys({
      rows: [
        { key: 'FEAT-1', type: 'Feature', excluded: false },
        { key: 'STORY-2', type: 'Story', excluded: false },
        { key: 'TASK-3', type: 'Task', excluded: false },
        { key: 'DEF-4', type: 'Defect', excluded: false },
        { key: 'BUG-5', type: ' Bug ', excluded: false },
        { key: 'LATE-6', type: 'Story', excluded: true },
        { key: 'UNKNOWN-7', type: 'Epic', excluded: false },
      ],
    })

    expect(result).toEqual({
      searchableKeys: ['FEAT-1', 'STORY-2', 'TASK-3'],
      retainedDefectKeys: ['DEF-4', 'BUG-5'],
      excludedKeys: ['LATE-6'],
      unresolvedKeys: ['UNKNOWN-7'],
    })
  })
})

describe('classifyGithubPullRequest', () => {
  it('excludes a zero-match candidate', () => {
    expect(classifyGithubPullRequest({ matchedKeys: [], keyTypes: {}, state: 'merged', fetchStatus: completeFetch }))
      .toMatchObject({ disposition: 'excluded_no_match', generatorVisible: false })
  })

  it('fails closed for a malformed matched-key collection', () => {
    expect(classifyGithubPullRequest({ matchedKeys: 'STORY-2', keyTypes: {}, state: 'merged', fetchStatus: completeFetch }))
      .toMatchObject({ disposition: 'excluded_no_match', generatorVisible: false })
  })

  it('excludes a defect-only candidate', () => {
    expect(classifyGithubPullRequest({
      matchedKeys: ['DEF-4'], keyTypes: { 'DEF-4': 'Defect' }, state: 'merged', fetchStatus: completeFetch,
    })).toMatchObject({ disposition: 'excluded_defect_key', generatorVisible: false })
  })

  it('excludes a mixed-key candidate when any matched Jira key is a Defect or Bug', () => {
    expect(classifyGithubPullRequest({
      matchedKeys: ['STORY-2', 'BUG-5'], keyTypes: { 'STORY-2': 'Story', 'BUG-5': 'Bug' }, state: 'merged', fetchStatus: completeFetch,
    })).toMatchObject({ disposition: 'excluded_mixed_defect_key', generatorVisible: false })
  })

  it('marks open PRs non-citable and keeps them out of generator-visible evidence', () => {
    expect(classifyGithubPullRequest({
      matchedKeys: ['STORY-2'], keyTypes: { 'STORY-2': 'Story' }, state: 'open', fetchStatus: completeFetch,
    })).toMatchObject({ disposition: 'open_non_citable', generatorVisible: false })
  })

  it('includes a merged non-defect PR when complete metadata and a full diff digest are captured', () => {
    expect(classifyGithubPullRequest({
      matchedKeys: ['STORY-2'], keyTypes: { 'STORY-2': 'Story' }, state: 'merged', fetchStatus: completeFetch,
    })).toEqual({ disposition: 'included', reason: 'merged non-defect pull request with complete metadata and diff', generatorVisible: true })
  })

  it('excludes closed-unmerged PRs', () => {
    expect(classifyGithubPullRequest({
      matchedKeys: ['STORY-2'], keyTypes: { 'STORY-2': 'Story' }, state: 'closed', fetchStatus: completeFetch,
    })).toMatchObject({ disposition: 'excluded_closed_unmerged', generatorVisible: false })
  })

  it('fails closed when capture is incomplete or the diff digest is absent', () => {
    for (const fetchStatus of [{ status: 'incomplete' }, { status: 'complete', metadataDigest: DIGEST }]) {
      expect(classifyGithubPullRequest({
        matchedKeys: ['STORY-2'], keyTypes: { 'STORY-2': 'Story' }, state: 'merged', fetchStatus,
      })).toMatchObject({ disposition: 'excluded_incomplete_fetch', generatorVisible: false })
    }
  })
})
