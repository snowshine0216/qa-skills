import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { reviewCenterGeometryValid, reviewCenterInteractionValid } from './a11yValidation.mjs'

const directActionCss = [
  '../static/styles.css', '../static/modal.css', '../static/responsive.css',
].map(path => readFileSync(new URL(path, import.meta.url), 'utf8')).join('\n')

const actionResult = Object.freeze({
  initial_textarea_focus: true,
  reverse_wrap: true,
  forward_wrap: true,
  close_returns_to_trigger: true,
})

describe('Review Center accessibility evidence validation', () => {
  it('keeps direct inline actions target-sized, visibly focused, and visibly disabled', () => {
    expect(directActionCss).toMatch(/\.review-action\s*\{[^}]*min-height:\s*44px/i)
    expect(directActionCss).toMatch(/\.review-action:disabled\s*\{[^}]*opacity:\s*\.(?:[1-9]\d*)/i)
    expect(directActionCss).toMatch(/\.review-action:focus-visible\s*\{[^}]*var\(--focus\)/i)
  })

  it('stacks the narrow Queue action and rationale cell below its content cell', () => {
    expect(directActionCss).toMatch(/@media\s*\(max-width:\s*560px\)[\s\S]*\.review-row-actions\s*\{[^}]*grid-column:\s*1\s*\/\s*-1/i)
  })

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

  it('rejects overlap and overflow geometry evidence', () => {
    const geometry = ['desktop', 'tablet', 'mobile'].flatMap(viewport => ['dark', 'light'].map(theme => ({
      viewport, theme, row_containment_valid: true, dialog_layout_valid: true, heading_close_overlap_px: 0,
    })))

    expect(reviewCenterGeometryValid(geometry.map((entry, index) => index === 1
      ? { ...entry, row_containment_valid: false }
      : entry))).toBe(false)
    expect(reviewCenterGeometryValid(geometry.map((entry, index) => index === 2
      ? { ...entry, dialog_layout_valid: false, heading_close_overlap_px: 3 }
      : entry))).toBe(false)
  })

  it('requires one collision-free geometry result for every viewport and theme', () => {
    const geometry = ['desktop', 'tablet', 'mobile'].flatMap(viewport => ['dark', 'light'].map(theme => ({
      viewport, theme, row_containment_valid: true, dialog_layout_valid: true, heading_close_overlap_px: 0,
    })))

    expect(reviewCenterGeometryValid(geometry)).toBe(true)
    expect(reviewCenterGeometryValid(geometry.slice(1))).toBe(false)
    expect(reviewCenterGeometryValid([...geometry.slice(1), geometry[1]])).toBe(false)
  })
})
