import { describe, expect, it } from 'vitest'
import { reviewCenterInteractionValid } from './a11yValidation.mjs'

const actionResult = Object.freeze({
  initial_textarea_focus: true,
  reverse_wrap: true,
  forward_wrap: true,
  close_returns_to_trigger: true,
})

describe('Review Center accessibility evidence validation', () => {
  it('rejects a report that omits required Review Center action proofs', () => {
    expect(reviewCenterInteractionValid({
      actions: { approve: actionResult },
      success: { initial_status_region_count: 0, status_region_count: 1, meaningful_dynamic_announcements: 1, banner_close_focused: true, keyboard_banner_close: true },
    })).toBe(false)
  })

  it('requires every required proof before accepting the interaction evidence', () => {
    expect(reviewCenterInteractionValid({
      actions: Object.fromEntries(['promote', 'approve', 'request-changes', 'reject', 'feedback']
        .map(action => [action, actionResult])),
      success: { initial_status_region_count: 0, status_region_count: 1, meaningful_dynamic_announcements: 1, banner_close_focused: true, keyboard_banner_close: true },
    })).toBe(true)
  })
})
