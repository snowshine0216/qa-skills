import { describe, expect, it } from 'vitest'
import { isFullRefreshComplete } from '../../lib/refresh/status.mjs'

describe('isFullRefreshComplete', () => {
  it('is false for pending assessment', () => {
    expect(isFullRefreshComplete({
      refreshStatus: 'published',
      assessmentIntegrated: false,
      assessmentStatus: 'pending',
    })).toBe(false)
  })

  it('is false for awaiting_assessment', () => {
    expect(isFullRefreshComplete({
      refreshStatus: 'awaiting_assessment',
      assessmentIntegrated: false,
      assessmentStatus: 'pending',
    })).toBe(false)
  })

  it('is false when published without a terminal assessment success', () => {
    expect(isFullRefreshComplete({
      refreshStatus: 'published',
      assessmentIntegrated: true,
      assessmentStatus: 'pending',
    })).toBe(false)
  })

  it('is true only when published, integrated, and terminal assessment success', () => {
    expect(isFullRefreshComplete({
      refreshStatus: 'published',
      assessmentIntegrated: true,
      assessmentStatus: 'complete',
    })).toBe(true)
  })
})
