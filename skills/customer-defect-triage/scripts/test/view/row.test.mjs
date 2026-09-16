import { describe, expect, it } from 'vitest'
import { buildTriageRow } from '../../lib/view/row.mjs'
import { eligibleNoProgressComment, JIRA_BASE, sourceRow } from './fixtures.mjs'

const AS_OF = '2026-09-15T01:00:06.602Z'
const LAST_COMMENT_AT = '2026-09-01T01:00:06.602Z'
const UPDATED_AT = '2026-09-14T18:22:00.000Z'

describe('buildTriageRow noProgressComment', () => {
  it('forwards the DTO read-only and keeps lastUpdate.at as issue updatedAt', () => {
    const dto = Object.freeze(eligibleNoProgressComment({
      ageDays: 14,
      lastCommentAt: LAST_COMMENT_AT,
      basisAt: LAST_COMMENT_AT,
      asOf: AS_OF,
    }))
    const row = buildTriageRow(sourceRow({
      issueKey: 'BCIN-9373',
      updatedAt: UPDATED_AT,
      noProgressComment: dto,
    }), JIRA_BASE)
    expect(row.noProgressComment).toEqual(dto)
    expect(row.lastUpdate.at).toBe(UPDATED_AT)
    expect(row.lastUpdate.at).not.toBe(LAST_COMMENT_AT)
    expect(row.noProgressComment.ageDays).toBe(14)
  })

  it('forwards a no-comments DTO with null lastCommentAt', () => {
    const dto = Object.freeze(eligibleNoProgressComment({
      reason: 'no-comments',
      lastCommentAt: null,
      basis: 'issue-created',
      basisAt: LAST_COMMENT_AT,
      ageDays: 14,
      asOf: AS_OF,
    }))
    const row = buildTriageRow(sourceRow({
      issueKey: 'BCDA-EMPTY14',
      createdAt: LAST_COMMENT_AT,
      updatedAt: UPDATED_AT,
      latestComment: null,
      noProgressComment: dto,
    }), JIRA_BASE)
    expect(row.noProgressComment).toEqual(dto)
    expect(row.noProgressComment.lastCommentAt).toBeNull()
    expect(row.lastUpdate.at).toBe(UPDATED_AT)
  })
})
