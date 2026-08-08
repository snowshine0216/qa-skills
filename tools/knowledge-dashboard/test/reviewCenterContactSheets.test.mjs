import { describe, expect, it } from 'vitest'
import { captureTargetValid } from './reviewCenterContactSheets.mjs'

describe('Review Center contact-sheet capture contract', () => {
  it('requires visible event rows in Feedback and Decision history captures', () => {
    expect(captureTargetValid({ type: 'event-panel', text: 'Newest feedback evidence.', box: { width: 300, height: 80 } })).toBe(true)
    expect(captureTargetValid({ type: 'event-panel', text: 'No matching Review Center records.', box: { width: 300, height: 80 } })).toBe(false)
  })

  it('requires mobile dialog capture to include its message and full visible bounds', () => {
    expect(captureTargetValid({ type: 'dialog', text: 'Artifact digest is stale', box: { width: 360, height: 320 }, viewport: { width: 390, height: 844 } })).toBe(true)
    expect(captureTargetValid({ type: 'dialog', text: '', box: { width: 360, height: 0 }, viewport: { width: 390, height: 844 } })).toBe(false)
  })

  it('rejects a Success capture while a dialog submits or before the durable result appears', () => {
    expect(captureTargetValid({ type: 'success', text: 'Review Center refreshed with the durable action result.', box: { width: 300, height: 80 }, dialogOpen: false })).toBe(true)
    expect(captureTargetValid({ type: 'success', text: 'Review Center refreshed with the durable action result.', box: { width: 300, height: 80 }, dialogOpen: true })).toBe(false)
    expect(captureTargetValid({ type: 'success', text: 'Feedback recorded.', box: { width: 300, height: 80 }, dialogOpen: false })).toBe(false)
  })
})
