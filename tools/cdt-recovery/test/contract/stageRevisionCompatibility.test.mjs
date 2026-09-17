import { describe, expect, it } from 'vitest'
import { currentRevisionIssues } from './fixtures/revisionCompatibility.mjs'

describe('closed stage contract revision compatibility', () => {
  it('accepts the frozen revision and later integer contract revisions', () => {
    expect(currentRevisionIssues(9, 9)).toEqual([])
    expect(currentRevisionIssues(10, 9)).toEqual([])
  })

  it('rejects lower and malformed current contract revisions', () => {
    expect(currentRevisionIssues(8, 9)).toEqual(['current contract revision is below frozen stage revision'])
    expect(currentRevisionIssues('10', 9)).toEqual(['current contract revision is not an integer'])
    expect(currentRevisionIssues(null, 9)).toEqual(['current contract revision is not an integer'])
  })
})
